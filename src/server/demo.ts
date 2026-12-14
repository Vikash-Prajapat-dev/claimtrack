import { isDemoMode } from "@/lib/demo";
import { AppError } from "@/server/errors";

/** Setup, accounts, files and erasing stay as seeded, so one visitor cannot spoil the demo for the next. */
export function assertNotDemo() {
  if (isDemoMode()) throw new AppError("DEMO_READ_ONLY", "This is switched off in the demo");
}
