import { z } from "zod";

const minutes = z.coerce.number().int().min(1).max(10_080);

// Stored in Hospital.settings. Deadlines are settings, not constants; these are only defaults.
export const hospitalSettingsSchema = z.object({
  defaultPreauthMinutes: minutes.default(60),
  defaultFinalauthMinutes: minutes.default(180),
  amberAtPercent: z.coerce.number().int().min(1).max(99).default(75),
  queryStopsClock: z.boolean().default(true),
  checklistTemplate: z
    .array(z.string().trim().min(1).max(120))
    .min(1)
    .max(30)
    .transform((names) => [...new Set(names)])
    .default(["ID proof", "Policy card", "Doctor's note", "Investigation reports", "Discharge summary"]),
});

export type HospitalSettings = z.infer<typeof hospitalSettingsSchema>;
