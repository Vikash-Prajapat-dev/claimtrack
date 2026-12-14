import { ClaimStatus } from "@prisma/client";
import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/field";
import { formatPaise } from "@/lib/money";
import { claimReaders, claimWriters, hasRole } from "@/lib/roles";
import { formatTime } from "@/lib/time";
import { LIST_LIMIT, listClaims } from "@/server/claims";
import { requirePage } from "@/server/session";

export default async function ClaimsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const user = await requirePage(claimReaders);
  const { q, status } = await searchParams;
  const chosen = Object.values(ClaimStatus).find((value) => value === status);
  const [claims, t, locale] = await Promise.all([listClaims({ q, status: chosen }), getTranslations(), getLocale()]);

  return (
    <>
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">{t("nav.claims")}</h1>
        {hasRole(user.role, claimWriters) && (
          <Button asChild>
            <Link href="/claims/new">{t("claim.new")}</Link>
          </Button>
        )}
      </div>
      <form className="flex flex-wrap gap-2" role="search">
        <Input name="q" defaultValue={q} placeholder={t("claim.search")} aria-label={t("claim.search")} className="flex-1 basis-56" />
        <Select name="status" defaultValue={chosen ?? ""} aria-label={t("fields.status")} className="w-auto">
          <option value="">{t("claim.allStatuses")}</option>
          {Object.values(ClaimStatus).map((value) => (
            <option key={value} value={value}>
              {t(`status.${value}`)}
            </option>
          ))}
        </Select>
        <Button type="submit" variant="outline">
          {t("claim.find")}
        </Button>
      </form>
      {claims.length === 0 && <p className="text-muted-foreground">{t("claim.none")}</p>}
      <ul className="flex flex-col divide-y">
        {claims.map((claim) => (
          <li key={claim.id}>
            <Link href={`/claims/${claim.id}`} className="flex flex-wrap justify-between gap-x-4 py-3 hover:bg-muted">
              <span className="font-semibold">
                {claim.claimNo} · {claim.patient.name}
              </span>
              <span className="text-sm font-medium text-primary">{t(`status.${claim.status}`)}</span>
              <span className="w-full text-sm text-muted-foreground">
                {claim.payer.name} · {formatPaise(claim.estimatedPaise)} · {formatTime(claim.createdAt, locale)}
              </span>
            </Link>
          </li>
        ))}
      </ul>
      {claims.length === LIST_LIMIT && <p className="text-sm text-muted-foreground">{t("claim.limited", { count: LIST_LIMIT })}</p>}
    </>
  );
}
