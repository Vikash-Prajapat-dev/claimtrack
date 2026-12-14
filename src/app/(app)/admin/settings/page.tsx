import { getTranslations } from "next-intl/server";
import { saveSettings } from "@/app/actions";
import { ActionForm } from "@/components/action-form";
import { Field, Input, Textarea } from "@/components/ui/field";
import { adminOnly } from "@/lib/roles";
import { requirePage } from "@/server/session";
import { getSettings } from "@/server/settings";

const numbers = [
  ["defaultPreauthMinutes", 10080],
  ["defaultFinalauthMinutes", 10080],
  ["amberAtPercent", 99],
] as const;

export default async function SettingsPage() {
  await requirePage(adminOnly);
  const [settings, t] = await Promise.all([getSettings(), getTranslations()]);

  return (
    <>
      <h1 className="text-2xl font-bold">{t("nav.settings")}</h1>
      <ActionForm action={saveSettings} submitLabel={t("common.save")}>
        <h2 className="text-lg font-semibold">{t("settings.deadlines")}</h2>
        <p className="text-sm text-muted-foreground">{t("settings.deadlinesHint")}</p>
        {numbers.map(([name, max]) => (
          <Field key={name} label={t(`fields.${name}`)}>
            <Input name={name} type="number" min={1} max={max} defaultValue={settings[name]} required />
          </Field>
        ))}
        <label className="flex items-center gap-2 text-sm font-medium">
          <input type="checkbox" name="queryStopsClock" defaultChecked={settings.queryStopsClock} className="size-4" />
          {t("fields.queryStopsClock")}
        </label>
        <h2 className="mt-4 text-lg font-semibold">{t("settings.checklist")}</h2>
        <Field label={t("fields.checklistTemplate")} hint={t("settings.checklistHint")}>
          <Textarea name="checklistTemplate" rows={8} defaultValue={settings.checklistTemplate.join("\n")} required />
        </Field>
      </ActionForm>
    </>
  );
}
