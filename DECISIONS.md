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
- **Not installed yet:** Auth.js (Phase 2). next-intl is set up now so no screen has to be retrofitted;
  the locale comes from a `locale` cookie, and the toggle arrives with the login screen.
- **Versions:** Next 15 and Prisma 6. `package.json` `overrides` lifts three transitive packages
  (`postcss`, `deepmerge-ts`, `effect`) to patched releases.
