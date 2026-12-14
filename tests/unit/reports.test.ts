import type { ClaimEventKind, ClaimStatus } from "@prisma/client";
import { describe, expect, it } from "vitest";
import { toCsv } from "@/lib/csv";
import { paiseToDecimal } from "@/lib/money";
import { ageBand, ageingReport, payerPerformance, rejectionReport, type ReportClaim } from "@/lib/reports";
import { retentionDays } from "@/lib/retention";

const now = new Date("2026-12-14T10:00:00Z");
type Step = [ClaimEventKind, number, bigint?, string?];
const claim = (claimNo: string, status: ClaimStatus, steps: Step[]): ReportClaim => ({
  id: claimNo,
  claimNo,
  status,
  payerId: "p1",
  payer: { name: "Payer", preauthMinutes: 60, finalauthMinutes: 180 },
  payments: [],
  events: steps.map(([kind, minutesAgo, amountPaise, reasonCode], i) => {
    const at = new Date(now.getTime() - minutesAgo * 60_000);
    return { id: `${claimNo}-${i}`, kind, at, recordedAt: at, amountPaise, reasonCode };
  }),
});
const answeredIn = (claimNo: string, minutes: number) =>
  claim(claimNo, "PRE_AUTH_APPROVED", [["PRE_AUTH_SENT", 1000], ["PRE_AUTH_APPROVED", 1000 - minutes]]);

describe("payer performance", () => {
  it("gives median, 90th percentile and share within the deadline", () => {
    const [row] = payerPerformance([answeredIn("a", 20), answeredIn("b", 40), answeredIn("c", 100)], true, now);
    expect(row!.preAuth).toEqual({ answered: 3, overdue: 0, medianMinutes: 40, p90Minutes: 88, withinPercent: 67 });
    expect(row!.finalAuth.withinPercent).toBeNull();
  });

  it("counts an unanswered overdue request as missed", () => {
    const silent = claim("s", "PRE_AUTH_PENDING", [["PRE_AUTH_SENT", 500]]);
    const [row] = payerPerformance([answeredIn("a", 20), silent], true, now);
    expect(row!.preAuth).toMatchObject({ answered: 1, overdue: 1, withinPercent: 50 });
  });

  it("limits to requests sent in the period", () => {
    const [row] = payerPerformance([answeredIn("a", 20)], true, now, { from: now });
    expect(row!.preAuth.answered).toBe(0);
  });
});

it("works out the rejection rate and top reasons", () => {
  const rejected = (claimNo: string, code: string) =>
    claim(claimNo, "PRE_AUTH_REJECTED", [["PRE_AUTH_SENT", 90], ["PRE_AUTH_REJECTED", 60, undefined, code]]);
  const [row] = rejectionReport([answeredIn("a", 20), rejected("b", "X"), rejected("c", "Y"), rejected("d", "Y")]);
  expect(row).toMatchObject({ decisions: 4, rejected: 3, ratePercent: 75 });
  expect(row!.reasons).toEqual([
    { code: "Y", count: 2 },
    { code: "X", count: 1 },
  ]);
});

describe("ageing", () => {
  const day = 24 * 60;
  const owed = (claimNo: string, days: number, status: ClaimStatus = "FINAL_AUTH_APPROVED") =>
    claim(claimNo, status, [
      ["FINAL_BILL_SENT", days * day + 60, 1000n],
      ["FINAL_AUTH_APPROVED", days * day, 900n],
    ]);

  it.each([
    [0, "0-30"],
    [30, "0-30"],
    [31, "31-60"],
    [90, "61-90"],
    [91, "90+"],
  ])("puts %i days in %s", (days, band) => {
    expect(ageBand(days)).toBe(band);
  });

  it("totals what is still due and leaves closed claims out of it", () => {
    const report = ageingReport([owed("a", 5), owed("b", 100), owed("c", 100, "CLOSED")], now);
    expect(report.outstandingPaise).toBe(1800n);
    expect(report.shortfallPaise).toBe(300n);
    expect(report.bands).toEqual({ "0-30": 900n, "31-60": 0n, "61-90": 0n, "90+": 900n });
    expect(report.claims.map((row) => row.claimNo)).toEqual(["b", "a"]);
  });
});

describe("CSV", () => {
  it("quotes commas and quotes, and disarms formulas", () => {
    expect(toCsv([["a,b", 'say "hi"', "=HYPERLINK(1)", "-2", null]])).toBe(
      '\uFEFF"a,b","say ""hi""",\'=HYPERLINK(1),\'-2,\r\n',
    );
  });

  it("writes rupees without grouping", () => {
    expect(paiseToDecimal(12_345_605n)).toBe("123456.05");
  });
});

it.each([
  [undefined, 730],
  ["", 730],
  ["365", 365],
  ["0", null],
  ["-1", null],
  ["two years", null],
  ["29", null],
])("reads RETENTION_DAYS=%s as %s", (value, days) => {
  expect(retentionDays(value)).toBe(days);
});
