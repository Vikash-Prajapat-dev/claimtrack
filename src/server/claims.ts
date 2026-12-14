import type { ClaimStatus, Prisma } from "@prisma/client";
import { deriveState, effectiveEvents, minuteOf } from "@/lib/claim-state";
import { prisma } from "@/lib/prisma";
import { yearInIndia } from "@/lib/time";
import { claimCreateSchema, eventCreateSchema, needsAmount, reasonKindFor, recordableKinds } from "@/lib/validation";
import { audit } from "@/server/audit";
import { AppError } from "@/server/errors";
import { getSettings } from "@/server/settings";

export const LIST_LIMIT = 100;

export function listClaims({ q, status }: { q?: string; status?: ClaimStatus } = {}) {
  const contains = q?.trim();
  return prisma.claim.findMany({
    where: {
      status,
      ...(contains && {
        OR: [
          { claimNo: { contains, mode: "insensitive" } },
          { patient: { name: { contains, mode: "insensitive" } } },
          { tpaRef: { contains, mode: "insensitive" } },
        ],
      }),
    },
    // Only what a list needs: no phone, policy number or procedure.
    select: {
      id: true,
      claimNo: true,
      status: true,
      estimatedPaise: true,
      createdAt: true,
      patient: { select: { name: true } },
      payer: { select: { name: true } },
    },
    orderBy: { createdAt: "desc" },
    take: LIST_LIMIT,
  });
}

export async function getClaim(id: string) {
  const claim = await prisma.claim.findUnique({
    where: { id },
    include: {
      patient: true,
      payer: true,
      events: { include: { recordedBy: { select: { name: true } } }, orderBy: [{ at: "asc" }, { recordedAt: "asc" }] },
      checklist: { orderBy: { id: "asc" } },
    },
  });
  if (!claim) throw new AppError("NOT_FOUND", "Claim not found");
  return claim;
}

/** CT-2026-0001, counting up within the year. The lock stops two desks taking the same number. */
async function nextClaimNo(tx: Prisma.TransactionClient, now: Date): Promise<string> {
  const prefix = `CT-${yearInIndia(now)}-`;
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('claim_no'))`;
  const [row] = await tx.$queryRaw<{ last: number | null }[]>`
    SELECT max(split_part(claim_no, '-', 3)::int) AS last FROM "Claim" WHERE claim_no LIKE ${prefix + "%"}`;
  return prefix + String((row?.last ?? 0) + 1).padStart(4, "0");
}

export async function createClaim(userId: string, input: unknown) {
  const { patientName, patientPhone, age, sex, consent, ...data } = claimCreateSchema.parse(input);
  const settings = await getSettings();

  return prisma.$transaction(async (tx) => {
    if (!(await tx.payer.findUnique({ where: { id: data.payerId } }))) {
      throw new AppError("INVALID_INPUT", "payerId: no such payer", "payerId");
    }
    // The same name and phone is the same person, so their record can be exported or erased as one.
    const known =
      patientPhone &&
      (await tx.patient.findFirst({
        where: { phone: patientPhone, name: { equals: patientName, mode: "insensitive" }, anonymised: false },
      }));
    const details = { age: age ?? undefined, sex: sex ?? undefined };
    const patient = known
      ? await tx.patient.update({ where: { id: known.id }, data: details })
      : await tx.patient.create({ data: { name: patientName, phone: patientPhone, ...details } });

    const claim = await tx.claim.create({
      data: {
        ...data,
        claimNo: await nextClaimNo(tx, new Date()),
        patientId: patient.id,
        createdById: userId,
        checklist: { create: settings.checklistTemplate.map((name) => ({ name })) },
      },
    });
    await audit(
      { actorUserId: userId, action: "CREATE", entity: "Claim", entityId: claim.id, meta: { consent } },
      tx,
    );
    return claim;
  });
}

// A desk PC clock may run a little ahead of the server.
const CLOCK_SLACK_MS = 5 * 60_000;

export async function addEvent(userId: string, claimId: string, input: unknown) {
  const { at: typedAt, amountPaise, reasonCode, correctsId, ...data } = eventCreateSchema.parse(input);
  const now = new Date();
  if (typedAt && typedAt.getTime() > now.getTime() + CLOCK_SLACK_MS) {
    throw new AppError("EVENT_IN_FUTURE", "The time is in the future", "at");
  }
  const at = new Date(minuteOf(typedAt ?? now) * 60_000);

  return prisma.$transaction(async (tx) => {
    // Two people adding to one claim wait their turn, so the order check holds.
    await tx.$queryRaw`SELECT id FROM "Claim" WHERE id = ${claimId} FOR UPDATE`;
    const claim = await tx.claim.findUnique({ where: { id: claimId }, include: { payer: true, events: true } });
    if (!claim) throw new AppError("NOT_FOUND", "Claim not found");

    const current = effectiveEvents(claim.events);
    const target = correctsId ? current.at(-1) : undefined;
    if (correctsId && (target?.id !== correctsId || !recordableKinds.some((kind) => kind === target.kind))) {
      throw new AppError("NOT_LATEST", "Only the latest entry can be corrected");
    }
    const previous = current.filter((event) => event !== target).at(-1);
    if (previous && minuteOf(at) < minuteOf(previous.at)) {
      throw new AppError("EVENT_TOO_EARLY", "The time is before the previous entry", "at");
    }

    const reasonKind = reasonKindFor(data.kind);
    if (reasonKind && !(await tx.reasonCode.findFirst({ where: { kind: reasonKind, code: reasonCode! } }))) {
      throw new AppError("INVALID_INPUT", "reasonCode: no such code", "reasonCode");
    }

    // A correction of a request keeps the deadline that request was sent under.
    const isRequest = data.kind === "PRE_AUTH_SENT" || data.kind === "ENHANCEMENT_REQUESTED";
    const deadlineMinutes = isRequest
      ? (target?.kind === data.kind ? target.deadlineMinutes : null) ?? claim.payer.preauthMinutes
      : null;

    const event = {
      ...data,
      at,
      amountPaise: needsAmount(data.kind) ? amountPaise : null,
      reasonCode: reasonKind ? reasonCode : null,
      deadlineMinutes,
      correctsId: correctsId ?? null,
    };
    // Throws if this move is not allowed, before anything is written.
    const state = deriveState([...claim.events, { ...event, id: "new", recordedAt: now }]);
    const created = await tx.claimEvent.create({
      data: { ...event, claimId, recordedById: userId, recordedAt: now },
    });
    await tx.claim.update({ where: { id: claimId }, data: state });
    await audit(
      { actorUserId: userId, action: "ADD_EVENT", entity: "Claim", entityId: claimId, meta: { kind: data.kind } },
      tx,
    );
    return { event: created, status: state.status };
  });
}
