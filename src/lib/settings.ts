import { z } from "zod";

// Stored in Hospital.settings. Deadlines are settings, not constants; these are only defaults.
export const hospitalSettingsSchema = z.object({
  defaultPreauthMinutes: z.number().int().positive().default(60),
  defaultFinalauthMinutes: z.number().int().positive().default(180),
  amberAtPercent: z.number().int().min(1).max(99).default(75),
  queryStopsClock: z.boolean().default(true),
  checklistTemplate: z
    .array(z.string().trim().min(1))
    .default(["ID proof", "Policy card", "Doctor's note", "Investigation reports", "Discharge summary"]),
});

export type HospitalSettings = z.infer<typeof hospitalSettingsSchema>;
