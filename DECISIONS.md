# Decisions

Choices made where SPEC.md was silent or unclear.

## Confirmed by the project owner

1. **After a query the clock resumes with the time that was left**, not a fresh window. The IRDAI
   treatment of queries is not covered by the sources in the spec, so `queryStopsClock` can turn the
   pause off.
2. **Enhancement replies** are recorded as `PRE_AUTH_APPROVED` (new total) or `PRE_AUTH_REJECTED` (the
   earlier approval stands), and an enhancement uses the pre-auth minutes.

## Made in Phase 3

- **Two columns added to `ClaimEvent`.** `deadline_minutes` keeps the payer's minutes as they were when a
  request was sent, so editing a payer later does not change which past requests were late. Older rows
  (the earlier seed) have none and use the payer's current minutes. `corrects_id` names the entry that a
  correction replaces.
- **Corrections** apply to the latest entry only, need a note, and keep the old entry visible.
- **Entry order:** a new entry may not be timed before the previous one, or in the future (5 minutes of
  clock difference is allowed). Times are kept to the minute.
- **Time zone** is India (`Asia/Kolkata`) for everything typed and shown.
- **Status moves** are in `src/lib/claim-state.ts`. An insurer may reject while a query is open, but
  cannot approve until the answer is recorded.
- **What Phase 3 records:** pre-authorisation, queries, enhancement and closing. Final bill, final
  authorisation and payments come with their screens in Phase 4.
- **Admin cannot see claims**, following SPEC section 7. A small hospital can give one person two logins.
- **Patients** are reused when both name and phone match, otherwise a new record is made.
- **Consent** is a required tick on the new claim form, recorded in the audit log.
- **Audit log** records opening a claim and opening a document. The claim list is not logged.
- **Documents** are PDF, JPG or PNG up to 5 MB, checked by content, one file per checklist item.
  Replacing a file deletes the old one. `UPLOAD_DIR` holds them; on Vercel the disk is read-only, so demo
  mode (Phase 6) must turn uploads off.

## Made in Phase 1

- **Money** is integer paise stored as `BigInt`. A 32-bit integer would cap a claim at about ₹2.1 crore.
- **Append-only events** are enforced by a database trigger that refuses `UPDATE` and `DELETE` on
  `ClaimEvent`, not only by application code. Phase 5 patient delete and retention must therefore
  anonymise the patient and claim rows and keep events. Do not put patient details in event notes.
- **Claim status** values are our own (`ClaimStatus` in the schema). The seed sets them directly;
  Phase 3 derives them in `src/lib/claim-state.ts`.
- **Checklist templates** live in `Hospital.settings`, so the schema keeps the tables in section 4.
  Default deadlines, the amber threshold (75%) and the query-clock behaviour are settings there too.
- **Seed** only fills an empty database and never overwrites. It has no built-in password: it uses
  `SEED_PASSWORD`, or prints a random one once. It loads demo claims, so a hospital going live needs
  a way to start empty (to be covered in ADMIN_GUIDE.md, Phase 7).
- **Demo open requests** are timed relative to the moment of seeding, so they all turn red within hours.
  Demo mode's nightly reset (Phase 6) refreshes them.
- **`/api/health` is public**, the one exception to "every API route checks the role", because Docker
  calls it without a session. It returns only up or down, with 503 when the database is unreachable.
- **Database port** is published on `127.0.0.1:5439` only (5432 to 5434 are often taken). Change with `DB_PORT`.
- **Docker Compose** has `db` and `app`. The `backup` service arrives with backups in Phase 5.
- **Language** comes from a `locale` cookie.
- **Versions:** Next 15 and Prisma 6. `package.json` `overrides` lifts three transitive packages
  (`postcss`, `deepmerge-ts`, `effect`) to patched releases.

## Made in Phase 2

- **Auth.js** is version 5 (`next-auth` 5.0.0-beta.32, pinned), the line built for the App Router.
- **Sessions** last 12 hours. Role and active status are read from the database on every request, and a
  password change ends older sessions.
- **Secure cookies** are used only when `APP_URL` starts with `https://`. Over plain HTTP on a hospital
  LAN a browser drops a Secure cookie, so nobody could log in. Passwords then cross the LAN unencrypted:
  ADMIN_GUIDE.md (Phase 7) should explain how to add HTTPS.
- **Login limit:** 5 wrong passwords lock that phone number for 15 minutes. The count is in memory, so a
  restart clears it, and someone who knows a staff number can lock that person out for that long.
