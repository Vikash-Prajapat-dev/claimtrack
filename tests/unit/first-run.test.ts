import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PrismaClient } from "@prisma/client";
import { resetAdminPassword, setUpHospital } from "@/server/first-run";

vi.mock("@/server/password", () => ({ hashPassword: async (p: string) => `hashed:${p}` }));
vi.mock("../../src/server/password", () => ({ hashPassword: async (p: string) => `hashed:${p}` }));

const tx = {
  hospital: { count: vi.fn(), create: vi.fn() },
  user: { create: vi.fn(), findUnique: vi.fn(), update: vi.fn() },
  reasonCode: { createMany: vi.fn() },
  claim: { create: vi.fn() },
  payer: { create: vi.fn() },
  auditLog: { create: vi.fn() },
};
const db = { $transaction: (work: (client: typeof tx) => unknown) => work(tx) } as unknown as PrismaClient;
const input = { hospital: "City Care", admin: { name: "Asha", phone: "+91 98765-43210" } };

beforeEach(() => vi.resetAllMocks());

describe("setting up an empty hospital", () => {
  it("creates the hospital, one admin and reason codes, and no sample data", async () => {
    tx.hospital.count.mockResolvedValue(0);
    const login = await setUpHospital(db, input);
    expect(login.phone).toBe("9876543210");
    expect(login.password.length).toBeGreaterThanOrEqual(10);
    expect(tx.user.create).toHaveBeenCalledWith({
      data: { name: "Asha", phone: "9876543210", role: "ADMIN", passwordHash: `hashed:${login.password}` },
    });
    expect(tx.reasonCode.createMany).toHaveBeenCalled();
    expect(tx.claim.create).not.toHaveBeenCalled();
    expect(tx.payer.create).not.toHaveBeenCalled();
  });

  it("never touches a database that already has a hospital", async () => {
    tx.hospital.count.mockResolvedValue(1);
    await expect(setUpHospital(db, input)).rejects.toThrow("already has a hospital");
    expect(tx.user.create).not.toHaveBeenCalled();
  });

  it("refuses a missing name or a bad phone", async () => {
    await expect(setUpHospital(db, { ...input, hospital: "" })).rejects.toThrow();
    await expect(setUpHospital(db, { ...input, admin: { name: "Asha", phone: "123" } })).rejects.toThrow();
  });
});

describe("lost admin password", () => {
  it("gives the admin a new one and records it", async () => {
    tx.user.findUnique.mockResolvedValue({ id: "u1", role: "ADMIN" });
    const login = await resetAdminPassword(db, "09876543210");
    expect(tx.user.update).toHaveBeenCalledWith({
      where: { id: "u1" },
      data: { passwordHash: `hashed:${login.password}`, active: true },
    });
    expect(tx.auditLog.create).toHaveBeenCalled();
  });

  it.each([null, { id: "u2", role: "DESK" }])("changes nothing for %j", async (user) => {
    tx.user.findUnique.mockResolvedValue(user);
    await expect(resetAdminPassword(db, "9876543210")).rejects.toThrow("No admin");
    expect(tx.user.update).not.toHaveBeenCalled();
  });
});
