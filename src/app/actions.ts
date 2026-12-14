"use server";

// Server actions behind the forms. Each one checks the role on the server before doing anything.
import type { Role } from "@prisma/client";
import { AuthError, CredentialsSignin } from "next-auth";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { isDemoMode } from "@/lib/demo";
import type { FormState } from "@/lib/form-state";
import { resolveLocale } from "@/lib/locale";
import { parseLocalTime } from "@/lib/time";
import { rupeesToPaise } from "@/lib/money";
import { adminOnly, billingOnly, claimWriters, deskOnly } from "@/lib/roles";
import { hospitalSettingsSchema } from "@/lib/settings";
import { signIn, signOut } from "@/server/auth";
import { addEvent, addPayment, createClaim, setDischarge } from "@/server/claims";
import { attachDocument, markDocument } from "@/server/documents";
import { AppError, toAppError } from "@/server/errors";
import { createPayer, updatePayer } from "@/server/payers";
import { createReasonCode, updateReasonCode } from "@/server/reason-codes";
import { erasePatient } from "@/server/retention";
import { demoUsers } from "@/server/seed-data";
import { authorise, type CurrentUser } from "@/server/session";
import { updateSettings } from "@/server/settings";
import { createUser, resetPassword, updateUser } from "@/server/users";

const text = (form: FormData, key: string) => String(form.get(key) ?? "");
const pick = (form: FormData, ...keys: string[]) => Object.fromEntries(keys.map((key) => [key, text(form, key)]));

const asAdmin = (work: (user: CurrentUser) => Promise<unknown>) => asRole(adminOnly, work);

async function asRole(allowed: readonly Role[], work: (user: CurrentUser) => Promise<unknown>): Promise<FormState> {
  try {
    await work(await authorise(allowed));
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

/** One-click entry to the public demo. Does nothing anywhere else. */
export async function demoLogIn(role: Role, state: FormState): Promise<FormState> {
  const user = demoUsers.find((candidate) => candidate.role === role);
  if (!isDemoMode() || !user) return { status: "error", code: "FORBIDDEN" };
  const form = new FormData();
  form.set("phone", user.phone);
  form.set("password", process.env.SEED_PASSWORD ?? "");
  return logIn(state, form);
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

/** Turns what was typed into the shape the API takes, naming the field if it cannot be read. */
function read<T>(form: FormData, field: string, convert: (value: string) => T): T | null {
  const value = text(form, field).trim();
  if (!value) return null;
  try {
    return convert(value);
  } catch {
    throw new AppError("INVALID_INPUT", "Cannot read this value", field);
  }
}
const paiseField = (form: FormData, field: string) => read(form, field, (v) => rupeesToPaise(v.replaceAll(",", "")).toString());
const timeField = (form: FormData, field: string) => read(form, field, (v) => parseLocalTime(v).toISOString());

export async function addClaim(_state: FormState, form: FormData): Promise<FormState> {
  let claimId = "";
  const result = await asRole(claimWriters, async (user) => {
    const claim = await createClaim(user.id, {
      ...pick(form, "patientName", "patientPhone", "payerId", "policyNo", "tpaRef", "doctor", "procedure"),
      age: read(form, "age", Number),
      sex: text(form, "sex") || null,
      estimatedPaise: paiseField(form, "estimatedPaise") ?? "",
      admittedAt: timeField(form, "admittedAt"),
      consent: form.get("consent") === "on",
    });
    claimId = claim.id;
  });
  if (result.status === "ok") redirect(`/claims/${claimId}`);
  return result;
}

export async function addClaimEvent(claimId: string, correctsId: string | null, _state: FormState, form: FormData) {
  return asRole(claimWriters, async (user) =>
    addEvent(user.id, claimId, {
      kind: text(form, "kind"),
      at: timeField(form, "at"),
      amountPaise: paiseField(form, "amountPaise"),
      reasonCode: text(form, "reasonCode") || null,
      note: text(form, "note"),
      correctsId,
    }),
  );
}

export async function setDocumentReceived(claimId: string, itemId: string, received: boolean) {
  return asRole(deskOnly, (user) => markDocument(user.id, claimId, itemId, { received }));
}

export async function uploadDocument(claimId: string, itemId: string, _state: FormState, form: FormData) {
  return asRole(deskOnly, (user) => attachDocument(user.id, claimId, itemId, form.get("file")));
}

export async function addClaimPayment(claimId: string, correctsId: string | null, _state: FormState, form: FormData) {
  return asRole(billingOnly, async (user) =>
    addPayment(user.id, claimId, {
      at: timeField(form, "at"),
      amountPaise: paiseField(form, "amountPaise") ?? "0",
      deductionsPaise: paiseField(form, "deductionsPaise") ?? "0",
      deductionReason: text(form, "deductionReason") || null,
      tdsPaise: paiseField(form, "tdsPaise") ?? "0",
      reference: text(form, "reference"),
      note: text(form, "note"),
      correctsId,
    }),
  );
}

export async function saveDischarge(claimId: string, _state: FormState, form: FormData) {
  return asRole(claimWriters, (user) => setDischarge(user.id, claimId, { dischargedAt: timeField(form, "dischargedAt") }));
}

export async function erasePatientData(patientId: string, _state: FormState, form: FormData) {
  return asAdmin(async (user) => {
    if (form.get("confirm") !== "on") throw new AppError("INVALID_INPUT", "Tick the box first", "confirm");
    await erasePatient(user.id, patientId);
  });
}
