import type { ClaimStatus } from "@prisma/client";
import { buildBoard } from "@/lib/board";
import { prisma } from "@/lib/prisma";
import { getSettings } from "@/server/settings";

const open: ClaimStatus[] = ["PRE_AUTH_PENDING", "QUERY_PENDING", "ENHANCEMENT_PENDING", "FINAL_AUTH_PENDING"];

export async function getBoard(payerId?: string) {
  const [claims, settings] = await Promise.all([
    prisma.claim.findMany({
      where: { status: { in: open }, payerId },
      select: {
        id: true,
        claimNo: true,
        payerId: true,
        patient: { select: { name: true } },
        payer: { select: { name: true, preauthMinutes: true, finalauthMinutes: true } },
        events: true,
      },
    }),
    getSettings(),
  ]);
  const now = new Date();
  return { now: now.toISOString(), amberAtPercent: settings.amberAtPercent, rows: buildBoard(claims, settings, now) };
}
