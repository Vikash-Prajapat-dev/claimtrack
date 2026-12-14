import type { ClaimEventKind } from "@prisma/client";
import { describe, expect, it } from "vitest";
import { clockState, percentile, requestClocks } from "@/lib/sla";

const rules = { preauthMinutes: 60, finalauthMinutes: 180, queryStopsClock: true };
const at = (minute: number) => new Date(Date.UTC(2026, 0, 1) + minute * 60_000);
const events = (...list: [ClaimEventKind, number, number?][]) =>
  list.map(([kind, minute, deadlineMinutes]) => ({ kind, at: at(minute), deadlineMinutes }));
const only = (...list: [ClaimEventKind, number, number?][]) => requestClocks(events(...list), rules)[0]!;

describe("deadline", () => {
  it("is the request time plus the payer's pre-auth minutes", () => {
    const state = clockState(only(["PRE_AUTH_SENT", 0]), at(10), 75);
    expect(state.deadline).toEqual(at(60));
    expect(state.remainingMs).toBe(50 * 60_000);
    expect(state).toMatchObject({ level: "green", breached: false, paused: false });
  });

  it("turns amber at 75% and red only after the deadline", () => {
    const clock = only(["PRE_AUTH_SENT", 0]);
    expect(clockState(clock, at(44), 75).level).toBe("green");
    expect(clockState(clock, at(45), 75).level).toBe("amber");
    expect(clockState(clock, at(60), 75)).toMatchObject({ level: "amber", breached: false });
    expect(clockState(clock, at(61), 75)).toMatchObject({ level: "red", breached: true, remainingMs: -60_000 });
  });

  it("uses the final-auth minutes for a final bill", () => {
    const clocks = requestClocks(
      events(["PRE_AUTH_SENT", 0], ["PRE_AUTH_APPROVED", 30], ["FINAL_BILL_SENT", 100]),
      rules,
    );
    expect(clocks.map((c) => [c.stage, c.minutes])).toEqual([
      ["PRE_AUTH", 60],
      ["FINAL_AUTH", 180],
    ]);
  });

  it("uses the pre-auth minutes for an enhancement", () => {
    const clocks = requestClocks(
      events(["PRE_AUTH_SENT", 0], ["PRE_AUTH_APPROVED", 30], ["ENHANCEMENT_REQUESTED", 100]),
      rules,
    );
    expect(clocks[1]).toMatchObject({ stage: "ENHANCEMENT", minutes: 60, answeredAt: null });
  });

  it("keeps the minutes that applied when the request was sent", () => {
    expect(only(["PRE_AUTH_SENT", 0, 120]).minutes).toBe(120);
  });

  it("stops at the reply, however late it is looked at", () => {
    const clock = only(["PRE_AUTH_SENT", 0], ["PRE_AUTH_APPROVED", 50]);
    expect(clockState(clock, at(5000), 75)).toMatchObject({ breached: false, elapsedMs: 50 * 60_000 });
  });
});

describe("queries", () => {
  it("pause the clock", () => {
    const clock = only(["PRE_AUTH_SENT", 0], ["QUERY_RAISED", 20]);
    const state = clockState(clock, at(500), 75);
    expect(state).toMatchObject({ paused: true, deadline: null, breached: false, remainingMs: 40 * 60_000 });
  });

  it("resume with the time that was left", () => {
    const clock = only(["PRE_AUTH_SENT", 0], ["QUERY_RAISED", 20], ["QUERY_ANSWERED", 200]);
    expect(clockState(clock, at(210), 75)).toMatchObject({ deadline: at(240), remainingMs: 30 * 60_000 });
  });

  it("add up when there are several", () => {
    const clock = only(
      ["PRE_AUTH_SENT", 0],
      ["QUERY_RAISED", 10],
      ["QUERY_ANSWERED", 30],
      ["QUERY_RAISED", 40],
      ["QUERY_ANSWERED", 70],
    );
    expect(clockState(clock, at(70), 75).deadline).toEqual(at(110));
  });

  it("do not count against the insurer if it rejects while the query is open", () => {
    const clock = only(["PRE_AUTH_SENT", 0], ["QUERY_RAISED", 20], ["PRE_AUTH_REJECTED", 500]);
    expect(clockState(clock, at(600), 75)).toMatchObject({ breached: false, paused: false, elapsedMs: 20 * 60_000 });
  });

  it("leave the clock running when the hospital says so", () => {
    const [clock] = requestClocks(events(["PRE_AUTH_SENT", 0], ["QUERY_RAISED", 20]), {
      ...rules,
      queryStopsClock: false,
    });
    expect(clockState(clock!, at(61), 75)).toMatchObject({ paused: false, breached: true });
  });
});

describe("percentile", () => {
  it.each([
    [[], 50, null],
    [[7], 90, 7],
    [[30, 10, 20], 50, 20],
    [[10, 20, 30, 40], 50, 25],
    [[0, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100], 90, 90],
  ])("of %j at %i is %s", (values, p, expected) => {
    expect(percentile(values, p)).toBe(expected);
  });
});
