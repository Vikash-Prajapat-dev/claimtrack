import { randomBytes } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { z } from "zod";
import { demoUsers, seedDemo } from "../src/server/seed-data";

const prisma = new PrismaClient();

const env = z
  .object({ SEED_PASSWORD: z.union([z.literal(""), z.string().min(10)]).default("") })
  .parse(process.env);

async function main() {
  // Claim events cannot be deleted, so the seed never overwrites. It only fills an empty database.
  if ((await prisma.hospital.count()) > 0) {
    console.log("Database already has data. Seed skipped.");
    return;
  }

  const password = env.SEED_PASSWORD || randomBytes(9).toString("base64url");
  const seeded = await prisma.$transaction((tx) => seedDemo(tx, password), { timeout: 120_000, maxWait: 10_000 });

  console.log(`Seeded ${seeded.payers} payers, ${seeded.claims} claims and ${seeded.users} users.`);
  console.log(`Demo logins: phones ${demoUsers.map((u) => `${u.phone} (${u.role})`).join(", ")}`);
  console.log(
    env.SEED_PASSWORD
      ? "Password for all four: the SEED_PASSWORD value in .env"
      : `Password for all four (shown once): ${password}`,
  );
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
