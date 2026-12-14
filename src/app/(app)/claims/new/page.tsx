import { getTranslations } from "next-intl/server";
import { addClaim } from "@/app/actions";
import { ActionForm } from "@/components/action-form";
import { Field, Input, Select } from "@/components/ui/field";
import { claimWriters } from "@/lib/roles";
import { listPayers } from "@/server/payers";
import { requirePage } from "@/server/session";

export default async function NewClaimPage() {
  await requirePage(claimWriters);
  const [payers, t] = await Promise.all([listPayers(), getTranslations()]);
  const text = (name: string, maxLength: number, required = false) => (
    <Field label={t(`fields.${name}`)}>
      <Input name={name} maxLength={maxLength} required={required} autoComplete="off" />
    </Field>
  );

  return (
    <>
      <h1 className="text-2xl font-bold">{t("claim.new")}</h1>
      <ActionForm action={addClaim} submitLabel={t("claim.create")}>
        <h2 className="text-lg font-semibold">{t("claim.patient")}</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          {text("patientName", 120, true)}
          <Field label={t("fields.patientPhone")} hint={t("users.phoneHint")}>
            <Input name="patientPhone" type="tel" autoComplete="off" />
          </Field>
          <Field label={t("fields.age")}>
            <Input name="age" type="number" min={0} max={130} />
          </Field>
          <Field label={t("fields.sex")}>
            <Select name="sex" defaultValue="">
              <option value="">{t("claim.notGiven")}</option>
              {(["F", "M", "O"] as const).map((sex) => (
                <option key={sex} value={sex}>
                  {t(`sex.${sex}`)}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        <h2 className="text-lg font-semibold">{t("claim.admission")}</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={t("fields.payerId")}>
            <Select name="payerId" required defaultValue="">
              <option value="" disabled>
                {t("claim.choose")}
              </option>
              {payers.map((payer) => (
                <option key={payer.id} value={payer.id}>
                  {payer.name}
                </option>
              ))}
            </Select>
          </Field>
          {text("policyNo", 60, true)}
          {text("tpaRef", 60)}
          {text("doctor", 120)}
          {text("procedure", 200)}
          <Field label={t("fields.estimatedPaise")}>
            <Input name="estimatedPaise" inputMode="decimal" required />
          </Field>
          <Field label={t("fields.admittedAt")}>
            <Input name="admittedAt" type="datetime-local" />
          </Field>
        </div>
        <label className="flex items-start gap-2 text-sm font-medium">
          <input type="checkbox" name="consent" required className="mt-0.5 size-4 shrink-0" />
          {t("fields.consent")}
        </label>
      </ActionForm>
    </>
  );
}
