import { randomBytes } from "node:crypto";
import { PrismaClient, type ClaimEventKind, type ReasonKind, type Role } from "@prisma/client";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { buildDemoClaims, demoPayers } from "../src/lib/demo-data";
import { hospitalSettingsSchema } from "../src/lib/settings";

const prisma = new PrismaClient();

const env = z
  .object({ SEED_PASSWORD: z.union([z.literal(""), z.string().min(10)]).default("") })
  .parse(process.env);

const users: { name: string; phone: string; role: Role }[] = [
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

function requestMinutes(payer: (typeof demoPayers)[number], kind: ClaimEventKind) {
  if (kind === "PRE_AUTH_SENT" || kind === "ENHANCEMENT_REQUESTED") return payer.preauthMinutes;
  if (kind === "FINAL_BILL_SENT") return payer.finalauthMinutes;
  return null;
}

async function main() {
  // Claim events cannot be deleted, so the seed never overwrites. It only fills an empty database.
  if ((await prisma.hospital.count()) > 0) {
    console.log("Database already has data. Seed skipped.");
    return;
  }

  const password = env.SEED_PASSWORD || randomBytes(9).toString("base64url");
  const passwordHash = await bcrypt.hash(password, 12);
  const settings = hospitalSettingsSchema.parse({});
  const claims = buildDemoClaims(new Date());

  await prisma.$transaction(
    async (tx) => {
      await tx.hospital.create({ data: { name: "Demo Hospital", settings } });

      const userIds = {} as Record<Role, string>;
      for (const user of users) {
        const created = await tx.user.create({ data: { ...user, passwordHash } });
        userIds[created.role] = created.id;
      }

      const payerIds: string[] = [];
      for (const payer of demoPayers) {
        payerIds.push((await tx.payer.create({ data: payer })).id);
      }

      await tx.reasonCode.createMany({
        data: Object.entries(reasonCodes).flatMap(([kind, codes]) =>
          Object.entries(codes).map(([code, label]) => ({ kind: kind as ReasonKind, code, label })),
        ),
      });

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
    },
    { timeout: 120_000, maxWait: 10_000 },
  );

  console.log(`Seeded ${demoPayers.length} payers, ${claims.length} claims and ${users.length} users.`);
  console.log(`Demo logins: phones ${users.map((u) => `${u.phone} (${u.role})`).join(", ")}`);
  console.log(
    env.SEED_PASSWORD
      ? "Password for all four: the SEED_PASSWORD value in .env"
      : `Password for all four (shown once): ${password}`,
  );
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
