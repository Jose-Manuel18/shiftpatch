# ShiftPatch

A nurse shift marketplace. Agencies post open nursing shifts, nurses claim them, and an admin
watches everything live. Built as a trial project.

## See it work (38 seconds)

https://github.com/user-attachments/assets/c281e613-aaea-43e4-b1d8-de82cb68c535

1. An agency (Sunrise Health Staffing) posts an RN night shift. It shows up as open.
2. James, whose credential expired, taps Claim and is refused: "Credential expired, cannot claim shift".
3. Maria, whose credential is valid, taps Claim and gets the shift.
4. The admin sees the shift filled, and the audit log shows Maria's claim and James's refused try.
5. The agency cancels another filled shift as a no-show. The shift opens again and the cancellation is listed.

Every screen is the real app, run on a throwaway local database with the sample data; only the new shift (2026-12-05) was added
for the video. Try it yourself at https://shiftpatch-vert.vercel.app.

- Project rules: [AGENTS.md](AGENTS.md)
- The spec we were given: [docs/ShiftPatch-Technical-Spec.md](docs/ShiftPatch-Technical-Spec.md), and the founder's brief and wish list: [docs/Founder-Brief.md](docs/Founder-Brief.md)
- What is built and what is not: "What is built, and what is not" below
- The questions we sent the recruiter, and what we decided: [PENDING.md](PENDING.md) (none is open)
- What we could not build as asked: [ESCALATION.md](ESCALATION.md) (one escalation: the one-click inspector export)
- Every task and its status: [TASKS.md](TASKS.md)
- Frontend design: [docs/PRODUCT.md](docs/PRODUCT.md) (who it is for), [docs/DESIGN.md](docs/DESIGN.md) (how it looks, and the
  shape of each screen), static mockups in [docs/design/mockups/](docs/design/mockups/)

## Stack

TypeScript, Next.js (App Router), Neon Postgres with Drizzle, deployed on Vercel. CI is GitHub Actions.

## Where it runs

- Production, branch `main`: https://shiftpatch-vert.vercel.app
- QA, branch `qa`: https://shiftpatch-git-qa-josemanuel18s-projects.vercel.app (a Vercel preview, visible only when signed in to Vercel)

