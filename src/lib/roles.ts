// Who may do what. Every page, server action and API route checks against these lists.
import type { Role } from "@prisma/client";

export const allRoles = ["ADMIN", "DESK", "BILLING", "MANAGER"] as const satisfies readonly Role[];
export const adminOnly = ["ADMIN"] as const satisfies readonly Role[];

export function hasRole(role: Role, allowed: readonly Role[]): boolean {
  return allowed.includes(role);
}
