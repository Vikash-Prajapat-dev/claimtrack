import { effectiveEvents } from "@/lib/claim-state";
import { prisma } from "@/lib/prisma";
import { settle } from "@/lib/settlement";
import { standingPayments } from "@/server/claims";

/** Every claim with a final authorisation, oldest first, with what is still owed. */
export async function listSettlements() {
  const claims = await prisma.claim.findMany({
    where: { events: { some: { kind: "FINAL_AUTH_APPROVED" } } },
    select: {
      id: true,
      claimNo: true,
      status: true,
      patient: { select: { name: true } },
      payer: { select: { name: true } },
      events: true,
      payments: true,
    },
    orderBy: { createdAt: "asc" },
  });
  return claims.flatMap(({ events, payments, ...claim }) => {
    const amounts = settle(effectiveEvents(events), standingPayments(events, payments));
    if (!amounts) return [];
    // Closing a claim writes off whatever the insurer had not paid.
    return [{ ...claim, ...amounts, outstandingPaise: claim.status === "CLOSED" ? 0n : amounts.outstandingPaise }];
  });
}
