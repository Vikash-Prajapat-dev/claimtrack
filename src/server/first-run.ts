// Commands for whoever runs the server: start an empty hospital, or get back in after a lost password.
// Relative imports only: these run from the command line, outside Next.js.
import { randomBytes } from "node:crypto";
import type { Prisma, PrismaClient } from "@prisma/client";
import { z } from "zod";
import { hospitalSettingsSchema } from "../lib/settings";
import { normalisePhone, userCreateSchema } from "../lib/validation";
import { hashPassword } from "./password";
import { reasonCodeRows } from "./seed-data";

const newPassword = () => randomBytes(12).toString("base64url");

const setupInput = z.object({
  hospital: z.string().trim().min(1, "Give the hospital name").max(120),
  admin: userCreateSchema.pick({ name: true, phone: true }),
});

/** An empty hospital: one admin, the default settings and reason codes. No sample claims or insurers. */
export async function setUpHospital(db: PrismaClient, input: unknown) {
  const { hospital, admin } = setupInput.parse(input);
  const password = newPassword();
  const passwordHash = await hashPassword(password);
  await db.$transaction(async (tx: Prisma.TransactionClient) => {
    if ((await tx.hospital.count()) > 0) throw new Error("This database already has a hospital. Nothing was changed.");
    await tx.hospital.create({ data: { name: hospital, settings: hospitalSettingsSchema.parse({}) } });
    await tx.user.create({ data: { ...admin, role: "ADMIN", passwordHash } });
    await tx.reasonCode.createMany({ data: reasonCodeRows() });
  });
  return { phone: admin.phone, password };
}

/** For a locked-out admin. Other users are reset by an admin on the Users screen. */
export async function resetAdminPassword(db: PrismaClient, phoneInput: string) {
  const phone = normalisePhone(phoneInput);
  const password = newPassword();
  const passwordHash = await hashPassword(password);
  await db.$transaction(async (tx: Prisma.TransactionClient) => {
    const user = await tx.user.findUnique({ where: { phone } });
    if (user?.role !== "ADMIN") throw new Error("No admin has that phone number. Nothing was changed.");
    await tx.user.update({ where: { id: user.id }, data: { passwordHash, active: true } });
    await tx.auditLog.create({ data: { action: "RESET_PASSWORD", entity: "User", entityId: user.id } });
  });
  return { phone, password };
}
