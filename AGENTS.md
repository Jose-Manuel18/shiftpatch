# ShiftPatch

A nurse shift marketplace, built as a hiring trial project. Agencies post open
nursing shifts, nurses claim them, and an admin watches everything live.

Nurses do not belong to an agency. There is one shared nurse roster, and any
nurse can claim a shift from any agency.

This file is the single source of project rules for every AI agent.
`CLAUDE.md` only imports it. Every AI session on this project is submitted
unedited as part of the trial.

## Sources of truth

- `docs/ShiftPatch-Technical-Spec.md` is the spec we were given: seed data, six
  routes with exact formats, 15 test IDs. Automated checks run against it. If
  this file and the spec disagree, the spec wins. Stop and say so.
- `docs/Founder-Brief.md` is the founder's brief and full wish list. The spec is the minimum the checks
  need; the wish list is what the founder wants. Something missing from the spec is not "not asked":
  check the wish list and decision D3 in `TASKS.md` before saying what is in or out of scope.
- `TASKS.md` lists everything still to do, one task per thread or subagent. Take work from there
  and tick it when it is done.
- `PENDING.md` holds the clarifying questions we sent to the recruiter and what we
  decided (none is open). Read it before touching cancel, the admin status badge,
  or seed data handling.
- `docs/DESIGN.md` is the source for every screen's look, layout, copy and test ID placement. Every
  frontend task follows it. `docs/PRODUCT.md` says who the screens are for.

## Stack

- TypeScript, Next.js, Neon Postgres. Deployed on Vercel. CI on GitHub Actions.
- Uploaded credential files are stored in the database. No separate file
  service.

## A. Fixed by the brief and the spec. Never change these.

1. TypeScript everywhere.
2. Fictional, neutral brand ("ShiftPatch"). Never the hiring company's name or assets.
3. Seed data loaded exactly: 2 agencies, 2 nurses, 1 admin, 3 shifts, with
   their ids, names, emails, password and credential dates.
4. Login roles are `nurse`, `agency`, `admin`.
5. Times are 24-hour, facility-local. No time zone conversion.
6. Authenticated routes take `Authorization: Bearer <token>`. Login returns a
   JWT.
7. Every error looks like `{ "error": "<message>" }`.
8. Every shift has the same shape: `id, agencyId, agencyName, role, date,
   startTime, endTime, status, claimedBy` (`null` when open).
9. `POST /api/auth/login`: 200 `{ token, user: { id, name, role } }`.
   401 `{ "error": "Invalid email or password" }`.
10. `GET /api/shifts`: every shift across both agencies, as `{ shifts: [...] }`.
11. `POST /api/shifts`: agency only, scoped to its own `agencyId`. 201 with the
    shift.
12. `POST /api/shifts/:id/claim`: nurse from the token, empty body, must check
    credential expiry. 200 with the shift.
    403 `{ "error": "Credential expired, cannot claim shift" }`.
13. `POST /api/shifts/:id/cancel`: reason is `"no-show"` or `"advance"`. Reopens
    the shift. 200 with the shift plus
    `cancellation: { reason, previousNurseId }`.
14. `GET /api/agencies/:agencyId/shifts`: that agency's own shifts, as
    `{ agencyId, shifts }`.
15. The 15 test IDs, exactly as named, on the element that does the action.
    `notification-banner` is the same ID for success and error.
16. Credential upload with an expiry date must exist on screen. Its route is
    ours to design.
17. Delivery: live URL with the seed data, CI green (type check, lint, tests),
    no secrets in git history.
18. An `ESCALATION.md` (Problem, Root cause, Alternative solutions considered,
    Recommended solution, Impact/urgency) is committed the moment we hit a real
    escalation. Never as a defensive habit. Escalating means saying what we can't
    build, why, and to whom. No reply comes during the trial, so nothing waits for one.

## B. Must stay allowed

These look like missing validation. They are not. The spec's own seed data and
examples depend on them, so "fixing" them fails the automated checks.

19. Past dates on shifts. Every seed shift is dated October 2026.
20. Night shifts: an end time before the start time means the shift ends the
    next day (19:00 to 07:00). Equal start and end times also mean the next day:
    a 24-hour shift (08:00 to 08:00).
21. No license-type matching: an RN or LPN shift can be claimed by any nurse.
22. Touching shifts: one ends at 07:00, the next starts at 07:00. In the spec,
    `nurse-1` holds `shift-2` and claims `shift-1`, which touch.

## C. Our rules

23. Claim route (`POST /api/shifts/:id/claim`): a nurse cannot claim a shift
    that overlaps in time with a shift that same nurse already holds.
