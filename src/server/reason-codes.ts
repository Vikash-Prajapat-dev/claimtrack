import { prisma } from "@/lib/prisma";
import { reasonCodeCreateSchema, reasonCodeUpdateSchema } from "@/lib/validation";
import { audit } from "@/server/audit";
import { assertNotDemo } from "@/server/demo";

export const listReasonCodes = () => prisma.reasonCode.findMany({ orderBy: [{ kind: "asc" }, { code: "asc" }] });

export async function createReasonCode(actorId: string, input: unknown) {
  assertNotDemo();
  const data = reasonCodeCreateSchema.parse(input);
  return prisma.$transaction(async (tx) => {
    const reason = await tx.reasonCode.create({ data });
    await audit({ actorUserId: actorId, action: "CREATE", entity: "ReasonCode", entityId: reason.id, meta: data }, tx);
    return reason;
  });
}

export async function updateReasonCode(actorId: string, id: string, input: unknown) {
  assertNotDemo();
  const data = reasonCodeUpdateSchema.parse(input);
  return prisma.$transaction(async (tx) => {
    const reason = await tx.reasonCode.update({ where: { id }, data });
    await audit({ actorUserId: actorId, action: "UPDATE", entity: "ReasonCode", entityId: id, meta: data }, tx);
    return reason;
  });
}
