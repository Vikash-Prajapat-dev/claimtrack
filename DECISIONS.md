# Decisions

Choices made where SPEC.md was silent or unclear.

## Open: to confirm before Phase 3

1. **What happens to the clock after a query?** The spec says a query "stops the clock" and the answer
   "restarts it". Proposed default: the clock **resumes with the time that was left**. The other reading
   is a fresh full window. The IRDAI treatment of queries is not covered by the sources in the spec.
2. **Enhancement replies.** There is no `ENHANCEMENT_APPROVED` event. Proposed: the insurer's reply to an
   enhancement is recorded as `PRE_AUTH_APPROVED` (new total) or `PRE_AUTH_REJECTED` (the earlier
   approval stands), and the enhancement uses the pre-auth minutes.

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
