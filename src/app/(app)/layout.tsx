import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { logOut } from "@/app/actions";
import { LanguageToggle } from "@/components/language-toggle";
import { Button } from "@/components/ui/button";
import { allRoles, boardReaders, claimReaders, hasRole, reportReaders } from "@/lib/roles";
import { requirePage } from "@/server/session";

// The header only. Each page checks the role itself, because a layout is not re-run on every visit.
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requirePage(allRoles);
  const t = await getTranslations();
  const links = [
    { href: "/home", label: t("nav.home") },
    ...(hasRole(user.role, boardReaders) ? [{ href: "/board", label: t("nav.board") }] : []),
    ...(hasRole(user.role, claimReaders)
      ? [
          { href: "/claims", label: t("nav.claims") },
          { href: "/payments", label: t("nav.payments") },
        ]
      : []),
    ...(hasRole(user.role, reportReaders) ? [{ href: "/reports", label: t("nav.reports") }] : []),
    ...(user.role === "ADMIN"
      ? [
          { href: "/admin/payers", label: t("nav.payers") },
          { href: "/admin/reason-codes", label: t("nav.reasonCodes") },
          { href: "/admin/settings", label: t("nav.settings") },
          { href: "/admin/users", label: t("nav.users") },
          { href: "/admin/patients", label: t("nav.patients") },
          { href: "/admin/audit", label: t("nav.audit") },
        ]
      : []),
  ];

  return (
    <>
      <header className="border-b">
        <div className="mx-auto flex max-w-3xl flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
          <span className="font-bold text-primary">ClaimTrack</span>
          <span className="text-sm text-muted-foreground">
            {user.name} · {t(`roles.${user.role}`)}
          </span>
          <div className="ml-auto flex gap-2">
            <LanguageToggle />
            <form action={logOut}>
              <Button type="submit" variant="ghost" size="sm">
                {t("nav.logOut")}
              </Button>
            </form>
          </div>
          <nav className="flex w-full flex-wrap gap-x-4 gap-y-1 text-sm font-medium">
            {links.map((link) => (
              <Link key={link.href} href={link.href} className="py-1 hover:text-primary">
                {link.label}
              </Link>
            ))}
          </nav>
        </div>
      </header>
      <main className="mx-auto flex max-w-3xl flex-col gap-6 px-4 py-6">{children}</main>
    </>
  );
}
