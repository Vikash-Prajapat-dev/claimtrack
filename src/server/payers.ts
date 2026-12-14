import { prisma } from "@/lib/prisma";
import { payerCreateSchema, payerUpdateSchema } from "@/lib/validation";
import { audit } from "@/server/audit";
import { getSettings } from "@/server/settings";
import { assertNotDemo } from "@/server/demo";

export const listPayers = () => prisma.payer.findMany({ orderBy: { name: "asc" } });

export async function createPayer(actorId: string, input: unknown) {
  assertNotDemo();
  const data = payerCreateSchema.parse(input);
  const settings = await getSettings();
  return prisma.$transaction(async (tx) => {
    const payer = await tx.payer.create({
      data: {
        ...data,
        preauthMinutes: data.preauthMinutes ?? settings.defaultPreauthMinutes,
        finalauthMinutes: data.finalauthMinutes ?? settings.defaultFinalauthMinutes,
      },
    });
    await audit({ actorUserId: actorId, action: "CREATE", entity: "Payer", entityId: payer.id, meta: data }, tx);
    return payer;
  });
}

export async function updatePayer(actorId: string, id: string, input: unknown) {
  assertNotDemo();
  const data = payerUpdateSchema.parse(input);
  return prisma.$transaction(async (tx) => {
    const payer = await tx.payer.update({ where: { id }, data });
    await audit({ actorUserId: actorId, action: "UPDATE", entity: "Payer", entityId: id, meta: data }, tx);
    return payer;
  });
}
