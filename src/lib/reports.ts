// Report maths. Pure: claims and the clock are passed in.
import type { ClaimEventKind, ClaimStatus } from "@prisma/client";
import { effectiveEvents } from "@/lib/claim-state";
import { settle } from "@/lib/settlement";
import { clockState, percentile, requestClocks } from "@/lib/sla";

export interface ReportClaim {
  id: string;
  claimNo: string;
  status: ClaimStatus;
  payerId: string;
  payer: { name: string; preauthMinutes: number; finalauthMinutes: number };
  events: {
    id: string;
    kind: ClaimEventKind;
    at: Date;
    recordedAt: Date;
    correctsId?: string | null;
    amountPaise?: bigint | null;
    reasonCode?: string | null;
    deadlineMinutes?: number | null;
  }[];
  payments: { eventId: string | null; amountPaise: bigint; deductionsPaise: bigint; tdsPaise: bigint }[];
}

export interface Period {
  from?: Date;
  /** Exclusive. */
  to?: Date;
}

const inPeriod = (date: Date, { from, to }: Period) => (!from || date >= from) && (!to || date < to);
const MINUTE = 60_000;

function byPayer(claims: readonly ReportClaim[]) {
  const groups = new Map<string, { payerName: string; claims: ReportClaim[] }>();
  for (const claim of claims) {
    const group = groups.get(claim.payerId) ?? { payerName: claim.payer.name, claims: [] };
    group.claims.push(claim);
    groups.set(claim.payerId, group);
  }
  return [...groups.entries()].sort(([, a], [, b]) => a.payerName.localeCompare(b.payerName));
}

export interface StageTimes {
  answered: number;
  /** Requests with no reply that are already past their deadline. */
  overdue: number;
  medianMinutes: number | null;
  p90Minutes: number | null;
  withinPercent: number | null;
}

export function payerPerformance(
  claims: readonly ReportClaim[],
  queryStopsClock: boolean,
  now: Date,
  period: Period = {},
) {
  return byPayer(claims).map(([payerId, group]) => {
    const clocks = group.claims.flatMap((claim) =>
      requestClocks(effectiveEvents(claim.events), { ...claim.payer, queryStopsClock }).filter((clock) =>
        inPeriod(clock.sentAt, period),
      ),
    );
    const times = (stages: string[]): StageTimes => {
      const states = clocks
        .filter((clock) => stages.includes(clock.stage))
        .map((clock) => ({ clock, ...clockState(clock, now, 100) }));
      const answered = states.filter((state) => state.clock.answeredAt);
      // An insurer that never replies must not look punctual, so overdue open requests count as missed.
      const overdue = states.filter((state) => !state.clock.answeredAt && state.breached).length;
      const minutes = answered.map((state) => state.elapsedMs / MINUTE);
      const judged = answered.length + overdue;
      const round = (value: number | null) => (value === null ? null : Math.round(value));
      return {
        answered: answered.length,
        overdue,
        medianMinutes: round(percentile(minutes, 50)),
        p90Minutes: round(percentile(minutes, 90)),
        withinPercent: judged ? Math.round((answered.filter((s) => !s.breached).length * 100) / judged) : null,
      };
    };
    return {
      payerId,
      payerName: group.payerName,
      preAuth: times(["PRE_AUTH", "ENHANCEMENT"]),
      finalAuth: times(["FINAL_AUTH"]),
    };
  });
}

const decisions: ClaimEventKind[] = ["PRE_AUTH_APPROVED", "PRE_AUTH_REJECTED", "FINAL_AUTH_APPROVED", "FINAL_AUTH_REJECTED"];

export function rejectionReport(claims: readonly ReportClaim[], period: Period = {}) {
  return byPayer(claims).map(([payerId, group]) => {
    const replies = group.claims
      .flatMap((claim) => effectiveEvents(claim.events))
      .filter((event) => decisions.includes(event.kind) && inPeriod(event.at, period));
    const rejected = replies.filter((event) => event.kind.endsWith("_REJECTED"));
    const counts = new Map<string, number>();
    for (const event of rejected) {
      const code = event.reasonCode ?? "";
      counts.set(code, (counts.get(code) ?? 0) + 1);
    }
    return {
      payerId,
      payerName: group.payerName,
      decisions: replies.length,
      rejected: rejected.length,
      ratePercent: replies.length ? Math.round((rejected.length * 100) / replies.length) : null,
      reasons: [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([code, count]) => ({ code, count })),
    };
  });
}

export const ageBands = ["0-30", "31-60", "61-90", "90+"] as const;
export type AgeBand = (typeof ageBands)[number];

export const ageBand = (days: number): AgeBand =>
  days <= 30 ? "0-30" : days <= 60 ? "31-60" : days <= 90 ? "61-90" : "90+";

/** Money still due from insurers, by how long ago the final authorisation was given. */
export function ageingReport(claims: readonly ReportClaim[], now: Date) {
  let shortfallPaise = 0n;
  const rows = claims.flatMap((claim) => {
    const events = effectiveEvents(claim.events);
    const live = new Set(events.map((event) => event.id));
    const amounts = settle(events, claim.payments.filter((p) => !p.eventId || live.has(p.eventId)));
    if (!amounts) return [];
    shortfallPaise += amounts.shortfallPaise;
    // Closing a claim writes off whatever was still due.
    if (claim.status === "CLOSED" || amounts.outstandingPaise === 0n) return [];
    const approvedAt = events.findLast((event) => event.kind === "FINAL_AUTH_APPROVED")!.at;
    const days = Math.max(0, Math.floor((now.getTime() - approvedAt.getTime()) / (24 * 60 * MINUTE)));
    return [
      {
        claimId: claim.id,
        claimNo: claim.claimNo,
        payerId: claim.payerId,
        payerName: claim.payer.name,
        days,
        band: ageBand(days),
        outstandingPaise: amounts.outstandingPaise,
      },
    ];
  });

  const total = (list: typeof rows) => list.reduce((sum, row) => sum + row.outstandingPaise, 0n);
  const bands = (list: typeof rows) =>
    Object.fromEntries(ageBands.map((band) => [band, total(list.filter((row) => row.band === band))])) as Record<AgeBand, bigint>;
  const payers = [...new Set(rows.map((row) => row.payerId))].map((payerId) => {
    const own = rows.filter((row) => row.payerId === payerId);
    return { payerId, payerName: own[0]!.payerName, outstandingPaise: total(own), bands: bands(own) };
  });
  return {
    outstandingPaise: total(rows),
    shortfallPaise,
    bands: bands(rows),
    payers: payers.sort((a, b) => Number(b.outstandingPaise - a.outstandingPaise)),
    claims: rows.sort((a, b) => b.days - a.days),
  };
}
