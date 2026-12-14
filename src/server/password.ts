import { createHash } from "node:crypto";
import bcrypt from "bcryptjs";

export const hashPassword = (password: string) => bcrypt.hash(password, 12);

// Compared against when no such user exists, so both failures take the same time.
let dummyHash: Promise<string> | undefined;

export async function verifyPassword(password: string, hash: string | undefined): Promise<boolean> {
  dummyHash ??= hashPassword("no-such-user");
  const matches = await bcrypt.compare(password, hash ?? (await dummyHash));
  return hash !== undefined && matches;
}

/** Stored in the session. It changes with the password, which ends every older session. */
export const passwordVersion = (hash: string) => createHash("sha256").update(hash).digest("base64url").slice(0, 16);
