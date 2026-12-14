import { retentionDays } from "@/lib/retention";
import { runRetention } from "@/server/retention";

const DAY = 24 * 60 * 60_000;

/** Runs a minute after start-up and then once a day, inside the app process. */
export function scheduleRetention() {
  // The public demo holds invented data and is reset instead.
  if (process.env.DEMO_MODE === "true") return;
  const days = retentionDays(process.env.RETENTION_DAYS);
  if (days === null) {
    console.error("RETENTION_DAYS must be a whole number of at least 30. Nothing will be anonymised.");
    return;
  }
  const run = () =>
    runRetention(days).then(
      (count) => console.log(`Retention: anonymised ${count} claims closed more than ${days} days ago.`),
      (error) => console.error("Retention failed; it will run again tomorrow", error),
    );
  setTimeout(run, 60_000).unref();
  setInterval(run, DAY).unref();
}
