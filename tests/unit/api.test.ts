// Every setup route, called as each role. The database and the session cookie are faked.
import { Prisma, type Role } from "@prisma/client";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as payers from "@/app/api/payers/route";
import * as payer from "@/app/api/payers/[id]/route";
import * as reasonCodes from "@/app/api/reason-codes/route";
import * as reasonCode from "@/app/api/reason-codes/[id]/route";
import { passwordVersion } from "@/server/password";

const session = vi.hoisted(() => vi.fn());
const db = vi.hoisted(() => {
  const table = () => ({
    findMany: vi.fn(),
    findFirst: vi.fn(),
    findUnique: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
  });
  const db = {
    user: table(),
    payer: table(),
    reasonCode: table(),
    hospital: table(),
    auditLog: table(),
    $transaction: vi.fn(),
  };
  return db;
});

vi.mock("@/server/auth", () => ({ auth: session }));
vi.mock("@/lib/prisma", () => ({ prisma: db }));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));

function signedInAs(role: Role | null, overrides: { active?: boolean; version?: string } = {}) {
  if (!role) return session.mockResolvedValue(null);
  const user = { id: "u1", name: "Test", role, active: overrides.active ?? true, passwordHash: "hash-now" };
  db.user.findUnique.mockResolvedValue(user);
  session.mockResolvedValue({ user: { id: "u1" }, passwordVersion: overrides.version ?? passwordVersion("hash-now") });
}

const request = (method: string, body?: unknown, headers: Record<string, string> = {}) =>
  new Request("http://claimtrack.test/api", {
    method,
    headers: { host: "claimtrack.test", "content-type": "application/json", ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
const route = { params: Promise.resolve({ id: "row1" }) };

const newPayer = { name: "New TPA", kind: "TPA" };
const newReason = { kind: "QUERY", code: "other", label: "Other" };

const readers: Role[] = ["ADMIN", "DESK", "BILLING", "MANAGER"];
const writers: Role[] = ["ADMIN"];
const routes = [
  { name: "GET /api/payers", call: () => payers.GET(request("GET"), route), allowed: readers, ok: 200 },
  { name: "POST /api/payers", call: () => payers.POST(request("POST", newPayer), route), allowed: writers, ok: 201 },
  {
    name: "PATCH /api/payers/:id",
    call: () => payer.PATCH(request("PATCH", { preauthMinutes: 45 }), route),
    allowed: writers,
    ok: 200,
  },
  { name: "GET /api/reason-codes", call: () => reasonCodes.GET(request("GET"), route), allowed: readers, ok: 200 },
  {
    name: "POST /api/reason-codes",
    call: () => reasonCodes.POST(request("POST", newReason), route),
    allowed: writers,
    ok: 201,
  },
  {
    name: "PATCH /api/reason-codes/:id",
    call: () => reasonCode.PATCH(request("PATCH", { label: "Changed" }), route),
    allowed: writers,
    ok: 200,
  },
];

beforeEach(() => {
  vi.resetAllMocks();
  db.$transaction.mockImplementation(async (work: (tx: typeof db) => unknown) => work(db));
  db.hospital.findFirst.mockResolvedValue({ id: "h1", settings: { defaultPreauthMinutes: 75 } });
  db.payer.findMany.mockResolvedValue([]);
  db.reasonCode.findMany.mockResolvedValue([]);
  for (const table of [db.payer, db.reasonCode]) {
    table.create.mockResolvedValue({ id: "row1" });
    table.update.mockResolvedValue({ id: "row1" });
  }
});

describe.each(routes)("$name", ({ call, allowed, ok }) => {
  it("answers 401 without a session", async () => {
    signedInAs(null);
    const response = await call();
    expect(response.status).toBe(401);
    expect(await response.json()).toMatchObject({ error: { code: "UNAUTHENTICATED" } });
  });

  it.each(readers)("checks the %s role", async (role) => {
    signedInAs(role);
    expect((await call()).status).toBe(allowed.includes(role) ? ok : 403);
  });
});

describe("sessions", () => {
  it("ends when the user is deactivated", async () => {
    signedInAs("ADMIN", { active: false });
    expect((await payers.GET(request("GET"), route)).status).toBe(401);
  });

  it("ends when the password has changed since login", async () => {
    signedInAs("ADMIN", { version: passwordVersion("hash-before") });
    expect((await payers.GET(request("GET"), route)).status).toBe(401);
  });
});

describe("writes", () => {
  beforeEach(() => signedInAs("ADMIN"));

  it("fills missing minutes from the hospital defaults", async () => {
    await payers.POST(request("POST", newPayer), route);
    expect(db.payer.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ preauthMinutes: 75, finalauthMinutes: 180 }),
    });
  });

  it("records who made the change", async () => {
    await payers.POST(request("POST", newPayer), route);
    expect(db.auditLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ actorUserId: "u1", action: "CREATE", entity: "Payer" }),
    });
  });

  it.each([{ preauthMinutes: 0 }, { preauthMinutes: 20_000 }, { kind: "BANK" }, { id: "other" }, {}])(
    "refuses %j with 400",
    async (body) => {
      const response = await payer.PATCH(request("PATCH", body), route);
      expect(response.status).toBe(400);
      expect(db.payer.update).not.toHaveBeenCalled();
    },
  );

  it("never changes a reason code's kind or code", async () => {
    const response = await reasonCode.PATCH(request("PATCH", { label: "x", code: "NEW" }), route);
    expect(response.status).toBe(400);
  });

  it("refuses a body that is not JSON", async () => {
    const bad = new Request("http://claimtrack.test/api", { method: "POST", body: "name=x" });
    expect((await payers.POST(bad, route)).status).toBe(400);
  });

  it.each([
    ["P2002", 409],
    ["P2025", 404],
  ])("turns database error %s into %i", async (code, status) => {
    db.payer.update.mockRejectedValue(new Prisma.PrismaClientKnownRequestError("x", { code, clientVersion: "6" }));
    expect((await payer.PATCH(request("PATCH", { name: "Taken" }), route)).status).toBe(status);
  });

  it("refuses a write started by another site", async () => {
    const response = await payers.POST(request("POST", newPayer, { origin: "http://evil.test" }), route);
    expect(response.status).toBe(403);
    expect(db.payer.create).not.toHaveBeenCalled();
  });

  it("accepts a write from its own origin", async () => {
    const response = await payers.POST(request("POST", newPayer, { origin: "http://claimtrack.test" }), route);
    expect(response.status).toBe(201);
  });
});
