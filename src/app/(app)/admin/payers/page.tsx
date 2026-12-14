import type { Payer } from "@prisma/client";
import { getTranslations } from "next-intl/server";
import { addPayer, savePayer } from "@/app/actions";
import { ActionForm } from "@/components/action-form";
import { Card, CardContent } from "@/components/ui/card";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { adminOnly } from "@/lib/roles";
import { listPayers } from "@/server/payers";
import { requirePage } from "@/server/session";
import { getSettings } from "@/server/settings";

const kinds = ["INSURER", "TPA", "GOVT_SCHEME"] as const;

export default async function PayersPage() {
  await requirePage(adminOnly);
  const [payers, settings, t] = await Promise.all([listPayers(), getSettings(), getTranslations()]);

  const fields = (payer?: Payer) => (
    <div className="grid gap-3 sm:grid-cols-2">
      <Field label={t("fields.name")}>
        <Input name="name" defaultValue={payer?.name} required maxLength={120} />
      </Field>
      <Field label={t("fields.kind")}>
        <Select name="kind" defaultValue={payer?.kind}>
          {kinds.map((kind) => (
            <option key={kind} value={kind}>
              {t(`payers.kinds.${kind}`)}
            </option>
          ))}
        </Select>
      </Field>
      <Field label={t("fields.preauthMinutes")}>
        <Input
          name="preauthMinutes"
          type="number"
          min={1}
          max={10080}
          defaultValue={payer?.preauthMinutes}
          placeholder={String(settings.defaultPreauthMinutes)}
          required={Boolean(payer)}
        />
      </Field>
      <Field label={t("fields.finalauthMinutes")}>
        <Input
          name="finalauthMinutes"
          type="number"
          min={1}
          max={10080}
          defaultValue={payer?.finalauthMinutes}
          placeholder={String(settings.defaultFinalauthMinutes)}
          required={Boolean(payer)}
        />
      </Field>
      <Field label={t("fields.contact")}>
        <Input name="contact" defaultValue={payer?.contact ?? ""} maxLength={200} />
      </Field>
      <Field label={t("fields.notes")}>
        <Textarea name="notes" rows={1} defaultValue={payer?.notes ?? ""} maxLength={1000} />
      </Field>
    </div>
  );

  return (
    <>
      <h1 className="text-2xl font-bold">{t("nav.payers")}</h1>
      <Card>
        <CardContent className="flex flex-col gap-4">
          <h2 className="font-semibold">{t("payers.add")}</h2>
          <p className="text-sm text-muted-foreground">{t("payers.defaultsHint")}</p>
          <ActionForm action={addPayer} submitLabel={t("common.add")} resetOnSuccess>
            {fields()}
          </ActionForm>
        </CardContent>
      </Card>
      {payers.map((payer) => (
        <details key={payer.id} className="rounded-xl border p-4">
          <summary className="cursor-pointer">
            <span className="font-semibold">{payer.name}</span>
            <span className="block text-sm text-muted-foreground">
              {t(`payers.kinds.${payer.kind}`)} ·{" "}
              {t("payers.summary", { preauth: payer.preauthMinutes, finalauth: payer.finalauthMinutes })}
            </span>
          </summary>
          <ActionForm action={savePayer.bind(null, payer.id)} submitLabel={t("common.save")} className="mt-4">
            {fields(payer)}
          </ActionForm>
        </details>
      ))}
    </>
  );
}
