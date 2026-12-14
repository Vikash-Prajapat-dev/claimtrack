import { prisma } from "@/lib/prisma";
import { ageingReport, payerPerformance, rejectionReport, type Period, type ReportClaim } from "@/lib/reports";
import { parseDay } from "@/lib/time";
import { AppError } from "@/server/errors";
import { getSettings } from "@/server/settings";

/** Reports hold no patient details: claim numbers, insurers, times and money only. */
const loadClaims = (): Promise<ReportClaim[]> =>
  prisma.claim.findMany({
    select: {
      id: true,
      claimNo: true,
      status: true,
      payerId: true,
      payer: { select: { name: true, preauthMinutes: true, finalauthMinutes: true } },
      events: true,
      payments: true,
    },
  });

/** `from` and `to` are whole days in India; both are included. */
export function readPeriod({ from, to }: { from?: string | null; to?: string | null }): Period {
  const day = (value: string | null | undefined, field: string, addDays = 0) => {
    if (!value) return undefined;
    try {
      return new Date(parseDay(value).getTime() + addDays * 24 * 60 * 60_000);
    } catch {
      throw new AppError("INVALID_INPUT", `${field}: not a date`, field);
    }
  };
  return { from: day(from, "from"), to: day(to, "to", 1) };
}

export async function getPerformance(period: Period) {
  const [claims, settings] = await Promise.all([loadClaims(), getSettings()]);
  return payerPerformance(claims, settings.queryStopsClock, new Date(), period);
}

export const getRejections = async (period: Period) => rejectionReport(await loadClaims(), period);

export const getAgeing = async () => ageingReport(await loadClaims(), new Date());
