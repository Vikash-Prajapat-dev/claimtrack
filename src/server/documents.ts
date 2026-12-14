// Scanned documents live in UPLOAD_DIR, outside the web root, and leave only through the API route.
import { randomUUID } from "node:crypto";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { prisma } from "@/lib/prisma";
import { checklistUpdateSchema } from "@/lib/validation";
import { audit } from "@/server/audit";
import { AppError } from "@/server/errors";
import { assertNotDemo } from "@/server/demo";

export const MAX_FILE_BYTES = 5 * 1024 * 1024;

// The type is decided by the first bytes, never by the name or type the browser sends.
const types = [
  { extension: "pdf", mime: "application/pdf", magic: [0x25, 0x50, 0x44, 0x46] },
  { extension: "jpg", mime: "image/jpeg", magic: [0xff, 0xd8, 0xff] },
  { extension: "png", mime: "image/png", magic: [0x89, 0x50, 0x4e, 0x47] },
];

export const uploadRoot = () => path.resolve(process.env.UPLOAD_DIR || "./data/uploads");
/** Written over patient details once they are erased. */
export const ANONYMISED = "ANONYMISED";

async function findItem(claimId: string, itemId: string) {
  const item = await prisma.checklistItem.findFirst({ where: { id: itemId, claimId } });
  if (!item) throw new AppError("NOT_FOUND", "Document not found");
  return item;
}

async function save(userId: string, itemId: string, data: { received: boolean; fileUrl?: string }, action: string) {
  return prisma.$transaction(async (tx) => {
    const item = await tx.checklistItem.update({ where: { id: itemId }, data });
    await audit({ actorUserId: userId, action, entity: "ChecklistItem", entityId: itemId }, tx);
    return item;
  });
}

export async function markDocument(userId: string, claimId: string, itemId: string, input: unknown) {
  const { received } = checklistUpdateSchema.parse(input);
  await findItem(claimId, itemId);
  return save(userId, itemId, { received }, received ? "DOCUMENT_RECEIVED" : "DOCUMENT_MISSING");
}

export async function attachDocument(userId: string, claimId: string, itemId: string, file: unknown) {
  assertNotDemo();
  const refuse = () => new AppError("BAD_FILE", "Send a PDF, JPG or PNG of up to 5 MB", "file");
  if (!(file instanceof File) || file.size === 0 || file.size > MAX_FILE_BYTES) throw refuse();
  const bytes = Buffer.from(await file.arrayBuffer());
  const type = types.find(({ magic }) => magic.every((byte, i) => bytes[i] === byte));
  if (!type) throw refuse();
  const item = await findItem(claimId, itemId);
  const claim = await prisma.claim.findUnique({ where: { id: claimId }, select: { policyNo: true } });
  if (claim?.policyNo === ANONYMISED) {
    throw new AppError("INVALID_MOVE", "This claim has been anonymised, so nothing can be added");
  }

  // Both parts of the path come from us, not from the upload.
  const fileUrl = `${item.claimId}/${randomUUID()}.${type.extension}`;
  await mkdir(path.join(uploadRoot(), item.claimId), { recursive: true });
  await writeFile(path.join(uploadRoot(), fileUrl), bytes, { flag: "wx" });
  const updated = await save(userId, itemId, { received: true, fileUrl }, "DOCUMENT_UPLOADED");
  if (item.fileUrl) await rm(path.join(uploadRoot(), item.fileUrl), { force: true });
  return updated;
}

export async function readDocument(userId: string, claimId: string, itemId: string) {
  const item = await findItem(claimId, itemId);
  const type = types.find(({ extension }) => item.fileUrl?.endsWith(`.${extension}`));
  if (!item.fileUrl || !type) throw new AppError("NOT_FOUND", "No file uploaded");
  const bytes = await readFile(path.join(uploadRoot(), item.fileUrl)).catch(() => {
    throw new AppError("NOT_FOUND", "The file is missing from the server");
  });
  await audit({ actorUserId: userId, action: "DOCUMENT_VIEW", entity: "ChecklistItem", entityId: itemId });
  return { bytes, mime: type.mime, filename: `document-${itemId}.${type.extension}` };
}
