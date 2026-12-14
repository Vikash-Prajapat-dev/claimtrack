"use server";

// Server actions behind the forms. Each one checks the role on the server before doing anything.
import { AuthError, CredentialsSignin } from "next-auth";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import type { FormState } from "@/lib/form-state";
import { resolveLocale } from "@/lib/locale";
import { adminOnly } from "@/lib/roles";
import { hospitalSettingsSchema } from "@/lib/settings";
import { signIn, signOut } from "@/server/auth";
import { toAppError } from "@/server/errors";
import { createPayer, updatePayer } from "@/server/payers";
import { createReasonCode, updateReasonCode } from "@/server/reason-codes";
import { authorise, type CurrentUser } from "@/server/session";
import { updateSettings } from "@/server/settings";
import { createUser, resetPassword, updateUser } from "@/server/users";

const text = (form: FormData, key: string) => String(form.get(key) ?? "");
const pick = (form: FormData, ...keys: string[]) => Object.fromEntries(keys.map((key) => [key, text(form, key)]));

async function asAdmin(work: (user: CurrentUser) => Promise<unknown>): Promise<FormState> {
  try {
    await work(await authorise(adminOnly));
  } catch (error) {
    const { code, field } = toAppError(error);
    return { status: "error", code, field };
  }
  revalidatePath("/", "layout");
  return { status: "ok" };
}

export async function logIn(_state: FormState, form: FormData): Promise<FormState> {
  try {
    await signIn("credentials", { ...pick(form, "phone", "password"), redirectTo: "/home" });
    return { status: "ok" };
  } catch (error) {
    // Success arrives here too, as Next's redirect, and must be thrown on.
    if (!(error instanceof AuthError)) throw error;
    const limited = error instanceof CredentialsSignin && error.code === "rate_limited";
    return { status: "error", code: limited ? "RATE_LIMITED" : "BAD_LOGIN" };
  }
}

export async function logOut() {
  await signOut({ redirectTo: "/login" });
}

export async function setLocale(form: FormData) {
  (await cookies()).set("locale", resolveLocale(text(form, "locale")), {
    path: "/",
    maxAge: 365 * 24 * 60 * 60,
    sameSite: "lax",
  });
  revalidatePath("/", "layout");
}

export async function addPayer(_state: FormState, form: FormData) {
  return asAdmin((user) =>
    createPayer(user.id, {
      ...pick(form, "name", "kind", "contact", "notes"),
      // Left empty, the hospital's default deadlines apply.
      preauthMinutes: text(form, "preauthMinutes") || undefined,
      finalauthMinutes: text(form, "finalauthMinutes") || undefined,
    }),
  );
}

export async function savePayer(id: string, _state: FormState, form: FormData) {
  return asAdmin((user) =>
    updatePayer(user.id, id, pick(form, "name", "kind", "preauthMinutes", "finalauthMinutes", "contact", "notes")),
  );
}

export async function addReasonCode(_state: FormState, form: FormData) {
  return asAdmin((user) => createReasonCode(user.id, pick(form, "kind", "code", "label")));
}

export async function saveReasonCode(id: string, _state: FormState, form: FormData) {
  return asAdmin((user) => updateReasonCode(user.id, id, pick(form, "label")));
}

export async function saveSettings(_state: FormState, form: FormData) {
  return asAdmin(async (user) =>
    updateSettings(
      user.id,
      hospitalSettingsSchema.parse({
        ...pick(form, "defaultPreauthMinutes", "defaultFinalauthMinutes", "amberAtPercent"),
        queryStopsClock: form.get("queryStopsClock") === "on",
        checklistTemplate: text(form, "checklistTemplate")
          .split("\n")
          .map((line) => line.trim())
          .filter(Boolean),
      }),
    ),
  );
}

export async function addUser(_state: FormState, form: FormData) {
  return asAdmin((user) => createUser(user.id, pick(form, "name", "phone", "role", "password")));
}

export async function saveUser(id: string, _state: FormState, form: FormData) {
  return asAdmin((user) =>
    updateUser(user.id, id, { ...pick(form, "name", "role"), active: form.get("active") === "on" }),
  );
}

export async function setUserPassword(id: string, _state: FormState, form: FormData) {
  return asAdmin((user) => resetPassword(user.id, id, pick(form, "password")));
}
