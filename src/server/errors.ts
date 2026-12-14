import { Prisma } from "@prisma/client";
import { z } from "zod";
import { InvalidMoveError } from "@/lib/claim-state";

export type ErrorCode =
  | "INVALID_INPUT"
  | "UNAUTHENTICATED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "DUPLICATE"
  | "LAST_ADMIN"
  | "INVALID_MOVE"
  | "EVENT_IN_FUTURE"
  | "EVENT_TOO_EARLY"
  | "NOT_LATEST"
  | "BAD_FILE"
  | "OVERPAYMENT"
  | "OPEN_CLAIMS"
  | "DEMO_READ_ONLY"
  | "INTERNAL";

const statusByCode: Record<ErrorCode, number> = {
  INVALID_INPUT: 400,
  UNAUTHENTICATED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  DUPLICATE: 409,
  LAST_ADMIN: 409,
  INVALID_MOVE: 409,
  EVENT_IN_FUTURE: 400,
  EVENT_TOO_EARLY: 409,
  NOT_LATEST: 409,
  BAD_FILE: 400,
  OVERPAYMENT: 409,
  OPEN_CLAIMS: 409,
  DEMO_READ_ONLY: 403,
  INTERNAL: 500,
};

export class AppError extends Error {
  constructor(
    readonly code: ErrorCode,
    message: string,
    /** The input field at fault, when there is one. */
    readonly field?: string,
  ) {
    super(message);
  }

  get status() {
    return statusByCode[this.code];
  }
}

/** Turns anything thrown into an AppError. Unknown errors are logged and hidden from the caller. */
export function toAppError(error: unknown): AppError {
  if (error instanceof AppError) return error;
  if (error instanceof InvalidMoveError) return new AppError("INVALID_MOVE", error.message);
  if (error instanceof z.ZodError) {
    const issue = error.issues[0];
    const field = issue?.path.join(".") || undefined;
    const message = issue?.message ?? "Invalid input";
    return new AppError("INVALID_INPUT", field ? `${field}: ${message}` : message, field);
  }
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === "P2002") return new AppError("DUPLICATE", "That record already exists");
    if (error.code === "P2025") return new AppError("NOT_FOUND", "Record not found");
  }
  console.error("Unexpected error", error);
  return new AppError("INTERNAL", "Something went wrong");
}
