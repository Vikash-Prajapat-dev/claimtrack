import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { formatPaise } from "@/lib/money";
import { ageBands } from "@/lib/reports";
import { reportReaders } from "@/lib/roles";
import { listReasonCodes } from "@/server/reason-codes";
import { getAgeing, getPerformance, getRejections, readPeriod } from "@/server/reports";
import { requirePage } from "@/server/session";

const day = /^\d{4}-\d{2}-\d{2}$/;
const OLDEST_SHOWN = 50;

/** Wide tables scroll inside their own box on a phone. */
function Table({ head, rows }: { head: string[]; rows: (string | number)[][] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b text-left text-muted-foreground">
            {head.map((cell, i) => (
              <th key={i} className="p-2 font-medium">
                {cell}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={i} className="border-b align-top">
              {row.map((cell, j) => (
                <td key={j} className="p-2">
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default async function ReportsPage({ searchParams }: { searchParams: Promise<{ from?: string; to?: string }> }) {
  await requirePage(reportReaders);
  const query = await searchParams;
  const from = day.test(query.from ?? "") ? query.from : undefined;
  const to = day.test(query.to ?? "") ? query.to : undefined;
  const period = readPeriod({ from, to });
  const [performance, rejections, ageing, reasons, t] = await Promise.all([
    getPerformance(period),
    getRejections(period),
    getAgeing(),
    listReasonCodes(),
    getTranslations(),
  ]);
  const label = (code: string) => reasons.find((r) => r.kind === "REJECTION" && r.code === code)?.label ?? code;
  const show = (value: number | null, unit = "") => (value === null ? "–" : `${value}${unit}`);
  const csv = `/api/export/claims.csv?${new URLSearchParams({ ...(from && { from }), ...(to && { to }) })}`;

  return (
    <>
      <h1 className="text-2xl font-bold">{t("nav.reports")}</h1>
      <form className="flex flex-wrap items-end gap-3">
        <Field label={t("reports.from")}>
          <Input type="date" name="from" defaultValue={from} />
        </Field>
        <Field label={t("reports.to")}>
          <Input type="date" name="to" defaultValue={to} />
        </Field>
        <Button type="submit" variant="outline">
          {t("reports.show")}
        </Button>
        <Button asChild>
          <a href={csv} download>
            {t("reports.csv")}
          </a>
        </Button>
      </form>

      {(["preAuth", "finalAuth"] as const).map((stage) => (
        <section key={stage} className="flex flex-col gap-2">
          <h2 className="text-lg font-semibold">{t(`reports.${stage}`)}</h2>
          <Table
            head={["payerId", "median", "p90", "within", "answered", "overdue"].map((key) =>
              key === "payerId" ? t("fields.payerId") : t(`reports.${key}`),
            )}
            rows={performance.map((row) => {
              const times = row[stage];
              return [
                row.payerName,
                show(times.medianMinutes),
                show(times.p90Minutes),
                show(times.withinPercent, "%"),
                times.answered,
                times.overdue,
              ];
            })}
          />
        </section>
      ))}
      <p className="text-sm text-muted-foreground">{t("reports.timesHint")}</p>

      <section className="flex flex-col gap-2">
        <h2 className="text-lg font-semibold">{t("reports.rejections")}</h2>
        <Table
          head={[t("fields.payerId"), t("reports.rate"), t("reports.rejected"), t("reports.topReasons")]}
          rows={rejections.map((row) => [
            row.payerName,
            show(row.ratePercent, "%"),
            `${row.rejected} / ${row.decisions}`,
            row.reasons
              .slice(0, 3)
              .map((r) => `${label(r.code)} (${r.count})`)
              .join(", ") || "–",
          ])}
        />
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="text-lg font-semibold">{t("reports.ageing")}</h2>
        <p className="font-semibold">
          {t("reports.totals", {
            outstanding: formatPaise(ageing.outstandingPaise),
            shortfall: formatPaise(ageing.shortfallPaise),
          })}
        </p>
        <Table
          head={[t("fields.payerId"), ...ageBands.map((band) => t("reports.days", { band })), t("reports.total")]}
          rows={ageing.payers.map((row) => [
            row.payerName,
            ...ageBands.map((band) => formatPaise(row.bands[band])),
            formatPaise(row.outstandingPaise),
          ])}
        />
        <h3 className="mt-2 font-semibold">{t("reports.oldest")}</h3>
        <ul className="flex flex-col divide-y text-sm">
          {ageing.claims.slice(0, OLDEST_SHOWN).map((row) => (
            <li key={row.claimId} className="flex flex-wrap justify-between gap-2 py-2">
              {/* Managers can open the claim; admins have no access to patient records. */}
              <Link href={`/claims/${row.claimId}`} className="font-medium underline">
                {row.claimNo}
              </Link>
              <span>{row.payerName}</span>
              <span>{t("reports.age", { days: row.days })}</span>
              <span className="font-semibold">{formatPaise(row.outstandingPaise)}</span>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}
