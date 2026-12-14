import type { Prisma } from "@prisma/client";
import { headers } from "next/headers";
import { prisma } from "@/lib/prisma";

interface AuditEntry {
  actorUserId: string | null;
  action: string;
  entity: string;
  entityId: string;
  /** Never put passwords or patient details here. */
  meta?: Prisma.InputJsonValue;
}

export async function audit(entry: AuditEntry, db: Prisma.TransactionClient = prisma): Promise<void> {
  // Set by a reverse proxy when there is one. A client can fake it, so it is only a hint.
  const ip = (await headers()).get("x-forwarded-for")?.split(",")[0]?.trim().slice(0, 64);
  await db.auditLog.create({ data: { ...entry, ip } });
}
