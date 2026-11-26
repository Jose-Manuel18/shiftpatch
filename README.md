# ShiftPatch

A nurse shift marketplace. Agencies post open nursing shifts, nurses claim them, and an admin
watches everything live. Built as a trial project.

- Project rules: [AGENTS.md](AGENTS.md)
- The spec we were given: [docs/ShiftPatch-Technical-Spec.md](docs/ShiftPatch-Technical-Spec.md)
- Open questions: [PENDING.md](PENDING.md)

## Stack

TypeScript, Next.js (App Router), Neon Postgres with Drizzle, deployed on Vercel.

## Run it

```sh
pnpm install
vercel env pull .env.local   # or copy .env.example and fill it in
pnpm db:migrate              # create the tables
pnpm db:seed                 # WIPES the database and loads the spec's sample data
pnpm dev
pnpm smoke http://localhost:3000   # replays the spec's examples; changes data, so seed again after
```

There are two databases, both branches of one Neon project:

| Neon branch | Used by | How it gets there |
|---|---|---|
| `main` | Production | Vercel's Neon integration (Production environment only) |
| `dev` | Local machines, the QA site and every other preview | Vercel's Development and Preview environments. `vercel env pull .env.local` gives it to a local machine |

Each Vercel environment has its own `JWT_SECRET`, so a token from one site does not work on another.
A local `pnpm db:seed` also resets the QA site.

`pnpm db:seed` refuses the production database and `pnpm smoke` refuses any address but
`localhost`. Both take `--production` for the live app (see `AGENTS.md`, How we work).

`pnpm verify` runs the type check, lint and tests. Tests use an in-memory Postgres, so they need no
database and never touch the real one.

`pnpm security` runs the three security checks CI also runs (needs Docker):

| Check | Tool | Fails on |
|---|---|---|
| Dependency audit | `pnpm audit` | any advisory in production dependencies; high or critical in dev tools |
| Static scan | Semgrep: `p/owasp-top-ten`, `p/typescript`, `p/nextjs`, `p/secrets`, `p/jwt`, `p/github-actions` | any finding |
| Secrets in git history | gitleaks, every commit | any finding |

`pnpm-workspace.yaml` forces a fixed `esbuild` under `drizzle-kit`'s old loader, which otherwise
pulls a version with a known advisory.

Production and QA deploys run `pnpm db:migrate` first (`vercel.json`). Other preview builds run
`pnpm db:check` instead. Any preview build that points at the production database stops there
(`scripts/guard.ts`), so no preview ever runs on live data. Nothing runs
`pnpm db:seed` automatically.

## Where things are

| Path | What |
|---|---|
| `src/app/api/` | One folder per route |
| `src/lib/` | Shared helpers: errors and paging (`http`), tokens and roles (`auth`), audit rows (`audit`) |
| `src/db/schema.ts` | Tables. `drizzle/` holds the SQL migrations |
| `drizzle/0001_no_overlap.sql` | The database rule that stops a nurse holding overlapping shifts |
| `tests/spec.test.ts` | Contract tests copied from the spec's examples |

## API

Every route except login needs `Authorization: Bearer <token>`. Every error is `{ "error": "<message>" }`.

### Required by the spec

| Route | Who | What |
|---|---|---|
| `POST /api/auth/login` | anyone | Returns `{ token, user }` |
| `GET /api/shifts` | any role | Every shift, as `{ shifts }` |
| `POST /api/shifts` | agency | Posts an open shift for the agency in the token |
| `POST /api/shifts/:id/claim` | nurse | Claims an open shift |
| `POST /api/shifts/:id/cancel` | holder nurse, owning agency, admin | Reopens a claimed shift. Body `{ reason: "no-show" \| "advance" }` |
| `GET /api/agencies/:agencyId/shifts` | that agency, admin | That agency's shifts, as `{ agencyId, shifts }` |

### Added by us

| Route | Who | What |
|---|---|---|
| `GET /api/me` | any role | Who the token belongs to, as `{ id, name, role }`. Never cached |
| `POST /api/credentials` | nurse | Uploads a credential. Form fields `file` (PDF, JPG or PNG) and `expiresOn` (`YYYY-MM-DD`). Starts as `pending` |
| `GET /api/credentials` | nurse (own), admin (all) | `{ credentials }`. Admin filters: `status`, `nurseId` |
| `POST /api/credentials/:id/review` | admin | Body `{ decision: "approved" \| "rejected" }` |
| `GET /api/credentials/:id/file` | owner nurse, admin | Downloads the file. A nurse gets 403 for any id that is not theirs, existing or not; the admin gets 404 for an unknown id |
| `GET /api/audit-log` | admin | `{ entries }`, newest first. Filters: `actorId`, `outcome`. One row per change and per refused attempt (403, 409, failed login, and 400 or 404 when signed in); none for requests without a valid token |
| `GET /api/timesheets` | any role, scoped | `{ timesheets }`: one row per filled shift up to today, with `hours` |
| `GET /api/cancellations` | any role, scoped | `{ cancellations }`, newest first. Filters: `shiftId`, `reason` |
| `GET /api/shifts/counts` | any role | `{ counts: { open, filled, cancelled }, total }` across every agency |
| `GET /api/agencies/:agencyId/shifts/counts` | that agency, admin | `{ agencyId, counts: { open, filled, cancelled }, total }` |

In the counts, `cancelled` means open now and reopened by a cancel. Those shifts are also counted in
`open`, so `open + filled = total`. A shift claimed again after a cancel is no longer `cancelled`.

Our lists take `limit` (1 to 100, default 50) and `offset`, and return the full count in the
`X-Total-Count` header. The two spec shift lists take the same parameters plus `status` (and
`claimedBy` on `GET /api/shifts`), but return every shift when no `limit` is given, as the spec asks.

Status codes beyond the spec: 400 bad input, 401 `Not signed in`, 403 `Forbidden`, 404 unknown id
(a nurse asking for a credential file that is not theirs gets 403, not 404),
409 for a shift that is no longer open, overlaps one the nurse holds, or is not claimed.
