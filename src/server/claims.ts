import type { ClaimEventKind, ClaimStatus, Prisma } from "@prisma/client";
import { deriveState, effectiveEvents, minuteOf } from "@/lib/claim-state";
import { prisma } from "@/lib/prisma";
import { settle } from "@/lib/settlement";
import { yearInIndia } from "@/lib/time";
import {
  claimCreateSchema,
  dischargeSchema,
  eventCreateSchema,
  needsAmount,
  paymentCreateSchema,
  reasonKindFor,
} from "@/lib/validation";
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
      payments: true,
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

/** The time an entry happened, to the minute. Left out, it is now. */
function entryTime(typed: Date | null | undefined, now: Date, field = "at"): Date {
  if (typed && typed.getTime() > now.getTime() + CLOCK_SLACK_MS) {
    throw new AppError("EVENT_IN_FUTURE", "The time is in the future", field);
  }
  return new Date(minuteOf(typed ?? now) * 60_000);
}

/** Payments whose history entry has not been corrected. */
export function standingPayments<T extends { eventId: string | null }>(
  events: Parameters<typeof effectiveEvents>[0],
  payments: readonly T[],
): T[] {
  const live = new Set(effectiveEvents(events).map((event) => event.id));
  return payments.filter((payment) => !payment.eventId || live.has(payment.eventId));
}

/** Two people adding to one claim wait their turn, so the order and money checks hold. */
async function lockClaim(tx: Prisma.TransactionClient, claimId: string) {
  await tx.$queryRaw`SELECT id FROM "Claim" WHERE id = ${claimId} FOR UPDATE`;
  const claim = await tx.claim.findUnique({
    where: { id: claimId },
    include: { payer: true, events: true, payments: true },
  });
  if (!claim) throw new AppError("NOT_FOUND", "Claim not found");
  return claim;
}

interface Entry {
  kind: ClaimEventKind;
  at?: Date | null;
  amountPaise?: bigint | null;
  reasonCode?: string | null;
  note?: string | null;
  correctsId?: string | null;
}

/** Checks an entry against the history, writes it and moves the claim to its new status. */
async function appendEntry(
  tx: Prisma.TransactionClient,
  userId: string,
  claim: Awaited<ReturnType<typeof lockClaim>>,
  { at: typedAt, amountPaise, reasonCode, correctsId, ...data }: Entry,
) {
  const now = new Date();
  const at = entryTime(typedAt, now);

  const current = effectiveEvents(claim.events);
  const target = correctsId ? current.at(-1) : undefined;
  // A payment is corrected only by a payment, and nothing else can replace one.
  const sameSort = (data.kind === "PAYMENT_RECEIVED") === (target?.kind === "PAYMENT_RECEIVED");
  if (correctsId && (target?.id !== correctsId || !sameSort)) {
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
  const payerMinutes =
    data.kind === "PRE_AUTH_SENT" || data.kind === "ENHANCEMENT_REQUESTED"
      ? claim.payer.preauthMinutes
      : data.kind === "FINAL_BILL_SENT"
        ? claim.payer.finalauthMinutes
        : null;
  const deadlineMinutes =
    payerMinutes === null ? null : ((target?.kind === data.kind ? target.deadlineMinutes : null) ?? payerMinutes);

  const event = {
    ...data,
    at,
    amountPaise: needsAmount(data.kind) || data.kind === "PAYMENT_RECEIVED" ? amountPaise : null,
    reasonCode: reasonKind ? reasonCode : null,
    deadlineMinutes,
    correctsId: correctsId ?? null,
  };
  // Throws if this move is not allowed, before anything is written.
  const state = deriveState([...claim.events, { ...event, id: "new", recordedAt: now }]);
  const created = await tx.claimEvent.create({
    data: { ...event, claimId: claim.id, recordedById: userId, recordedAt: now },
  });
  await tx.claim.update({ where: { id: claim.id }, data: state });
  await audit(
    { actorUserId: userId, action: "ADD_EVENT", entity: "Claim", entityId: claim.id, meta: { kind: data.kind } },
    tx,
  );
  return { event: created, status: state.status, previous: current.filter((e) => e !== target) };
}

export async function addEvent(userId: string, claimId: string, input: unknown) {
  const entry = eventCreateSchema.parse(input);
  return prisma.$transaction(async (tx) => {
    const { event, status } = await appendEntry(tx, userId, await lockClaim(tx, claimId), entry);
    return { event, status };
  });
}

export async function addPayment(userId: string, claimId: string, input: unknown) {
  const { at, amountPaise, deductionsPaise, deductionReason, tdsPaise, reference, note, correctsId } =
    paymentCreateSchema.parse(input);
  return prisma.$transaction(async (tx) => {
    const claim = await lockClaim(tx, claimId);
    const reason = deductionsPaise > 0n ? deductionReason : null;
    if (reason && !(await tx.reasonCode.findFirst({ where: { kind: "DEDUCTION", code: reason } }))) {
      throw new AppError("INVALID_INPUT", "deductionReason: no such code", "deductionReason");
    }

    const entry = { kind: "PAYMENT_RECEIVED" as const, at, amountPaise, note, correctsId };
    const { event, status, previous } = await appendEntry(tx, userId, claim, entry);
    const kept = new Set(previous.map((e) => e.id));
    const earlier = claim.payments.filter((payment) => !payment.eventId || kept.has(payment.eventId));
    const settled = settle(previous, [...earlier, { amountPaise, deductionsPaise, tdsPaise }]);
    // Refusing here rolls back the entry written above.
    if (!settled || settled.receivedPaise + settled.deductionsPaise + settled.tdsPaise > settled.approvedPaise) {
      throw new AppError("OVERPAYMENT", "This is more than the approved amount still unpaid", "amountPaise");
    }

    const payment = await tx.payment.create({
      data: {
        claimId,
        eventId: event.id,
        receivedAt: event.at,
        amountPaise,
        deductionsPaise,
        deductionReason: reason,
        tdsPaise,
        reference,
      },
    });
    return { payment, status };
  });
}

export async function setDischarge(userId: string, claimId: string, input: unknown) {
  const { dischargedAt: typed } = dischargeSchema.parse(input);
  return prisma.$transaction(async (tx) => {
    const claim = await lockClaim(tx, claimId);
    if (!effectiveEvents(claim.events).some((event) => event.kind === "FINAL_BILL_SENT")) {
      throw new AppError("INVALID_MOVE", "Send the final bill first");
    }
    const dischargedAt = entryTime(typed, new Date(), "dischargedAt");
    if (claim.admittedAt && dischargedAt < claim.admittedAt) {
      throw new AppError("EVENT_TOO_EARLY", "The discharge is before the admission", "dischargedAt");
    }
    await tx.claim.update({ where: { id: claimId }, data: { dischargedAt } });
    await audit({ actorUserId: userId, action: "DISCHARGE", entity: "Claim", entityId: claimId }, tx);
    return { dischargedAt };
  });
}
