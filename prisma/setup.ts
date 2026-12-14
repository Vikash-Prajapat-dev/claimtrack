// Starts an empty hospital:  npm run setup -- "Hospital name" "Admin name" 98XXXXXXXX
import { PrismaClient } from "@prisma/client";
import { setUpHospital } from "../src/server/first-run";

const prisma = new PrismaClient();
const [hospital, name, phone] = process.argv.slice(2);

setUpHospital(prisma, { hospital, admin: { name, phone } })
  .then((login) => {
    console.log(`Hospital created. Log in with phone ${login.phone}`);
    console.log(`Password (shown only once): ${login.password}`);
  })
  .catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    console.error('Usage: npm run setup -- "Hospital name" "Admin name" 98XXXXXXXX');
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
