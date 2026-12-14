// Deadline maths. Pure: the clock is passed in and nothing is read from anywhere else.
import type { ClaimEventKind } from "@prisma/client";

const MINUTE = 60_000;

export type Stage = "PRE_AUTH" | "ENHANCEMENT" | "FINAL_AUTH";
export type Level = "green" | "amber" | "red";

export interface ClockEvent {
  kind: ClaimEventKind;
  at: Date;
  /** The minutes that applied when a request was sent. Absent on old rows, so the payer's are used. */
  deadlineMinutes?: number | null;
}

export interface ClockRules {
  preauthMinutes: number;
  finalauthMinutes: number;
  queryStopsClock: boolean;
}

/** One request to the insurer, from sending to reply. */
export interface RequestClock {
  stage: Stage;
  sentAt: Date;
  minutes: number;
  answeredAt: Date | null;
  /** Set while a query holds the clock. */
  pausedAt: Date | null;
  /** Time already spent in answered queries. */
  pausedMs: number;
}

const stageOf: Partial<Record<ClaimEventKind, Stage>> = {
  PRE_AUTH_SENT: "PRE_AUTH",
  ENHANCEMENT_REQUESTED: "ENHANCEMENT",
  FINAL_BILL_SENT: "FINAL_AUTH",
};

const replies: ClaimEventKind[] = ["PRE_AUTH_APPROVED", "PRE_AUTH_REJECTED", "FINAL_AUTH_APPROVED", "FINAL_AUTH_REJECTED"];

/** Takes events that are already in order, with corrected ones removed. */
export function requestClocks(events: readonly ClockEvent[], rules: ClockRules): RequestClock[] {
  const clocks: RequestClock[] = [];
  for (const event of events) {
    const stage = stageOf[event.kind];
    if (stage) {
      const minutes = event.deadlineMinutes ?? (stage === "FINAL_AUTH" ? rules.finalauthMinutes : rules.preauthMinutes);
      clocks.push({ stage, sentAt: event.at, minutes, answeredAt: null, pausedAt: null, pausedMs: 0 });
      continue;
    }
    const open = clocks.at(-1);
    if (!open || open.answeredAt) continue;
    if (event.kind === "QUERY_RAISED" && rules.queryStopsClock) open.pausedAt = event.at;
    if (open.pausedAt && (event.kind === "QUERY_ANSWERED" || replies.includes(event.kind))) {
      open.pausedMs += event.at.getTime() - open.pausedAt.getTime();
      open.pausedAt = null;
    }
    if (replies.includes(event.kind)) open.answeredAt = event.at;
  }
  return clocks;
}

export function levelFor(elapsedMs: number, allowedMs: number, amberAtPercent: number): Level {
  if (elapsedMs > allowedMs) return "red";
  return elapsedMs * 100 >= allowedMs * amberAtPercent ? "amber" : "green";
}

export function clockState(clock: RequestClock, now: Date, amberAtPercent: number) {
  const allowedMs = clock.minutes * MINUTE;
  const until = clock.answeredAt ?? clock.pausedAt ?? now;
  const elapsedMs = until.getTime() - clock.sentAt.getTime() - clock.pausedMs;
  const breached = elapsedMs > allowedMs;
  const level = levelFor(elapsedMs, allowedMs, amberAtPercent);
  return {
    /** Unknown while paused: it depends on when the query is answered. */
    deadline: clock.pausedAt ? null : new Date(clock.sentAt.getTime() + allowedMs + clock.pausedMs),
    elapsedMs,
    remainingMs: allowedMs - elapsedMs,
    breached,
    level,
    paused: clock.pausedAt !== null,
  };
}

/** Linear interpolation between the two nearest values; p is 0 to 100. */
export function percentile(values: readonly number[], p: number): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const position = ((sorted.length - 1) * p) / 100;
  const low = sorted[Math.floor(position)]!;
  const high = sorted[Math.ceil(position)]!;
  return low + (high - low) * (position - Math.floor(position));
}
