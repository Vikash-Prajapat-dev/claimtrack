# ClaimTrack: Insurance Cashless Claim Tracker Spec

Dec 13, 2026 · @Vikash

ClaimTrack is a free, open-source tracker for hospital insurance desks: log every cashless pre-authorisation and final claim, watch the one-hour and three-hour deadlines, record queries and rejections, and see which insurers pay late.

## Build it in VS Code with Claude Code

Save this doc as `SPEC.md` in an empty folder, open the folder in VS Code, and paste the master prompt into Claude Code. Then paste the phase prompts one at a time.

### One-time setup (about 20 minutes)

1. Install **Node.js 20 LTS** or newer, **Git**, and **Docker Desktop** (on Windows, turn on WSL 2 when Docker asks).
2. Create an empty folder called `claimtrack` and open it in VS Code.
3. Open the Export menu under this doc's title, choose Markdown, move the file into the folder and rename it `SPEC.md`.
4. Open Claude Code in VS Code (Claude icon in the sidebar, or Ctrl+Esc / Cmd+Esc).
5. Paste the **master prompt** and approve file edits and commands after reading them.
6. After each phase run `docker compose up -d`, open http://localhost:3009 and click around before the next phase.
7. Create an empty GitHub repo `claimtrack` and ask Claude Code to push to it. You need this for Vercel.

### Master prompt (paste first)

```
You are building ClaimTrack, a free open-source cashless insurance claim
tracker for hospital insurance desks in India. The complete spec is in
SPEC.md in this folder. Read all of SPEC.md before writing code.

Rules for the whole project:
- Use exactly the tech stack in SPEC.md (Next.js 15 App Router + TypeScript,
  Tailwind + shadcn/ui, Prisma + PostgreSQL 16, Auth.js credentials,
  next-intl en/hi, Zod, Vitest, Playwright, Docker Compose). No paid services.
- The app runs on port 3009.
- ClaimTrack does NOT connect to any insurer or TPA system. It is a tracker
  that staff fill in. Say so on the landing page.
- Deadline maths (1 hour pre-auth, 3 hour final authorisation, working in
  minutes from the recorded request time) are pure, unit-tested functions in
  src/lib/sla.ts. Deadlines are settings, not constants.
- Money is integer paise. Claim events are append-only.
- Work in the phases in SPEC.md "Build phases". Do only Phase 1 now, then
  stop and tell me how to run and check it.
- Commit to git after each phase.
- Every API route checks the user's role on the server.
- Keep DECISIONS.md for unclear points; ask me only if a choice changes what
  the product does.

Start Phase 1 now.
```

### Phase prompts (one at a time)

```
Phase 2: Do Phase 2 from SPEC.md (auth, roles, insurers and TPAs, payer
master with deadline settings, document checklist templates).
```

```
Phase 3: Do Phase 3 from SPEC.md (patients, claims, pre-authorisation request
log, status flow, document checklist). Write the Vitest tests for status
moves and deadline maths first, then make them pass.
```

```
Phase 4: Do Phase 4 from SPEC.md (deadline board with countdowns, queries
and rejections with reasons, final bill and discharge authorisation, payment
receipt and shortfall).
```

```
Phase 5: Do Phase 5 from SPEC.md (insurer performance and rejection reports,
aging of receivables, CSV, audit log, retention, backups).
```

```
Phase 6: Do Phase 6 from SPEC.md (landing page at /, demo mode for Vercel,
Hindi translations, PWA).
```

```
Phase 7: Do Phase 7 from SPEC.md (Playwright tests, GitHub Actions CI, README,
ADMIN_GUIDE.md, seed data). Run all tests, fix failures, then give me a
checklist to test by hand before showing it to a hospital insurance desk.
```

### If something goes wrong

- Paste the exact error into Claude Code and say "fix this".
- If Docker will not start on Windows, ask: "set up the project to run without Docker using a local PostgreSQL install".
- If a session gets slow, start a new one: "Read SPEC.md and DECISIONS.md, check git log, and continue from the next unfinished phase".

## Publish the landing page on Vercel

The landing page lives at `/` in the same Next.js project. Vercel hosts it free. Real patient and claim data never goes to Vercel: the public site runs in demo mode with invented data.

