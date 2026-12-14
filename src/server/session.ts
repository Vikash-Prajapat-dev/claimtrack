import type { Role } from "@prisma/client";
import { redirect } from "next/navigation";
import { cache } from "react";
import { prisma } from "@/lib/prisma";
import { hasRole } from "@/lib/roles";
import { auth } from "@/server/auth";
import { AppError } from "@/server/errors";
import { passwordVersion } from "@/server/password";

export interface CurrentUser {
  id: string;
  name: string;
  role: Role;
}

/** The signed-in user as the database has them now, so deactivation and role changes apply at once. */
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const session = await auth();
  if (!session?.user?.id) return null;
  const user = await prisma.user.findUnique({ where: { id: session.user.id } });
  if (!user?.active || passwordVersion(user.passwordHash) !== session.passwordVersion) return null;
  return { id: user.id, name: user.name, role: user.role };
});

/** For API routes and server actions. */
export async function authorise(allowed: readonly Role[]): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) throw new AppError("UNAUTHENTICATED", "Log in first");
  if (!hasRole(user.role, allowed)) throw new AppError("FORBIDDEN", "Your role cannot do this");
  return user;
}

/** For pages: sends the visitor somewhere useful instead of showing an error. */
export async function requirePage(allowed: readonly Role[]): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (!hasRole(user.role, allowed)) redirect("/home");
  return user;
}
