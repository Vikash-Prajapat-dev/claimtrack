import { useTranslations } from "next-intl";
import { Field, Input, Select, Textarea } from "@/components/ui/field";

export function PaymentFields({ reasons, noteRequired }: { reasons: { code: string; label: string }[]; noteRequired?: boolean }) {
  const t = useTranslations();
  return (
    <>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t("fields.amountReceived")}>
          <Input name="amountPaise" inputMode="decimal" required />
        </Field>
        <Field label={t("fields.tdsPaise")} hint={t("payments.tdsHint")}>
          <Input name="tdsPaise" inputMode="decimal" />
        </Field>
        <Field label={t("fields.deductionsPaise")}>
          <Input name="deductionsPaise" inputMode="decimal" />
        </Field>
        <Field label={t("fields.deductionReason")} hint={t("payments.reasonHint")}>
          <Select name="deductionReason" defaultValue="">
            <option value="">{t("payments.noDeduction")}</option>
            {reasons.map((reason) => (
              <option key={reason.code} value={reason.code}>
                {reason.label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t("fields.reference")}>
          <Input name="reference" maxLength={80} autoComplete="off" />
        </Field>
      </div>
      <Field label={t("fields.at")} hint={t("claim.atHint")}>
        <Input name="at" type="datetime-local" />
      </Field>
      <Field label={t("fields.note")} hint={t("claim.noteHint")}>
        <Textarea name="note" rows={2} maxLength={500} required={noteRequired} />
      </Field>
    </>
  );
}
