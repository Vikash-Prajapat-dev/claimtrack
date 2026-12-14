import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { demoLogIn, logIn } from "@/app/actions";
import { ActionForm } from "@/components/action-form";
import { LanguageToggle } from "@/components/language-toggle";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Field, Input } from "@/components/ui/field";
import { isDemoMode } from "@/lib/demo";
import { allRoles } from "@/lib/roles";
import { getCurrentUser } from "@/server/session";

export default async function LoginPage() {
  if (await getCurrentUser()) redirect("/home");
  const t = await getTranslations();
  return (
    <main className="mx-auto flex min-h-screen max-w-sm flex-col justify-center gap-4 px-6 py-12">
      <div className="flex justify-end">
        <LanguageToggle />
      </div>
      {isDemoMode() && (
        <Card>
          <CardContent className="flex flex-col gap-2">
            <h2 className="font-semibold">{t("demo.pick")}</h2>
            {allRoles.map((role) => (
              <ActionForm key={role} action={demoLogIn.bind(null, role)} submitLabel={t("demo.enter", { role: t(`roles.${role}`) })}>
                {null}
              </ActionForm>
            ))}
          </CardContent>
        </Card>
      )}
      <Card>
        <CardHeader>
          <p className="text-sm font-semibold text-primary">ClaimTrack</p>
          <h1 className="text-2xl font-bold">{t("login.title")}</h1>
        </CardHeader>
        <CardContent>
          <ActionForm action={logIn} submitLabel={t("login.submit")}>
            <Field label={t("fields.phone")}>
              <Input name="phone" type="tel" inputMode="numeric" autoComplete="username" required />
            </Field>
            <Field label={t("fields.password")}>
              <Input name="password" type="password" autoComplete="current-password" required />
            </Field>
          </ActionForm>
        </CardContent>
      </Card>
    </main>
  );
}
