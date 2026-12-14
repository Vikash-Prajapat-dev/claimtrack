import { afterEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({ hospital: { findFirst: vi.fn() }, $transaction: vi.fn() }));
vi.mock("@/lib/prisma", () => ({ prisma: db }));

import { GET } from "@/app/api/demo/reset/route";
import { createPayer } from "@/server/payers";
import { createUser, resetPassword } from "@/server/users";
import { erasePatient } from "@/server/retention";
import { updateSettings } from "@/server/settings";

const SECRET = "s".repeat(32);
const reset = (authorization?: string) =>
  GET(new Request("http://localhost/api/demo/reset", { headers: authorization ? { authorization } : {} }));

function demoEnv() {
  vi.stubEnv("DEMO_MODE", "true");
  vi.stubEnv("CRON_SECRET", SECRET);
  vi.stubEnv("SEED_PASSWORD", "a-long-demo-password");
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetAllMocks();
});

describe("demo mode is read-only for setup, accounts and erasing", () => {
  it.each([
    ["createPayer", () => createPayer("u", {})],
    ["createUser", () => createUser("u", {})],
    ["resetPassword", () => resetPassword("u", "id", {})],
    ["updateSettings", () => updateSettings("u", {})],
    ["erasePatient", () => erasePatient("u", "id")],
  ])("%s is refused", async (_name, call) => {
    vi.stubEnv("DEMO_MODE", "true");
    await expect(call()).rejects.toMatchObject({ code: "DEMO_READ_ONLY" });
    expect(db.$transaction).not.toHaveBeenCalled();
  });
});

describe("demo reset", () => {
  const untouched = async (response: Response, status: number) => {
    expect(response.status).toBe(status);
    expect(db.$transaction).not.toHaveBeenCalled();
  };

  it("does not exist outside demo mode, even with the secret", async () => {
    vi.stubEnv("CRON_SECRET", SECRET);
    await untouched(await reset(`Bearer ${SECRET}`), 404);
  });

  it("needs the secret", async () => {
    demoEnv();
    await untouched(await reset(), 401);
    await untouched(await reset("Bearer wrong"), 401);
  });

  it("is closed when the secret is unset or short", async () => {
    demoEnv();
    vi.stubEnv("CRON_SECRET", "");
    await untouched(await reset("Bearer "), 401);
  });

  it("refuses a database that belongs to a real hospital", async () => {
    demoEnv();
    db.hospital.findFirst.mockResolvedValue({ name: "City Care Hospital" });
    await untouched(await reset(`Bearer ${SECRET}`), 409);
  });

  it("resets the demo hospital", async () => {
    demoEnv();
    db.hospital.findFirst.mockResolvedValue({ name: "Demo Hospital" });
    db.$transaction.mockResolvedValue({ payers: 1, claims: 2, users: 4 });
    const response = await reset(`Bearer ${SECRET}`);
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ status: "reset", claims: 2 });
  });
});
