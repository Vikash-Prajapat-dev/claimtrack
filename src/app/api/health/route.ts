import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

const noStore = { "Cache-Control": "no-store" };

// Public on purpose: Docker calls it without a session. It reveals nothing but up/down.
export async function GET() {
  try {
    await prisma.$queryRaw`SELECT 1`;
    return Response.json({ status: "ok", database: "up" }, { headers: noStore });
  } catch (error) {
    console.error("Health check: database unreachable", error);
    return Response.json(
      { error: { code: "DATABASE_UNAVAILABLE", message: "Database is unreachable" } },
      { status: 503, headers: noStore },
    );
  }
}
