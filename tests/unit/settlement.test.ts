import { describe, expect, it } from "vitest";
import { settle } from "@/lib/settlement";

const event = (kind: "FINAL_BILL_SENT" | "FINAL_AUTH_APPROVED", amountPaise: bigint) => ({ kind, amountPaise });
const bill = [event("FINAL_BILL_SENT", 100_000n), event("FINAL_AUTH_APPROVED", 90_000n)];

describe("settlement", () => {
  it("is nothing before the final authorisation", () => {
    expect(settle([event("FINAL_BILL_SENT", 100_000n)], [])).toBeNull();
  });

  it("waits for the whole approved amount before any payment", () => {
    expect(settle(bill, [])).toEqual({
      billedPaise: 100_000n,
      approvedPaise: 90_000n,
      receivedPaise: 0n,
      deductionsPaise: 0n,
      tdsPaise: 0n,
      outstandingPaise: 90_000n,
      shortfallPaise: 10_000n,
    });
  });

  it("adds deductions to what the patient owes", () => {
    const result = settle(bill, [{ amountPaise: 85_000n, deductionsPaise: 5_000n, tdsPaise: 0n }]);
    expect(result).toMatchObject({ outstandingPaise: 0n, shortfallPaise: 15_000n });
  });

  it("counts TDS as settled by the insurer and never charges it to the patient", () => {
    const result = settle(bill, [{ amountPaise: 81_000n, deductionsPaise: 0n, tdsPaise: 9_000n }]);
    expect(result).toMatchObject({ tdsPaise: 9_000n, outstandingPaise: 0n, shortfallPaise: 10_000n });
  });

  it("adds up part payments", () => {
    const part = { amountPaise: 30_000n, deductionsPaise: 1_000n, tdsPaise: 0n };
    expect(settle(bill, [part, part])).toMatchObject({ receivedPaise: 60_000n, outstandingPaise: 28_000n });
  });

  it("uses the latest bill and approval, and never goes below zero", () => {
    const resent = [...bill, event("FINAL_BILL_SENT", 50_000n), event("FINAL_AUTH_APPROVED", 60_000n)];
    expect(settle(resent, [])).toMatchObject({ billedPaise: 50_000n, shortfallPaise: 0n, outstandingPaise: 60_000n });
  });
});
