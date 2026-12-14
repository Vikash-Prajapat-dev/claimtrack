import { getTranslations } from "next-intl/server";
import { addReasonCode, saveReasonCode } from "@/app/actions";
import { ActionForm } from "@/components/action-form";
import { Card, CardContent } from "@/components/ui/card";
import { Field, Input, Select } from "@/components/ui/field";
import { adminOnly } from "@/lib/roles";
import { listReasonCodes } from "@/server/reason-codes";
import { requirePage } from "@/server/session";

const kinds = ["QUERY", "REJECTION", "DEDUCTION"] as const;

export default async function ReasonCodesPage() {
  await requirePage(adminOnly);
  const [reasons, t] = await Promise.all([listReasonCodes(), getTranslations()]);

  return (
    <>
      <h1 className="text-2xl font-bold">{t("nav.reasonCodes")}</h1>
      <Card>
        <CardContent className="flex flex-col gap-4">
          <h2 className="font-semibold">{t("reasons.add")}</h2>
          <ActionForm action={addReasonCode} submitLabel={t("common.add")} resetOnSuccess>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label={t("fields.kind")}>
                <Select name="kind">
                  {kinds.map((kind) => (
                    <option key={kind} value={kind}>
                      {t(`reasons.kinds.${kind}`)}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label={t("fields.code")} hint={t("reasons.codeHint")}>
                <Input name="code" required maxLength={40} />
              </Field>
            </div>
            <Field label={t("fields.label")}>
              <Input name="label" required maxLength={200} />
            </Field>
          </ActionForm>
        </CardContent>
      </Card>
      {kinds.map((kind) => (
        <section key={kind} className="flex flex-col gap-4">
          <h2 className="text-lg font-semibold">{t(`reasons.kinds.${kind}`)}</h2>
          {reasons
            .filter((reason) => reason.kind === kind)
            .map((reason) => (
              <ActionForm
                key={reason.id}
                action={saveReasonCode.bind(null, reason.id)}
                submitLabel={t("common.save")}
                className="border-b pb-4"
              >
                <Field label={reason.code}>
                  <Input name="label" defaultValue={reason.label} required maxLength={200} />
                </Field>
              </ActionForm>
            ))}
        </section>
      ))}
    </>
  );
}
