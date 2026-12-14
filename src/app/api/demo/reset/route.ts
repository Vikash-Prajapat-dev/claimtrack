// Vercel Cron calls this nightly to put the public demo back as it started. It EMPTIES the database,
// so it needs all of: DEMO_MODE, the cron secret, and a database that is empty or holds the demo hospital.
import { timingSafeEqual } from "node:crypto";
import { isDemoMode } from "@/lib/demo";
import { prisma } from "@/lib/prisma";
import { toAppError } from "@/server/errors";
import { DEMO_HOSPITAL, seedDemo } from "@/server/seed-data";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const refuse = (status: number, code: string, message: string) => Response.json({ error: { code, message } }, { status });

function hasSecret(request: Request): boolean {
  const secret = process.env.CRON_SECRET ?? "";
  const given = Buffer.from(request.headers.get("authorization") ?? "");
  const wanted = Buffer.from(`Bearer ${secret}`);
  return secret.length >= 16 && given.length === wanted.length && timingSafeEqual(given, wanted);
}

export async function GET(request: Request) {
  if (!isDemoMode()) return refuse(404, "NOT_FOUND", "Not found");
  if (!hasSecret(request)) return refuse(401, "UNAUTHENTICATED", "Wrong or missing secret");
  const password = process.env.SEED_PASSWORD ?? "";
  if (password.length < 10) return refuse(500, "INTERNAL", "Set SEED_PASSWORD (10+ characters)");

  try {
    const hospital = await prisma.hospital.findFirst();
    if (hospital && hospital.name !== DEMO_HOSPITAL) {
      return refuse(409, "FORBIDDEN", "This database is not the demo. Nothing was changed.");
    }
    // One transaction: visitors never see a half-empty demo. TRUNCATE is not stopped by the append-only trigger.
    const seeded = await prisma.$transaction(
      async (tx) => {
        await tx.$executeRaw`TRUNCATE "Hospital", "User", "Payer", "Patient", "Claim", "ClaimEvent",
          "ChecklistItem", "Payment", "ReasonCode", "AuditLog" CASCADE`;
        return seedDemo(tx, password);
      },
      { timeout: 55_000, maxWait: 5_000 },
    );
    return Response.json({ status: "reset", ...seeded });
  } catch (error) {
    const { code, message, status } = toAppError(error);
    return refuse(status, code, message);
  }
}
