import { describe, expect, it } from "vitest";
import { buildDemoClaims, demoPayers, type DemoClaim } from "@/lib/demo-data";

const now = new Date("2026-12-14T10:00:00Z");
const claims = buildDemoClaims(now);

const lastEvent = (claim: DemoClaim) => claim.events.at(-1)!;

/** Fraction of the payer's window used by a request that is still waiting. */
function openFraction(claim: DemoClaim) {
  const payer = demoPayers[claim.payerIndex]!;
  const minutes = claim.status === "FINAL_AUTH_PENDING" ? payer.finalauthMinutes : payer.preauthMinutes;
  return (now.getTime() - lastEvent(claim).at.getTime()) / 60_000 / minutes;
}

describe("demo data", () => {
  it("has 5 payers with different deadlines, all obviously invented", () => {
    expect(demoPayers).toHaveLength(5);
    expect(new Set(demoPayers.map((p) => `${p.preauthMinutes}/${p.finalauthMinutes}`)).size).toBeGreaterThan(2);
    for (const payer of demoPayers) expect(payer.name).toMatch(/^(Demo|Sample|Example)\b/);
  });

  it("builds 60 claims with unique claim numbers", () => {
    expect(claims).toHaveLength(60);
    expect(new Set(claims.map((c) => c.claimNo)).size).toBe(60);
  });

  it("is deterministic for the same clock", () => {
    expect(buildDemoClaims(now)).toEqual(claims);
  });

  it("keeps events in order, never in the future, recorded after they happened", () => {
    for (const claim of claims) {
      let previous = 0;
      for (const event of claim.events) {
        expect(event.at.getTime()).toBeGreaterThanOrEqual(previous);
        expect(event.recordedAt.getTime()).toBeGreaterThanOrEqual(event.at.getTime());
        expect(event.recordedAt.getTime()).toBeLessThanOrEqual(now.getTime());
        previous = event.at.getTime();
      }
    }
  });

  it("gives each claim a status that matches its last event", () => {
    const expected = {
      PRE_AUTH_SENT: "PRE_AUTH_PENDING",
      QUERY_RAISED: "QUERY_PENDING",
      PRE_AUTH_APPROVED: "PRE_AUTH_APPROVED",
      PRE_AUTH_REJECTED: "PRE_AUTH_REJECTED",
      ENHANCEMENT_REQUESTED: "ENHANCEMENT_PENDING",
      FINAL_BILL_SENT: "FINAL_AUTH_PENDING",
      FINAL_AUTH_APPROVED: "FINAL_AUTH_APPROVED",
      FINAL_AUTH_REJECTED: "FINAL_AUTH_REJECTED",
      PAYMENT_RECEIVED: "PAYMENT_RECEIVED",
      CLOSED: "CLOSED",
    } as Record<string, string>;
    for (const claim of claims) expect(claim.status).toBe(expected[lastEvent(claim).kind]);
  });

  it("splits every payment into amount plus deductions equal to the approved sum", () => {
    const paid = claims.filter((c) => c.payment);
    expect(paid.length).toBeGreaterThan(0);
    for (const claim of paid) {
      const { amountPaise, deductionsPaise, deductionReason } = claim.payment!;
      expect(amountPaise + deductionsPaise).toBe(claim.approvedPaise);
      expect(deductionsPaise > 0n).toBe(deductionReason !== undefined);
    }
    expect(paid.some((c) => c.payment!.deductionsPaise > 0n)).toBe(true);
  });

  it("includes queried, rejected, late and on-time claims", () => {
    const kinds = claims.flatMap((c) => c.events.map((e) => e.kind));
    for (const kind of ["QUERY_RAISED", "QUERY_ANSWERED", "PRE_AUTH_REJECTED", "FINAL_AUTH_REJECTED"]) {
      expect(kinds).toContain(kind);
    }
    const decisions = claims.flatMap((claim) => {
      const bill = claim.events.find((e) => e.kind === "FINAL_BILL_SENT");
      const auth = claim.events.find((e) => e.kind === "FINAL_AUTH_APPROVED");
      if (!bill || !auth) return [];
      const limit = demoPayers[claim.payerIndex]!.finalauthMinutes * 60_000;
      return [auth.at.getTime() - bill.at.getTime() > limit];
    });
    expect(decisions).toContain(true);
    expect(decisions).toContain(false);
  });

  it("leaves open requests that are fresh, near the deadline and breached", () => {
    const open = claims
      .filter((c) => ["PRE_AUTH_PENDING", "FINAL_AUTH_PENDING", "ENHANCEMENT_PENDING"].includes(c.status))
      .map(openFraction);
    expect(open.some((f) => f < 0.75)).toBe(true);
    expect(open.some((f) => f >= 0.75 && f < 1)).toBe(true);
    expect(open.some((f) => f >= 1)).toBe(true);
  });
});
