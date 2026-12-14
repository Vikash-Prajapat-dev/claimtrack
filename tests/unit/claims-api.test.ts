// The claim routes as each role, and the rules enforced when an entry is added. The database is faked.
import type { ClaimEventKind, Role } from "@prisma/client";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as claims from "@/app/api/claims/route";
import * as events from "@/app/api/claims/[id]/events/route";
import * as item from "@/app/api/claims/[id]/checklist/[itemId]/route";
import { parseLocalTime } from "@/lib/time";
import { passwordVersion } from "@/server/password";

const session = vi.hoisted(() => vi.fn());
const db = vi.hoisted(() => {
  const table = () => ({ findMany: vi.fn(), findFirst: vi.fn(), findUnique: vi.fn(), create: vi.fn(), update: vi.fn() });
  return {
    user: table(),
    payer: table(),
    patient: table(),
    claim: table(),
    claimEvent: table(),
    checklistItem: table(),
    reasonCode: table(),
    hospital: table(),
    auditLog: table(),
    $transaction: vi.fn(),
    $queryRaw: vi.fn(),
    $executeRaw: vi.fn(),
  };
});

vi.mock("@/server/auth", () => ({ auth: session }));
vi.mock("@/lib/prisma", () => ({ prisma: db }));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));

function signedInAs(role: Role | null) {
  if (!role) return session.mockResolvedValue(null);
  db.user.findUnique.mockResolvedValue({ id: "u1", name: "T", role, active: true, passwordHash: "h" });
  session.mockResolvedValue({ user: { id: "u1" }, passwordVersion: passwordVersion("h") });
}