- **Checklist template** is one list for the whole hospital, not one per insurer.
- **No deleting** of payers, reason codes or users, because claims and events refer to them. Users are
  deactivated instead. A reason code's kind and code are fixed once created.
- **Audit log** already records logins and setup changes. The viewer and claim views are Phase 5.
- **Users and settings** are managed by server actions only; SPEC section 7 lists no API for them.

## Made in Phase 4

- **Shortfall to collect from the patient** is the part of the final bill the insurer did not approve,
  plus every deduction on its payments. What the patient has already paid is not tracked.
- **TDS** (confirmed by the project owner) has its own field. It counts as settled by the insurer and is
  never charged to the patient.
- **Still due from the insurer** is approved minus received, deducted and TDS. A payment above that is
  refused. Closing a claim writes off whatever was still due.
- **`Payment.event_id`** (added column) ties a payment to its history entry, so correcting the latest
  payment removes the old one from the totals without deleting it.
- **Board** lists requests waiting for the insurer, most overdue first. Stopped clocks (a query to answer)
  come after the running ones. It counts down on the server's clock, asks again every 15 seconds, and
  says so when it stops updating. Only Desk and Manager see it (SPEC section 7).
- **Discharge time** is a field on the claim, open once the final bill is sent. It can be changed, and
  each change is in the audit log.
- **Payments list** shows every claim with a final authorisation, oldest first. Ageing is Phase 5.

## Made in Phase 5

- **Retention** runs inside the app, a minute after start and then daily. `RETENTION_DAYS` after a claim is
  recorded as closed it erases name, phone, age, sex, policy number, TPA reference, procedure **and the
  scanned documents**. The patient's name stays while they have a newer or open claim. A value below 30
  or unreadable means nothing is erased. Rejected claims must be closed to be picked up.
- **Not erased:** claim history (append-only; this is why notes must not hold patient details), doctor,
  amounts, and copies in backups, which age out after 14 days.
- **Patient requests** (export, erase) are handled by the Admin, who can search only by exact phone or
  claim number. Erasing needs all of that patient's claims closed.
- **CSV and reports** carry no patient name, phone, policy number or procedure.
- **Performance:** a request past its deadline with no reply counts as late. Times leave out query pauses.
  Percentiles are interpolated.
- **Ageing** counts days from the final authorisation, for money still due on claims that are not closed.
- **Backups** are one AES-256 file (GnuPG) of database and documents in `./backups`, at start and at
  02:00 India time, kept 14 days. Nothing is written until `BACKUP_PASSPHRASE` is set, and the backup
  container shows unhealthy. `restore.sh` puts one back. They stay on the same PC unless copied off.

## Phase 6

### Demo mode (`DEMO_MODE=true`)
- Claims, history entries and payments work as normal. Setup screens, user accounts, file uploads and
  erasing patients are refused, so one visitor cannot lock out or spoil the demo for the next.
- One button per role on the login page. The login attempt limit is off, because the demo password is public.
- A nightly Vercel cron (`vercel.json`, 02:30 UTC) empties and reseeds the database. It runs only with
  demo mode, `CRON_SECRET`, and a database that is empty or holds "Demo Hospital".
- Vercel settings: `DEMO_MODE`, `DATABASE_URL` (Neon, direct connection), `AUTH_SECRET`, `APP_URL`,
  `SEED_PASSWORD`, `CRON_SECRET`. After the first deploy, call `/api/demo/reset` once to fill the database.

### Landing page
- "Try the live demo" shows only in demo mode. A hospital's own install shows "Log in".
- The repository address is in `src/lib/links.ts`. The footer contact is a placeholder.

### Phone app (PWA)
- Only an offline notice is kept on the device. Claim and patient pages are never cached.
- Installing needs HTTPS or `localhost`; a plain `http://` address on the hospital network will not offer it.

### Hindi
- A test checks that Hindi has every English message. Reason codes, checklist items, names and notes are
  data typed by users and are shown as entered.

## Phase 7

- **Starting empty:** `npm run setup` makes the hospital, one admin and reason codes, with a generated
  password. The seed stays as sample data only. `npm run reset-password` recovers an admin; both need
  access to the server.
- **Browser tests** default to port 3010 so they cannot land on the real app on 3009 by accident.
- **CI** runs lint, types, unit, API and browser tests, and a clean `docker compose up` with a backup.
  Lighthouse is checked by hand.
