import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { passwordResetSchema, userCreateSchema, userUpdateSchema } from "@/lib/validation";
import { audit } from "@/server/audit";
import { AppError } from "@/server/errors";
import { hashPassword } from "@/server/password";
import { assertNotDemo } from "@/server/demo";

// Password hashes never leave this file.
const publicFields = { id: true, name: true, phone: true, role: true, active: true } as const;

export const listUsers = () => prisma.user.findMany({ select: publicFields, orderBy: { name: "asc" } });

export async function createUser(actorId: string, input: unknown) {
  assertNotDemo();
  const { password, ...data } = userCreateSchema.parse(input);
  const passwordHash = await hashPassword(password);
  return prisma.$transaction(async (tx) => {
    const user = await tx.user.create({ data: { ...data, passwordHash }, select: publicFields });
    await audit(
      { actorUserId: actorId, action: "CREATE", entity: "User", entityId: user.id, meta: { role: user.role } },
      tx,
    );
    return user;
  });
}

export async function updateUser(actorId: string, id: string, input: unknown) {
  assertNotDemo();
  const data = userUpdateSchema.parse(input);
  return prisma.$transaction(
    async (tx) => {
      const user = await tx.user.update({ where: { id }, data, select: publicFields });
      // Someone must always be able to manage the app. Throwing undoes the update.
      if ((await tx.user.count({ where: { role: "ADMIN", active: true } })) === 0) {
        throw new AppError("LAST_ADMIN", "At least one active admin is needed");
      }
      await audit({ actorUserId: actorId, action: "UPDATE", entity: "User", entityId: id, meta: data }, tx);
      return user;
    },
    // Stops two admins demoting each other at the same moment.
    { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
  );
}

export async function resetPassword(actorId: string, id: string, input: unknown) {
  assertNotDemo();
  const { password } = passwordResetSchema.parse(input);
  const passwordHash = await hashPassword(password);
  await prisma.$transaction(async (tx) => {
    await tx.user.update({ where: { id }, data: { passwordHash } });
    await audit({ actorUserId: actorId, action: "RESET_PASSWORD", entity: "User", entityId: id }, tx);
  });
}
