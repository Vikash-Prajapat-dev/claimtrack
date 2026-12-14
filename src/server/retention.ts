// Erasing patient details. History entries are never touched: they are append-only and hold none.
import { rm } from "node:fs/promises";
import path from "node:path";
import type { Prisma } from "@prisma/client";
import { effectiveEvents } from "@/lib/claim-state";
import { prisma } from "@/lib/prisma";
import { audit } from "@/server/audit";
import { ANONYMISED, uploadRoot } from "@/server/documents";
import { AppError } from "@/server/errors";
import { assertNotDemo } from "@/server/demo";

/** Scans are removed first: if the database step then fails, the next run simply tries again. */
async function removeScans(claimIds: string[]) {
  for (const claimId of claimIds) {
    await rm(path.join(uploadRoot(), claimId), { recursive: true, force: true });
  }
}

async function eraseClaims(tx: Prisma.TransactionClient, claimIds: string[]) {
  await tx.claim.updateMany({
    where: { id: { in: claimIds } },
    data: { policyNo: ANONYMISED, tpaRef: null, procedure: null },
  });
  await tx.checklistItem.updateMany({ where: { claimId: { in: claimIds } }, data: { fileUrl: null } });
}

const erasePatientRow = (tx: Prisma.TransactionClient, id: string) =>
  tx.patient.update({ where: { id }, data: { name: ANONYMISED, phone: null, age: null, sex: null, anonymised: true } });

/** Anonymises claims that were closed more than `days` ago. Returns how many. */
export async function runRetention(days: number, now = new Date()): Promise<number> {
  const cutoff = new Date(now.getTime() - days * 24 * 60 * 60_000);
  const closed = await prisma.claim.findMany({
    where: { status: "CLOSED", policyNo: { not: ANONYMISED } },
    include: { events: true, patient: { include: { claims: { select: { id: true, policyNo: true } } } } },
  });
  // When it was recorded as closed, not the time typed for it, and ignoring corrected entries.
  const due = closed.filter((claim) => {
    const last = effectiveEvents(claim.events).at(-1);
    return last?.kind === "CLOSED" && last.recordedAt < cutoff;
  });
  if (due.length === 0) return 0;

  const claimIds = due.map((claim) => claim.id);
  const erased = new Set(claimIds);
  // A patient with a newer or open claim keeps their name until that one is due too.
  const patientIds = [
    ...new Set(
      due
        .filter((claim) => claim.patient.claims.every((c) => erased.has(c.id) || c.policyNo === ANONYMISED))
        .map((claim) => claim.patientId),
    ),
  ];
  await removeScans(claimIds);
  await prisma.$transaction(async (tx) => {
    await eraseClaims(tx, claimIds);
    for (const id of patientIds) await erasePatientRow(tx, id);
    // Written directly: there is no request here to take an address from.
    await tx.auditLog.createMany({
      data: claimIds.map((id) => ({ action: "ANONYMISE", entity: "Claim", entityId: id, meta: { days } })),
    });
  });
  return claimIds.length;
}

/** A patient's own request to be erased. Claims still running are needed, so those must be closed first. */
export async function erasePatient(userId: string, patientId: string): Promise<void> {
  assertNotDemo();
  const patient = await prisma.patient.findUnique({
    where: { id: patientId },
    include: { claims: { select: { id: true, status: true } } },
  });
  if (!patient) throw new AppError("NOT_FOUND", "Patient not found");
  if (patient.claims.some((claim) => claim.status !== "CLOSED" && claim.status !== "DRAFT")) {
    throw new AppError("OPEN_CLAIMS", "Close this patient's claims first");
  }
  const claimIds = patient.claims.map((claim) => claim.id);
  await removeScans(claimIds);
  await prisma.$transaction(async (tx) => {
    await eraseClaims(tx, claimIds);
    await erasePatientRow(tx, patientId);
    await audit({ actorUserId: userId, action: "ERASE", entity: "Patient", entityId: patientId }, tx);
  });
}
