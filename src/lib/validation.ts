// Input shapes shared by the API routes and the server actions.
import { z } from "zod";

/** Accepts "+91 90000-00001", "090000 00001" or "9000000001" and keeps the 10 digits. */
export function normalisePhone(value: string): string {
  const digits = value.replace(/[\s()-]/g, "");
  return digits.replace(/^(\+91|91(?=\d{10}$)|0(?=\d{10}$))/, "");
}

const phone = z
  .string()
  .max(20)
  .transform(normalisePhone)
  .pipe(z.string().regex(/^\d{10}$/));

// bcrypt only reads the first 72 bytes, so longer passwords are refused rather than cut.
const password = z
  .string()
  .min(10)
  .refine((value) => new TextEncoder().encode(value).length <= 72);

const name = z.string().trim().min(1).max(120);
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((value) => value || null)
    .nullish();

/** One week is far beyond any real authorisation window, so larger values are typing mistakes. */
const minutes = z.coerce.number().int().min(1).max(10_080);

export const loginSchema = z.object({ phone, password: z.string().min(1).max(200) });

const payerShape = {
  name,
  kind: z.enum(["INSURER", "TPA", "GOVT_SCHEME"]),
  preauthMinutes: minutes,
  finalauthMinutes: minutes,
  contact: optionalText(200),
  notes: optionalText(1000),
};

/** Minutes left out on create are filled from the hospital's default deadlines. */
export const payerCreateSchema = z.strictObject({
  ...payerShape,
  preauthMinutes: minutes.optional(),
  finalauthMinutes: minutes.optional(),
});
export const payerUpdateSchema = z
  .strictObject(payerShape)
  .partial()
  .refine((value) => Object.keys(value).length > 0);

const reasonLabel = z.string().trim().min(1).max(200);

export const reasonCodeCreateSchema = z.strictObject({
  kind: z.enum(["QUERY", "REJECTION", "DEDUCTION"]),
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9_]{2,40}$/),
  label: reasonLabel,
});
// Kind and code never change: recorded claim events refer to them.
export const reasonCodeUpdateSchema = z.strictObject({ label: reasonLabel });

export const userCreateSchema = z.strictObject({
  name,
  phone,
  role: z.enum(["ADMIN", "DESK", "BILLING", "MANAGER"]),
  password,
});
export const userUpdateSchema = z.strictObject({
  name,
  role: z.enum(["ADMIN", "DESK", "BILLING", "MANAGER"]),
  active: z.boolean(),
});
export const passwordResetSchema = z.strictObject({ password });

const paise = z
  .union([z.number().int().nonnegative(), z.string().regex(/^\d{1,13}$/)])
  .transform((value) => BigInt(value));
const instant = z.iso.datetime({ offset: true }).transform((value) => new Date(value));

export const claimCreateSchema = z.strictObject({
  patientName: name,
  patientPhone: z.union([z.literal("").transform(() => null), phone]).nullish(),
  age: z.number().int().min(0).max(130).nullish(),
  sex: z.enum(["F", "M", "O"]).nullish(),
  payerId: z.string().min(1),
  policyNo: z.string().trim().min(1).max(60),
  tpaRef: optionalText(60),
  doctor: optionalText(120),
  procedure: optionalText(200),
  estimatedPaise: paise,
  admittedAt: instant.nullish(),
  // DPDP Act: the patient is told at registration that these details are recorded.
  consent: z.literal(true),
});

/** Payments are not here: they carry deductions and go through their own route. */
export const recordableKinds = [
  "PRE_AUTH_SENT",
  "QUERY_RAISED",
  "QUERY_ANSWERED",
  "PRE_AUTH_APPROVED",
  "PRE_AUTH_REJECTED",
  "ENHANCEMENT_REQUESTED",
  "FINAL_BILL_SENT",
  "FINAL_AUTH_APPROVED",
  "FINAL_AUTH_REJECTED",
  "CLOSED",
] as const;

const amountKinds = ["PRE_AUTH_APPROVED", "ENHANCEMENT_REQUESTED", "FINAL_BILL_SENT", "FINAL_AUTH_APPROVED"];
export const needsAmount = (kind: string) => amountKinds.includes(kind);
export const reasonKindFor = (kind: string) =>
  kind === "QUERY_RAISED" ? ("QUERY" as const) : kind.endsWith("_REJECTED") ? ("REJECTION" as const) : null;

export const eventCreateSchema = z
  .strictObject({
    kind: z.enum(recordableKinds),
    /** When it happened. Left out, it is now. */
    at: instant.nullish(),
    amountPaise: paise.nullish(),
    reasonCode: z.string().max(40).nullish(),
    note: optionalText(500),
    correctsId: z.string().min(1).nullish(),
  })
  .superRefine((event, context) => {
    const require = (missing: boolean, path: string) => {
      if (missing) context.addIssue({ code: "custom", path: [path], message: "Required for this entry" });
    };
    require(needsAmount(event.kind) && !event.amountPaise, "amountPaise");
    require(reasonKindFor(event.kind) !== null && !event.reasonCode, "reasonCode");
    require(Boolean(event.correctsId) && !event.note, "note");
  });

export const checklistUpdateSchema = z.strictObject({ received: z.boolean() });

export const paymentCreateSchema = z
  .strictObject({
    /** When the money arrived. Left out, it is now. */
    at: instant.nullish(),
    amountPaise: paise,
    deductionsPaise: paise.default(0n),
    deductionReason: z.string().max(40).nullish(),
    tdsPaise: paise.default(0n),
    reference: optionalText(80),
    note: optionalText(500),
    correctsId: z.string().min(1).nullish(),
  })
  .superRefine((payment, context) => {
    const require = (missing: boolean, path: string) => {
      if (missing) context.addIssue({ code: "custom", path: [path], message: "Required for this entry" });
    };
    require(payment.amountPaise + payment.deductionsPaise + payment.tdsPaise === 0n, "amountPaise");
    require(payment.deductionsPaise > 0n && !payment.deductionReason, "deductionReason");
    require(Boolean(payment.correctsId) && !payment.note, "note");
  });

export const dischargeSchema = z.strictObject({ dischargedAt: instant.nullish() });
