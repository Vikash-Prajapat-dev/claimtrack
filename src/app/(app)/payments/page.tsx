import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { formatPaise } from "@/lib/money";
import { claimReaders } from "@/lib/roles";
import { cn } from "@/lib/utils";
import { requirePage } from "@/server/session";
import { listSettlements } from "@/server/settlements";

const views = ["awaiting", "shortfall", "all"] as const;
const SHOWN = 200;

export default async function PaymentsPage({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  await requirePage(claimReaders);
  const { view: asked } = await searchParams;
  const view = views.find((v) => v === asked) ?? "awaiting";
  const [all, t] = await Promise.all([listSettlements(), getTranslations()]);
  const rows = all.filter((row) =>
    view === "awaiting" ? row.outstandingPaise > 0n : view === "shortfall" ? row.shortfallPaise > 0n : true,
  );
  const total = (key: "outstandingPaise" | "shortfallPaise") => rows.reduce((sum, row) => sum + row[key], 0n);

  return (
    <>
      <h1 className="text-2xl font-bold">{t("nav.payments")}</h1>
      <nav className="flex gap-4 text-sm font-medium">
        {views.map((v) => (
          <Link key={v} href={`/payments?view=${v}`} className={cn("py-1", v === view && "border-b-2 border-primary text-primary")}>
            {t(`payments.views.${v}`)}
          </Link>
        ))}
      </nav>
      <p className="font-semibold">
        {t("payments.totals", {
          count: rows.length,
          outstanding: formatPaise(total("outstandingPaise")),
          shortfall: formatPaise(total("shortfallPaise")),
        })}
      </p>
      <ul className="flex flex-col divide-y">
        {rows.slice(0, SHOWN).map((row) => (
          <li key={row.id}>
            <Link href={`/claims/${row.id}`} className="flex flex-col py-3 hover:bg-muted">
              <span className="font-semibold">
                {row.claimNo} · {row.patient.name}
              </span>
              <span className="text-sm text-muted-foreground">
                {row.payer.name} · {t(`status.${row.status}`)}
              </span>
              <span className="text-sm">
                {t("payments.row", {
                  approved: formatPaise(row.approvedPaise),
                  received: formatPaise(row.receivedPaise),
                  tds: formatPaise(row.tdsPaise),
                  outstanding: formatPaise(row.outstandingPaise),
                  shortfall: formatPaise(row.shortfallPaise),
                })}
              </span>
            </Link>
          </li>
        ))}
      </ul>
      {rows.length > SHOWN && <p className="text-sm text-muted-foreground">{t("payments.limited", { count: SHOWN })}</p>}
    </>
  );
}