24. Details of rule 23:
    - Touching is not overlapping (rule 22).
    - The answer is 409
      `{ "error": "Shift overlaps with a shift you already hold" }`.
    - Claim checks run in this order: credential (403), shift still open (409),
      overlap (409).
    - The database enforces it too, so two claims at the same moment cannot
      both pass.
25. Every route checks in the same order: signed in (401), role allowed (403),
    is it theirs (403), then the business rule.
26. Every route needs a token, except login.
27. An agency reads and changes only its own shifts. The admin sees all.
28. A claim on a shift that is not open gets 409. Only one nurse can win.
29. Cancel is allowed for the nurse who holds the shift, the agency that owns
    it, and the admin, with either reason. The recruiter left this to our judgment
    (`PENDING.md` item 2, 2026-11-26).
30. An uploaded credential is "pending" until the admin approves it. Only an
    approved, unexpired credential allows claims.
31. Uploaded files are private, PDF, JPG or PNG only, 4 MB at most. (Vercel refuses any request
    over 4.5 MB before our code runs.)
32. Screens:
    - The root address shows the login form.
    - Each role's page shows everything for that role, with no menu needed.
    - Claim and cancel are one click.
    - The claim button is never disabled.
    - The banner stays until the next action and shows the server's exact
      message.
33. The audit log gets a row for every change and every denied attempt: 403, 409,
    failed logins, and 400 or 404 answers to a signed-in user. Nothing is logged for
    a request without a valid token (401), a wrong method (405) or an unknown address.
    One exception (asked by the owner 2026-11-29, task B17; README, "Audit log caps"): a blocked
    login (429) is one row per block, not one per try. A signed-in person's denied attempts have no
    cap, on purpose, for testing (owner decision 2026-11-29): the trial's automated script may look
    for each one. Do not add a cap without the owner's OK. README, "Known gaps".
34. Passwords are stored hashed. No secrets in code.
35. Our own lists get server-side search and paging. The required answer shapes
    stay untouched.

## D. Additions outside the spec (owner approved 2026-11-26)

The spec defines none of these. `README.md` lists every route and its parameters.

36. Extra routes: credentials (upload, list, review, file), audit log, timesheets, cancellations,
    who am I (`GET /api/me`), the person's own analytics switch (`GET` and `PUT /api/me/analytics`, rule 56), shift counts (all, and per agency), CSV export (audit log, timesheets), the email log (`GET /api/emails`, admin only: every notification, held or sent to a demo inbox only, see README, "Email notifications"),
    logout (`POST /api/auth/logout`), one shift (`GET /api/shifts/:id`, the spec's shift shape, 404
    `Shift not found`), deleting an open shift (`DELETE /api/shifts/:id`, task F18, owner approved 2026-11-30: the owning agency
    or the admin, 204; a filled shift is 409 `Shift is filled. Cancel it before deleting it`, so its nurse is told by the cancel
    first; the row is kept, marked deleted, and every list, count and lookup leaves it out), one credential (`GET /api/credentials/:id`, the list's shape without the file, owner nurse and admin,
    rule 54 for a nurse; owner approved 2026-11-28), the directory (`GET /api/directory`: `ids` or `q`, answering `{ people: [{ id, name, role }] }`;
    the admin sees everyone, an agency every agency and the nurses of its own shifts, a nurse every agency and themself;
    people a caller may not see are left out, never a 403; F20: `q` also matches the id, and for the admin the email, and the admin
    alone may `browse=1` through everyone, answering `{ people, total }`, any other role 403), and the opt-in cookie sign-in (login with `X-Auth-Mode: cookie`).
    Routes also accept that cookie when there is no `Authorization` header (the header wins), and a
    cookie request that changes data from another origin is a 403. The spec's header flow is unchanged.
37. Filters, search, sort and paging (`status`, `claimedBy`, `q`, `sort`, `limit`, `offset`, total in
    `X-Total-Count`) are optional. So are the F20 additions (task F20, 2026-11-30): `role` on the two spec shift lists (one role, any
    case); `includeCounts=1` on credentials, cancellations, the audit log, emails and the directory's browse (`counts` in the body);
    `action` on the audit log and its export; `status` for a nurse on their own credentials; the admin's `nurseId` and `agencyId` on
    cancellations; `X-Total-Hours` on timesheets; and `q` on the spec shift lists also finding the holding nurse's name, for the
    admin and inside an agency's own list only. And so is a date window (`from` and `to`, `YYYY-MM-DD`, both
    inclusive, on the shift's start date; also on timesheets, their export and the two shift counts; and, on
    `created_at` with `tz`, an IANA time zone name defaulting to UTC, on cancellations, credentials, the
    audit log and its export, and the email log).
    With no parameters, or an empty `q`, `sort`, `from` or `to`, the two spec lists answer exactly as the
    spec shows. A bad date, or `from` after `to`, is a 400.
