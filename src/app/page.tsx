import Link from "next/link";
import { useTranslations } from "next-intl";
import { LanguageToggle } from "@/components/language-toggle";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

// Placeholder. The full landing page is Phase 6.
export default function HomePage() {
  const t = useTranslations("home");
  return (
    <main className="mx-auto flex min-h-screen max-w-2xl flex-col justify-center gap-6 px-6 py-12">
      <p className="text-sm font-semibold text-primary">ClaimTrack</p>
      <h1 className="text-3xl font-bold sm:text-4xl">{t("headline")}</h1>
      <p className="text-lg text-muted-foreground">{t("sub")}</p>
      <Card>
        <CardHeader>
          <CardTitle className="leading-snug">{t("noticeTitle")}</CardTitle>
          <CardDescription>{t("notice")}</CardDescription>
        </CardHeader>
        <CardContent className="text-sm text-muted-foreground">{t("status")}</CardContent>
      </Card>
      <div className="flex gap-3">
        <Button asChild>
          <Link href="/login">{t("login")}</Link>
        </Button>
        <LanguageToggle />
      </div>
    </main>
  );
}
