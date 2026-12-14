// Report, export and patient routes as each role, and the erasing rules. The database is faked.
import type { Role } from "@prisma/client";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as csv from "@/app/api/export/claims.csv/route";
import * as patientExport from "@/app/api/patients/[id]/export/route";
import * as reports from "@/app/api/reports/[report]/route";
import { passwordVersion } from "@/server/password";
import { erasePatient, runRetention } from "@/server/retention";

const session = vi.hoisted(() => vi.fn());
const db = vi.hoisted(() => {
  const table = () => ({
    findMany: vi.fn(),
    findFirst: vi.fn(),
    findUnique: vi.fn(),
    create: vi.fn(),
    createMany: vi.fn(),
    update: vi.fn(),
    updateMany: vi.fn(),
  });
  return {
    user: table(),
    claim: table(),
    patient: table(),
    checklistItem: table(),
    hospital: table(),
    auditLog: table(),
    $transaction: vi.fn(),
  };
});

vi.mock("@/server/auth", () => ({ auth: session }));
vi.mock("@/lib/prisma", () => ({ prisma: db }));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("node:fs/promises", () => ({ rm: vi.fn(), mkdir: vi.fn(), readFile: vi.fn(), writeFile: vi.fn() }));

function signedInAs(role: Role | null) {
  if (!role) return session.mockResolvedValue(null);
  db.user.findUnique.mockResolvedValue({ id: "u1", name: "T", role, active: true, passwordHash: "h" });
  session.mockResolvedValue({ user: { id: "u1" }, passwordVersion: passwordVersion("h") });
}

const get = (path: string) => new Request(`http://claimtrack.test${path}`);
const route = (params: Record<string, string>) => ({ params: Promise.resolve(params) });

beforeEach(() => {
  vi.resetAllMocks();
  db.$transaction.mockImplementation(async (work: (tx: typeof db) => unknown) => work(db));
  db.hospital.findFirst.mockResolvedValue({ id: "h1", settings: {} });
  db.claim.findMany.mockResolvedValue([]);
  db.patient.findUnique.mockResolvedValue({ id: "p1", claims: [] });
});

const routes: { name: string; call: () => Promise<Response>; allowed: Role[] }[] = [
  ...["payer-performance", "rejections", "ageing"].map((report) => ({
    name: `GET /api/reports/${report}`,
    call: () => reports.GET(get("/api"), route({ report })),
    allowed: ["MANAGER", "ADMIN"] as Role[],
  })),
  { name: "GET claims.csv", call: () => csv.GET(get("/api"), route({})), allowed: ["MANAGER", "ADMIN"] },
  { name: "GET patient export", call: () => patientExport.GET(get("/api"), route({ id: "p1" })), allowed: ["ADMIN"] },
];

describe.each(routes)("$name", ({ call, allowed }) => {
  it("answers 401 without a session", async () => {
    signedInAs(null);
    expect((await call()).status).toBe(401);
  });

  it.each<Role>(["ADMIN", "DESK", "BILLING", "MANAGER"])("checks the %s role", async (role) => {
    signedInAs(role);
    expect((await call()).status).toBe(allowed.includes(role) ? 200 : 403);
  });
});

describe("report input", () => {
  beforeEach(() => signedInAs("MANAGER"));

  it("answers 404 for a report that does not exist", async () => {
    expect((await reports.GET(get("/api"), route({ report: "salaries" }))).status).toBe(404);
  });

  it("answers 400 for a bad date", async () => {
    const response = await csv.GET(get("/api?from=yesterday"), route({}));
    expect(response.status).toBe(400);
  });

  it("exports no patient columns and records the export", async () => {
    const text = await (await csv.GET(get("/api"), route({}))).text();
    expect(text).not.toMatch(/patient_name|phone|policy/);
    expect(db.auditLog.create).toHaveBeenCalledWith({ data: expect.objectContaining({ action: "EXPORT" }) });
  });
});

describe("erasing", () => {
  const now = new Date("2029-01-01T00:00:00Z");
  const closed = (id: string, closedAt: string, siblings: { id: string; policyNo: string }[] = []) => ({
    id,
    patientId: "p1",
    events: [{ id: "e", kind: "CLOSED", at: new Date(closedAt), recordedAt: new Date(closedAt), correctsId: null }],
    patient: { claims: [{ id, policyNo: "P" }, ...siblings] },
  });

  it("anonymises only claims closed long enough ago", async () => {
    db.claim.findMany.mockResolvedValue([closed("old", "2026-01-01"), closed("new", "2028-12-01")]);
    expect(await runRetention(730, now)).toBe(1);
    expect(db.claim.updateMany).toHaveBeenCalledWith({
      where: { id: { in: ["old"] } },
      data: { policyNo: "ANONYMISED", tpaRef: null, procedure: null },
    });
    expect(db.patient.update).toHaveBeenCalledTimes(1);
  });

  it("keeps the patient's name while another claim of theirs is not due", async () => {
    db.claim.findMany.mockResolvedValue([closed("old", "2026-01-01", [{ id: "open", policyNo: "P" }])]);
    expect(await runRetention(730, now)).toBe(1);
    expect(db.patient.update).not.toHaveBeenCalled();
  });

  it("refuses to erase a patient with a claim still running", async () => {
    db.patient.findUnique.mockResolvedValue({ id: "p1", claims: [{ id: "c1", status: "PRE_AUTH_PENDING" }] });
    await expect(erasePatient("u1", "p1")).rejects.toMatchObject({ code: "OPEN_CLAIMS" });
    expect(db.patient.update).not.toHaveBeenCalled();
  });
});
