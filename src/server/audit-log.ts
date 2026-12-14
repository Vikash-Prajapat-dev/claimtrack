import { prisma } from "@/lib/prisma";

export const AUDIT_PAGE = 50;

export async function listAudit({ page, action }: { page: number; action?: string }) {
  const where = action ? { action } : {};
  const [entries, total, actions] = await Promise.all([
    prisma.auditLog.findMany({
      where,
      include: { actor: { select: { name: true } } },
      orderBy: [{ at: "desc" }, { id: "desc" }],
      skip: (page - 1) * AUDIT_PAGE,
      take: AUDIT_PAGE,
    }),
    prisma.auditLog.count({ where }),
    prisma.auditLog.findMany({ distinct: ["action"], select: { action: true }, orderBy: { action: "asc" } }),
  ]);
  // Show claim numbers instead of internal ids where we can.
  const ids = entries.filter((entry) => entry.entity === "Claim").map((entry) => entry.entityId);
  const claims = await prisma.claim.findMany({ where: { id: { in: ids } }, select: { id: true, claimNo: true } });
  return {
    entries,
    total,
    actions: actions.map((row) => row.action),
    claimNos: new Map(claims.map((claim) => [claim.id, claim.claimNo])),
  };
}
