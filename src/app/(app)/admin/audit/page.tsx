import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/field";
import { adminOnly } from "@/lib/roles";
import { formatTime } from "@/lib/time";
import { AUDIT_PAGE, listAudit } from "@/server/audit-log";
import { requirePage } from "@/server/session";

export default async function AuditPage({ searchParams }: { searchParams: Promise<{ page?: string; action?: string }> }) {
  await requirePage(adminOnly);
  const query = await searchParams;
  const page = Math.min(Math.max(1, Math.floor(Number(query.page)) || 1), 1_000_000);
  const action = query.action || undefined;
  const [log, t, locale] = await Promise.all([listAudit({ page, action }), getTranslations(), getLocale()]);
  const actionName = (code: string) => (t.has(`audit.actions.${code}`) ? t(`audit.actions.${code}`) : code);
  const link = (to: number) => `/admin/audit?${new URLSearchParams({ page: String(to), ...(action && { action }) })}`;

  return (
    <>
      <h1 className="text-2xl font-bold">{t("nav.audit")}</h1>
      <form className="flex gap-2">
        <Select name="action" defaultValue={action ?? ""} aria-label={t("audit.action")} className="w-auto">
          <option value="">{t("audit.all")}</option>
          {log.actions.map((name) => (
            <option key={name} value={name}>
              {actionName(name)}
            </option>
          ))}
        </Select>
        <Button type="submit" variant="outline">
          {t("audit.filter")}
        </Button>
      </form>
      <ul className="flex flex-col divide-y text-sm">
        {log.entries.map((entry) => (
          <li key={entry.id} className="py-2">
            <p className="font-semibold">
              {actionName(entry.action)} · {entry.entity} {log.claimNos.get(entry.entityId) ?? entry.entityId}
            </p>
            <p className="text-muted-foreground">
              {formatTime(entry.at, locale)} · {entry.actor?.name ?? t("audit.system")}
              {entry.ip && ` · ${entry.ip}`}
            </p>
            {entry.meta !== null && <p className="break-all text-muted-foreground">{JSON.stringify(entry.meta)}</p>}
          </li>
        ))}
      </ul>
      <div className="flex items-center gap-4 text-sm">
        {page > 1 && (
          <Link href={link(page - 1)} className="underline">
            {t("audit.newer")}
          </Link>
        )}
        <span>{t("audit.count", { count: log.total })}</span>
        {page * AUDIT_PAGE < log.total && (
          <Link href={link(page + 1)} className="underline">
            {t("audit.older")}
          </Link>
        )}
      </div>
    </>
  );
}