38. Any signed-in role can list all shifts. The admin can read any agency's list.
39. Shifts are listed in creation order. New ids continue the seed: `shift-4`, `shift-5`.
40. A shift's `role` is any short name. The spec's data uses RN and LPN and lists no allowed values.
41. Status codes: 400 bad input, 401 `Not signed in`, 403 `Forbidden`, 404 unknown id or address,
    405 wrong method, 409 `Shift is not claimed` when cancelling an open shift,
    429 `Too many failed logins, try again later` (with `Retry-After`) on login.
42. Login tokens last 12 hours. A wrong email, a wrong password and a missing field all get the
    same 401, in the same time. Only failed logins count toward a limit: 20 per IP and email and
    100 per IP, per 15 minutes. A correct login is never counted.
43. A credential is judged on the day of the shift, and counts through its expiry date.
44. A new upload replaces the nurse's earlier unreviewed upload.
45. Timesheets: one row per filled shift dated today or earlier. Hours come from the shift times.
46. Security headers on every answer, including an enforced Content-Security-Policy (task I5): pages get a nonce and no
    `'unsafe-eval'` in production, API answers get `default-src 'none'`. Any new script, style, font, image or outside host
    needs the policy changed in `src/lib/csp.ts` first (README, "Security headers"). Deploys run migrations. Nothing seeds automatically.
54. A nurse gets 403 for any credential that is not theirs, whether it exists or not (owner approved
    2026-11-26). The admin gets 404 for an unknown id.
56. Analytics (tasks I4 and I7; owner approved the production setup 2026-11-27): PostHog, only when `NEXT_PUBLIC_POSTHOG_KEY` is
    set. A signed-in person may be identified to PostHog only by a pseudonym the server computes (HMAC-SHA256 of the user id with
    `ANALYTICS_ID_SECRET`, hex, 32 characters; with no secret nobody is identified), with `role` as the only person property, and an agency's
    people and shifts by the `agency` group (another pseudonym, never a name). Nothing else about a person or a record may ever be sent:
    no names, emails, real ids, search text, free text or file names, and **never health data** (TB results, license documents): PostHog's
    HIPAA agreement is only on paid plans, so the rule is to send none. No recording, autocapture, heatmaps or surveys, and the IP is not
    forwarded. The business events are sent from the server only, after the change is saved and after the answer (`after()`), and must never
    slow down, fail or change an answer; the browser sends page views and UI events only, so nothing counts twice. The browser sends through
    our own `/ingest` route (outside `/api`, no sign-in, no audit row, fixed PostHog hosts, no cookie or token forwarded). Consent: `/privacy`
    says what is measured; each person has a "Don't measure my use" switch (`users.analytics_opt_out`, `GET` and `PUT /api/me/analytics`,
    any role, their own, under rules 25, 26 and 33); opted out means nothing is sent for them by the browser or the server; `Sec-GPC` or
    DNT (header or browser) always wins; `ANALYTICS_REQUIRE_CONSENT` (default off) makes it opt-in. README, "Analytics".
57. Email: at most 50 sends a day in all, and no limit per person inside them. That is on purpose, for testing (owner decision
    2026-11-29, task B17): the trial's automated script may claim and cancel many times, and a limit per person could hold its
    emails. So one account can use up the day's 50; do not add a limit per person without the owner's OK. README, "Known gaps".
58. `/ingest` answers 404 for everything when analytics is off (no `NEXT_PUBLIC_POSTHOG_KEY`), and stops reading a body at 512 KB
    (asked by the owner 2026-11-29, task B17).

## E. Branches, pull requests and tasks (owner's rules, 2026-11-26)

47. There are two permanent branches. `main` is production: https://shiftpatch-vert.vercel.app.
    `qa` is QA: https://shiftpatch-git-qa-josemanuel18s-projects.vercel.app (a Vercel preview,
    visible only when signed in to Vercel).
48. Every feature or fix is built on its own short-lived branch, cut from `qa`, and reaches `qa`
    only through a pull request.
49. Production changes only through a pull request from `qa` into `main`.
50. An AI agent never pushes to `main` or `qa`, never merges a pull request and never force-pushes.
    It pushes its own branch, opens the pull request, and stops. Only the owner merges.
51. A pull request says what changed and why, names the `TASKS.md` item it closes, and has
    `pnpm verify` green in CI.
52. Every task in `TASKS.md` has a "Depends on" line. Never start a task before everything on that
    line is ticked. If a dependency is missing from the line, add it before starting.
53. Rules 48 to 50 are also enforced on this machine. A git hook (`.githooks/pre-push`, switched on
    by `pnpm verify` and by a fresh `pnpm install`) refuses any push to `main` or `qa`. Never skip it: no `--no-verify`, and no
    change to `core.hooksPath`. Claude's project settings (`.claude/settings.json`) also refuse
    `gh pr merge`, `--no-verify` and force pushes.