const request = (method: string, body?: unknown) =>
  new Request("http://claimtrack.test/api", {
    method,
    headers: { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
const route = { params: Promise.resolve({ id: "c1", itemId: "i1" }) };

const newClaim = { patientName: "Test Patient", payerId: "p1", policyNo: "P-1", estimatedPaise: "500000", consent: true };
const past = (kind: ClaimEventKind, minutesAgo: number, id = "e1", deadlineMinutes: number | null = null) => {
  const at = new Date(Date.now() - minutesAgo * 60_000);
  return { id, kind, at, recordedAt: at, correctsId: null, amountPaise: null, deadlineMinutes };
};
const withHistory = (...history: ReturnType<typeof past>[]) =>
  db.claim.findUnique.mockResolvedValue({ id: "c1", payer: { preauthMinutes: 90 }, events: history });
const addEntry = (body: object) => events.POST(request("POST", body), route);

beforeEach(() => {
  vi.resetAllMocks();
  db.$transaction.mockImplementation(async (work: (tx: typeof db) => unknown) => work(db));
  db.hospital.findFirst.mockResolvedValue({ id: "h1", settings: {} });
  db.payer.findUnique.mockResolvedValue({ id: "p1" });
  db.patient.create.mockResolvedValue({ id: "pt1" });
  db.$queryRaw.mockResolvedValue([{ last: 41 }]);
  db.claim.findMany.mockResolvedValue([{ id: "c1", estimatedPaise: 500000n }]);
  db.claim.create.mockResolvedValue({ id: "c1", estimatedPaise: 500000n });
  db.claimEvent.create.mockResolvedValue({ id: "new" });
  db.checklistItem.findFirst.mockResolvedValue({ id: "i1", claimId: "c1", fileUrl: null });
  db.checklistItem.update.mockResolvedValue({ id: "i1", name: "ID proof", received: true, fileUrl: null });
  db.reasonCode.findFirst.mockResolvedValue({ id: "r1" });
  withHistory();
});

const routes: { name: string; call: () => Promise<Response>; allowed: Role[]; ok: number }[] = [
  { name: "GET /api/claims", call: () => claims.GET(request("GET"), route), allowed: ["DESK", "BILLING", "MANAGER"], ok: 200 },
  { name: "POST /api/claims", call: () => claims.POST(request("POST", newClaim), route), allowed: ["DESK", "BILLING"], ok: 201 },
  { name: "POST events", call: () => addEntry({ kind: "PRE_AUTH_SENT" }), allowed: ["DESK", "BILLING"], ok: 201 },
  {
    name: "PATCH checklist",
    call: () => item.PATCH(request("PATCH", { received: true }), route),
    allowed: ["DESK"],
    ok: 200,
  },
];

describe.each(routes)("$name", ({ call, allowed, ok }) => {
  it("answers 401 without a session", async () => {
    signedInAs(null);
    expect((await call()).status).toBe(401);
  });

  it.each<Role>(["ADMIN", "DESK", "BILLING", "MANAGER"])("checks the %s role", async (role) => {
    signedInAs(role);
    expect((await call()).status).toBe(allowed.includes(role) ? ok : 403);
  });
});

describe("new claim", () => {
  beforeEach(() => signedInAs("DESK"));

  it("numbers it, copies the checklist and sends money back as text", async () => {
    const response = await claims.POST(request("POST", newClaim), route);
    expect((await response.json()).claim.estimatedPaise).toBe("500000");
    const { data } = db.claim.create.mock.calls[0]![0];
    expect(data.claimNo).toMatch(/^CT-\d{4}-0042$/);
    expect(data.checklist.create).toHaveLength(5);
    expect(data.estimatedPaise).toBe(500000n);
  });

  it.each([{ consent: false }, { policyNo: "" }, { estimatedPaise: -1 }, { status: "CLOSED" }])("refuses %j", async (bad) => {
    expect((await claims.POST(request("POST", { ...newClaim, ...bad }), route)).status).toBe(400);
    expect(db.claim.create).not.toHaveBeenCalled();
  });
});

describe("new entry", () => {
  beforeEach(() => signedInAs("DESK"));
  const refused = async (body: object, status: number, code: string) => {
    const response = await addEntry(body);
    expect([response.status, (await response.json()).error.code]).toEqual([status, code]);
    expect(db.claimEvent.create).not.toHaveBeenCalled();
  };

  it("stores the payer's minutes with a request and updates the status", async () => {
    await addEntry({ kind: "PRE_AUTH_SENT" });
    expect(db.claimEvent.create.mock.calls[0]![0].data).toMatchObject({ deadlineMinutes: 90, recordedById: "u1" });
    expect(db.claim.update).toHaveBeenCalledWith({ where: { id: "c1" }, data: { status: "PRE_AUTH_PENDING", approvedPaise: null } });
  });

  it("refuses an impossible move", () => refused({ kind: "PRE_AUTH_APPROVED", amountPaise: "100" }, 409, "INVALID_MOVE"));

  it("refuses a time in the future", () =>
    refused({ kind: "PRE_AUTH_SENT", at: new Date(Date.now() + 3600_000).toISOString() }, 400, "EVENT_IN_FUTURE"));

  it("refuses a time before the previous entry", async () => {
    withHistory(past("PRE_AUTH_SENT", 30));
    const at = new Date(Date.now() - 60 * 60_000).toISOString();
    await refused({ kind: "PRE_AUTH_APPROVED", amountPaise: "100", at }, 409, "EVENT_TOO_EARLY");
  });

  it.each([{ kind: "PRE_AUTH_APPROVED" }, { kind: "QUERY_RAISED" }, { kind: "FINAL_BILL_SENT" }, { kind: "PAYMENT_RECEIVED" }])(
    "refuses %j",
    async (body) => {
      withHistory(past("PRE_AUTH_SENT", 30));
      await refused(body, 400, "INVALID_INPUT");
    },
  );

  it("refuses a reason code that does not exist", async () => {
    withHistory(past("PRE_AUTH_SENT", 30));
    db.reasonCode.findFirst.mockResolvedValue(null);
    await refused({ kind: "QUERY_RAISED", reasonCode: "NOPE" }, 400, "INVALID_INPUT");
  });

  it("corrects only the latest entry, keeping its deadline", async () => {
    const sent = past("PRE_AUTH_SENT", 30, "e1", 60);
    withHistory(sent);
    const at = new Date(Date.now() - 45 * 60_000).toISOString();
    expect((await addEntry({ kind: "PRE_AUTH_SENT", at, note: "Wrong time", correctsId: "e1" })).status).toBe(201);
    expect(db.claimEvent.create.mock.calls[0]![0].data).toMatchObject({ correctsId: "e1", deadlineMinutes: 60 });
  });

  it("refuses to correct an earlier entry", async () => {
    withHistory(past("PRE_AUTH_SENT", 30), past("QUERY_RAISED", 20, "e2"));
    await refused({ kind: "PRE_AUTH_SENT", note: "x", correctsId: "e1" }, 409, "NOT_LATEST");
  });
});

describe("documents", () => {
  beforeEach(() => signedInAs("DESK"));

  it.each([
    ["a web page named .pdf", "<html>", "scan.pdf"],
    ["an empty file", "", "scan.pdf"],
  ])("refuses %s", async (_name, content, filename) => {
    const form = new FormData();
    form.set("file", new File([content], filename, { type: "application/pdf" }));
    const upload = new Request("http://claimtrack.test/api", { method: "PATCH", body: form });
    const response = await item.PATCH(upload, route);
    expect((await response.json()).error.code).toBe("BAD_FILE");
  });
});

it("reads typed times as India time", () => {
  expect(parseLocalTime("2026-12-14T10:30").toISOString()).toBe("2026-12-14T05:00:00.000Z");
});
