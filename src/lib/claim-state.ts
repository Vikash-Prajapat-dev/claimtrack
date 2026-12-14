// The status of a claim is whatever its events add up to. Pure functions.
import type { ClaimEventKind, ClaimStatus } from "@prisma/client";

export interface StateEvent {
  id: string;
  kind: ClaimEventKind;
  at: Date;
  recordedAt: Date;
  correctsId?: string | null;
  amountPaise?: bigint | null;
}

export class InvalidMoveError extends Error {
  constructor(
    readonly kind: ClaimEventKind,
    readonly status: ClaimStatus,
  ) {
    super(`${kind} is not possible while the claim is ${status}`);
  }
}

/** Events are entered to the minute, so within one minute the order of typing decides. */
export const minuteOf = (date: Date) => Math.floor(date.getTime() / 60_000);

/** History without the events that a correction replaced, oldest first. */
export function effectiveEvents<T extends Omit<StateEvent, "kind">>(events: readonly T[]): T[] {
  const replaced = new Set(events.map((event) => event.correctsId).filter(Boolean));
  return events
    .filter((event) => !replaced.has(event.id))
    .sort((a, b) => minuteOf(a.at) - minuteOf(b.at) || a.recordedAt.getTime() - b.recordedAt.getTime());
}

interface State {
  status: ClaimStatus;
  /** Where an answered query goes back to. */
  beforeQuery: ClaimStatus | null;
}

type Moves = Partial<Record<ClaimEventKind, ClaimStatus>>;

function movesFrom({ status, beforeQuery }: State): Moves {
  switch (status) {
    case "DRAFT":
      return { PRE_AUTH_SENT: "PRE_AUTH_PENDING", CLOSED: "CLOSED" };
    case "PRE_AUTH_PENDING":
      return { QUERY_RAISED: "QUERY_PENDING", PRE_AUTH_APPROVED: "PRE_AUTH_APPROVED", PRE_AUTH_REJECTED: "PRE_AUTH_REJECTED" };
    case "ENHANCEMENT_PENDING":
      // Refusing an enhancement leaves the earlier approval standing.
      return { QUERY_RAISED: "QUERY_PENDING", PRE_AUTH_APPROVED: "PRE_AUTH_APPROVED", PRE_AUTH_REJECTED: "PRE_AUTH_APPROVED" };
    case "FINAL_AUTH_PENDING":
      return { QUERY_RAISED: "QUERY_PENDING", FINAL_AUTH_APPROVED: "FINAL_AUTH_APPROVED", FINAL_AUTH_REJECTED: "FINAL_AUTH_REJECTED" };
    case "QUERY_PENDING": {
      // An insurer may give up and reject, but an approval needs the answer recorded first.
      const rejection =
        beforeQuery === "FINAL_AUTH_PENDING"
          ? { FINAL_AUTH_REJECTED: "FINAL_AUTH_REJECTED" as const }
          : { PRE_AUTH_REJECTED: beforeQuery === "ENHANCEMENT_PENDING" ? ("PRE_AUTH_APPROVED" as const) : ("PRE_AUTH_REJECTED" as const) };
      return { QUERY_ANSWERED: beforeQuery!, ...rejection };
    }
    case "PRE_AUTH_APPROVED":
      return { ENHANCEMENT_REQUESTED: "ENHANCEMENT_PENDING", FINAL_BILL_SENT: "FINAL_AUTH_PENDING", CLOSED: "CLOSED" };
    case "PRE_AUTH_REJECTED":
      return { PRE_AUTH_SENT: "PRE_AUTH_PENDING", CLOSED: "CLOSED" };
    case "FINAL_AUTH_APPROVED":
      return { PAYMENT_RECEIVED: "PAYMENT_RECEIVED", CLOSED: "CLOSED" };
    case "FINAL_AUTH_REJECTED":
      return { FINAL_BILL_SENT: "FINAL_AUTH_PENDING", CLOSED: "CLOSED" };
    case "PAYMENT_RECEIVED":
      return { PAYMENT_RECEIVED: "PAYMENT_RECEIVED", CLOSED: "CLOSED" };
    case "CLOSED":
      return {};
  }
}

function replay(events: readonly StateEvent[]) {
  let state: State = { status: "DRAFT", beforeQuery: null };
  let approvedPaise: bigint | null = null;
  for (const event of effectiveEvents(events)) {
    const next = movesFrom(state)[event.kind];
    if (!next) throw new InvalidMoveError(event.kind, state.status);
    if ((event.kind === "PRE_AUTH_APPROVED" || event.kind === "FINAL_AUTH_APPROVED") && event.amountPaise != null) {
      approvedPaise = event.amountPaise;
    }
    state = { status: next, beforeQuery: event.kind === "QUERY_RAISED" ? state.status : state.beforeQuery };
  }
  return { state, approvedPaise };
}

export function deriveState(events: readonly StateEvent[]) {
  const { state, approvedPaise } = replay(events);
  return { status: state.status, approvedPaise };
}

export function allowedEvents(events: readonly StateEvent[]): ClaimEventKind[] {
  return Object.keys(movesFrom(replay(events).state)) as ClaimEventKind[];
}