1. Push the code to GitHub (setup step 7).
2. On vercel.com sign in with GitHub, click **Add New > Project**, import the `claimtrack` repo.
3. Framework preset: Next.js (auto-detected). Keep default build settings.
4. Add environment variables `DEMO_MODE=true`, `AUTH_SECRET` (random 32 characters) and `DATABASE_URL` from a free Neon or Supabase Postgres. Run `npx prisma migrate deploy` and the seed once from your PC against that database.
5. Click **Deploy**. In about two minutes you get `claimtrack.vercel.app`.
6. Put the link in the GitHub repo description, README, resume and LinkedIn.
7. Every push to main redeploys automatically.

Demo mode rules: banner "Demo with sample data, do not enter real patient details"; nightly database reset; use invented insurer names such as "Demo Insurance Co".

## Principles and tech stack

- **Free and self-hosted:** MIT licence, one `docker compose up -d`, runs on a 2 GB RAM PC.
- **A tracker, not an integration:** staff enter what the insurer says; nothing is sent to any insurer.
- **Deadlines are configurable** per payer, defaults 60 minutes for pre-authorisation and 180 minutes for final authorisation.
- **History is permanent:** every query, rejection and payment is an event that is never edited.
- **Hindi and English** screens.
- **Privacy by design:** minimum patient data, role-based access, audit log, encrypted backups.

| Layer | Choice |
| --- | --- |
| Frontend | Next.js 15 (App Router) + TypeScript (strict) + Tailwind CSS + shadcn/ui |
| Backend | Route handlers and server actions; Zod validation |
| Database | PostgreSQL 16 via Prisma |
| Auth | Auth.js credentials (phone + password, bcrypt), roles on User |
| Files | Local disk volume for scanned documents (S3 optional later) |
| Live board | Polling every 15 seconds (no websocket needed) |
| i18n | next-intl (en, hi) |
| Tests | Vitest, Playwright |
| Packaging | Dockerfile + docker-compose.yml: app, postgres, backup |
| Landing + demo | Vercel + Neon free Postgres |

| Env variable | Example | Purpose |
| --- | --- | --- |
| DATABASE\_URL | postgresql://claimtrack:change-me@db:5432/claimtrack | Database |
| AUTH\_SECRET | (random 32 bytes) | Session signing |
| APP\_URL | http://192.168.1.10:3009 | Links |
| UPLOAD\_DIR | /data/uploads | Scanned documents |
| DEMO\_MODE | false | true on Vercel |
| RETENTION\_DAYS | 730 | Days before patient name, phone and policy number are anonymised on closed claims |
| BACKUP\_PASSPHRASE | (strong passphrase) | Encrypts nightly backups |

## Product spec

### 1. Problem and evidence

