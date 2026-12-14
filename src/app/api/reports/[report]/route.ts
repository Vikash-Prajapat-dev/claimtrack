import { reportReaders } from "@/lib/roles";
import { apiRoute, json } from "@/server/api";
import { AppError } from "@/server/errors";
import { getAgeing, getPerformance, getRejections, readPeriod } from "@/server/reports";

export const GET = apiRoute(reportReaders, async (request, { params }) => {
  const query = new URL(request.url).searchParams;
  const period = () => readPeriod({ from: query.get("from"), to: query.get("to") });
  if (params.report === "payer-performance") return json({ payers: await getPerformance(period()) });
  if (params.report === "rejections") return json({ payers: await getRejections(period()) });
  if (params.report === "ageing") return json(await getAgeing());
  throw new AppError("NOT_FOUND", "No such report");
});
