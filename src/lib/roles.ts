// Who may do what. Every page, server action and API route checks against these lists.
import type { Role } from "@prisma/client";

export const allRoles = ["ADMIN", "DESK", "BILLING", "MANAGER"] as const satisfies readonly Role[];
export const adminOnly = ["ADMIN"] as const satisfies readonly Role[];

// ADMIN is left out on purpose: SPEC section 7 gives patient data to these roles only.
export const claimReaders = ["DESK", "BILLING", "MANAGER"] as const satisfies readonly Role[];
export const claimWriters = ["DESK", "BILLING"] as const satisfies readonly Role[];
export const deskOnly = ["DESK"] as const satisfies readonly Role[];

export const billingOnly = ["BILLING"] as const satisfies readonly Role[];
export const boardReaders = ["DESK", "MANAGER"] as const satisfies readonly Role[];

export const reportReaders = ["MANAGER", "ADMIN"] as const satisfies readonly Role[];

export function hasRole(role: Role, allowed: readonly Role[]): boolean {
  return allowed.includes(role);
}
