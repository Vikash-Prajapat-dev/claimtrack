// Invented data for the seed and the public demo. Pure: the clock is passed in,
// and the random numbers are seeded, so the same `now` always gives the same claims.

import type { ClaimEventKind, ClaimStatus, PayerKind } from "@prisma/client";

export interface DemoPayer {
  name: string;
  kind: PayerKind;
  preauthMinutes: number;
  finalauthMinutes: number;
}

export interface DemoEvent {
  kind: ClaimEventKind;
  at: Date;
  recordedAt: Date;
  by: "DESK" | "BILLING";
  amountPaise?: bigint;
  reasonCode?: string;
  note?: string;
}

export interface DemoPayment {
  receivedAt: Date;
  amountPaise: bigint;
  deductionsPaise: bigint;
  deductionReason?: string;
  reference: string;
}

export interface DemoClaim {
  claimNo: string;
  payerIndex: number;
  patient: { name: string; phone: string; age: number; sex: string };
  policyNo: string;
  tpaRef: string;
  doctor: string;
  procedure: string;
  estimatedPaise: bigint;
  approvedPaise?: bigint;
  admittedAt?: Date;
  dischargedAt?: Date;
  createdAt: Date;
  status: ClaimStatus;
  events: DemoEvent[];
  payment?: DemoPayment;
  missingDocuments: number;
}

export const demoPayers: DemoPayer[] = [
  { name: "Demo Insurance Co", kind: "INSURER", preauthMinutes: 60, finalauthMinutes: 180 },
  { name: "Sample Health Assurance", kind: "INSURER", preauthMinutes: 60, finalauthMinutes: 180 },
  { name: "Example TPA Services", kind: "TPA", preauthMinutes: 90, finalauthMinutes: 240 },
  { name: "Demo Mediclaim TPA", kind: "TPA", preauthMinutes: 120, finalauthMinutes: 240 },
  { name: "Sample State Health Scheme", kind: "GOVT_SCHEME", preauthMinutes: 360, finalauthMinutes: 720 },
];

type Scenario =
  | "CLOSED_FULL"
  | "CLOSED_SHORT"
  | "PAID_SHORT"
  | "AWAITING_PAYMENT"
  | "FINAL_PENDING"
  | "FINAL_REJECTED"
  | "PRE_PENDING"
  | "QUERY_PENDING"
  | "IN_TREATMENT"
  | "ENHANCEMENT_PENDING"
  | "PRE_REJECTED";

const scenarioCounts: [Scenario, number][] = [
  ["CLOSED_FULL", 12],
  ["CLOSED_SHORT", 8],
  ["PAID_SHORT", 4],
  ["AWAITING_PAYMENT", 10],
  ["FINAL_PENDING", 6],
  ["FINAL_REJECTED", 2],
  ["PRE_PENDING", 7],
  ["QUERY_PENDING", 3],
  ["IN_TREATMENT", 4],
  ["ENHANCEMENT_PENDING", 2],
  ["PRE_REJECTED", 2],
];

// Share of the payer's window already used by open requests, so the board shows all colours.
const openFractions = [0.2, 0.8, 1.3, 0.5, 0.9, 1.8, 0.4];

const firstNames = ["Aarav", "Bhavna", "Chetan", "Divya", "Farhan", "Gauri", "Harish", "Isha", "Jatin", "Kavita", "Manoj", "Neha"];
const lastNames = ["Sharma", "Verma", "Iyer", "Khan", "Patel", "Das", "Reddy", "Nair", "Gupta", "Joseph", "Singh"];
const doctors = ["Dr. A. Demo", "Dr. B. Sample", "Dr. C. Example"];
const procedures = [
  "Appendectomy",
  "Cataract surgery",
  "Knee replacement",
  "Angioplasty",
  "Caesarean delivery",
  "Hernia repair",
  "Dengue management",
  "Gall bladder removal",
];

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

function seededRandom(seed: number): () => number {
  let state = seed;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
}

