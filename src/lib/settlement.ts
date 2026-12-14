// What the insurer still owes and what to collect from the patient. Integer paise throughout.
import type { ClaimEventKind } from "@prisma/client";

interface AmountEvent {
  kind: ClaimEventKind;
  amountPaise?: bigint | null;
}

interface PaymentAmounts {
  amountPaise: bigint;
  deductionsPaise: bigint;
  tdsPaise: bigint;
}

const positive = (value: bigint) => (value > 0n ? value : 0n);

/** Takes events in order with corrected ones removed, and only the payments that still stand. */
export function settle(events: readonly AmountEvent[], payments: readonly PaymentAmounts[]) {
  const latest = (kind: ClaimEventKind) => events.findLast((event) => event.kind === kind)?.amountPaise;
  const approvedPaise = latest("FINAL_AUTH_APPROVED");
  if (approvedPaise == null) return null;
  const billedPaise = latest("FINAL_BILL_SENT") ?? approvedPaise;

  const receivedPaise = payments.reduce((sum, payment) => sum + payment.amountPaise, 0n);
  const deductionsPaise = payments.reduce((sum, payment) => sum + payment.deductionsPaise, 0n);
  const tdsPaise = payments.reduce((sum, payment) => sum + payment.tdsPaise, 0n);
  return {
    billedPaise,
    approvedPaise,
    receivedPaise,
    deductionsPaise,
    tdsPaise,
    outstandingPaise: positive(approvedPaise - receivedPaise - deductionsPaise - tdsPaise),
    // The part of the bill the insurer did not approve, plus what it took off when paying.
    shortfallPaise: positive(billedPaise - approvedPaise) + deductionsPaise,
  };
}