Production runs the same code as `qa`. The last release was on 2026-11-30 (#78, the admin's credential preview, F22). After it
deployed, the live database was reset to the spec's sample data and checked read-only (`TASKS.md` X4 and X7). Nothing should
change the live app's data before the trial is graded (`PENDING.md` item 1).

## What is built, and what is not

The founder's wish list (`docs/Founder-Brief.md`) against what the code on `qa` does. The scope of each item is decision D3 in
`TASKS.md`.

| Wish | State |
|---|---|
| Three roles with real permissions: agency, nurse, admin | Built. Every route checks signed in, role, then ownership, in that order (`AGENTS.md` rule 25). An agency reads and changes only its own shifts |
| Authentication | Built. A JWT that lasts 12 hours, in the `Authorization` header as the spec asks, or an opt-in HttpOnly cookie. Passwords are scrypt hashes. Failed logins are limited |
| Credential upload with expiry dates | Built. PDF, JPG or PNG up to 4 MB, private, stored in the database, pending until the admin approves |
| Shift matching that blocks lapsed credentials | Built. A claim needs an approved credential that is still valid on the shift's date. The database also refuses two overlapping shifts for one nurse |
| Cancellation and no-show handling | Built. The holder nurse, the owning agency and the admin can cancel, with the reason `no-show` or `advance`. The shift reopens and the cancellation is recorded |
| Email notifications | Built and logged, not delivered to real people. Every notification is written to a log the admin reads. With the demo-inbox settings it is also sent, through Mailjet, to one inbox the owner controls. Real recipients need the company's own sending account and domain (see "What's needed to go live") |
| Timesheets | Built. One row per filled shift dated today or earlier, with its hours, and a CSV export |
| Admin dashboard with reporting | Built. Shift counts per status, every list with search, filters, sort and paging, the credential review, the cancellations, the timesheets and the audit log, with CSV export for the last two |
| Audit log | Built. A row for every change and every refused attempt |
| One-click export of license documents and TB results | **Not built, on purpose** (`ESCALATION.md`, escalation 1). One file of every nurse's identity and health records leaves the system with no limit on whose records or why. The groundwork is built: private files, admin review, one document at a time, every download in the audit log |
| PostHog analytics | Built for production: pseudonyms only, business events from the server, a `/privacy` page, a per-person off switch. No health data, ever (see Analytics) |
| Deployed to a real URL | Built (see "Where it runs") |

Also built, beyond the wish list: the quick jump (Cmd+K or Ctrl+K), record pages for a shift, a nurse and an agency, a date window on
the lists, selecting several shifts to cancel with one reason, a light, dark or system theme, and an enforced Content-Security-Policy.

Left out on purpose:

- **Bulk approval of credentials.** Each approval means somebody read the document (`TASKS.md`, F5).
- **A credential type (license or TB test).** It was only for the "store less" option of escalation 1. No answer came during the trial, so the escalation stands as it is (`TASKS.md`, B11).

## Known gaps

What the code does not do, or what was not checked, so nobody has to find out:

- **The ten-times volume run has one failing test** (see "Volume"): one search inside a 2,000-shift agency reads 19 rows over its budget.
  The standard run, the one `pnpm verify` and CI run, passes.
- **The real-Postgres volume pass (F7) predates the email log, PostHog and the Stitch visual polish (F10)** (see "Volume on a real Postgres"). The sign-in page's
  accessibility scan and the admin's nurse and agency record pages at 375 px were not checked (`TASKS.md`, F7).
- **A signed-in person can fill the audit log with refusals. Left open on purpose, for testing** (owner decision, 2026-11-29).
  Every refused attempt of a signed-in person writes a row (rule 33), and nothing limits how many requests they send, so one
  account that keeps asking for what it may not have can write rows without end. A cap of 60 rows per person per 15 minutes was
  built and then taken out: the trial is checked by an automated script, we do not know how many refusals it causes, and it may
  look for each one in the audit log. Before real users, add the cap, or a limit on requests per person.
- **One account can use up the day's 50 emails. Left open on purpose, for testing** (owner decision, 2026-11-29). The security
  review of that day found that a nurse who claims and cancels the same shift about 17 times sends the day's 50 emails, and
  everybody's emails are then held until the next UTC day. A limit per person fixes it, and it was built and then taken out:
  the trial is checked by an automated script, we do not know how many times it claims and cancels, and a limit per person could
  hold the very emails it looks for. So during the trial a nurse may cause as many emails as the day's 50 allow. Nothing is
  lost: a held email stays in the email log, and the app keeps working. Before real users, add the limit per person.
- **A header token cannot be revoked.** It stays valid for its 12 hours. Logout expires the cookie only (see "Cookie sign-in").
- **Old password hashes stay until the next seed** (see "Passwords"). They verify, but a little faster than a new hash.
- **A CSV export sorted another way than its default pages by offset**, so rows written during a long export can shift between
  batches. On the default order it pages by keyset and they cannot (F20, see "CSV export").
- **Vercel's preview toolbar is blocked on the QA site** by the Content-Security-Policy, on purpose (see "Security headers").
- **PostHog's project-side settings** (IPs discarded, no recording) are set in PostHog, not in code, so the code cannot check them.

## What's needed to go live

What a real launch needs that a code change cannot give:

- **The company's own email sending account and a domain it owns.** Email notifications are built and really send today, through
  Mailjet, but only to one demo inbox: the sender is the owner's personal Gmail address, used for this demo only, and a mail from a
  personal address sent through a service can land in spam. To go live: open the company's Mailjet (or similar) account, verify the
  company's domain on it, set `MAILJET_API_KEY`, `MAILJET_SECRET_KEY` and `EMAIL_FROM` (an address on that domain), and remove
  `EMAIL_DEMO_INBOX` (see "Email notifications"). No route or screen changes. The sample users keep their reserved addresses
  (`example.com`, `.example`), which are never sent to.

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

`pnpm db:volume` loads 50,000 shifts and the rest of the volume into a Postgres **on this machine** (see "Volume on a
real Postgres"). It does not read `.env.local` and refuses any other database, so the shared `dev` database is safe from it.

`pnpm db:seed` refuses the production database and `pnpm smoke` refuses any address but
`localhost`. Both take `--production` for the live app (see `AGENTS.md`, How we work).

`pnpm verify` runs the type check, lint and tests (it also switches on the push guard in `.githooks/`, see `AGENTS.md` rule 53).
Tests use an in-memory Postgres, so they need no database and never touch the real one. `pnpm build` makes the production build
(`pnpm start` serves it); CI runs it too, because a circular import between files in `src/lib/` passes the tests and still breaks it.

`pnpm e2e` runs the browser suite: Playwright drives the real app in Chromium through the spec's flows,
using only the 15 test IDs (plus visible text where there is no ID). It needs no setup beyond the browser
(`pnpm exec playwright install chromium`, once per machine; CI uses `--with-deps`). It does not use
`DATABASE_URL`, `.env.local` or Docker. Playwright starts three things on free local ports:

| What | How |
|---|---|
| A throwaway Postgres | `e2e/db-server.mts`: PGlite (the engine the unit tests use, with the same extensions) behind a TCP socket, with the real migrations and the spec's seed data. `src/db/client.ts` reaches it like any Postgres |
| The app | `next build && next start`, the production build, with `DATABASE_URL` set to that database and no analytics key |
| The app again, with analytics on | `e2e/keyed-server.mts` starts the same build a second time with a PostHog key and an analytics secret, and with PostHog replaced by a file (`e2e/support/posthog-capture.cjs`), for `e2e/analytics-keyed.e2e.ts`. Nothing is sent to PostHog |

Every test starts by loading the seed data again (`e2e/support/fixtures.ts`, through the same `seed()` that
`pnpm db:seed` runs), so tests can change anything and run in any order. The suite refuses a database that is
not on this machine (`e2e/support/local-db.ts`). Pass Playwright options after the command, for example
`pnpm e2e e2e/nurse.e2e.ts --headed`. Files are named `*.e2e.ts`, so `pnpm test` (vitest) never picks them up.
A failed run leaves `playwright-report/` and `test-results/` (traces); CI uploads both as the `playwright-report` artifact.

`pnpm security` runs the three security checks CI also runs (needs Docker):

| Check | Tool | Fails on |
|---|---|---|
| Dependency audit | `pnpm audit` | any advisory in production dependencies; high or critical in dev tools |
| Static scan | Semgrep: `p/owasp-top-ten`, `p/typescript`, `p/nextjs`, `p/secrets`, `p/jwt`, `p/github-actions` | any finding |
| Secrets in git history | gitleaks, every commit | any finding |

`pnpm-workspace.yaml` forces a fixed `esbuild` under `drizzle-kit`'s old loader, which otherwise
pulls a version with a known advisory.

### CI

`.github/workflows/ci.yml` runs on every pull request and on every push to `main` and `qa`. Six jobs, each its own check:

| Job | Runs | Needs |
|---|---|---|
| `verify` | `pnpm verify`: type check, lint, the unit and volume tests | nothing |
| `build` | `pnpm build`, the production build | nothing |
| `e2e` | `pnpm e2e` after `playwright install --with-deps chromium`. On a failure it uploads `playwright-report/` and `test-results/` as the `playwright-report` artifact (14 days) | nothing: its own Postgres |
| `audit` | `scripts/security.sh audit` | nothing |
| `semgrep` | `scripts/security.sh semgrep` | Semgrep's Docker image |
| `secrets` | `scripts/security.sh secrets`: gitleaks over the whole history | gitleaks' Docker image |

Every action is pinned to a commit. The owner merges one pull request at a time, only when these checks pass on top of the latest
`qa`. GitHub cannot enforce that on a free private repository, so it rests on `AGENTS.md` rule 55.

Production and QA deploys run `pnpm db:migrate` first (`vercel.json`). Other preview builds run
`pnpm db:check` instead. Any preview build that points at the production database stops there
(`scripts/guard.ts`), so no preview ever runs on live data. Nothing runs
`pnpm db:seed` automatically.

## Where things are

| Path | What |
|---|---|
| `src/app/api/` | One folder per route |
| `src/lib/` | Shared helpers: errors, paging and sort (`http`), the date window (`date-window`), search (`search`), tokens, the cookie and roles (`auth`), passwords (`password`), the failed-login counters (`login-limit`), audit rows (`audit`), CSV files (`csv`), the notifications and their sending (`email/`, see "Email notifications"). One file per list holds its filters, search, sort and scope (`shifts`, `credentials`, `audit-log`, `timesheets`, `cancellations`, `emails`); `directory` holds who may see whom |
| `src/app/(app)/` | The signed-in pages (`/nurse`, `/agency`, `/admin`). `/` (sign-in) is outside it on purpose |
| `src/components/` | `ui/` (button, field, tag, banner, icons, wordmark), `shell/` (session, top bar, theme choice, sign-in form, names from the directory, the quick jump, and the analytics start and the privacy switch), `list/` (the pinned bar, search, paging, list states, the date window, URL and refresh hooks every list shares, and the one page sync: refresh, changed-row marker, "Updated"), `shifts/` (the shift line's cells, the cancel pair, claim, selecting shifts and the bulk cancel bar), `nurse/`, `agency/` and `admin/` (the sections of each role page; the admin's shift, credential and timesheet sections also serve the record pages), `records/` (`/shifts/[id]`, `/nurses/[id]`, `/agencies/[id]`) |
| `src/lib/client/` | Browser-side logic with no React in it: the API client, session and role routing, list state in the URL, list loading rules. `src/lib/theme.ts` is the theme choice |
| `src/lib/analytics/`, `src/app/privacy/`, `src/app/ingest/`, `src/lib/ingest.ts` | PostHog (see Analytics): the pseudonyms, the events the server sends, who may be measured and the person's switch, the `/privacy` page, and the `/ingest` proxy with its rules |
| `src/proxy.ts`, `src/lib/csp.ts` | The Content-Security-Policy on every answer: the proxy sets it, `csp.ts` builds it (see Security headers) |
| `src/db/schema.ts` | Tables. `drizzle/` holds the SQL migrations |
| `drizzle/0001_no_overlap.sql` | The database rule that stops a nurse holding overlapping shifts |
| `drizzle/0002_search_indexes.sql` | `pg_trgm` and the trigram indexes behind search (`q`) |
| `drizzle/0003_login_attempts.sql` | The failed-login counters behind the login limit |
| `drizzle/0004_list_indexes.sql` | The indexes that let every list read one page instead of the whole table (see Volume) |
| `drizzle/0005_cancellation_agency.sql` | `cancellations.agency_id` (filled from the shift for rows that already exist) and the indexes behind search and an agency's cancellations |
| `drizzle/0006_scoped_search_indexes.sql` | The `btree_gin` extension and the composite indexes that make a search inside an agency or a nurse read only that scope (see Volume) |
| `drizzle/0007_directory_indexes.sql` | The two indexes behind the directory's "does this nurse hold, or did they cancel, a shift of this agency?" (`shifts (claimed_by, agency_id)`, replacing the plain `claimed_by` index, and `cancellations (previous_nurse_id, agency_id)`) |
| `drizzle/0008_email_log.sql` | The `email_log` table (every notification, held) and its indexes: the newest-first list under each filter, the recipient's foreign key, and trigram indexes on the subject and the address |
| `drizzle/0009_analytics_opt_out.sql` | `users.analytics_opt_out`, the "Don't measure my use" switch. A nullable column with no default and no index: read and written with the user's row by primary key |
| `drizzle/0010_security_review_fixes.sql` | `login_attempts.block_logged` (B17): a login block is written to the audit log once per 15-minute window, not once per refused try |
| `drizzle/0011_delete_open_shift.sql` | `shifts.deleted_at` (F18) and the check that only an open shift with no nurse can be deleted |
| `drizzle/0012_scale_indexes.sql` | The F20 indexes: trigram search on a person's id and email (directory `q`), the People list by name, the credential review inbox by status, the audit log's action filter and the shift lists' role filter |
| `e2e/` | The browser suite (`pnpm e2e`): one file per role (`nurse`, `agency`, `admin`), `login`, `flows.e2e.ts` for flows that cross roles, `phone` (phone widths and accessibility), `csp`, `privacy` and the two analytics files. `db-server.mts` is its own Postgres, `keyed-server.mts` the second app server, `support/` the shared fixtures |
| `tests/spec.test.ts` | Contract tests copied from the spec's examples |
| `tests/volume.test.ts` | The volume test (see Volume) |
| `scripts/volume.ts`, `scripts/volume-seed.mts`, `scripts/volume-check.mts` | `pnpm db:volume` (the volume loader, local databases only) and the screen and route check that runs against it (see "Volume on a real Postgres") |
| `tests/volume-load.test.ts`, `tests/volume-pages.test.ts` | The loader at a small size (database rules, guard), and that the lists give the same rows whatever the page size |

## Volume

`tests/volume.test.ts` loads 12,003 shifts (half filled), 2,000 nurses, 52 agencies, 10,002 credentials,
10,000 cancellations, 50,000 audit rows and 20,000 emails on top of the seed, calls the real routes and runs
`EXPLAIN ANALYZE` on every query they send. A page may look at no more than `10 x (offset + limit) + 1,000`
rows of a big table, so a Seq Scan, or an index walked end to end, fails. It covers every list, the counts
routes and both CSV exports, as each role, with every filter, `q`, every `sort` value, page 1 and deep pages. It also covers the
email log (`GET /api/emails`, B8) and the analytics switch (`GET` and `PUT /api/me/analytics`, I7). It runs in about 13 seconds and is part of `pnpm verify`.

F20 added probes for every new parameter: the admin's People list browsing 22,000 people by name (all, one role, the last page),
the directory's search by id and by email, the shift search by a nurse's name (`q=Nurse 1` matches 1,111 nurses), the role
filter in date order, the review inbox oldest first at any depth, the audit log's action filter, the admin's cancellations by
nurse and by agency, `includeCounts` on every list that takes it, and the keyset CSV exports of the whole audit log (50,000 rows
in about 400 ms). 

**Database connections (F20).** Each server instance keeps a small pool: 5 connections, closed after 10 seconds idle
(`src/db/client.ts`). Many instances run at once under load, so a small pool each keeps the total under Neon's limit, and Neon's
pooled address multiplexes them further. `PG_POOL_MAX` and `PG_IDLE_TIMEOUT_MS` change both.

A search (`q`) is allowed to read the rows that match it, because `X-Total-Count` has to touch every match too:
its budget is `10 x (offset + limit) + 1,000 + 4 x matches`, and its time ceiling grows by `matches / 10,000`.
`matches` is what `q` finds alone, within the caller's scope. A search that matches little gets the plain
budget, so a plan that walks the whole table for it fails.

Times on the Mac, one run on 2026-11-27 (402 requests): paged requests a median of 2 ms, slowest 115 ms. The slowest is a
deep page of `q=shift` on the audit log, which matches 41,667 of the 50,000 rows; the next slowest is 34 ms. The two spec lists
with no parameters (every shift) 76 to 89 ms. The CSV exports (up to 10,002 rows) up to 82 ms. A search that matches nothing reads
no rows. The ceilings are 250 ms a page and 2 s a full list, scaled up on a slower machine (the test measures that), so a slow
runner never fails it for being slow. The pass or fail is the plan (how many rows were read), not the clock.

`VOLUME_SCALE=10` runs ten times the data (120,003 shifts, 20,000 nurses, 100,000 credentials and cancellations, 500,000 audit
rows, 200,000 emails). It takes about 90 seconds on the Mac, peaks at about 3.3 GB of memory (measured) and is never run in CI:

```sh
VOLUME_SCALE=10 pnpm vitest run tests/volume.test.ts --reporter=verbose
```

At that size (same run date, 402 requests) paged requests are a median of 4 ms and the slowest is 1.1 s (a deep page of
`q=shift` on the audit log, which matches 416,667 of 500,000 rows and reads 1.4 million). The full spec lists take 752 to 765 ms, the
audit export (100,002 rows) 1.1 s and the timesheet export (48,573 rows) 0.7 s. The default reporter hides the table of times;
`--reporter=verbose` prints it.

**One known failure at ten times.** One of the eleven tests fails at `VOLUME_SCALE=10`: the agency shifts test, for
`q=shift-77` inside `vol-agency-7` as the admin. That agency has 2,000 shifts. The plan reads them through the agency's own index (2,000 rows) and 19 more through the trigram
index, 2,019 rows against a budget of 2,000. The answer is correct and fast (a few milliseconds); the budget is what is 19 rows too
tight, or the plan is. It passes at the standard size, which is the one CI runs. It is listed under "Known gaps" at the end of this file.

The directory (`GET /api/directory`, B14) is in the volume test with 10,000 more nurses on top of the volume (12,000 at the
default size, 30,000 at ten times), counting `users` as a big table for its requests only. A name search finds the people
by the trigram index on `users.name`, then checks each one's visibility with one index-only probe on `shifts (claimed_by,
agency_id)` or `cancellations (previous_nurse_id, agency_id)` (migration 0007). So a search costs about as many probes as
people match the name, however many shifts the agency or the nurse has, and a request by `ids` costs at most 100. At ten times
the slowest request was 40 ms (`q=Volume` as agency-a, 20,048 name matches); `GET /api/shifts/:id` reads one row.

A search inside a small scope (one agency's shifts, one nurse's credentials or timesheets, an agency's
cancellations) for text that many rows outside the scope match, such as `q=lpn` inside agency-a, used to read every match in
the whole table (40,001 shifts at ten times, for 1 result). It no longer does
(B13). The scope goes into every branch of the search, and seven composite `btree_gin` indexes (migration 0006:
the scope column and the trigram of the text column in one index) answer "this scope and this text" in one probe.
At ten times that search reads 2 rows and takes 3 ms (it read 40,001 rows in 121 ms), and `q=cna`, which matches
nothing inside agency-a, reads 0 rows in 3 ms. Scoped searches
have no exception list. They follow the same rule as any `q`, plus one bound for a small scope: a search may read
its whole scope, up to 2,500 rows, because walking a scope's own index range is bounded by the scope and not by the
table (2,000 rows take 1.1 ms, against 0.77 ms through the GIN index). So the rule is
`rows read <= max(4 x matches + 10 x (offset + limit) + 1,000, min(scopeRows, 2,500))`, with `scopeRows` counted
with a plain `count(*)`. Above 2,500 rows in the scope Postgres chooses the GIN index by itself.

A date window (B15, `from` and `to`) is a plain range on `shifts.date`, served by the date indexes, so it needed no new
migration. The volume test has about 60 window requests on both shift lists, timesheets, the counts and the timesheet
export: a day, a week, a month, one side only and an empty window, alone and with `status`, `claimedBy`, `nurseId`,
`agencyId`, `q`, every `sort` value and deep pages, as each role. A window may read the rows it matches (the count
behind `X-Total-Count` touches them anyway), so its budget is `10 x (offset + limit) + 1,000 + 4 x matches`; a window that
matches little gets the plain budget. At ten times the volume that caught a real problem: for the default order Postgres
walked the `length(id), id` index and threw away every row outside the window, so a window with no shifts in it read all
10,002 shifts of agency-a. `listShifts` now counts a window first and, when it holds 1,000 shifts or fewer, sorts it from
its date index (`length(id) + 0` stops the order index from matching), so such a page reads only the shifts in the window.
A bigger window is left to Postgres, which walks the id index when the window holds a big share of the table.
The window requests pass at the standard volume and at ten times (120,003 shifts). The slowest of them at ten times is a week of
timesheets sorted by `hours`, which cannot use an index and reads the 20,000 timesheets of that week (15 ms in the run above).

`vacuum analyze` runs after the load, as autovacuum does in production. Without the `vacuum`, the rows the bulk
inserts leave waiting in each trigram index make Postgres price every search at a full Seq Scan.

### Volume on a real Postgres (F7)

The volume test above runs on PGlite (in memory), which is right for checking plans but not for timings. F7 repeats it on a real
Postgres 17 with a bigger load, through the production build and a real browser:

Tests never run on native Windows (owner's rule, 2026-11-28: they are very slow there, `AGENTS.md`). Run them on the Mac, or inside WSL
(Ubuntu) on the owner's Windows PC with the project on WSL's own disk (`~/t3-offload/shiftpatch`, never under `/mnt/c`, which is the
Windows disk). In WSL run pnpm through Corepack, one step at a time: `corepack pnpm install`, `corepack pnpm typecheck`, `corepack pnpm
lint`, `corepack pnpm test` (`packageManager` in `package.json` pins pnpm 11.4.0). Copy the project into a scratch folder that has a
`.git` (the `prepare` script runs `git config`), and delete the folder when done. On 2026-11-28 the type check, the lint, the unit
tests (31 files) and the production build ran there in about 5 minutes. The browser suite cannot run in that WSL yet: Chromium needs
`libnspr4`, `libnss3` and `libasound2`, which are not installed. `pnpm e2e` runs on the Mac: all 81 browser tests passed on 2026-11-29,
in under 2 minutes. A big build or a long script that is not a test can still go to the Windows PC.

```sh
DATABASE_URL=postgres://postgres@127.0.0.1:5432/volume pnpm db:volume      # migrates, wipes, loads the seed and the volume (about a minute when F7 ran it)
pnpm build && DATABASE_URL=... JWT_SECRET=... pnpm start --port 3200
pnpm exec tsx scripts/volume-check.mts http://127.0.0.1:3200                # routes, screens and the quick jump; fails on any problem
```

`pnpm db:volume` (`scripts/volume.ts`, set-based SQL, repeatable) adds to the seed: 20 agencies, 10,000 nurses, 50,000 shifts dated
over three years (2024-06 to 2027-05, past and future; 28,500 filled, 21,500 open, of which 4,000 were reopened by a cancel, with night
shifts, 24-hour shifts and touching shifts), 12,037 credentials in every review state, 5,000 cancellations, 100,000 audit rows, 50,000
emails (B8: held, sent and failed, of every kind) and, from the filled shifts dated today or earlier, 24,385 timesheet lines. `agency-a` and `agency-b` own 10% of the shifts each and
`nurse-1` holds 361 (a heavy nurse). Every volume user signs in with the sample password (`vol-nurse-5` is `nurse5@volume.example`,
`vol-agency-3` is `agency3@volume.example`). It refuses a database that is not on this machine.

`scripts/volume-check.mts` signs in as the admin, two agencies and two nurses and runs about 120 requests three times each (every
list with search, sort, filters, date window, first and deep pages, counts, directory, one-record routes and both exports), then opens every
screen in headless Chromium and waits for each list to say "Showing X of N". It fails on any answer that is not 200, any list that
returns more than 100 rows (the two spec lists with no `limit` and the CSV files are the only exceptions), any page that asks for
`limit` over 100, an N that no request's `X-Total-Count` backs, or more than 100 rows on screen. The numbers it measured are in the
pull request that added it (F7).

The F7 pass and its numbers were taken before the email log (B8) and PostHog (I7) were merged. `scripts/volume-check.mts` does not
call `GET /api/emails` or `GET /api/me/analytics`, does not open the admin page's "Emails" section or `/privacy`, and expects five lists
on the admin page, which now has six. Those routes are covered at 20,000 and 200,000 emails by `tests/volume.test.ts` (query plans, on
PGlite), and the loader now adds the 50,000 emails, but nobody has timed them on a real Postgres through the browser.

What it found, and fixed: a deep page, a search that matches much of the table, and every batch of a CSV export joined every row it
skipped to its names (the export pages by offset), and the counts routes ran one index lookup per open shift. The audit log, the
timesheets and the shift lists now pick their page from the base table alone and join the names to those rows (`id = any(array(page))`),
and the counts build one hash of the cancelled shift ids. Sorting by a name still joins first, because the name is what orders the rows.
The whole audit export (100,000 rows) went from 15 s to 3.3 s, the timesheet export (24,385 rows) from 4.2 s to 0.6 s, a search for
`claim` in the audit log (40% of the rows) from 495 ms to 212 ms and the counts from 98 ms to 26 ms. An export still paged by offset then, so
its time grew faster than its rows. F20 has since moved the default order to keyset paging (see "CSV export").

## API

Every route except login needs `Authorization: Bearer <token>` (or the opt-in session cookie, see
"Cookie sign-in"). Every error is `{ "error": "<message>" }`.

### Required by the spec

| Route | Who | What |
|---|---|---|
| `POST /api/auth/login` | anyone | Returns `{ token, user }` |
| `GET /api/shifts` | any role | Every shift, as `{ shifts }`. Optional `from` and `to` (see "Date window") and `role` (F20: one role, any case, exact: `role=rn`) |
| `POST /api/shifts` | agency | Posts an open shift for the agency in the token |
| `POST /api/shifts/:id/claim` | nurse | Claims an open shift |
| `POST /api/shifts/:id/cancel` | holder nurse, owning agency, admin | Reopens a claimed shift. Body `{ reason: "no-show" \| "advance" }` |
| `GET /api/agencies/:agencyId/shifts` | that agency, admin | That agency's shifts, as `{ agencyId, shifts }`. Optional `from`, `to` and `role` |

### Added by us

| Route | Who | What |
|---|---|---|
| `POST /api/auth/logout` | any signed-in role | Signs a cookie session out: answers 204 with no body and expires the cookie (see "Cookie sign-in") |
| `GET /api/me` | any role | Who the token belongs to, as `{ id, name, role }`. Never cached |
| `GET /api/me/analytics` | any role (own) | The person's "Don't measure my use" switch: `{ optOut, analyticsId, agencyGroup }`. `analyticsId` (the pseudonym PostHog knows them by) and `agencyGroup` (an agency user's group key) are `null` when they are opted out, a browser privacy signal (`Sec-GPC`, `DNT`) is on or there is no `ANALYTICS_ID_SECRET`. `optOut` is `true` when they never chose and `ANALYTICS_REQUIRE_CONSENT` is on. Never cached. See Analytics |
| `PUT /api/me/analytics` | any role (own) | Body `{ "optOut": true \| false }`. Saves the switch and answers the same shape as `GET`. An audit row `me.analytics` for every change. 400 for any other body. The page `/privacy` (not an API route, public) has the switch |
| `POST /api/credentials` | nurse | Uploads a credential. Form fields `file` (PDF, JPG or PNG) and `expiresOn` (`YYYY-MM-DD`). Starts as `pending` |
| `GET /api/credentials` | nurse (own), admin (all) | `{ credentials }`. Filters: `status` (a nurse inside their own, F20), `nurseId` (admin). Any role: `from`, `to`, `tz` on the upload time, and `includeCounts` (see "Filter counts") |
| `POST /api/credentials/:id/review` | admin | Body `{ decision: "approved" \| "rejected" }` |
| `GET /api/credentials/:id` | owner nurse, admin | One credential, the same object the list returns (never the file), so a credential page can load on its own. A nurse gets 403 for any id that is not theirs, existing or not; the admin gets 404 `Credential not found`. Never cached |
| `GET /api/credentials/:id/file` | owner nurse, admin | Downloads the file. A nurse gets 403 for any id that is not theirs, existing or not; the admin gets 404 for an unknown id |
| `GET /api/audit-log` | admin | `{ entries }`, newest first. Filters: `actorId`, `outcome`, `action` (F20: one exact action, such as `shift.claim`; empty means none), `includeCounts` (by outcome), and the instant window (`from`, `to`, `tz`, see "Date window"). One row per change and per refused attempt (403, 409, failed login, and 400 or 404 when signed in); none for requests without a valid token. A blocked login (429) is one row per block, not one per try (see "Audit log caps") |
| `GET /api/audit-log/export` | admin | The audit log as a CSV file (see "CSV export"). Same filters (`action` too), `q`, `sort`, `from`, `to` and `tz` as the list |
| `GET /api/emails` | admin | `{ emails, mode }`, newest first: every notification the app built, with what became of it (see "Email notifications"). Filters: `kind` (`shift-claimed`, `shift-cancelled`, `credential-reviewed`), `status` (`held`, `sent`, `failed`), `from`, `to`, `tz`, `includeCounts` (by kind). Each row: `id, createdAt, recipientId, recipientName, recipientAddress, kind, subject, body, shiftId, credentialId, status, reason`. Default `limit` 50 |
| `GET /api/timesheets` | any role, scoped | `{ timesheets }`: one row per filled shift dated today or earlier, with `hours`. A nurse sees their own, an agency its own; the admin sees all and may filter by `nurseId` and `agencyId`. Optional `from` and `to`. F20: `X-Total-Hours` is the hours of every matching row, not only the page (`0` when none), counted in the same query as `X-Total-Count`; the JSON is unchanged |
| `GET /api/timesheets/export` | any role, scoped | The timesheets as a CSV file, scoped exactly like the list (see "CSV export"). Same `from` and `to` |
| `GET /api/cancellations` | any role, scoped | `{ cancellations }`, newest first. Filters: `shiftId` (one id, or a comma list of up to 100), `reason`, `from`, `to`, `tz`, `includeCounts` (by reason). F20, the admin only: `nurseId` (the nurse who held the shift) and `agencyId`, for the record pages; anyone else's own scope wins over them |
| `GET /api/shifts/:id` | any role | One shift in the spec's shape (the same object the lists return), so a shift page can load on its own. 404 `Shift not found`. Never cached |
| `DELETE /api/shifts/:id` | owning agency, admin | Takes back an open shift (F18). 204, no body. 409 `Shift is filled. Cancel it before deleting it`; 404 `Shift not found`, also once deleted. The row stays with `deleted_at` set, so the audit log and cancellations still point at it; every list, count and lookup leaves it out, and the database refuses to fill it |
| `GET /api/directory` | any role, scoped | `{ people: [{ id, name, role }] }` (`role` is `nurse`, `agency` or `admin`), sorted by name then id, total in `X-Total-Count`. Give **either** `ids` (a comma list of up to 100, which turns the ids the shapes carry into names) **or** `q` (part of a name or an id, any case, at most 100 characters; for the admin also part of an email, F20) **or**, for the admin only, `browse=1` (F20: everyone, a page at a time, for the People list; answers `{ people, total }`, and with `includeCounts=1` also `counts` by role; anyone else gets 403 `Forbidden` with a denied audit row, because browsing would walk every person to find the few they may see). Neither is a 400 `Give either ids or q`; `ids` with `q` or with `browse` is a 400. Optional: `role`, `limit` (1 to 100; default 50 with `q` or `browse`, 100 with `ids`), `offset`. Never cached. Who sees whom: the admin sees everyone; an agency sees every agency and the nurses who hold one of its shifts or held one and cancelled; a nurse sees every agency and themself. A person the caller may not see is left out, like an unknown id: no 403, no hint they exist |
| `GET /api/shifts/counts` | any role | `{ counts: { open, filled, cancelled }, total }` across every agency. Optional `from` and `to` |
| `GET /api/agencies/:agencyId/shifts/counts` | that agency, admin | `{ agencyId, counts: { open, filled, cancelled }, total }`. Optional `from` and `to` |

In the counts, `cancelled` means open now and reopened by a cancel. Those shifts are also counted in
`open`, so `open + filled = total`. A shift claimed again after a cancel is no longer `cancelled`.

Our lists take `limit` (1 to 100, default 50) and `offset`, and return the full count in the
`X-Total-Count` header.

#### Filter counts

F20: `includeCounts=1` on `GET /api/credentials` (by `status`), `GET /api/cancellations` (by `reason`), `GET /api/audit-log` (by
`outcome`), `GET /api/emails` (by `kind`) and `GET /api/directory?browse=1` (by `role`) adds `counts` to the answer: `all` and one
number per value of that filter, counted with the same scope, search, date window and other filters as the rows, but not the
filter itself, so the numbers beside a filter never disagree with the list under it. It is one query (`count(*) filter (where ...)`)
in the same request, which replaces the one `limit=1` request per value the screens used to send every 15 seconds. Without it, or
with `includeCounts=0`, the answer is exactly as before. Any other value is a 400. The two spec shift lists take the same parameters plus `status` (and
`claimedBy` on `GET /api/shifts`), but return every shift when no `limit` is given, as the spec asks.

### Pages and other addresses

These are not API routes. Each page asks the API above for its data, with the cookie or the token.

| Address | Who | What |
|---|---|---|
| `/` | anyone | The sign-in form. It shows even when signed in |
| `/nurse`, `/agency`, `/admin` | that role | The role's page: every list, count and action for that role, with the 15 test IDs |
| `/shifts/[id]` | any signed-in role | One shift |
| `/nurses/[id]`, `/agencies/[id]` | admin | One nurse, one agency |
| `/privacy` | anyone | What analytics measures, what it never does, and the "Don't measure my use" switch (see Analytics). Needs no sign-in |
| `/ingest/*` | anyone (no sign-in, no audit row) | The browser's PostHog traffic, forwarded by our own route (see Analytics, "The `/ingest` proxy"). Only `POST /ingest/e`, `/ingest/i/v0/e`, `/ingest/batch` and `GET /ingest/static/<file>`; anything else is a 404 `{ "error": "Not found" }`. With analytics off (no `NEXT_PUBLIC_POSTHOG_KEY`) all of it is a 404 |

#### Cookie sign-in

The spec's flow does not change: `POST /api/auth/login` answers `{ token, user }` and every route
takes `Authorization: Bearer <token>`. A script that logs in this way gets exactly that answer and no cookie.

A browser can ask for a session cookie instead, so page scripts never hold the token:

- **Opt in.** Send `X-Auth-Mode: cookie` with the login. The body is the same `{ token, user }` (the
  frontend ignores the token). The answer also sets `__Host-shiftpatch_session=<token>` with
  `HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=43200` (12 hours, like the token). It is opt-in so a
  test client that keeps cookies never sends one by surprise. A failed login (401) sets no cookie and
  answers exactly as before.
- **The header wins.** If a request has an `Authorization` header, only the header counts. A bad header
  with a good cookie is a 401; the cookie is never a fallback. The cookie is read only when there is no
  `Authorization` header.
- **Cross-site protection.** `SameSite=Strict` plus an `Origin` check. When the cookie signed the
  request in and the method is `POST`, `PUT`, `PATCH` or `DELETE`, the `Origin` header must be the site's
  own address. A missing or foreign one is a 403 `Forbidden` (and a denied audit row), checked right after
  "signed in" and before the role. Header requests and `GET` requests are never affected.
- **Logout.** `POST /api/auth/logout` needs a sign-in (header or cookie), answers 204 and expires the
  cookie. It writes an `auth.logout` audit row. A header token cannot be revoked: it stays valid for its
  12 hours.
- **For the frontend.** Keep no token: log in with `X-Auth-Mode: cookie`, send `fetch` with
  `credentials: "same-origin"`, and call `GET /api/me` after a reload to restore the session. The cookie
  is `Secure`, so use `https` or `localhost` (Chrome treats it as secure; Safari does not on plain http).

#### Date window

`GET /api/shifts`, `GET /api/agencies/:agencyId/shifts`, `GET /api/timesheets`, `GET /api/timesheets/export` and the
two shift counts routes take two optional parameters, so a screen can show "today", "this week" or a pay period (B15):

- `from` and `to`: a day as `YYYY-MM-DD`, both included, either one may be given alone. They filter on the shift's
  `date`, the day it starts: a night shift that ends the next morning belongs to the day it starts.
- An empty or missing value means no limit on that side, and with neither the answer is exactly what it was
  before (the two spec lists included). Nothing opens on a window by default, because the seed shifts are dated
  October 2026.
- A bad one is a 400 `{ "error": "from: must be a date like 2026-11-26" }`: not `YYYY-MM-DD`, not a real day
  (`2026-02-30`), or `from` after `to` (`from: must not be after to`). The window is checked after sign-in, role and
  ownership (401, 403), like every other parameter.
- It works with `status`, `claimedBy`, `nurseId`, `agencyId`, `q`, `sort`, `limit` and `offset`, and `X-Total-Count`
  counts the window. Timesheets still hold only shifts dated today or earlier, so the window narrows inside that.
  The counts routes count the same window, so a screen's counts match its list. The CSV export audit row records the window.

The lists of moments take the same `from` and `to`, plus `tz`: `GET /api/cancellations`, `GET /api/audit-log` and its
export, `GET /api/emails` and `GET /api/credentials`. They filter on the row's `created_at` (for credentials, the upload time):

- `from` and `to` are days on the clock of `tz`, both included, either one alone. Same checks and same 400s as above.
- `tz` is an IANA zone name such as `America/Santo_Domingo`, the viewer's device zone, so a day matches what the screen
  prints. Default and empty: `UTC`. An unknown name is a 400 `{ "error": "tz: must be a time zone name like America/Santo_Domingo" }`.
- With no `from` and no `to`, `tz` does nothing and the answer is exactly what it was before. The range is
  `created_at >= from at 00:00 in tz` and `created_at < (to + 1 day) at 00:00 in tz`, so the `created_at` indexes serve it.
- Scope is unchanged: an agency, a nurse and the admin still see only their own rows. The audit export row records the window.

#### Search and sort

Every list above also takes two optional parameters. Both are checked: a bad one is a 400.

- `q`: text to look for. It matches part of a word, in any case, and `%` and `_` count as plain
  characters. Spaces around it are ignored, an empty `q` means no search, and the most is 100
  characters. It only searches rows the caller may already see. `X-Total-Count` counts only the matches.
- `sort`: one field, ascending as `field` or descending as `-field` (for example `sort=-date`). Rows
  that sort the same keep a fixed order, so paging never repeats or skips a row. An empty `sort`
  means the default order. A bad one answers `{ "error": "sort: must be one of ..." }`.

| List | `q` looks in | `sort` values | Default order |
|---|---|---|---|
| `GET /api/shifts`, `GET /api/agencies/:agencyId/shifts` | shift id, role, agency name; F20: also the name of the nurse who holds it, for the admin, and for an agency inside its own list (never for a nurse, or an agency on `GET /api/shifts`: it would tell them who holds another agency's shift) | `id`, `date`, `role`, `agencyName`, `status` | Creation order |
| `GET /api/credentials` | nurse name, nurse id, file name | `createdAt`, `expiresOn`, `nurseName`, `status` | Newest first |
| `GET /api/audit-log` | actor name, action, target (not `detail`) | `createdAt`, `action`, `actorName` | Newest first |
| `GET /api/timesheets` | shift id, role, nurse name, agency name | `date`, `hours`, `nurseName`, `agencyName` | Date, then start time |
| `GET /api/cancellations` | shift id, previous nurse's name | `createdAt`, `shiftId`, `reason` | Newest first |
| `GET /api/emails` | subject, recipient's address, recipient's name (not the body) | `createdAt`, `kind`, `status`, `subject`, `recipientName` | Newest first |

`status` and `reason` sort alphabetically. Sorting by `date` on timesheets and shifts also orders by
start time. Search and sort need the `pg_trgm` extension (migration 0002 creates it).

Status codes beyond the spec: 400 bad input, 401 `Not signed in`, 403 `Forbidden`, 404 unknown id
(a nurse asking for a credential file that is not theirs gets 403, not 404),
405 `Method not allowed` (a method a route does not handle), 404 `Not found` for any other address under `/api`,
409 for a shift that is no longer open, overlaps one the nurse holds, is not claimed, or a credential that was already reviewed,
429 `Too many failed logins, try again later` (see below).

#### Email notifications

Each notification is built, written to the `email_log` table, which the admin reads in the "Emails" section and in
`GET /api/emails`, and, when sending is on, sent. With no sending settings **nothing is sent**: every email stays in the
log, held. With the demo inbox settings the same emails are sent to one address the owner
controls, never to their recipients.

| When | Who is told | Subject |
|---|---|---|
| A nurse claims a shift (`shift-claimed`) | The nurse; the agency that owns the shift | `You're booked: RN shift with Sunrise Health Staffing on 2026-10-02`; `Maria Lopez claimed your RN shift on 2026-10-02` |
| A claimed shift is cancelled (`shift-cancelled`) | The nurse who held it and the agency, except whoever cancelled it (they already see the banner). The text has the reason, `no-show` or `advance` | `Cancelled: your LPN shift with Sunrise Health Staffing on 2026-10-03`; `Cancelled: Maria Lopez's LPN shift on 2026-10-03 is open again` |
| The admin approves or rejects a credential (`credential-reviewed`) | The nurse | `Your credential was approved` or `... was rejected` |

- Plain text. A shift is described by its agency, role, date and times exactly as stored: 24-hour, facility-local, no time zone
  conversion, and a shift that ends the next day says so (`19:00 to 07:00 (ends the next day)`). No document contents, no file
  names and no passwords ever go in a message: a credential is named by its id and its expiry date.
- A row is written **only after the action succeeded, in the same database transaction**, so a row never exists for a change
  that did not happen. A notification can never fail the action or change its answer: it is written inside a savepoint, so if
  writing it fails, only the log rows are dropped (a line goes to the server log) and the claim, cancel or review commits as before.
- **Sending happens after the answer** (`after()` from `next/server`), once the transaction has committed, so a slow or failing
  provider never slows the action, fails it or changes its answer. Each send has a 5 second timeout and is tried once, never
  retried. Until it finishes the row is `held` with reason `sending`; then it becomes `sent` or `failed`.
- `status` and `reason` of a row:

  | status | reason | Meaning |
  |---|---|---|
  | `held` | `no-sending-service` | No service is configured (the default) |
  | `held` | `reserved-address` | The address can never receive mail: `example.com`, `example.net`, `example.org` and their subdomains, and anything under `.example`, `.test`, `.invalid` or `.localhost`. The spec's sample users all have one. It is never sent to directly, whatever service is on. With a service on and a demo inbox set, its email is sent to the demo inbox like every other (`sent`, `demo-inbox`); with no demo inbox, or no service, it stays held |
  | `held` | `daily-cap` | Today's limit of sends (50 unless `EMAIL_DAILY_CAP` says otherwise; UTC day, counted from this table: `sent`, `failed` and waiting rows) is used up |
  | `held` | `sending` | Written, waiting for its send after the response. A row left like this means the server stopped before the result was written |
  | `sent` | `demo-inbox` or none | The provider accepted it (`Messages[0].Status` is `success`). `demo-inbox`: it went to the demo inbox instead of the recipient |
  | `failed` | `http-401`, `http-429`, `http-<status>`, `timeout`, `network`, `rejected` or `rejected-<code>`, `transport-error` | The send did not go through. Only a short word is kept, never the provider's text |

- The row always shows the **intended** recipient (`recipientId`, `recipientName`, `recipientAddress`) and the original text,
  never the demo inbox's address or the `[demo]` additions. `GET /api/emails` also answers `mode`: `log-only`, `demo-inbox` or
  `live`, which the screen turns into one line. It never carries an address or a key.
- The admin list takes `q`, `sort`, `limit` and `offset` like the other lists (see "Search and sort"), and answers 400 to a bad
  `kind`, `status`, `sort`, `limit`, `offset` or a `q` over 100 characters. Denied attempts and 400s are in the audit log.

**Settings** (server environment variables, never in git, never in tests; set them in the hosting settings as sensitive):

| Variable | What |
|---|---|
| `MAILJET_API_KEY` | The Mailjet API key |
| `MAILJET_SECRET_KEY` | The Mailjet secret key |
| `EMAIL_FROM` | The verified sender address |
| `EMAIL_DAILY_CAP` | F20, optional. The most sends per UTC day (default 50). A whole number replaces it, for a paid plan; `0` or `unlimited` turns the cap off, and then nothing is counted and no lock is taken, so notifications never wait on each other. Anything else keeps 50 |
| `EMAIL_DEMO_INBOX` | One address that receives every email instead of its recipient. Subject starts `[demo]`, the body starts with a line naming who it was meant for (name and address). Reserved sample addresses are redirected too. Leave it out to send to real recipients |

All four settings are set in Vercel for Production and for the `qa` preview branch (read from the project's environment list on
2026-11-27: names and scopes only, never the values), so both sites are set up to send to the demo inbox (whether a send has gone through is in the admin's email list, not here). Everywhere else (a local run, `pnpm e2e`,
the unit tests, other previews) none is set and nothing is sent. `.env.example` lists all four, empty.

Mailjet is used only when the first three are all set; otherwise the log-only transport is chosen. Without `EMAIL_DEMO_INBOX` it
sends only to real, non-reserved addresses. A demo inbox that is not an address, or is a reserved one, turns sending off.
Mailjet's free plan, as it is published, allows 200 a day and 6,000 a month; the code stops at 50 a day unless `EMAIL_DAILY_CAP` is set. There is no limit per
person inside those 50, on purpose (see "Known gaps"). The transport is
`src/lib/email/transport.ts` (`mailjetTransport`, Send API v3.1 with `fetch`, Basic auth, no SDK); who gets what and the cap are
in `src/lib/email/delivery.ts`.

**Switching to a real domain later**: verify the company's domain on Mailjet (its DNS records), set `EMAIL_FROM` to an address on
it, and remove `EMAIL_DEMO_INBOX`. Nothing else changes. Mail sent *from a Gmail or other personal address* through a service can
land in spam until a real domain is used. Another provider is one new object that implements `EmailTransport` and one line in
`emailConfig`.

#### Login attempt limit

Only **failed** logins count (wrong email, wrong password, missing field). A correct login never counts and
clears the count for that address and email, so scripted logins with the right password are never blocked.
Limits per 15 minute window: **20 failures per IP address and email**, and **100 failures per IP address**
across all emails. Past a limit, `POST /api/auth/login` answers, before it looks at the password (so even the
correct password):

```
429 { "error": "Too many failed logins, try again later" }
Retry-After: <whole seconds left in the window>
```

It is the same answer for a known and an unknown email. The 401 for a failed login is unchanged. The address
is `x-real-ip` (Vercel sets it), else the first `x-forwarded-for` entry. The counters are in the
`login_attempts` table (migration 0003) under an HMAC of the address and email, never the raw values, and
the audit log gets one `denied` row with `detail: { reason: "rate-limited" }` for each block: the first 429 writes it, the
later ones in the same 15 minutes write nothing (see "Audit log caps").

#### Audit log caps

Rule 33 logs every refused attempt. Left alone, that lets one caller write rows without end, so the real ones are hard to find
(security review of 2026-11-29, finding 5; the owner asked for the fix the same day). One cap, and it changes no answer:

- **A blocked login is one row per block.** Once an address is over the login limit, every further try is a 429. Only the first
  one writes the `rate-limited` row (`login_attempts.block_logged`, migration 0010, set in one statement so two tries at once
  cannot both write). An address can block at most its 5 emails and itself in a window, so it writes at most 6 such rows per 15
  minutes, after its 100 failed-login rows. The next window's block is logged again.

A signed-in person's refusals (403, 409, and 400 or 404) have no cap: every one is a row, as rule 33 says. That is on purpose,
for testing (see "Known gaps").

#### Passwords

Stored as scrypt hashes, never as the password (`src/lib/password.ts`): `scrypt$N=16384,r=8,p=5$<salt>$<key>`,
with a new 16-byte random salt per hash, so two users with the same password get different hashes. The cost
N=2^14, r=8, p=5 is one of the settings OWASP's Password Storage Cheat Sheet lists as equal to its minimum
(N=2^17, r=8, p=1): the same work for someone guessing, with 16 MiB of memory per hash instead of 128 MiB. A
check takes about 100 ms. The check compares in constant time, and an unknown email is checked against a decoy
hash, so it takes as long as a wrong password.

Hashes made before B16 (`scrypt$<salt>$<key>`, Node's default cost N=2^14, r=8, p=1) still verify, so logins
keep working after a deploy. They check faster than a new hash, so a known email could be told apart from an
unknown one by time until `pnpm db:seed` rewrites them. Seed right after the deploy (`TASKS.md` X4).

#### CSV export

`GET /api/audit-log/export` and `GET /api/timesheets/export` take the same filters, `q`, `sort` (and `from` and `to`; the audit log also `tz`) as
their lists and run the same code, so a file always matches what the list shows. `limit` and
`offset` are ignored: the file has every matching row, with no cap, and `X-Total-Count` has the
count. Bad input is a normal JSON error. The answer is `text/csv; charset=utf-8` with
`Content-Disposition: attachment; filename="audit-log-YYYY-MM-DD.csv"` (or `timesheets-...`),
`Cache-Control: private, no-store` and `X-Content-Type-Options: nosniff`.

- Columns are the list's fields, in order. Audit log: `id,createdAt,actorId,actorName,action,outcome,target,detail`
  (`createdAt` as ISO text, `detail` as JSON text). Timesheets:
  `shiftId,date,startTime,endTime,hours,role,nurseId,nurseName,agencyId,agencyName`.
- RFC 4180: fields with a comma, quote or line break are quoted, quotes are doubled, lines end in
  CRLF, and an empty value (`null`) is an empty cell. The file starts with a UTF-8 byte-order mark,
  so Excel shows accented names.
- Text starting with `=`, `+`, `-`, `@`, a tab or a carriage return gets a `'` in front, so a
  spreadsheet never runs it as a formula (OWASP "CSV injection"). Numbers (`id`, `hours`) are left alone.
- The body streams in batches of 1,000 rows. If the database fails part way, the stream errors, so a
  half file never looks complete. F20: on the default order (the audit log newest first; timesheets by date, start and id)
  each batch starts right after the last row sent (keyset paging, no `OFFSET`), so a batch deep in the file reads only its own
  rows and a row written during the export never makes the next batch repeat or skip one. Sorted another way, batches still
  page by offset.
- F20: on screen, "Export CSV" asks once, inline, before a file of more than 5,000 rows ("Download 12,400 rows" or "Keep").
- Each export writes one `ok` audit row (`audit-log.export` or `timesheets.export`) with
  `detail: { filters, rows }`. If the download fails or is stopped halfway, the row still records the
  rows already sent, with `complete: false`. Refusals are logged like any other.
- The routes need the `Authorization` header, so a browser downloads the file with `fetch` and saves
  the blob. With the cookie (see "Cookie sign-in"), a plain download link also works for these `GET` routes.

## Security headers

Every answer carries `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY` and `Referrer-Policy: strict-origin-when-cross-origin`
(`next.config.ts`), and, except for the build's static files in `/_next/static`, `/_next/image` and `/favicon.ico`, an enforced
`Content-Security-Policy` (task I5). It is built in `src/lib/csp.ts` and set by `src/proxy.ts`, with two policies.

**Pages** (every address that is not under `/api` or `/ingest`, the 404 page included), in production. The proxy makes a new nonce
(16 random bytes) for every request and puts the policy on the request too, so Next reads the nonce from it and puts it on its own
inline scripts and script tags. Pages already render on demand because of the theme cookie, which is what a nonce needs.

```
default-src 'self';
script-src 'self' 'nonce-<new for every request>' 'strict-dynamic';
style-src 'self' 'nonce-<same>' 'sha256-Z5XTK23DFuEMs0PwnyZDO9SWxemQ5HxcpVaBNuUJyWY=';
style-src-attr 'unsafe-inline';
img-src 'self' data: blob:;
frame-src blob:;
font-src 'self';
connect-src 'self';
object-src 'none';
base-uri 'none';
form-action 'self';
frame-ancestors 'none';
upgrade-insecure-requests
```

**API answers** (`/api/*` and `/ingest/*`: JSON, errors, CSV files, credential files, the PostHog proxy): `default-src 'none'; frame-ancestors 'none'`.
None of them is shown as a page. The credential file is sent as a download (`Content-Disposition: attachment`; the screen links to it with
`target="_blank"`), so it needs no `frame-src`, `object-src` or `img-src`. The admin's preview (task F22) never frames this address: it
fetches the file and shows a `blob:` copy under the page's policy.

Why each choice, and every exception:

- **No `'unsafe-inline'` and no `'unsafe-eval'` for scripts.** A script put into the page by an attacker has no nonce and does not run;
  an inline `onclick` or `onerror` does not run either. `'strict-dynamic'` lets a script that has the nonce add more scripts (the way
  Next loads its chunks); hosts in the list are ignored by browsers that understand it. Production never has `'unsafe-eval'`.
- **`style-src-attr 'unsafe-inline'`** is the one loosening. A few components set `style="..."` (the loading skeletons' widths and one
  spacer) and the server writes those attributes into the HTML. An attribute cannot run script or load anything. Style elements and
  style sheets stay strict (`style-src`: our own files and the nonce), so a `<style>` injected into the page is refused.
- **The `sha256-...` in `style-src`** is for one thing: Next's own 404 page (an address that is not a page) has an inline `<style>` that
  React renders with no nonce. Allowing that exact text by hash keeps the page looking right. It is the hash of the text in Next 16.4.6;
  if an upgrade changes it, `e2e/csp.e2e.ts` fails on the 404 page and the console line has the new hash (or the app gets its own
  `not-found.tsx` and the hash goes).
- **`img-src 'self' data: blob:`** and **`font-src 'self'`**: the app's own images and fonts (`next/font` serves its fonts from our own
  address), and the `data:` and `blob:` forms the browser makes itself.
- **`frame-src blob:`**: the admin's credential preview (task F22). The page fetches the file with the session cookie and shows a PDF in a
  frame from a `blob:` address it made itself (an image goes in an `<img>`, under `img-src`). The blob's type is set by the page to
  `application/pdf`, `image/png` or `image/jpeg` only, never taken from the file, so a frame can never hold a page that runs script. No
  other address may be framed, our own included. Chrome shows the PDF with its own viewer even with `object-src 'none'` (checked
  2026-11-30).
- **`connect-src 'self'`**: the browser talks only to this app. PostHog goes through our own `/ingest` route (see Analytics), so PostHog's
  hosts are not in the policy. With `disable_external_dependency_loading` on, PostHog loads nothing from `/ingest/static`; if it did, the
  address is ours and `'strict-dynamic'` covers a script our own script adds.
- **`object-src 'none'`, `base-uri 'none'`, `form-action 'self'`, `frame-ancestors 'none'`**: no plug-ins, no `<base>` to redirect relative
  links, forms post only to us, nobody can frame the app (`X-Frame-Options: DENY` stays for browsers that only know that one).
- **`upgrade-insecure-requests`**: on the live sites every request is HTTPS. Browsers leave `localhost` alone, so `pnpm dev`, `pnpm e2e`
  and `*.localhost` still work over `http`.

**Development.** `next dev` is the one place that differs, and `tests/csp.test.ts` pins the difference: the page policy gets
`'unsafe-eval'` in `script-src` (React's debug tooling and Next's overlay use `eval`) and `style-src 'self' 'unsafe-inline'` (Next adds
style tags with no nonce while it hot-reloads; a nonce would switch `'unsafe-inline'` off). Nothing else changes. A production build,
`pnpm start` and every deploy get the strict policy.

**Vercel's preview toolbar** (the comment and feedback bar on the QA site, which only shows to someone signed in to Vercel) loads a script
from Vercel and talks to Vercel's hosts, so this policy blocks it. That is accepted: the policy is not opened for it. It does not touch
the app, and the production site has no toolbar.

**How it is checked.** `tests/csp.test.ts` covers the builders and the proxy: nonce present and new each time, no `'unsafe-eval'` in
production, the API policy, which addresses the proxy skips. `e2e/csp.e2e.ts` runs against the production build: every page answer has the
policy with its own nonce; an inline handler put into the page is refused; and the sign-in page, the three role pages and a record page
and the 404 page in light and dark, the quick jump, claim, cancel, credential upload, opening a credential file as the admin, both CSV
exports and the post-a-shift form all run with no `securitypolicyviolation` event and no CSP line in the console. With PostHog on, `e2e/analytics-keyed.e2e.ts` runs a whole
session (a key, an identified person, the browser's events through `/ingest`) and fails on any violation: PostHog starts and sends to `/ingest/e/`, with no violation.

## Analytics

PostHog (US cloud, project "ShiftPatch"), set up for the founder's wish list and for a real production health app (tasks I4 and I7). It is
off unless `NEXT_PUBLIC_POSTHOG_KEY` is set. The key is public by design (it is in the page), and it is read when a request is served, not
frozen into the build, so the same build runs with and without it. It is set in Vercel for Production and for the `qa` preview branch only, so a
local run, the e2e suite, the unit tests and every other preview load nothing and send nothing. It is never put in git or in tests.

| Setting | What |
|---|---|
| `NEXT_PUBLIC_POSTHOG_KEY` | The project's public key (`phc_...`). With none, nothing is loaded, sent or stored, by the browser or by the server |
| `ANALYTICS_ID_SECRET` | At least 32 random characters, server only. Makes the pseudonyms below. With none (or a shorter one), nobody is identified: page views and events stay anonymous |
| `ANALYTICS_REQUIRE_CONSENT` | `true` (or `1`, `yes`, `on`) switches to opt-in: nobody is measured until they turn "Don't measure my use" off on `/privacy`. Off by default (the US way: measured unless the person opts out). For the European Union, later. There is no banner yet: the switch on `/privacy` is the whole of it |

**Who is who in PostHog.** A signed-in person is a *pseudonym*: the HMAC-SHA256 of their user id with `ANALYTICS_ID_SECRET`, in hex, cut to
32 characters (`src/lib/analytics/pseudonym.ts`). The same person always gets the same one, so their visits and their server events join
up. PostHog never receives the real id, the name or the email, and without the secret nobody can turn a pseudonym back into an id or check
a guess (our ids, such as `nurse-1`, are guessable, so a short secret is refused). The browser is told its pseudonym by the server
(`GET /api/me/analytics`) and calls `identify(pseudonym)` after sign-in and on load when signed in; the only person property is `role`.
`reset()` runs on sign-out and when another person signs in on the same browser, so two people are never joined. An agency's users, and
every event about one of its shifts, carry the PostHog group `agency` = the HMAC of the agency id with a different prefix (so a group key
can never equal a person's pseudonym). No agency name is ever sent. The visitor id is kept in this browser (`persistence:
"localStorage+cookie"`, the cookie for this host only) so visits add up; the opt-out removes it.

**What is tracked.** Page views (path only) and these events. Every event also carries `role` (`nurse`, `agency` or `admin`, the actor's)
and nothing else about the person. A business event is sent **from the server**, once, after the change was saved and after the answer
went out; the browser has no copy of it, so nothing counts twice.

| Event | Sent from | Properties | When |
|---|---|---|---|
| `$pageview` | browser | none (the path, as `$pathname`) | A page opens. `/`, `/nurse`, `/agency`, `/admin`, `/privacy`, or `/shifts/:id`, `/nurses/:id`, `/agencies/:id`; anything else is `/other` |
| `quick_jump_opened` | browser | none | The quick jump (Cmd+K) opens |
| `theme_changed` | browser | `theme` (`system`, `light` or `dark`) | The theme choice changes |
| `export_downloaded` | browser | `list` (`timesheets` or `audit_log`) | "Export CSV" is clicked (the browser then downloads the file) |
| `signed_in` | server, `POST /api/auth/login` | none | A sign-in succeeded. Not a failed one |
| `shift_claimed` | server, `POST /api/shifts/:id/claim` | none. Group `agency` = the shift's agency | A claim committed |
| `claim_refused` | server, the same route | `status` (400 to 599). Group `agency` when the shift exists | The claim was refused (403, 409, 404...) |
| `shift_cancelled` | server, `POST /api/shifts/:id/cancel` | `reason` (`no-show` or `advance`). Group `agency` = the shift's agency. `role` is who cancelled | A cancel committed |
| `shift_posted` | server, `POST /api/shifts` | none. Group `agency` = the posting agency | A shift was saved |
| `shift_deleted` | server, `DELETE /api/shifts/:id` | none. Group `agency` = the shift's agency. `role` is who deleted it | A delete committed |
| `credential_uploaded` | server, `POST /api/credentials` | none | An upload was saved |
| `credential_reviewed` | server, `POST /api/credentials/:id/review` | `result` (`approved` or `rejected`) | A review committed |

`$identify` (pseudonym, `role` only) and, when the browser joins an agency group, `$groupidentify` (type `agency`, key a pseudonym, no
properties) are the only other things the browser sends. Bulk cancels are one `shift_cancelled` each: there is no separate bulk event.

**What is never tracked.** No names, emails, real ids of people or records, search text, free text, file names, dates, or document data. **No TB
test results, license documents or any other health data, ever.** PostHog's HIPAA agreement (BAA) is only on its paid plans, and we are not
on one, so the rule is to never send health data at all, not to rely on an agreement. No query string (it holds search text), no record id (it becomes
`:id`), no referrer. No session recording, no autocapture, no heatmaps, no dead or rage clicks, no surveys, no error capture, no feature flags.
The visitor's IP address is not forwarded (the browser's goes through our `/ingest` route, which does not pass it on; the server's events are
sent with GeoIP off and no client address), and the project discards IPs on its side too. Browser events carry `$geoip_disable` as well:
they reach PostHog from our server, so a location lookup would place every visitor at the server's data centre.

**Consent, the US way, ready for Europe.**

- **`/privacy`** (`src/app/privacy/page.tsx`) says in plain words what is measured, what never is, why, and how to turn it off. It is public and is
  linked from the sign-in page and from the foot of every signed-in page.
- **"Don't measure my use"** is a switch on that page, one per person, kept in the database (`users.analytics_opt_out`: `true` opted out, `false`
  allowed, `null` never chose, so the deployment's default decides). `GET /api/me/analytics` answers `{ optOut, analyticsId, agencyGroup }`
  (`analyticsId` and `agencyGroup` are `null` when the person is opted out, a browser signal is on or there is no secret) and `PUT` with
  `{ "optOut": true | false }` saves it and answers the same shape. Any signed-in role, only their own. It follows the route rules like
  every other route (401, 400 in the error shape, 405, an audit row `me.analytics` for every change).
- **When someone is opted out, nothing is sent for them**: the browser does not load PostHog, or stops it, resets it and removes the cookie and
  local storage entry it kept (`opt_out_capturing`); the server checks the switch (one primary-key read, after the answer) before it sends any event.
- **Browser signals always win.** `Sec-GPC: 1` or `DNT: 1` on a request means the server sends nothing for it, and `navigator.globalPrivacyControl`
  or `doNotTrack` in the browser means PostHog is never loaded. They win over the switch and over `ANALYTICS_REQUIRE_CONSENT`.
- **Another open tab** keeps its old setting until it is reloaded (the setting is read when a page loads); the server side takes the change at once.
- **Before sign-in** the page cannot know who is there, so the sign-in page counts its visitors anonymously (page views only, no pseudonym).
  A browser signal stops that too. With `ANALYTICS_REQUIRE_CONSENT`, nothing is counted before sign-in.

**How it is kept that way**, in layers, each enough on its own (`src/lib/analytics/`, `src/lib/client/analytics.ts`; tests in
`tests/analytics.test.ts` and `tests/client-analytics.test.ts`):

1. `track` (browser) and `reportAfterResponse` (server) are the only ways to send an event: one typed function or event name each, with fixed
   words or a number as the only properties (the server's list is `SERVER_SCHEMA` in `src/lib/analytics/schema.ts`, the browser's is `SCHEMA` in
   `src/lib/client/analytics.ts`, both built from the same checks). A call site cannot pass free text, a name or an id.
2. The server rebuilds each event's properties from that list and drops anything else. The browser's `before_send` (`sanitizeEvent`) runs on
   everything PostHog is about to send: it drops every event that is not on the list (so `$autocapture`, `$pageleave`, `$exception` and the rest never
   leave, and neither does a business event a browser might try to send), rebuilds the properties from an allowlist, rebuilds `$pathname` with
   `safePath`, and allows only `$identify` for a 32-hex pseudonym with `$set: { role }`, `$groupidentify` for the `agency` group by a pseudonym,
   and `$groups: { agency: pseudonym }`. An event whose `distinct_id` is not a random visitor id or a pseudonym is dropped. `$set_once`, `$unset`, any other person
   property, `$current_url`, `$referrer`, `$referring_domain`, `$initial_*`, the title, the time zone and the screen size are gone.
3. The PostHog settings switch off everything that reads the page (`POSTHOG_CONFIG` in `src/lib/client/analytics.ts`).
4. The decision whether anything runs at all (`planAnalytics` in `src/lib/client/analytics.ts`, and the rules in `src/lib/analytics/signals.ts`): a signal, then the switch, then the default.

**Server events never slow down, fail or change an answer.** They are sent with `posthog-node` from `after()` (`next/server`), so the answer is out first
and the function stays alive until the event is flushed (`shutdown`), which is what Vercel needs. Each runs in a `try`, with a short timeout and no
retries, and logs only the kind of error. A report is made only once the change is committed (or, for `claim_refused`, once it was refused). The server
talks to `https://us.i.posthog.com` directly, with the same project key, GeoIP off and no client address. `tests/analytics.test.ts` runs the real
library with `fetch` stubbed: failing, a 500 and a 429 leave every answer as it was.

The PostHog project was set up with the same locks on its side, as a second line (client IPs discarded; session recording, autocapture,
heatmaps, dead clicks and surveys off). Those are project settings in PostHog, not code, so nothing here can check them; the settings
in the code are what the app relies on.

**The `/ingest` proxy.** The browser sends events to our own address, `/ingest`, so a Content-Security-Policy can stay at
`connect-src 'self'` and blockers that match PostHog's host do not drop them. `ui_host` is `https://us.posthog.com`. It is a route
(`src/app/ingest/[[...path]]/route.ts`, rules in `src/lib/ingest.ts`), not the `rewrites` PostHog's guide shows, because a rewrite
forwards every request header: the session cookie (`__Host-shiftpatch_session`, which the browser does send to our own address) and
the `Authorization` header would reach PostHog. The route builds its own request instead:

- Fixed hosts (`us.i.posthog.com`, `us-assets.i.posthog.com`), so the caller cannot choose where it goes, and no redirect is followed.
- Only `POST /ingest/e`, `/ingest/i/v0/e` and `/ingest/batch` (events, up to 512 KB) and `GET /ingest/static/<file>` (one file name).
  Anything else is a 404 `{ "error": "Not found" }`, another method a 405, a larger body a 413, and PostHog being down a 502.
  The body is read in pieces and the read stops at the first piece past 512 KB, so a body with a missing or false
  `Content-Length` is never held in memory whole.
- With analytics off (no `NEXT_PUBLIC_POSTHOG_KEY`) the browser sends nothing here, so every path is a 404 and nothing is
  forwarded: the route is not a free relay to PostHog on a deployment that does not use it.
- Only `Content-Type` and `User-Agent` go upstream, and only the query keys the library sets (`compression`, `ip`, `_`, `ver`,
  `retry_count`). No cookie, no `Authorization`, no referrer (it holds the page's query string), no visitor address.
- Nothing comes back but the status, the content type and, for a script, its caching. No cookie from PostHog.
- It needs no sign-in (the sign-in page reports too) and writes no audit row. A capture answer is never cached (`no-store`); a script
  file keeps PostHog's own caching.
- `skipTrailingSlashRedirect` is on in `next.config.ts`, because PostHog's paths end in a slash.

**How it is tested.** `pnpm e2e` runs two app servers from one build. The first has no key and checks that a whole session sends nothing to
`/ingest` or outside the app (`e2e/analytics.e2e.ts`). The second (`e2e/keyed-server.mts`) has a key and a secret, with PostHog replaced by a file
(`e2e/support/posthog-capture.cjs`: nothing leaves the machine), and `e2e/analytics-keyed.e2e.ts` checks what a real browser and the real server
send: the pseudonym and the group, the server's business events once each, no browser copy, nothing naming anyone, no CSP violation, and nothing at
all for someone opted out (also by the switch on `/privacy`), with Global Privacy Control, or with Do Not Track, with the stored visitor id removed.
The proxy's rules are in `tests/ingest.test.ts`.
