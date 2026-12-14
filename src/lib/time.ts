// The hospital is in India. Times are stored in UTC and typed and shown in India time, which has no summer time.
const ZONE = "Asia/Kolkata";

/** Reads the value of a datetime-local input, such as "2026-12-14T10:30". */
export function parseLocalTime(value: string): Date {
  const date = new Date(`${value}:00+05:30`);
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value) || Number.isNaN(date.getTime())) {
    throw new RangeError(`Not a date and time: ${JSON.stringify(value)}`);
  }
  return date;
}

/** The start of a day in India, from the value of a date input. */
export function parseDay(value: string): Date {
  return parseLocalTime(`${value}T00:00`);
}

export function formatTime(date: Date, locale: string): string {
  return new Intl.DateTimeFormat(`${locale}-IN`, { timeZone: ZONE, dateStyle: "medium", timeStyle: "short" }).format(date);
}

export const yearInIndia = (date: Date) =>
  Number(new Intl.DateTimeFormat("en-GB", { timeZone: ZONE, year: "numeric" }).format(date));
