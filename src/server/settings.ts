import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { hospitalSettingsSchema, type HospitalSettings } from "@/lib/settings";
import { audit } from "@/server/audit";
import { AppError } from "@/server/errors";
import { assertNotDemo } from "@/server/demo";

async function findHospital(db: Prisma.TransactionClient) {
  const hospital = await db.hospital.findFirst();
  if (!hospital) throw new AppError("NOT_FOUND", "No hospital yet. Run the seed first.");
  return hospital;
}

export async function getSettings(): Promise<HospitalSettings> {
  return hospitalSettingsSchema.parse((await findHospital(prisma)).settings);
}

export async function updateSettings(actorId: string, changes: Partial<HospitalSettings>): Promise<void> {
  assertNotDemo();
  await prisma.$transaction(async (tx) => {
    const hospital = await findHospital(tx);
    const settings = hospitalSettingsSchema.parse({ ...(hospital.settings as object), ...changes });
    await tx.hospital.update({ where: { id: hospital.id }, data: { settings } });
    await audit(
      { actorUserId: actorId, action: "UPDATE", entity: "Hospital", entityId: hospital.id, meta: changes },
      tx,
    );
  });
}
