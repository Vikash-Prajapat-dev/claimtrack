import { Prisma } from "@prisma/client";
import { z } from "zod";

export type ErrorCode =
  | "INVALID_INPUT"
  | "UNAUTHENTICATED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "DUPLICATE"
  | "LAST_ADMIN"
  | "INTERNAL";

const statusByCode: Record<ErrorCode, number> = {
  INVALID_INPUT: 400,
  UNAUTHENTICATED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  DUPLICATE: 409,
  LAST_ADMIN: 409,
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
