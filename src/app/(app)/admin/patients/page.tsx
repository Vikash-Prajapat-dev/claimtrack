import { getTranslations } from "next-intl/server";
import { erasePatientData } from "@/app/actions";
import { ActionForm } from "@/components/action-form";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/field";
import { adminOnly } from "@/lib/roles";
import { findPatients } from "@/server/patients";
import { requirePage } from "@/server/session";

export default async function PatientsPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  await requirePage(adminOnly);
  const { q = "" } = await searchParams;
  const [patients, t] = await Promise.all([findPatients(q), getTranslations()]);

  return (
    <>
      <h1 className="text-2xl font-bold">{t("nav.patients")}</h1>
      <p className="text-sm text-muted-foreground">{t("patients.hint")}</p>
      <form className="flex gap-2" role="search">
        <Input name="q" defaultValue={q} aria-label={t("patients.search")} placeholder={t("patients.search")} />
        <Button type="submit" variant="outline">
          {t("claim.find")}
        </Button>
      </form>
      {q && patients.length === 0 && <p className="text-muted-foreground">{t("patients.none")}</p>}
      {patients.map((patient) => (
        <Card key={patient.id}>
          <CardContent className="flex flex-col gap-3">
            <p className="font-semibold">
              {patient.name}
              {patient.phone && ` · ${patient.phone}`}
            </p>
            <p className="text-sm text-muted-foreground">
              {patient.claims.map((claim) => `${claim.claimNo} (${t(`status.${claim.status}`)})`).join(", ")}
            </p>
            <Button asChild variant="outline" className="self-start">
              <a href={`/api/patients/${patient.id}/export`} download>
                {t("patients.export")}
              </a>
            </Button>
            <details>
              <summary className="cursor-pointer text-sm font-semibold text-destructive">{t("patients.erase")}</summary>
              <ActionForm
                action={erasePatientData.bind(null, patient.id)}
                submitLabel={t("patients.erase")}
                className="mt-2"
              >
                <label className="flex items-start gap-2 text-sm">
                  <input type="checkbox" name="confirm" required className="mt-0.5 size-4 shrink-0" />
                  {t("patients.confirm")}
                </label>
              </ActionForm>
            </details>
          </CardContent>
        </Card>
      ))}
    </>
  );
}
