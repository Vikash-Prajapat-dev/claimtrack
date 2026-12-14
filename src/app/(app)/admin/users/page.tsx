import { getTranslations } from "next-intl/server";
import { addUser, saveUser, setUserPassword } from "@/app/actions";
import { ActionForm } from "@/components/action-form";
import { Card, CardContent } from "@/components/ui/card";
import { Field, Input, Select } from "@/components/ui/field";
import { adminOnly, allRoles } from "@/lib/roles";
import { requirePage } from "@/server/session";
import { listUsers } from "@/server/users";

export default async function UsersPage() {
  await requirePage(adminOnly);
  const [users, t] = await Promise.all([listUsers(), getTranslations()]);

  const roleSelect = (value?: string) => (
    <Field label={t("fields.role")}>
      <Select name="role" defaultValue={value ?? "DESK"}>
        {allRoles.map((role) => (
          <option key={role} value={role}>
            {t(`roles.${role}`)}
          </option>
        ))}
      </Select>
    </Field>
  );
  const passwordField = (
    <Field label={t("fields.password")} hint={t("users.passwordHint")}>
      <Input name="password" type="password" autoComplete="new-password" minLength={10} required />
    </Field>
  );

  return (
    <>
      <h1 className="text-2xl font-bold">{t("nav.users")}</h1>
      <Card>
        <CardContent className="flex flex-col gap-4">
          <h2 className="font-semibold">{t("users.add")}</h2>
          <ActionForm action={addUser} submitLabel={t("common.add")} resetOnSuccess>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label={t("fields.name")}>
                <Input name="name" required maxLength={120} autoComplete="off" />
              </Field>
              <Field label={t("fields.phone")} hint={t("users.phoneHint")}>
                <Input name="phone" type="tel" required autoComplete="off" />
              </Field>
              {roleSelect()}
              {passwordField}
            </div>
          </ActionForm>
        </CardContent>
      </Card>
      {users.map((user) => (
        <details key={user.id} className="rounded-xl border p-4">
          <summary className="cursor-pointer">
            <span className="font-semibold">{user.name}</span>
            <span className="block text-sm text-muted-foreground">
              {user.phone} · {t(`roles.${user.role}`)}
              {!user.active && ` · ${t("users.inactive")}`}
            </span>
          </summary>
          <ActionForm action={saveUser.bind(null, user.id)} submitLabel={t("common.save")} className="mt-4">
            <Field label={t("fields.name")}>
              <Input name="name" defaultValue={user.name} required maxLength={120} />
            </Field>
            {roleSelect(user.role)}
            <label className="flex items-center gap-2 text-sm font-medium">
              <input type="checkbox" name="active" defaultChecked={user.active} className="size-4" />
              {t("fields.active")}
            </label>
          </ActionForm>
          <ActionForm
            action={setUserPassword.bind(null, user.id)}
            submitLabel={t("users.resetPassword")}
            resetOnSuccess
            className="mt-4 border-t pt-4"
          >
            {passwordField}
          </ActionForm>
        </details>
      ))}
    </>
  );
}
