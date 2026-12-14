export const DEFAULT_RETENTION_DAYS = 730;
/** Anything shorter is far more likely a typing mistake than a policy, and erasing cannot be undone. */
const MINIMUM_DAYS = 30;

/** Null means the setting is unusable and nothing may be erased. */
export function retentionDays(value: string | undefined): number | null {
  if (value === undefined || value.trim() === "") return DEFAULT_RETENTION_DAYS;
  const days = Number(value);
  return Number.isInteger(days) && days >= MINIMUM_DAYS ? days : null;
}
