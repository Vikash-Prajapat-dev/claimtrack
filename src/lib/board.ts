// The deadline board: every request still waiting for the insurer, most urgent first.
import type { ClaimEventKind } from "@prisma/client";
import { effectiveEvents } from "@/lib/claim-state";
import { clockState, requestClocks, type Level, type Stage } from "@/lib/sla";

export interface BoardClaim {
  id: string;
  claimNo: string;
  payerId: string;
  patient: { name: string };
  payer: { name: string; preauthMinutes: number; finalauthMinutes: number };
  events: {
    id: string;
    kind: ClaimEventKind;
    at: Date;
    recordedAt: Date;
    correctsId?: string | null;
    deadlineMinutes?: number | null;
    reasonCode?: string | null;
  }[];
}

export interface BoardRow {
  id: string;
  claimNo: string;
  patientName: string;
  payerId: string;
  payerName: string;
  stage: Stage;
  minutes: number;
  sentAt: string;
  /** Null while a query holds the clock. */
  deadline: string | null;
  remainingMs: number;
  level: Level;
  paused: boolean;
  queryCode: string | null;
}

export function buildBoard(
  claims: readonly BoardClaim[],
  rules: { queryStopsClock: boolean; amberAtPercent: number },
  now: Date,
): BoardRow[] {
  const rows = claims.flatMap((claim): BoardRow[] => {
    const events = effectiveEvents(claim.events);
    const clock = requestClocks(events, { ...claim.payer, queryStopsClock: rules.queryStopsClock }).at(-1);
    if (!clock || clock.answeredAt) return [];
    const state = clockState(clock, now, rules.amberAtPercent);
    const last = events.at(-1)!;
    return [
      {
        id: claim.id,
        claimNo: claim.claimNo,
        patientName: claim.patient.name,
        payerId: claim.payerId,
        payerName: claim.payer.name,
        stage: clock.stage,
        minutes: clock.minutes,
        sentAt: clock.sentAt.toISOString(),
        deadline: state.deadline?.toISOString() ?? null,
        remainingMs: state.remainingMs,
        level: state.level,
        paused: state.paused,
        queryCode: last.kind === "QUERY_RAISED" ? (last.reasonCode ?? null) : null,
      },
    ];
  });
  // A stopped clock is not running out, so it follows the running ones.
  return rows.sort((a, b) => Number(a.paused) - Number(b.paused) || a.remainingMs - b.remainingMs);
}
