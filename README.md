# ClaimTrack

**Prove every delay. Chase every claim.** A free, self-hosted cashless claim tracker for hospital
insurance desks in India, in Hindi and English.

ClaimTrack **does not connect to any insurer or TPA**. Your staff type in when a request went out and
what came back. It keeps that record, counts down to each deadline and shows who pays late.

![Deadline board with sample data](docs/board.png)

## What it does

- **Deadline board:** live countdowns for every request waiting on an insurer, amber then red.
- **Claim history:** pre-authorisation, queries, enhancement, final bill, approvals and payments, each
  with the time it happened and the time it was typed. Entries are never edited or deleted.
- **Deadlines you set:** 60 and 180 minutes by default, changeable for each insurer or TPA.
- **Money:** deductions, TDS, what is still due from the insurer and what to collect from the patient.
- **Reports:** response times and rejection rates by insurer, ageing, CSV export.
- **Privacy:** roles, audit log, automatic anonymising of old claims, encrypted nightly backups.

## Install for a hospital

Needs [Git](https://git-scm.com) and [Docker](https://docs.docker.com/get-docker/) on a PC with 2 GB of RAM.
**Follow [ADMIN_GUIDE.md](ADMIN_GUIDE.md)**: it starts you with an empty database and covers backups,
other PCs on the network and HTTPS.

## Try it with sample data

```sh
git clone https://github.com/Vikash-Prajapat-official/claimtrack claimtrack && cd claimtrack
cp .env.example .env          # set POSTGRES_PASSWORD, AUTH_SECRET and SEED_PASSWORD
docker compose up -d
docker compose exec app npx prisma db seed
```

Open http://localhost:3009. The sample users share the `SEED_PASSWORD` you set:

| Phone | Role |
| --- | --- |
| 9000000001 | Admin |
| 9000000002 | Insurance desk |
| 9000000003 | Billing |
| 9000000004 | Manager |

All patients, insurers and claims in the sample data are invented. Never put real patients in it.

## Develop

Node.js 24 and Docker. In `.env`, make `DATABASE_URL` use the same password as `POSTGRES_PASSWORD`.

```sh
npm ci
docker compose up -d db
npx prisma migrate deploy && npx prisma db seed
npm run dev                   # http://localhost:3009, stop the app container first
```

| Command | Checks |
| --- | --- |
| `npm run lint` | ESLint |
| `npm run typecheck` | TypeScript |
| `npm test` | Unit and API tests (no database needed) |
| `npm run test:e2e` | Browser tests, see below |

### Browser tests

They **add records that cannot be deleted**, so give them a database of their own. In a shell (Git Bash
on Windows), from the project folder:

```sh
set -a; . ./.env; set +a
export DATABASE_URL="${DATABASE_URL%/*}/claimtrack_e2e" APP_URL=http://localhost:3010 DEMO_MODE=false
docker compose exec -T db createdb -U claimtrack claimtrack_e2e
npx prisma migrate deploy && npx prisma db seed
npx playwright install chromium
npm run build
npx next start -p 3010 &
npm run test:e2e
```

Afterwards stop the server and run `docker compose exec -T db dropdb -U claimtrack claimtrack_e2e`.
GitHub Actions ([ci.yml](.github/workflows/ci.yml)) does the same on every push, and also checks a clean
`docker compose up`.

## Public demo on Vercel

Real patient data must never go there.

1. Create a free Postgres database on Neon and copy its **direct** (not pooled) connection string.
2. Import the repository in Vercel and add `DEMO_MODE=true`, `DATABASE_URL`, `AUTH_SECRET`
   (32 random bytes), `APP_URL` (the `https://` address of the site), `SEED_PASSWORD` (10+ characters)
   and `CRON_SECRET` (16+ random characters).
3. Deploy. The build creates the tables.
4. Fill it once: `curl -H "Authorization: Bearer YOUR_CRON_SECRET" https://YOUR-SITE/api/demo/reset`.
   A nightly job repeats this.

## Built with

Next.js 15, TypeScript, Tailwind CSS, Prisma, PostgreSQL 16, Auth.js, next-intl, Zod, Vitest, Playwright.
Choices and assumptions are in [DECISIONS.md](DECISIONS.md), the full specification in [SPEC.md](SPEC.md).

## Licence

[MIT](LICENSE).
