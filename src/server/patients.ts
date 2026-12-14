import { prisma } from "@/lib/prisma";
import { normalisePhone } from "@/lib/validation";
import { audit } from "@/server/audit";
import { AppError } from "@/server/errors";

/** Exact phone or claim number only, so patient records cannot be browsed. */
export function findPatients(query: string) {
  const value = query.trim();
  if (!value) return Promise.resolve([]);
  return prisma.patient.findMany({
    where: {
      anonymised: false,
      OR: [{ phone: normalisePhone(value) }, { claims: { some: { claimNo: value.toUpperCase() } } }],
    },
    select: { id: true, name: true, phone: true, claims: { select: { claimNo: true, status: true } } },
    take: 10,
  });
}

/** Everything held about one patient, for their own request. Documents are listed, not attached. */
export async function exportPatient(userId: string, id: string) {
  const patient = await prisma.patient.findUnique({
    where: { id },
    include: {
      claims: {
        include: {
          payer: { select: { name: true } },
          events: { orderBy: { at: "asc" } },
          payments: true,
          checklist: { select: { name: true, received: true } },
        },
      },
    },
  });
  if (!patient) throw new AppError("NOT_FOUND", "Patient not found");
  await audit({ actorUserId: userId, action: "EXPORT", entity: "Patient", entityId: id });
  return patient;
}
