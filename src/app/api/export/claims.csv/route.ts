import { reportReaders } from "@/lib/roles";
import { apiRoute } from "@/server/api";
import { claimsCsv } from "@/server/export";
import { readPeriod } from "@/server/reports";

export const GET = apiRoute(reportReaders, async (request, { user }) => {
  const query = new URL(request.url).searchParams;
  const csv = await claimsCsv(user.id, readPeriod({ from: query.get("from"), to: query.get("to") }));
  return new Response(csv, {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": 'attachment; filename="claims.csv"' },
  });
});