55. A pull request is tested on top of the latest `qa`, not only on its own. Before it is reported
    ready, and again each time `qa` moves while it is open, the agent merges the latest `qa` into its
    branch (a merge commit, never a rebase or force-push), runs `pnpm verify` and `pnpm build`, and
    pushes. The owner merges one pull request at a time, only after its checks pass on that latest
    `qa`. GitHub can't enforce this on a free private repo, so it rests on this rule (owner decision,
    2026-11-26, after two green pull requests broke `qa` together).

## Commands

- `pnpm verify`: type check, lint and tests. Run it before saying anything is done.
- `pnpm build`: the production build. CI runs it as its own job. Run it too when a change moves imports
  between files in `src/lib/`: a circular import passes the tests but breaks the build.
- `pnpm e2e`: the browser suite (Playwright, Chromium) in `e2e/`. It drives the production build through the
  spec's flows using the 15 test IDs. It starts its own throwaway Postgres (PGlite behind a local socket) and
  loads the seed data before every test, so it never touches `dev`, QA or production, and it is not part of
  `pnpm verify`. CI runs it as the `e2e` job. First time on a machine: `pnpm exec playwright install chromium`.
  Run it before saying a change to a role page is done. Never run it, or any other test, on native Windows (owner,
  2026-11-28: tests are very slow there). Run tests on the Mac, or inside WSL on the Windows PC (README, "Volume on a real Postgres").
- `pnpm security`: dependency audit, Semgrep static scan (OWASP Top 10 and more) and gitleaks over
  the git history. Needs Docker. CI runs the same three as separate jobs. A false positive gets a
  narrow `nosemgrep` comment with its reason, never a blanket ignore.
- `pnpm db:migrate`: apply the SQL migrations in `drizzle/`. Also runs on every production deploy
  and every QA deploy. Other preview builds run `pnpm db:check` instead, and any preview build that
  points at the production database fails.
- `pnpm db:seed`: WIPES the database and loads the spec's sample data. Local `.env.local`
  (`vercel env pull .env.local`) points at the Neon branch `dev`, which the QA site also uses, so
  this resets `dev` and the QA site, never the live app. It
  refuses the production database (Neon branch `main`) unless you pass `--production`, and that
  needs the owner's OK.
- `pnpm db:volume`: applies the migrations, WIPES the database, loads the spec's seed and then the volume (20 more agencies, 10,000
  nurses, 50,000 shifts over three years, about 12,000 credentials, 5,000 cancellations, 100,000 audit rows, 50,000 emails). It refuses any database that
  is not on this machine (`localhost`, a loopback address or a Unix socket) and does not read `.env.local`, so it can never reach the
  shared `dev` database or production. `DATABASE_URL` must be set by hand. Check a running production build on it with
  `pnpm exec tsx scripts/volume-check.mts http://localhost:3000`. Heavy runs go to WSL on the Windows PC, never native Windows (see README, "Volume on a real Postgres").
- `pnpm smoke <url>`: replays the spec's examples against a running app and changes its data. It
  runs on `localhost` only, unless you pass `--production`. Previews sit behind Vercel's sign-in, so
  it cannot reach the QA site.
- `pnpm transcripts`: copy every AI session about this project into `../shiftpatch-transcripts`,
  with an index. The owner's private details are replaced with `[REDACTED: ...]` markers, using
  rules kept outside the repo. Start new threads inside this project so their sessions are found.
- `pnpm db:generate`: create a migration after changing `src/db/schema.ts`.
- Tests run on an in-memory Postgres (`tests/setup.ts`) and never touch the real database.

## Building outside the spec

Anything that is not in the spec (a route, a status code, a validation, a field) needs the owner's
approval. Build it, then have an independent subagent confirm it is not in the spec
(`.claude/commands/spec-check.md` holds the brief; in Claude Code run `/spec-check <items>`).
Batch everything into ONE list for the owner, with one line each on what it is for.

## How we work

- Definition of done: `pnpm verify` is green before a step is reported as finished. Paste the real
  command output only when the report adds or changes tests. Otherwise one line saying it is green
  is enough.
- Tests first. Write the tests from the spec's examples before the code they check.
- Run independent work in parallel with subagents. Each gets one narrow job and the list of files
  it may touch. Review their work before reporting it.
- A merge into `qa` deploys the QA site. A merge into `main` deploys production. After a
  production deploy, run `pnpm smoke <url> --production`: it replays the spec's examples against
  the live app. It changes data, so it needs `pnpm db:seed --production` before and after, with the
  production database address in `DATABASE_URL` (`vercel env pull` no longer gives it). Day to day,
  check changes with `pnpm dev` and `pnpm smoke http://localhost:3000` on the `dev` database.
