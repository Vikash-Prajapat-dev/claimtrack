export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { scheduleRetention } = await import("@/server/retention-schedule");
    scheduleRetention();
  }
}
