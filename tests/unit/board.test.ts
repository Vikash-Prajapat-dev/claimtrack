import type { ClaimEventKind } from "@prisma/client";
import { describe, expect, it } from "vitest";
import { buildBoard, type BoardClaim } from "@/lib/board";

const now = new Date("2026-12-14T10:00:00Z");
const claim = (claimNo: string, ...history: [ClaimEventKind, number][]): BoardClaim => ({
  id: claimNo,
  claimNo,
  patient: { name: "P" },
  payerId: "p1",
  payer: { name: "Payer", preauthMinutes: 60, finalauthMinutes: 180 },
  events: history.map(([kind, minutesAgo], i) => {
    const at = new Date(now.getTime() - minutesAgo * 60_000);
    return { id: `${claimNo}-${i}`, kind, at, recordedAt: at, reasonCode: kind === "QUERY_RAISED" ? "MISSING_ID" : null };
  }),
});
const rules = { queryStopsClock: true, amberAtPercent: 75 };

describe("deadline board", () => {
  it("puts the most overdue first and stopped clocks last", () => {
    const rows = buildBoard(
      [
        claim("fresh", ["PRE_AUTH_SENT", 5]),
        claim("query", ["PRE_AUTH_SENT", 300], ["QUERY_RAISED", 290]),
        claim("late", ["PRE_AUTH_SENT", 90]),
        claim("soon", ["PRE_AUTH_SENT", 50]),
        claim("later", ["PRE_AUTH_SENT", 200]),
      ],
      rules,
      now,
    );
    expect(rows.map((row) => row.claimNo)).toEqual(["later", "late", "soon", "fresh", "query"]);
    expect(rows.map((row) => row.level)).toEqual(["red", "red", "amber", "green", "green"]);
    expect(rows.at(-1)).toMatchObject({ paused: true, deadline: null, queryCode: "MISSING_ID" });
  });

  it("shows only requests still waiting for a reply", () => {
    const rows = buildBoard(
      [claim("done", ["PRE_AUTH_SENT", 90], ["PRE_AUTH_APPROVED", 60]), claim("draft")],
      rules,
      now,
    );
    expect(rows).toEqual([]);
  });

  it("times the open final bill, not the earlier request", () => {
    const [row] = buildBoard(
      [claim("bill", ["PRE_AUTH_SENT", 900], ["PRE_AUTH_APPROVED", 880], ["FINAL_BILL_SENT", 30])],
      rules,
      now,
    );
    expect(row).toMatchObject({ stage: "FINAL_AUTH", minutes: 180, remainingMs: 150 * 60_000 });
  });
});
