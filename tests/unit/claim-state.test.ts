import type { ClaimEventKind, ClaimStatus } from "@prisma/client";
import { describe, expect, it } from "vitest";
import { allowedEvents, deriveState, effectiveEvents, InvalidMoveError } from "@/lib/claim-state";
import { buildDemoClaims } from "@/lib/demo-data";

const history = (...kinds: ClaimEventKind[]) =>
  kinds.map((kind, i) => ({ id: `e${i}`, kind, at: new Date(i * 60_000), recordedAt: new Date(i * 60_000) }));
const status = (...kinds: ClaimEventKind[]) => deriveState(history(...kinds)).status;

const approved: ClaimEventKind[] = ["PRE_AUTH_SENT", "PRE_AUTH_APPROVED"];
const billed: ClaimEventKind[] = [...approved, "FINAL_BILL_SENT"];
const paid: ClaimEventKind[] = [...billed, "FINAL_AUTH_APPROVED", "PAYMENT_RECEIVED"];

describe("status moves", () => {
  it.each<[ClaimEventKind[], ClaimStatus]>([
    [[], "DRAFT"],
    [["PRE_AUTH_SENT"], "PRE_AUTH_PENDING"],
    [["PRE_AUTH_SENT", "QUERY_RAISED"], "QUERY_PENDING"],
    [["PRE_AUTH_SENT", "QUERY_RAISED", "QUERY_ANSWERED"], "PRE_AUTH_PENDING"],
    [approved, "PRE_AUTH_APPROVED"],
    [["PRE_AUTH_SENT", "PRE_AUTH_REJECTED"], "PRE_AUTH_REJECTED"],
    [["PRE_AUTH_SENT", "QUERY_RAISED", "PRE_AUTH_REJECTED"], "PRE_AUTH_REJECTED"],
    [["PRE_AUTH_SENT", "PRE_AUTH_REJECTED", "PRE_AUTH_SENT"], "PRE_AUTH_PENDING"],
    [[...approved, "ENHANCEMENT_REQUESTED"], "ENHANCEMENT_PENDING"],
    [[...approved, "ENHANCEMENT_REQUESTED", "PRE_AUTH_APPROVED"], "PRE_AUTH_APPROVED"],
    // A refused enhancement leaves the earlier approval standing.
    [[...approved, "ENHANCEMENT_REQUESTED", "PRE_AUTH_REJECTED"], "PRE_AUTH_APPROVED"],
    [[...approved, "ENHANCEMENT_REQUESTED", "QUERY_RAISED", "QUERY_ANSWERED"], "ENHANCEMENT_PENDING"],
    [billed, "FINAL_AUTH_PENDING"],
    [[...billed, "QUERY_RAISED", "QUERY_ANSWERED"], "FINAL_AUTH_PENDING"],
    [[...billed, "FINAL_AUTH_APPROVED"], "FINAL_AUTH_APPROVED"],
    [[...billed, "FINAL_AUTH_REJECTED"], "FINAL_AUTH_REJECTED"],
    [[...billed, "FINAL_AUTH_REJECTED", "FINAL_BILL_SENT"], "FINAL_AUTH_PENDING"],
    [paid, "PAYMENT_RECEIVED"],
    [[...paid, "PAYMENT_RECEIVED"], "PAYMENT_RECEIVED"],
    [[...paid, "CLOSED"], "CLOSED"],
    [["CLOSED"], "CLOSED"],
  ])("%j gives %s", (kinds, expected) => {
    expect(status(...kinds)).toBe(expected);
  });

  it.each<ClaimEventKind[]>([
    ["PRE_AUTH_APPROVED"],
    ["FINAL_BILL_SENT"],
    ["PRE_AUTH_SENT", "FINAL_AUTH_APPROVED"],
    ["PRE_AUTH_SENT", "PRE_AUTH_SENT"],
    ["PRE_AUTH_SENT", "QUERY_RAISED", "PRE_AUTH_APPROVED"],
    ["PRE_AUTH_SENT", "QUERY_ANSWERED"],
    ["PRE_AUTH_SENT", "CLOSED"],
    [...approved, "FINAL_AUTH_APPROVED"],
    [...approved, "PAYMENT_RECEIVED"],
    [...approved, "ENHANCEMENT_REQUESTED", "FINAL_BILL_SENT"],
    ["CLOSED", "PRE_AUTH_SENT"],
  ])("refuses %j", (...kinds) => {
    expect(() => status(...kinds)).toThrow(InvalidMoveError);
  });

  it("lists exactly the events that may come next", () => {
    expect(allowedEvents([])).toEqual(["PRE_AUTH_SENT", "CLOSED"]);
    expect(allowedEvents(history("PRE_AUTH_SENT"))).toEqual(["QUERY_RAISED", "PRE_AUTH_APPROVED", "PRE_AUTH_REJECTED"]);
    expect(allowedEvents(history("CLOSED"))).toEqual([]);
  });

  it("takes the approved amount from the latest approval", () => {
    const events = history(...approved, "ENHANCEMENT_REQUESTED", "PRE_AUTH_APPROVED");
    const amounts = [null, 100n, 300n, 250n];
    expect(deriveState(events.map((e, i) => ({ ...e, amountPaise: amounts[i] }))).approvedPaise).toBe(250n);
  });
});

describe("corrections", () => {
  const events = history("PRE_AUTH_SENT", "PRE_AUTH_APPROVED");
  const correction = { ...events[1]!, id: "fix", kind: "PRE_AUTH_REJECTED" as const, correctsId: "e1", recordedAt: new Date(9e6) };

  it("replace the event they name, which stays in the history", () => {
    const all = [...events, correction];
    expect(effectiveEvents(all).map((e) => e.id)).toEqual(["e0", "fix"]);
    expect(deriveState(all).status).toBe("PRE_AUTH_REJECTED");
    expect(all).toHaveLength(3);
  });
});

it("agrees with the status of every demo claim", () => {
  for (const claim of buildDemoClaims(new Date("2026-12-14T06:00:00Z"))) {
    const events = claim.events.map((event, i) => ({ ...event, id: `e${i}` }));
    expect([claim.claimNo, deriveState(events).status]).toEqual([claim.claimNo, claim.status]);
  }
});
