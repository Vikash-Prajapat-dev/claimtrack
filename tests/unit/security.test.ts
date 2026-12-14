import { beforeEach, describe, expect, it, vi } from "vitest";
import { createRateLimiter } from "@/lib/rate-limit";
import { normalisePhone, userCreateSchema } from "@/lib/validation";
import { hashPassword, verifyPassword } from "@/server/password";
import { updateUser } from "@/server/users";

const db = vi.hoisted(() => ({
  user: { update: vi.fn(), count: vi.fn() },
  auditLog: { create: vi.fn() },
  $transaction: vi.fn(),
}));
vi.mock("@/lib/prisma", () => ({ prisma: db }));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));

describe("login rate limit", () => {
  it("blocks after the fifth attempt and opens again after the window", () => {
    const limiter = createRateLimiter(5, 1000);
    for (let i = 0; i < 4; i++) limiter.record("a", 0);
    expect(limiter.isBlocked("a", 0)).toBe(false);
    limiter.record("a", 0);
    expect(limiter.isBlocked("a", 999)).toBe(true);
    expect(limiter.isBlocked("b", 999)).toBe(false);
    expect(limiter.isBlocked("a", 1000)).toBe(false);
  });

  it("forgets the count after a successful login", () => {
    const limiter = createRateLimiter(1, 1000);
    limiter.record("a", 0);
    limiter.reset("a");
    expect(limiter.isBlocked("a", 0)).toBe(false);
  });
});

describe("input rules", () => {
  it.each(["9000000001", "+91 90000-00001", "09000000001", "919000000001"])("reads %s as one number", (value) => {
    expect(normalisePhone(value)).toBe("9000000001");
  });

  it.each(["short", "x".repeat(73), "क".repeat(25)])("refuses the password %s", (password) => {
    const user = { name: "A", phone: "9000000009", role: "DESK", password };
    expect(userCreateSchema.safeParse(user).success).toBe(false);
  });
});

describe("passwords", () => {
  it("are hashed with bcrypt cost 12 and verified", async () => {
    const hash = await hashPassword("correct horse battery");
    expect(hash).toMatch(/^\$2[aby]\$12\$/);
    expect(await verifyPassword("correct horse battery", hash)).toBe(true);
    expect(await verifyPassword("wrong", hash)).toBe(false);
    expect(await verifyPassword("no-such-user", undefined)).toBe(false);
  }, 30_000);
});

describe("user changes", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    db.$transaction.mockImplementation(async (work: (tx: typeof db) => unknown) => work(db));
    db.user.update.mockResolvedValue({ id: "u1" });
  });
  const demote = { name: "A", role: "DESK", active: true };

  it("never leaves the hospital without an active admin", async () => {
    db.user.count.mockResolvedValue(0);
    await expect(updateUser("u1", "u1", demote)).rejects.toMatchObject({ code: "LAST_ADMIN" });
    expect(db.auditLog.create).not.toHaveBeenCalled();
  });

  it("saves when another admin remains", async () => {
    db.user.count.mockResolvedValue(1);
    await expect(updateUser("u1", "u2", demote)).resolves.toEqual({ id: "u1" });
    expect(db.auditLog.create).toHaveBeenCalled();
  });
});