export function buildDemoClaims(now: Date): DemoClaim[] {
  const random = seededRandom(20261214);
  const between = (min: number, max: number) => Math.floor(min + random() * (max - min + 1));
  const pick = <T>(items: readonly T[]): T => items[Math.floor(random() * items.length)]!;

  const scenarios = scenarioCounts.flatMap(([scenario, count]) => Array<Scenario>(count).fill(scenario));
  let openIndex = 0;

  const claims = scenarios.map((scenario, index) => {
    const payerIndex = index % demoPayers.length;
    const payer = demoPayers[payerIndex]!;
    const events: DemoEvent[] = [];

    const add = (kind: ClaimEventKind, at: number, extra: Partial<DemoEvent> = {}) => {
      // Mostly typed within minutes; now and then hours later, so late entry is visible.
      const lag = random() < 0.1 ? between(90, 300) : between(1, 8);
      const recordedAt = Math.min(at + lag * MINUTE, now.getTime());
      events.push({ kind, at: new Date(at), recordedAt: new Date(recordedAt), by: "DESK", ...extra });
      return at;
    };
    /** Time the insurer takes to answer: about one in four misses the deadline. */
    const reply = (minutes: number) => {
      const share = random() < 0.25 ? 1.2 + random() * 1.8 : 0.2 + random() * 0.7;
      return Math.round(minutes * share) * MINUTE;
    };
    const openSince = (minutes: number) => {
      const fraction = openFractions[openIndex++ % openFractions.length]!;
      return now.getTime() - Math.round(minutes * fraction) * MINUTE;
    };

    const estimated = BigInt(between(25, 400)) * 100_000n; // ₹25,000 to ₹4,00,000
    let approved: bigint | undefined;
    let admittedAt: number | undefined;
    let dischargedAt: number | undefined;
    let payment: DemoPayment | undefined;
    let status: ClaimStatus;
    let start: number;

    if (scenario === "PRE_PENDING") {
      start = add("PRE_AUTH_SENT", openSince(payer.preauthMinutes));
      status = "PRE_AUTH_PENDING";
    } else if (scenario === "QUERY_PENDING") {
      start = now.getTime() - between(90, 300) * MINUTE;
      add("PRE_AUTH_SENT", start);
      add("QUERY_RAISED", start + between(10, 40) * MINUTE, { reasonCode: "MISSING_REPORTS" });
      status = "QUERY_PENDING";
    } else {
      // How far back the claim starts leaves room for everything that follows it.
      const daysAgo =
        scenario === "IN_TREATMENT" || scenario === "ENHANCEMENT_PENDING" ? between(2, 3)
        : scenario === "FINAL_PENDING" ? between(6, 10)
        : scenario === "AWAITING_PAYMENT" || scenario === "FINAL_REJECTED" || scenario === "PRE_REJECTED" ? between(8, 60)
        : between(60, 150);
      start = now.getTime() - daysAgo * DAY + between(0, 600) * MINUTE;
      let at = add("PRE_AUTH_SENT", start);

      if (index % 4 === 0) {
        at = add("QUERY_RAISED", at + between(10, 30) * MINUTE, { reasonCode: "CLARIFY_DIAGNOSIS" });
        at = add("QUERY_ANSWERED", at + between(20, 180) * MINUTE, { note: "Reports sent to the insurer desk" });
      }
      at += reply(payer.preauthMinutes);

      if (scenario === "PRE_REJECTED") {
        add("PRE_AUTH_REJECTED", at, { reasonCode: "WAITING_PERIOD" });
        status = "PRE_AUTH_REJECTED";
      } else {
        approved = (estimated * BigInt(between(70, 100))) / 100n;
        add("PRE_AUTH_APPROVED", at, { amountPaise: approved });
        admittedAt = at + 30 * MINUTE;
        status = "PRE_AUTH_APPROVED";

        if (scenario === "ENHANCEMENT_PENDING") {
          const sent = openSince(payer.preauthMinutes);
          add("ENHANCEMENT_REQUESTED", sent, { amountPaise: estimated + 2_000_000n });
          status = "ENHANCEMENT_PENDING";
        } else if (scenario !== "IN_TREATMENT") {
          const bill = (estimated * BigInt(between(90, 115))) / 100n;
          const billedAt = scenario === "FINAL_PENDING" ? openSince(payer.finalauthMinutes) : admittedAt + between(1, 4) * DAY;
          at = add("FINAL_BILL_SENT", billedAt, { by: "BILLING", amountPaise: bill });
          status = "FINAL_AUTH_PENDING";

          if (scenario !== "FINAL_PENDING") {
            at += reply(payer.finalauthMinutes);
            if (scenario === "FINAL_REJECTED") {
              add("FINAL_AUTH_REJECTED", at, { reasonCode: "POLICY_EXCLUSION" });
              status = "FINAL_AUTH_REJECTED";
            } else {
              approved = (bill * BigInt(between(85, 100))) / 100n;
              add("FINAL_AUTH_APPROVED", at, { amountPaise: approved });
              dischargedAt = at + 45 * MINUTE;
              status = "FINAL_AUTH_APPROVED";

              if (scenario !== "AWAITING_PAYMENT") {
                const short = scenario !== "CLOSED_FULL";
                const deductions = short ? (approved * BigInt(between(3, 15))) / 100n : 0n;
                const paidAt = at + between(7, 45) * DAY;
                payment = {
                  receivedAt: new Date(paidAt),
                  amountPaise: approved - deductions,
                  deductionsPaise: deductions,
                  deductionReason: short ? pick(["CO_PAY", "NON_PAYABLE_ITEMS", "DISALLOWANCE"]) : undefined,
                  reference: `DEMO-UTR-${1000 + index}`,
                };
                add("PAYMENT_RECEIVED", paidAt, { by: "BILLING", amountPaise: payment.amountPaise });
                status = "PAYMENT_RECEIVED";

                if (scenario !== "PAID_SHORT") {
                  add("CLOSED", paidAt + DAY, { by: "BILLING" });
                  status = "CLOSED";
                }
              }
            }
          }
        }
      }
    }

    const claim: DemoClaim = {
      claimNo: "",
      payerIndex,
      patient: {
        name: `${pick(firstNames)} ${pick(lastNames)}`,
        phone: `00000${String(index).padStart(5, "0")}`, // not a dialable number
        age: between(18, 80),
        sex: pick(["F", "M"]),
      },
      policyNo: `DEMO-POL-${10000 + index}`,
      tpaRef: `DEMO-REF-${5000 + index}`,
      doctor: pick(doctors),
      procedure: pick(procedures),
      estimatedPaise: estimated,
      approvedPaise: approved,
      admittedAt: admittedAt === undefined ? undefined : new Date(admittedAt),
      dischargedAt: dischargedAt === undefined ? undefined : new Date(dischargedAt),
      createdAt: new Date(start),
      status,
      events,
      payment,
      missingDocuments: dischargedAt === undefined ? between(1, 3) : 0,
    };
    return claim;
  });

  return claims
    .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
    .map((claim, i) => ({
      ...claim,
      claimNo: `CT-${claim.createdAt.getUTCFullYear()}-${String(i + 1).padStart(4, "0")}`,
    }));
}
