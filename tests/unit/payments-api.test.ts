// The board and payment routes as each role, and the money rules. The database is faked.
import type { ClaimEventKind, Role } from "@prisma/client";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as board from "@/app/api/board/route";
import * as payments from "@/app/api/claims/[id]/payments/route";
import { setDischarge } from "@/server/claims";
import { passwordVersion } from "@/server/password";

const session = vi.hoisted(() => vi.fn());
const db = vi.hoisted(() => {
  const table = () => ({ findMany: vi.fn(), findFirst: vi.fn(), findUnique: vi.fn(), create: vi.fn(), update: vi.fn() });
  return {
    user: table(),
    claim: table(),
    claimEvent: table(),
    payment: table(),
    reasonCode: table(),
    hospital: table(),
    auditLog: table(),
    $transaction: vi.fn(),
    $queryRaw: vi.fn(),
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

const event = (id: string, kind: ClaimEventKind, minutesAgo: number, amountPaise: bigint | null = null) => {
  const at = new Date(Date.now() - minutesAgo * 60_000);
  return { id, kind, at, recordedAt: at, correctsId: null, amountPaise, deadlineMinutes: null };
};
const approved = [
  event("e1", "PRE_AUTH_SENT", 500),
  event("e2", "PRE_AUTH_APPROVED", 450, 90_000n),
  event("e3", "FINAL_BILL_SENT", 400, 100_000n),
  event("e4", "FINAL_AUTH_APPROVED", 300, 90_000n),
];
const withClaim = (events = approved, paid: object[] = []) =>
  db.claim.findUnique.mockResolvedValue({ id: "c1", payer: {}, admittedAt: null, events, payments: paid });

const request = (method: string, body?: unknown) =>
  new Request("http://claimtrack.test/api", {
    method,
    headers: { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
const route = { params: Promise.resolve({ id: "c1" }) };
const pay = (body: object) => payments.POST(request("POST", body), route);
const good = { amountPaise: "85000", deductionsPaise: "5000", deductionReason: "CO_PAY" };

beforeEach(() => {
  vi.resetAllMocks();
  db.$transaction.mockImplementation(async (work: (tx: typeof db) => unknown) => work(db));
  db.hospital.findFirst.mockResolvedValue({ id: "h1", settings: {} });
  db.claim.findMany.mockResolvedValue([]);
  db.reasonCode.findFirst.mockResolvedValue({ id: "r1" });
  db.claimEvent.create.mockResolvedValue({ id: "new", at: new Date() });
  db.payment.create.mockResolvedValue({ id: "pay1", amountPaise: 85_000n });
  withClaim();
});

const routes: { name: string; call: () => Promise<Response>; allowed: Role[]; ok: number }[] = [
  { name: "GET /api/board", call: () => board.GET(request("GET"), route), allowed: ["DESK", "MANAGER"], ok: 200 },
  { name: "POST payments", call: () => pay(good), allowed: ["BILLING"], ok: 201 },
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

describe("payments", () => {
  beforeEach(() => signedInAs("BILLING"));
  const refused = async (body: object, status: number, code: string) => {
    const response = await pay(body);
    expect([response.status, (await response.json()).error.code]).toEqual([status, code]);
    expect(db.payment.create).not.toHaveBeenCalled();
  };

  it("links the payment to its history entry", async () => {
    await pay(good);
    expect(db.payment.create.mock.calls[0]![0].data).toMatchObject({ eventId: "new", deductionsPaise: 5_000n });
    expect(db.claim.update).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ status: "PAYMENT_RECEIVED" }) }));
  });

  it("takes TDS without a reason and counts it against the approved amount", async () => {
    await refused({ amountPaise: "85000", tdsPaise: "5001" }, 409, "OVERPAYMENT");
    expect((await pay({ amountPaise: "85000", tdsPaise: "5000" })).status).toBe(201);
    expect(db.payment.create.mock.calls[0]![0].data).toMatchObject({ tdsPaise: 5_000n, deductionReason: null });
  });

  it("needs a reason for a deduction", () => refused({ amountPaise: "1", deductionsPaise: "5" }, 400, "INVALID_INPUT"));

  it("needs some money", () => refused({ amountPaise: "0" }, 400, "INVALID_INPUT"));

  it("refuses more than the approved amount", () => refused({ amountPaise: "90001" }, 409, "OVERPAYMENT"));

  it("counts earlier payments against the approved amount", async () => {
    withClaim(
      [...approved, event("e5", "PAYMENT_RECEIVED", 100, 80_000n)],
      [{ eventId: "e5", amountPaise: 80_000n, deductionsPaise: 0n, tdsPaise: 0n }],
    );
    await refused({ amountPaise: "10001" }, 409, "OVERPAYMENT");
  });

  it("leaves out the payment being corrected", async () => {
    withClaim(
      [...approved, event("e5", "PAYMENT_RECEIVED", 100, 80_000n)],
      [{ eventId: "e5", amountPaise: 80_000n, deductionsPaise: 0n, tdsPaise: 0n }],
    );
    const response = await pay({ amountPaise: "90000", correctsId: "e5", note: "Typed wrongly" });
    expect(response.status).toBe(201);
  });

  it("cannot correct an entry that is not a payment", () =>
    refused({ amountPaise: "1", correctsId: "e4", note: "x" }, 409, "NOT_LATEST"));

  it("is refused before the final authorisation", async () => {
    withClaim(approved.slice(0, 3));
    await refused(good, 409, "INVALID_MOVE");
  });
});

describe("discharge", () => {
  it("needs a final bill", async () => {
    withClaim(approved.slice(0, 2));
    await expect(setDischarge("u1", "c1", {})).rejects.toMatchObject({ code: "INVALID_MOVE" });
  });

  it("is recorded on the claim", async () => {
    await setDischarge("u1", "c1", {});
    expect(db.claim.update).toHaveBeenCalledWith({ where: { id: "c1" }, data: { dischargedAt: expect.any(Date) } });
  });
});
