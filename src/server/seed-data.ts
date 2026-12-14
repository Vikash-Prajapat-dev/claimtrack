// Fills an empty database with the demo hospital. Used by the seed command and the demo reset.
import type { ClaimEventKind, Prisma, ReasonKind, Role } from "@prisma/client";
import { buildDemoClaims, demoPayers } from "../lib/demo-data";
import { hospitalSettingsSchema } from "../lib/settings";
import { hashPassword } from "./password";

export const DEMO_HOSPITAL = "Demo Hospital";

export const demoUsers: { name: string; phone: string; role: Role }[] = [
  { name: "Demo Admin", phone: "9000000001", role: "ADMIN" },
  { name: "Demo Desk", phone: "9000000002", role: "DESK" },
  { name: "Demo Billing", phone: "9000000003", role: "BILLING" },
  { name: "Demo Manager", phone: "9000000004", role: "MANAGER" },
];

const reasonCodes: Record<ReasonKind, Record<string, string>> = {
  QUERY: {
    MISSING_REPORTS: "Investigation reports missing",
    CLARIFY_DIAGNOSIS: "Diagnosis needs clarification",
    MISSING_ID: "ID proof or policy card missing",
    COST_BREAKUP: "Cost break-up requested",
  },
  REJECTION: {
    WAITING_PERIOD: "Waiting period not completed",
    POLICY_EXCLUSION: "Treatment excluded by policy",
    PRE_EXISTING: "Pre-existing condition",
    POLICY_LAPSED: "Policy not active",
    NOT_MEDICALLY_NECESSARY: "Admission not medically necessary",
  },
  DEDUCTION: {
    CO_PAY: "Co-payment",
    NON_PAYABLE_ITEMS: "Non-payable items",
    DISALLOWANCE: "Disallowance",
    ROOM_RENT_CAP: "Room rent above policy limit",
  },
};

export const reasonCodeRows = () =>
  Object.entries(reasonCodes).flatMap(([kind, codes]) =>
    Object.entries(codes).map(([code, label]) => ({ kind: kind as ReasonKind, code, label })),
  );

function requestMinutes(payer: (typeof demoPayers)[number], kind: ClaimEventKind) {
  if (kind === "PRE_AUTH_SENT" || kind === "ENHANCEMENT_REQUESTED") return payer.preauthMinutes;
  if (kind === "FINAL_BILL_SENT") return payer.finalauthMinutes;
  return null;
}

export async function seedDemo(tx: Prisma.TransactionClient, password: string) {
  const passwordHash = await hashPassword(password);
  const settings = hospitalSettingsSchema.parse({});
  const claims = buildDemoClaims(new Date());

  await tx.hospital.create({ data: { name: DEMO_HOSPITAL, settings } });

  const userIds = {} as Record<Role, string>;
  for (const user of demoUsers) {
    const created = await tx.user.create({ data: { ...user, passwordHash } });
    userIds[created.role] = created.id;
  }

  const payerIds: string[] = [];
  for (const payer of demoPayers) {
    payerIds.push((await tx.payer.create({ data: payer })).id);
  }

  await tx.reasonCode.createMany({ data: reasonCodeRows() });

  for (const claim of claims) {
    const { payerIndex, patient, events, payment, missingDocuments, ...fields } = claim;
    const received = settings.checklistTemplate.length - missingDocuments;
    const created = await tx.claim.create({
      include: { events: { where: { kind: "PAYMENT_RECEIVED" } } },
      data: {
        ...fields,
        payer: { connect: { id: payerIds[payerIndex]! } },
        createdBy: { connect: { id: userIds.DESK } },
        patient: { create: patient },
        events: {
          create: events.map(({ by, ...event }) => ({
            ...event,
            deadlineMinutes: requestMinutes(demoPayers[payerIndex]!, event.kind),
            recordedBy: { connect: { id: userIds[by] } },
          })),
        },
        checklist: {
          create: settings.checklistTemplate.map((name, i) => ({ name, received: i < received })),
        },
        payments: payment ? { create: payment } : undefined,
      },
    });
    if (created.events[0]) {
      await tx.payment.updateMany({ where: { claimId: created.id }, data: { eventId: created.events[0].id } });
    }
  }

  await tx.auditLog.create({
    data: { action: "SEED", entity: "Hospital", entityId: "demo", meta: { claims: claims.length } },
  });

  return { payers: demoPayers.length, claims: claims.length, users: demoUsers.length };
}
