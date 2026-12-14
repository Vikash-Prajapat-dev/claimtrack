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
