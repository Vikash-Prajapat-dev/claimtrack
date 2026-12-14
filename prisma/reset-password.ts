// New password for a locked-out admin:  npm run reset-password -- 98XXXXXXXX
import { PrismaClient } from "@prisma/client";
import { resetAdminPassword } from "../src/server/first-run";

const prisma = new PrismaClient();

resetAdminPassword(prisma, process.argv[2] ?? "")
  .then((login) => console.log(`New password for ${login.phone} (shown only once): ${login.password}`))
  .catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    console.error("Usage: npm run reset-password -- 98XXXXXXXX");
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
