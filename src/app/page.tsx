import Link from "next/link";
import { useTranslations } from "next-intl";
import { LanguageToggle } from "@/components/language-toggle";
import { Button } from "@/components/ui/button";
import { isDemoMode } from "@/lib/demo";
import { REPO_URL } from "@/lib/links";

const SOURCES = [
  { name: "ThePrint", url: "https://theprint.in/economy/cashless-claims-within-an-hour-and-discharge-from-hospital-in-3-hours-says-irdais-master-circular/2107998" },
  { name: "Upstox", url: "https://upstox.com/news/personal-finance/insurance/how-long-does-cashless-health-insurance-claim-authorisation-take-latest-irdai-rules-and-data/article-185553" },
];

const INSTALL = `git clone ${REPO_URL} claimtrack && cd claimtrack && cp .env.example .env
docker compose up -d
docker compose exec app npx prisma db seed`;

// Invented rows, shaped like the real board.
const EXAMPLE = [
  { claim: "CLM-2026-0042", stage: "preAuth", left: "overdue", style: "border-red-700 bg-red-50 text-red-800" },
  { claim: "CLM-2026-0043", stage: "query", left: "dueSoon", style: "border-amber-700 bg-amber-50 text-amber-900" },
  { claim: "CLM-2026-0039", stage: "finalAuth", left: "onTime", style: "border-teal-700 bg-teal-50 text-teal-900" },
] as const;

const STEPS = [1, 2, 3, 4] as const;
const FEATURES = [1, 2, 3, 4, 5, 6, 7] as const;
const QUESTIONS = [1, 2, 3, 4] as const;

function Section({ id, title, children }: { id?: string; title: string; children: React.ReactNode }) {
  return (
    <section id={id} className="flex flex-col gap-4 border-t pt-8">
      <h2 className="text-2xl font-bold">{title}</h2>
      {children}
    </section>
  );
}

export default function LandingPage() {
  const t = useTranslations("landing");
  const link = "text-primary underline underline-offset-4";

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-10 px-5 py-6">
      <header className="flex items-center justify-between gap-3">
        <p className="text-lg font-bold text-primary">ClaimTrack</p>
        <div className="flex items-center gap-2">
          <LanguageToggle />
          <Button asChild size="sm" variant="ghost">
            <Link href="/login">{t("login")}</Link>
          </Button>
        </div>
      </header>

      <main className="flex flex-col gap-10">
        <div className="flex flex-col gap-5">
          <h1 className="text-4xl font-bold leading-tight sm:text-5xl">{t("headline")}</h1>
          <p className="text-lg text-muted-foreground">{t("sub")}</p>
          <div className="flex flex-wrap gap-3">
            <Button asChild size="lg">
              <Link href="/login">{isDemoMode() ? t("tryDemo") : t("login")}</Link>
            </Button>
            <Button asChild size="lg" variant="outline">
              <a href="#install">{t("install")}</a>
            </Button>
          </div>
          <p className="font-semibold">{t("notice")}</p>
          <figure className="flex flex-col gap-2 rounded-xl border p-4">
            <figcaption className="flex flex-wrap items-baseline justify-between gap-2">
              <span className="font-semibold">{t("exampleTitle")}</span>
              <span className="text-sm text-muted-foreground">{t("exampleNote")}</span>
            </figcaption>
            {EXAMPLE.map((row) => (
              <div key={row.claim} className={`flex flex-wrap justify-between gap-2 rounded-md border-l-4 px-3 py-2 text-sm ${row.style}`}>
                <span>
                  {row.claim} · {t(row.stage)}
                </span>
                <span className="font-bold">{t(row.left)}</span>
              </div>
            ))}
          </figure>
        </div>

        <Section title={t("problemTitle")}>
          <p>{t("rule")}</p>
          <p>{t("data")}</p>
          <ul className="flex list-disc flex-col gap-2 pl-5">
            <li>{t("dataPreAuth")}</li>
            <li>{t("dataFinal")}</li>
          </ul>
          <p className="text-sm">
            {t("sources")}{" "}
            {SOURCES.map((source) => (
              <a key={source.name} href={source.url} className={`${link} mr-3`} rel="noreferrer">
                {source.name}
              </a>
            ))}
          </p>
        </Section>

        <Section title={t("howTitle")}>
          <ol className="grid gap-4 sm:grid-cols-2">
            {STEPS.map((step) => (
              <li key={step} className="rounded-lg border p-4">
                <h3 className="font-semibold">
                  {step}. {t(`step${step}Title`)}
                </h3>
                <p className="text-muted-foreground">{t(`step${step}`)}</p>
              </li>
            ))}
          </ol>
        </Section>

        <Section title={t("featuresTitle")}>
          <ul className="grid gap-4 sm:grid-cols-2">
            {FEATURES.map((feature) => (
              <li key={feature} className="rounded-lg border p-4">
                <h3 className="font-semibold">{t(`f${feature}Title`)}</h3>
                <p className="text-muted-foreground">{t(`f${feature}`)}</p>
              </li>
            ))}
          </ul>
        </Section>

        <Section title={t("whomTitle")}>
          <ul className="list-disc pl-5">
            <li>{t("whom1")}</li>
            <li>{t("whom2")}</li>
            <li>{t("whom3")}</li>
          </ul>
        </Section>

        <Section title={t("privacyTitle")}>
          <p>{t("privacy")}</p>
        </Section>

        <Section id="install" title={t("installTitle")}>
          <p>{t("installNeeds")}</p>
          <pre tabIndex={0} className="overflow-x-auto rounded-lg border bg-muted p-4 text-sm">
            <code>{INSTALL}</code>
          </pre>
          <p>
            <a href={`${REPO_URL}/blob/main/ADMIN_GUIDE.md`} className={link}>
              {t("guide")}
            </a>
          </p>
        </Section>

        <Section title={t("faqTitle")}>
          {QUESTIONS.map((question) => (
            <details key={question} className="rounded-lg border p-4">
              <summary className="cursor-pointer font-semibold">{t(`q${question}`)}</summary>
              <p className="pt-2 text-muted-foreground">{t(`a${question}`)}</p>
            </details>
          ))}
        </Section>
      </main>

      <footer className="flex flex-wrap gap-x-6 gap-y-2 border-t py-6 text-sm text-muted-foreground">
        <a href={REPO_URL} className={link}>
          {t("github")}
        </a>
        <a href={`${REPO_URL}/blob/main/LICENSE`} className={link}>
          {t("licence")}
        </a>
        <span>{t("contact")}</span>
      </footer>
    </div>
  );
}
