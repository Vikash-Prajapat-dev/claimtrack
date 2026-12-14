import { effectiveEvents } from "@/lib/claim-state";
import { toCsv } from "@/lib/csv";
import { paiseToDecimal } from "@/lib/money";
import { prisma } from "@/lib/prisma";
import type { Period } from "@/lib/reports";
import { settle } from "@/lib/settlement";
import { formatTime } from "@/lib/time";
import { audit } from "@/server/audit";
import { standingPayments } from "@/server/claims";

const header = [
  "claim_no", "status", "payer", "tpa_reference", "created", "admitted", "discharged",
  "pre_auth_sent", "final_bill_sent", "estimated_rs", "approved_rs", "billed_rs",
  "received_rs", "deducted_rs", "tds_rs", "due_from_insurer_rs", "collect_from_patient_rs",
];

/** No patient name, phone, policy number or procedure: a spreadsheet leaves the app's protection. */
export async function claimsCsv(userId: string, { from, to }: Period): Promise<string> {
  const claims = await prisma.claim.findMany({
    where: { createdAt: { gte: from, lt: to } },
    include: { payer: { select: { name: true } }, events: true, payments: true },
    orderBy: { createdAt: "asc" },
  });
  const time = (date: Date | null | undefined) => (date ? formatTime(date, "en") : "");
  const money = (paise: bigint | null | undefined) => (paise === null || paise === undefined ? "" : paiseToDecimal(paise));

  const rows = claims.map((claim) => {
    const events = effectiveEvents(claim.events);
    const amounts = settle(events, standingPayments(claim.events, claim.payments));
    const last = (kind: string) => events.findLast((event) => event.kind === kind)?.at;
    const due = amounts && claim.status === "CLOSED" ? 0n : amounts?.outstandingPaise;
    return [
      claim.claimNo, claim.status, claim.payer.name, claim.tpaRef, time(claim.createdAt), time(claim.admittedAt),
      time(claim.dischargedAt), time(last("PRE_AUTH_SENT")), time(last("FINAL_BILL_SENT")),
      money(claim.estimatedPaise), money(claim.approvedPaise), money(amounts?.billedPaise),
      money(amounts?.receivedPaise), money(amounts?.deductionsPaise), money(amounts?.tdsPaise), money(due), money(amounts?.shortfallPaise),
    ];
  });
  await audit({ actorUserId: userId, action: "EXPORT", entity: "Claim", entityId: "csv", meta: { rows: rows.length } });
  return toCsv([header, ...rows]);
}