- IRDAI's master circular of May 2024 directs health insurers to decide on a cashless authorisation request within one hour, and to give final authorisation at discharge within three hours of the hospital's request ([ThePrint, 30 May 2024](https://theprint.in/economy/cashless-claims-within-an-hour-and-discharge-from-hospital-in-3-hours-says-irdais-master-circular/2107998)).
- A Lok Sabha reply of 1 Dec 2025 gave actual figures for 1 Aug 2024 to 31 May 2025: of 63,71,620 pre-authorisation requests, 86.88% were processed within one hour, 8.49% in 1 to 2 hours, 3.11% in 2 to 5 hours and 1.52% in over 5 hours. Of 56,80,998 final authorisation requests, 96.69% were done within three hours and 0.77% took over 8 hours ([Upstox, updated 2 Dec 2025](https://upstox.com/news/personal-finance/insurance/how-long-does-cashless-health-insurance-claim-authorisation-take-latest-irdai-rules-and-data/article-185553)).
- The same article lists 2,57,790 health-insurance complaints in FY 2024-25. It gives no rejection figures, and the pages I read do not state a penalty for missing the one-hour and three-hour limits, so the landing page makes no claim about penalties.
- **The gap:** a hospital cannot dispute a late authorisation without a record of when each request went out and when the answer came. Most insurance desks keep this on paper or in a spreadsheet. A simple tracker turns each delay into evidence and shows which insurers are slowest.

### 2. Users

| Role | What they do |
| --- | --- |
| Insurance desk (DESK) | Logs requests, uploads documents, records insurer replies |
| Billing (BILLING) | Enters final bill, records payments and shortfalls |
| Manager (MANAGER) | Sees the board and performance reports |
| Admin (ADMIN) | Payers, deadline settings, checklists, users |

### 3. Features

**MVP**

- Payer master: insurers and TPAs with deadlines (pre-auth minutes, final-auth minutes), contact details, notes.
- Claim: patient, policy number, payer, treating doctor, planned procedure, estimated cost, admission date, TPA reference number.
- Event-based flow: PRE\_AUTH\_SENT, QUERY\_RAISED, QUERY\_ANSWERED, PRE\_AUTH\_APPROVED (with approved amount), PRE\_AUTH\_REJECTED (with reason), ENHANCEMENT\_REQUESTED, FINAL\_BILL\_SENT, FINAL\_AUTH\_APPROVED, FINAL\_AUTH\_REJECTED, PAYMENT\_RECEIVED, CLOSED. Each event has a time stamp the desk can set to the actual time.
- Deadline board: every open request with a countdown to its deadline; amber at 75% of the time, red when breached; sorted by urgency.
- Document checklist per claim from a template (ID proof, policy card, doctor's note, investigation reports, discharge summary); missing items highlighted.
- Rejection and query reason codes, with free text.
- Payment: amount received, deductions with reason (co-pay, non-payable items, disallowance), shortfall to collect from patient.
- Reports: authorisation time by insurer (median and 90th percentile), share within deadline, rejection rate and top reasons, claim ageing and outstanding amount, shortfall total; CSV export.
- Audit log.

**Later (v2+, do not build now)**

- Integration with insurer or TPA portals, automatic document OCR, patient notification, package rate library.

### 4. Data model

| Table | Fields |
| --- | --- |
| Hospital | id, name, settings JSON |
| User | id, name, phone (unique), password\_hash, role (ADMIN, DESK, BILLING, MANAGER), active |
| Payer | id, name, kind (INSURER, TPA, GOVT\_SCHEME), preauth\_minutes, finalauth\_minutes, contact, notes |
| Patient | id, name, phone, age, sex, anonymised |
| Claim | id, claim\_no (unique), patient\_id, payer\_id, policy\_no, tpa\_ref?, doctor?, procedure?, estimated\_paise, approved\_paise?, admitted\_at?, discharged\_at?, status, created\_by, created\_at |
| ClaimEvent | id, claim\_id, kind, at, recorded\_at, recorded\_by, amount\_paise?, reason\_code?, note? |
| ChecklistItem | id, claim\_id, name, received (bool), file\_url? |
| Payment | id, claim\_id, received\_at, amount\_paise, deductions\_paise, deduction\_reason?, reference? |
| ReasonCode | id, kind (QUERY, REJECTION, DEDUCTION), code, label |
| AuditLog | id, actor\_user\_id, action, entity, entity\_id, at, ip, meta JSON |

Rules:

- Events are append-only. A mistake is corrected by a new event with a note; the original stays.
- The current status is derived from the latest relevant event in `src/lib/claim-state.ts`; invalid orders (for example FINAL\_AUTH\_APPROVED before PRE\_AUTH\_APPROVED) are refused.
- The deadline for a request is the request time plus the payer's minutes; a QUERY\_RAISED stops the clock and a QUERY\_ANSWERED restarts it, as a documented, configurable assumption in DECISIONS.md because the circular's treatment of queries is not covered by the sources read.
- Both `at` (when it happened) and `recorded_at` (when it was typed) are stored so late entry is visible.

### 5. Architecture

One Next.js app. Pure functions in `src/lib/sla.ts` (deadline, remaining time, breach, percentile), `src/lib/claim-state.ts` and `src/lib/money.ts`. The board polls every 15 seconds. A nightly job anonymises old closed claims and takes an encrypted `pg_dump`.

### 6. Screens

1. Login with language toggle.
2. Deadline board with countdowns and filters by payer.
3. New claim and pre-authorisation entry.
4. Claim page: timeline of events, checklist, documents, payments, add event.
5. Final bill and discharge authorisation entry.
6. Payments and shortfall list.
7. Reports: payer performance, rejections, ageing; CSV export.
8. Admin: payers and deadlines, reason codes, checklist templates, users; audit log viewer.

### 7. APIs (JSON, Zod-validated)

| Method and path | Purpose | Who |
| --- | --- | --- |
| POST /api/auth/\[...nextauth\] | Log in / out | public |
| GET, POST, PATCH /api/payers, /api/reason-codes | Setup | ADMIN (write), all (read) |
| GET, POST /api/claims | List and create | DESK, BILLING, MANAGER (read) |
| POST /api/claims/:id/events | Add event | DESK, BILLING |
| PATCH /api/claims/:id/checklist/:itemId | Mark received, upload file | DESK |
| POST /api/claims/:id/payments | Record payment | BILLING |
| GET /api/board | Open requests with remaining time | DESK, MANAGER |
| GET /api/reports/(payer-performance, rejections, ageing) | Reports | MANAGER, ADMIN |
| GET /api/export/claims.csv | CSV | MANAGER, ADMIN |

Errors return `{ error: { code, message } }` with HTTP 400, 401, 403, 404, 409 or 429.

### 8. Security and privacy

- Personal data: patient name, phone, age, sex, policy number and diagnosis or procedure text. This is sensitive, so access is limited by role and every claim view is audit logged.
- Under India's Digital Personal Data Protection Act 2023 the hospital is the data fiduciary. ClaimTrack supports it with a consent note at registration, minimum data, auto-anonymisation after RETENTION\_DAYS, per-patient export and delete, and an audit log.
- Uploaded documents are type and size checked and stored outside the web root, served only through an authenticated route.
- bcrypt cost 12, httpOnly secure cookies, server-side role checks, security headers.
- Nightly encrypted backup kept 14 days (database and uploads).

### 9. Deployment

- **Hospital PC:** Docker Desktop or Ubuntu, 2 GB RAM. `git clone`, `cp .env.example .env`, `docker compose up -d`, `docker compose exec app npx prisma db seed`. Open `http://<server-ip>:3009`.
- **Landing page and demo:** Vercel with `DEMO_MODE=true`.
- **Seed:** demo hospital, 5 invented payers with different deadlines, 60 invented claims with a realistic mix of on-time, late, queried and rejected.

### 10. Testing and acceptance

- Unit: deadline from request time, query pause and restart, breach detection, percentile calculation, status derivation, refused invalid event orders, deduction and shortfall maths.
- API: every route for each role.
- End to end (Playwright): log a pre-auth, see the countdown go amber then red, raise and answer a query, approve, send final bill, record payment with a deduction, see the shortfall.
- **Done means:** all tests pass in CI, clean `docker compose up -d`, board updates within 15 seconds, screens work in Hindi, Lighthouse 90+ on the landing page.

### 11. Landing page (at `/`)

- **Hero:** "Prove every delay. Chase every claim." Sub: "Free cashless claim tracker for hospital insurance desks." Buttons: Try the live demo, Install free. Visual: deadline board with one red countdown.
- **The problem:** the one-hour and three-hour directive and the Dec 2025 timing data, with source links; a plain note that ClaimTrack records what staff enter and does not connect to insurers.
- **How it works:** log the request, watch the clock, record the reply, collect the payment.
- **Features grid:** deadline board, query and rejection reasons, document checklist, insurer performance, ageing, shortfall tracking, Hindi + English.
- **For whom:** hospital insurance and TPA desks, billing managers, small and mid-size hospitals.
- **Privacy:** "Runs on your own computer. Nothing is sent to any insurer."
- **Install:** 3 commands and a link to ADMIN\_GUIDE.md.
- **FAQ:** Is it free? Does it connect to TPA portals? Can I set my own deadlines? Are my claims private?
- **Footer:** GitHub link, MIT licence, contact placeholder.
- **Design:** teal `#0F766E` and white, Inter / Noto Sans Devanagari, mobile-first.

### 12. Build phases

1. Scaffold, Prisma schema from section 4, Docker Compose, seed, health check.
2. Auth, roles, payers, deadline settings, reason codes, checklist templates.
3. Claims, event flow, checklist, status derivation and deadline maths with unit tests.
4. Deadline board, queries and rejections, final authorisation, payments and shortfall.
5. Reports, CSV, audit log, retention, backups.
6. Landing page, demo mode, Hindi translations, PWA.
7. Playwright tests, CI, README, ADMIN\_GUIDE.md, polish.
