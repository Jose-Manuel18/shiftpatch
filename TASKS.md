# Tasks

Everything still pending. One task is one piece of work for one thread or one subagent.

Rules for this file (`AGENTS.md`, section E):

- Every task has a **Depends on** line. Do not start a task until everything on that line is
  ticked. "Nothing" means it can start now.
- A task is done when its pull request is merged by the owner and `pnpm verify` is green. Then
  tick it here.
- New work that comes up is added here first, with its own **Depends on** line.

Questions we sent the recruiter, and what we decided, live in `PENDING.md` (none is open).

Do I1 and I2 first. Until they are done, the QA site shares the production database and its
sign-in does not work.

## Decisions (owner)

- [x] **D1. How the frontend keeps the login token.** Decided 2026-11-26: the HttpOnly cookie
  (option B, opt-in). Today the backend only accepts the token in the `Authorization` header. The
  safer option is a cookie that page scripts cannot read, which needs a backend change (B7).
  Depends on: nothing.
- [x] **D2. Limit login attempts or not.** Decided 2026-11-26: yes, a generous limit: failed logins
  only, 20 per IP and email and 100 per IP, per 15 minutes.
  Depends on: nothing.
- [x] **D3. Final scope.** Decided 2026-11-26. Firm: everything on the wish list except email,
  PostHog and the export. Stretch: PostHog and email. Out on purpose: the export as asked.
  Note 2026-11-27 (X3, a fact, not a change of the decision): both stretch items shipped. PostHog is I4 and I7. Email is B8: logged for
  the admin and sent through Mailjet to a demo inbox; real recipients need the company's own sending account and domain (README,
  "What's needed to go live"). The export was not built (`ESCALATION.md`).
- [x] **D4. Private details in the transcripts.** Decided 2026-11-26: private details unrelated to
  this project are replaced with visible `[REDACTED: ...]` markers. Nothing else is edited.

## Infrastructure

- [x] **I1. A second database for QA and local work.** Done 2026-11-26: Neon branch `dev`, given
  to local machines through Vercel's Development environment (`vercel env pull`). `db:seed` refuses
  production and `smoke` refuses remote addresses unless given `--production`. Pointing the QA site
  at `dev` is I2.
  Depends on: nothing.
- [x] **I2. A working QA site.** Done 2026-11-26: Vercel's Preview environment (the QA site and
  every other preview) now uses the `dev` database from I1, seeded, and its own `JWT_SECRET`. The
  Neon integration covers Production only. QA builds migrate again (`vercel.json`); other preview
  builds skip migrations, and a preview build refuses to migrate production (`scripts/guard.ts`).
  Depends on: I1.
- [x] **I3. Security checks in CI.** Done 2026-11-26: CI jobs `audit` (`pnpm audit`), `semgrep`
  (OWASP Top 10 and more) and `secrets` (gitleaks over the git history), all green. `pnpm security`
  runs the same locally. Actions are pinned to commits.
  Depends on: nothing.
- [x] **I4. PostHog (stretch).** Privacy-safe setup only: no session replay, no names, emails or
  document data in events.
  Depends on: F7.
  Done 2026-11-27: `posthog-js` starts once in the app shell, only when `NEXT_PUBLIC_POSTHOG_KEY` is set (no key: nothing is
  loaded or sent, locally, in tests, in e2e and on other previews). Events go through our own `/ingest` route, a small proxy with
  fixed PostHog hosts and a short list of paths that forwards no cookie or token (a plain rewrite would have sent the session
  cookie to PostHog). No recording, autocapture, heatmaps, identify or person profiles, no stored visitor id, Do Not Track
  respected. Page views are sent by hand with the path only (`/shifts/:id`). Eleven typed events (`src/lib/client/analytics.ts`),
  sent after the action succeeded, plus `claim_refused` with its status; a `before_send` allowlist drops anything else. The only
  person-ish property is the viewer's role. Sign-out resets PostHog. `/spec-check`: both items NOT IN SPEC. README "Analytics" lists it all.
- [x] **I5. Content-Security-Policy header.** It must cover the real scripts and styles.
  Depends on: F7. Also I4, if PostHog is built.
  Done 2026-11-27: an enforced policy on every answer except the build's static files, set by `src/proxy.ts` and built in
  `src/lib/csp.ts`. Pages: `default-src 'self'`, scripts only with a fresh per-request nonce plus `'strict-dynamic'` (no
  `'unsafe-inline'`, no `'unsafe-eval'` in production), style elements with the nonce, `style-src-attr 'unsafe-inline'` for the
  `style=""` attributes only, `connect-src 'self'` (PostHog goes through `/ingest`), `object-src 'none'`, `base-uri 'none'`,
  `frame-ancestors 'none'`, `upgrade-insecure-requests`. API and `/ingest` answers: `default-src 'none'; frame-ancestors 'none'`
  (the credential file is a download, so it needs nothing more). One hash exception, for Next's own 404 page style. Development
  alone adds `'unsafe-eval'` and un-nonced styles, pinned in `tests/csp.test.ts`. Vercel's preview toolbar on QA is blocked on
  purpose. `e2e/csp.e2e.ts` fails on any `securitypolicyviolation` across the main flows in light and dark; PostHog checked by hand
  with `phc_test`. README "Security headers" lists every exception and why.
- [x] **I6. Production build in CI.** Done 2026-11-26: a `build` job runs `pnpm build` on every pull
  request. B4 passed CI but failed on Vercel: two files imported each other, and only the production
  build loads them in the order that crashes. This job catches that before Vercel does.
  Depends on: nothing.
- [x] **I7. PostHog for production.** Owner decision 2026-11-27: move analytics from "demo-safe" to what a real production
  health app ships. Pseudonymous identify (HMAC of the user id, `ANALYTICS_ID_SECRET`), the `agency` group, business events sent
  from the server after the response, a `/privacy` page, a per-user "Don't measure my use" switch (`GET`/`PUT /api/me/analytics`),
  GPC and DNT always win, an opt-in mode for Europe (`ANALYTICS_REQUIRE_CONSENT`). Health data never goes into an event.
  Depends on: I4, I5.
  Done 2026-11-27: `ANALYTICS_ID_SECRET` makes the pseudonym (`src/lib/analytics/pseudonym.ts`); with none, nobody is identified. The browser
  `identify`s by it (role only) and joins the `agency` group; the visitor id now persists (`localStorage+cookie`) and the opt-out removes it. The
  seven business events (`signed_in`, `shift_claimed`, `claim_refused`, `shift_cancelled`, `shift_posted`, `credential_uploaded`,
  `credential_reviewed`) are sent by the server with `posthog-node` after the answer (`after()`), and their browser copies are gone. `/privacy`, the
  "Don't measure my use" switch (`users.analytics_opt_out`, migration 0009, `GET`/`PUT /api/me/analytics`), `Sec-GPC`/DNT on both sides and
  `ANALYTICS_REQUIRE_CONSENT`. The `before_send` allowlist now also passes `$identify`, `$groupidentify` and `$groups`, with only the allowed fields.
  New unit tests, a volume probe for the new column, and a second e2e server with analytics on (PostHog replaced by a file) for
  `e2e/analytics-keyed.e2e.ts`. `/spec-check`: all eight items NOT IN SPEC. AGENTS.md rule 56 rewritten. README "Analytics" lists every event.

## Backend

- [x] **B1. "Who am I" route.** Done 2026-11-26: `GET /api/me` answers `{ id, name, role }` from
  the token alone, 401 for a missing, tampered or expired token, never cached. Listed in README.
  Depends on: nothing.
- [x] **B2. Counts route.** Done 2026-11-26: `GET /api/shifts/counts` and
  `GET /api/agencies/:agencyId/shifts/counts` answer open, filled and cancelled (open now and
  reopened by a cancel) from one database query. Tested with the seed (2 open, 1 filled), in README.
  Depends on: nothing.
- [x] **B3. Search and sort on lists.** Done 2026-11-26: `q` (case-insensitive "contains", at most
  100 characters) and `sort` (`field` or `-field`) on both spec shift lists, credentials, audit log,
  timesheets and cancellations. A bad `sort` or a long `q` is a 400. With no parameter the spec lists
  answer exactly as before. Migration 0002 adds `pg_trgm` and trigram indexes. Each list's filter,
  search, sort and scope lives in one function in `src/lib/`, for B4 to reuse.
  Depends on: nothing.
- [x] **B4. Export to a file.** Done 2026-11-26: `GET /api/audit-log/export` (admin) and
  `GET /api/timesheets/export` (scoped like the list) stream every matching row as CSV with the
  lists' own filters, `q` and `sort`, a byte-order mark, CRLF, formula escaping and one `ok` audit
  row each. Not the inspector export (see `ESCALATION.md`).
  Depends on: B3.
- [x] **B5. Volume test.** Done 2026-11-26: `tests/volume.test.ts` loads 12,003 shifts, 2,000 nurses,
  52 agencies, 10,002 credentials, 10,000 cancellations and 50,000 audit rows (`VOLUME_SCALE=10`: 120,003
  shifts, 500,000 audit rows, never in CI), runs `EXPLAIN ANALYZE` on every query of every list, counts route
  and export, and fails any page that reads more than `10 x (offset + limit) + 1,000` rows of a big table.
  Migration 0004 adds 13 indexes (shifts, credentials, cancellations, audit log) and replaces 4 old ones after the plans showed
  Seq Scans and full sorts. Paged requests: median 4 ms, slowest 20 ms at the normal size; 20 ms and 200 ms
  at ten times. Two known gaps were left; B12 closed them.
  Depends on: B3.
- [x] **B12. Search and agency cancellations read the whole table.** Done 2026-11-26: `q` now finds the
  matching ids field by field (`src/lib/search.ts`: a trigram index per text field, the foreign key's index
  per name, combined with `UNION` inside `key = any(array(...))`), so a search that matches nothing reads 0
  rows instead of the whole table (audit log, 500,000 rows: 600 ms to 2 ms). `cancellations` has its own
  `agency_id` (migration 0005 adds it empty, fills it from the shift, then makes it `NOT NULL`) with indexes
  `(agency_id, created_at, id)` and `(agency_id, reason, created_at, id)`; two trigram indexes cover
  `cancellations.shift_id` and `credentials.nurse_id`. `GAP_Q` and `GAP_AGENCY_SCOPE` are gone from
  `tests/volume.test.ts`: a `q` request may now read `4 x matches` extra rows, since `X-Total-Count` touches
  every match. Every answer is unchanged.
  Depends on: B5.
- [x] **B13. Search inside a small scope for text that matches much of the table.** Done 2026-11-26: `search()`
  takes the scope the list already applies and repeats it in every branch; migration 0006 adds `btree_gin` and
  seven composite GIN indexes (scope column + trigram) for shifts (agency, nurse), a nurse's credentials and
  an agency's or nurse's cancellations. A branch whose column is the scope column becomes a one-time filter, so a
  scope that does not match reads no rows. `q=lpn` inside agency-a at ten times: 40,001 shifts and 121 ms before,
  1 row and 4 ms after (`q=cna`, which matches nothing in agency-a: 0 rows, 3 ms after). `KNOWN_SCOPED_Q` is gone. Scoped cases follow the `q` rule plus one
  bound for a small scope: reading the whole scope (up to 2,500 rows) through its own index is allowed, because the
  planner prices it about the same as the GIN probe; above 2,500 rows the normal rule applies. Every answer is unchanged.
  Depends on: B12.
- [x] **B6. Login attempt limit.** Done 2026-11-26: failed logins only, 20 per IP and email and 100
  per IP per 15 minutes; past it, 429 `Too many failed logins, try again later` with `Retry-After`,
  checked before the password. A correct login never counts and clears its pair's count. Counters
  live in the `login_attempts` table (migration 0003) under an HMAC key, so no raw email or address
  is stored. Listed in README.
  Depends on: D2.
- [x] **B7. Cookie sign-in.** Done 2026-11-26: login sets the HttpOnly cookie
  `__Host-shiftpatch_session` only when the request sends `X-Auth-Mode: cookie`. Routes accept the
  header or the cookie (the header wins; a bad header is never rescued by the cookie). Cookie requests
  that change data need a same-origin `Origin` (403 otherwise). New `POST /api/auth/logout` (204).
  The spec's header flow is unchanged. Listed in README ("Cookie sign-in").
  Depends on: D1 (only if the decision is "cookie").
- [x] **B8. Email notifications (stretch).** On claim, cancel and credential review. Never send to
  the seed addresses (`example.com`, `.example`).
  Depends on: F7.
  Done 2026-11-27 (pull request #40, merged): every notification is built and written to a log the admin
  reads, and sent only to a demo inbox. Real recipients need the company's own sending account and domain (README, "What's needed to go live";
  owner decisions 2026-11-27: first escalated, then withdrawn the same day once Mailjet was sending). A claim writes an email to the nurse and one to the agency; a cancel to the nurse and
  the agency, except whoever cancelled, with the reason; a credential review to the nurse. Written only after the action
  succeeded, in its transaction, inside a savepoint, so a notification never fails the action or changes its answer.
  Table `email_log` (migration 0008). Without settings nothing is sent: `held` with `no-sending-service`, or
  `reserved-address` for `example.com`, `.net`, `.org` (and subdomains) and `.example`, `.test`, `.invalid`, `.localhost`,
  a rule that holds even once a service is on. With `MAILJET_API_KEY`, `MAILJET_SECRET_KEY`, `EMAIL_FROM` and
  `EMAIL_DEMO_INBOX` set, a Mailjet transport (`fetch`, no SDK) sends every email to the demo inbox after the response
  (`after()`, 5 s timeout, no retry), at most 50 a day counted from the log (`daily-cap`), and the row becomes `sent` or
  `failed`. The list always shows the intended recipient. `GET /api/emails` (admin, `q`, `kind`, `status`, `sort`, paging,
  and `mode`) and the admin's "Emails" section. Tested at 20,000 emails in the volume test. `/spec-check`: see the pull
  request. See README "Email notifications".
- [x] **B9. Apply the recruiter's answers.** Done 2026-11-26: the recruiter answered "up to your
  judgment" for all three `PENDING.md` items, so each fallback is now the decision. Rule 29 stays.
  `GET /api/cancellations?shiftId=` takes a comma list of up to 100 ids, for the admin badge marker.
  Depends on: the recruiter's reply.
- [x] **B10. Close the review leftovers.** Done 2026-11-26: (1) a shift whose end time equals its
  start time keeps lasting 24 hours (documented in rule 20, locked in by tests); (2) a nurse gets
  403 for any credential that is not theirs, whether it exists or not (the admin still gets 404 for
  an unknown id); (3) 400 and 404 answers to a signed-in user now write an audit row, and requests
  without a valid token (401), wrong methods (405) and unknown addresses still write none.
  Depends on: nothing.
- [x] **B11. Credential type.** License or TB test. Closed 2026-11-26, not built: it was only for
  the case where the founder picks "store less" (option E) in `ESCALATION.md`. No reply comes during
  the trial (rule 18), so the escalation stands as the answer and the follow-up stays in it.
  Depends on: nothing.
- [x] **B16. Password hashing at OWASP's cost.** Asked by the owner 2026-11-27. Done 2026-11-27 (pull
  request #36). Two findings: the seed
  hashed the password once, so all five users shared one salt and one hash; and scrypt ran at Node's
  default cost (N=2^14, r=8, p=1), below OWASP's minimum. Now each user gets their own salt, and new
  hashes use N=2^14, r=8, p=5 (OWASP's equal of N=2^17, r=8, p=1), with the cost written in the hash.
  Old hashes still verify until the next seed. The seed password stays `Trial2026!`. README "Passwords".
  Depends on: nothing.
- [x] **B17. Fixes from the security review.** Merged in pull request #65 (2026-11-30). Asked by the owner 2026-11-29, after the review of the same day (Claude, with a
  second review by Gemini). The owner picked four findings and dropped the rest. (1) Production accepted sessions signed with the
  development key: fixed in Vercel, not in code. Production and Preview each got a new `JWT_SECRET` of their own, both
  sensitive; both were redeployed; production now refuses a session signed with the development key. (2) The audit log could be
  filled with noise: a blocked login now writes one row per block (rule 33; README "Audit log caps"). A cap of 60 rows per
  15 minutes on one signed-in person's refusals was built and taken out: **left open on purpose, for testing** (owner decision
  2026-11-29: the trial's automated script may look for every refusal in the audit log). README "Known gaps". (3) One nurse could use up the day's 50 emails by claiming and
  cancelling one shift: **left open on purpose, for testing** (owner decision 2026-11-29, after a limit of 10 a day per person
  was built: the trial's automated script may claim and cancel many times, and the limit could hold its emails). It is
  written down in README "Known gaps" and rule 57. (4) `/ingest` stayed open with analytics off and read a whole body before checking its size: it is now a 404
  without a PostHog key, and the read stops at 512 KB (rule 58). Migration 0010 adds `login_attempts.block_logged`. No answer of the spec's six routes changes.
  Depends on: B6, B8, I7.

## Frontend

The design lead is a Fable agent using the `impeccable` skill: it decides the look, layout and copy
(F0), and the screens follow its `docs/DESIGN.md`. Every screen keeps the 15 test IDs exactly as named,
follows `AGENTS.md` rule 32, and is built for 10,000 clients (server-side search, filters and paging,
"showing X of N", filters in the URL). Routes and parameters are in `README.md`.

- [x] **F0. Design direction.** Done 2026-11-26: `docs/PRODUCT.md`, `docs/DESIGN.md` ("The Duty
  Roster": ink on paper, one marker yellow for open shifts, Atkinson Hyperlegible, no cards, light and
  dark) with the shape of every screen and where each test ID sits, and six static mockups in
  `docs/design/mockups/`. It calls for record pages, so B14 is needed. No app code.
  Follow-up, 2026-11-26: the owner's answers to F0's open questions are in `docs/DESIGN.md` ("Owner
  decisions"): a theme choice (System, Light, Dark), the date window, who sees which name, a credential
  form that also uploads by itself, and `advance` as the nurse's preset cancel reason.
  Depends on: nothing.
- [x] **F1. App shell and sign-in.** Built 2026-11-27 (pull request #26, merged). The login form at `/` (`login-email-input`,
  `login-password-input`, `login-submit-button`), cookie sign-in (`X-Auth-Mode: cookie`), staying
  signed in after a reload (`GET /api/me`), logout, sending each role to its page, the
  `notification-banner` (stays until the next action, shows the server's exact message), one shared API
  client, and the design tokens and base components from F0. `/` shows the form even when signed in.
  The theme choice (System, Light or Dark; System by default) on every page, remembered in a `theme`
  cookie and rendered by the server so the wrong theme never flashes (`docs/DESIGN.md` section 5).
  Also the list pieces F2 to F4 share (`docs/DESIGN.md` section 7, "What every screen shares"): the
  pinned bar with filter, search, count and paging, state in the URL, the 15-second refresh, and the
  loading, empty and failed states. Also the Tailwind wiring the project never had (`next.config.ts`).
  Depends on: F0, B1, B7.
- [x] **F2. Nurse page.** Open shifts (`shift-list-item`, `shift-claim-button`: one click, never
  disabled), my shifts with cancel (`shift-cancel-button`), credential upload with expiry date
  (`credential-upload-input`, `credential-expiry-date-input`) and its review status, my timesheets
  (`timesheet-table`). The credential form also uploads by itself once both inputs are set, and the
  cancel reason is preset to `advance`. Shape: `docs/DESIGN.md` section 7, "Nurse".
  Depends on: F1.
- [x] **F3. Agency page.** Built 2026-11-27 (pull request #28, merged). Post a shift
  (`agency-post-shift-button` opens the form in place, `agency-post-shift-submit-button`), its own shifts
  (`shift-list-item`) with counts per status and "N reopened by a cancel", the cancel pair
  (`shift-cancel-button`, reason preset to `no-show` once the shift has started and `advance` before), its
  cancellations, its timesheets (`timesheet-table`) with the CSV export as a link carrying the search, sort
  and dates. Every list asks the server for one page (search, filter, sort, paging in the address, the
  15-second refresh, loading, empty and failed states). The "Dates" select sends `from` and `to` to the list,
  its counts and the export; the server side is B15, so the window does nothing until B15 is merged. Nurse
  names come from one directory request per page. The shift id is plain text until F5 adds the record pages.
  Shape: `docs/DESIGN.md` section 7, "Agency".
  Depends on: F1.
- [x] **F4. Admin page.** The shift table (`admin-dashboard-shift-table`, `admin-shift-status-badge`
  with the "cancelled" marker from `PENDING.md` item 3), counts per status, credential review (approve,
  reject, open the file), every cancellation, the audit log (`audit-log-table`) with filters and CSV
  export, all timesheets (`timesheet-table`) with export, cancel (`shift-cancel-button`).
  Shape: `docs/DESIGN.md` section 7, "Admin".
  Depends on: F1.
- [x] **F5. Tools for all-day screens.** A quick jump (Cmd+K) to any shift, nurse or agency and to a
  section of the page; record pages `/shifts/[id]` (any role), `/nurses/[id]` and `/agencies/[id]`
  (admin); nurse names in place of ids; selecting filled shifts to cancel several with one reason. No
  bulk approve of credentials: each one means somebody read the document.
  Shape: `docs/DESIGN.md` section 7, "Record pages".
  Built 2026-11-27 (pull request #33, merged): the quick jump (Cmd+K or Ctrl+K, and a button in the top
  bar; shifts for every role, people for the admin, the sections of the page, all searched by the server); the
  three record pages; shift, nurse and agency ids linked where the viewer may open them; bulk cancel on the agency
  and admin shift lists (one `POST /api/shifts/:id/cancel` per shift, four at a time, one banner with each refusal's
  exact words; no bulk route, so nothing outside the spec). Also folded the duplicates F2 to F4 left (one set of
  types, one set of time helpers, one page sync in place of three).
  Depends on: F2, F3, F4, B14.
- [x] **B14. One-record routes.** Done 2026-11-26: `GET /api/shifts/:id` (the spec's shift shape, the same object
  the lists return; 404 `Shift not found`; any signed-in role) and `GET /api/directory` (`ids`, up to 100, or `q`
  on the name, never both; `{ people: [{ id, name, role }] }`, paged, total in `X-Total-Count`, optional `role`
  filter). The admin sees everyone, an agency every agency plus the nurses who hold or held (cancelled) one of its
  shifts, a nurse every agency plus themself; a person the caller may not see is left out like an unknown id.
  Migration 0007 swaps `shifts (claimed_by)` for `(claimed_by, agency_id)` and adds `cancellations (previous_nurse_id,
  agency_id)`, so each visibility check is one index probe. `/spec-check`: all three items NOT IN SPEC. The volume
  test checks both routes, with 10,000 more nurses added for the directory.
  Depends on: F0.
- [x] **B15. Date window on lists.** Approved by the owner 2026-11-26. `from` and `to` (`YYYY-MM-DD`,
  both inclusive, each optional) on the two shift lists, the two shift counts routes (owner,
  2026-11-27, so the status filter's numbers match a dated list), timesheets and the timesheet export, so a
  list can show "today", "this week" or a month. With neither parameter the answers are exactly as
  today: default views stay on every date, because the seed shifts are in the past and the checks
  must see them. The screens use it through the "Dates" select (`docs/DESIGN.md` section 7, "The date
  window"). Outside the spec: needs a `/spec-check`.
  Depends on: F0.
  Done 2026-11-27: `from` and `to` (`YYYY-MM-DD`, inclusive, on the start date, either alone) on both shift
  lists, timesheets, the timesheet export and both shift counts routes, so a screen's counts match its list; a
  bad date or `from` after `to` is a 400; no parameters answer as before. `/spec-check`: all NOT IN SPEC.
  See README "Date window".
- [x] **F6. End-to-end tests.** A browser test (Playwright) that drives the 15 test IDs through the
  spec's flows: each role logs in, a claim succeeds, the expired credential shows its error in the
  banner, an agency posts a shift, a cancel reopens a shift. It runs on a local app with its own
  Postgres, in CI too. Heavy local runs go to the Windows PC.
  Depends on: F2, F3, F4.
- [x] **F7. Accessibility, phone and volume pass.** Keyboard use, contrast, phone widths, and every
  screen checked with 10,000+ seeded rows on a local database (never the shared `dev` one). The report
  names the volume tested.
  Depends on: F5, F6.
  Done 2026-11-27 in two pull requests. Phone and accessibility (#34, the design lead with `impeccable`): on a
  phone the pinned bar keeps "Filters", the search and the paging arrows, and the open filters scroll away with
  the list (pinned height 239 px to 169 px at 375 px wide, 391 px to 169 px with a custom range); no sideways
  scroll from 320 px to desk widths; 44 px tap targets on phones; focus stays on the row after a claim, cancel or
  review; the banner is heard once by screen readers; valid sort labels; axe-core clean in light and dark on the
  role pages and the shift page; `e2e/phone.e2e.ts`. Volume (#35): `pnpm db:volume` loads 10,000 nurses, 20 more
  agencies, 50,003 shifts, 12,037 credentials, 5,000 cancellations, 100,000 audit rows and 24,385 timesheet
  lines into a local Postgres (17.5) only. Every screen and route was checked at that volume: paged requests
  median 17 ms, slowest screen `/admin` at 100 rows 566 ms; deep pages and exports now pick the page before
  joining names (audit export 15 s to 3.3 s, timesheet export 4.2 s to 0.6 s, counts 98 ms to 26 ms). No new
  routes, parameters or migrations. Not checked: the sign-in page's axe scan, and the admin's nurse and agency
  record pages at 375 px.
- [x] **F8. Keep the theme choice inside the signed-in app.** Asked by the owner 2026-11-27: remove
  the theme switcher from the sign-in page (`/`) so it lives only in the signed-in top bar (the
  `theme` cookie still styles `/` once chosen).
  Depends on: F1.
  Done 2026-11-27 (pull request #52, merged into `qa`).
- [x] **F9. Show a single shift status badge (`open` or `filled`).** Done 2026-11-27 (pull request #51,
  merged into `qa`, updating `PENDING.md` item 3): stopped stacking `open` and `cancelled` on reopened
  shift rows in the agency list, admin shift table (`admin-shift-status-badge`) and `/shifts/[id]`.
  Cancellation history stays in the Cancellations section (reached via `"N reopened by a cancel"`)
  and on `/shifts/[id]`.
  Depends on: F3, F4, F5.
- [x] **F10. Stitch visual polish, silent 15-second refresh, and UX/security audit fixes.** Approved by
  the owner 2026-11-27: apply the Stitch palette and sign-in polish (with password visibility toggle,
  keeping `<Updated />` in the agency/admin page heads, plain borderless pinned bars, single-border
  cards with no card shadow, WCAG 3:1 control borders, 16 px inputs on mobile, and clean mobile tables),
  eliminate 15-second and post-action dimming flickers (`silent` background polls and `refreshKey`),
  and close every frontend/backend bug from the 4-agent review (`SessionUnreachable` guard, `useClampPage`
  Back race, always-mounted agency `timesheet-table`, double-click guards, SearchField stale closure,
  Escape/QuickJump/keep-focus fixes, banner clear on nav, concurrent credential upload lock, over-long
  login 401, neutral `cancelled` email kind chip, and doc sync).
  Depends on: F7, F8, F9.
  Done 2026-11-27 (pull request #52, merged into `qa`).
- [x] **F11. A page for each credential.** Asked by the owner 2026-11-28: Maria's credential showed only
  "No file on record", with no way to see where it stands. Adds `/credentials/[id]` and `GET /api/credentials/:id`
  (the list's credential shape, never the file bytes; the owner nurse and the admin; a nurse gets 403 for any id that is
  not theirs, existing or not, and the page reads that as "not found"; the admin gets 404; an agency gets 403). The page
  says whether the credential lets claims through and up to which shift date, who reviewed it and when (or that it came
  approved with the seed data), and why a seed credential has no file. The admin approves or rejects from it. Credential
  ids in the nurse's and the admin's lists link to it, and seed rows read "No file (seed data)". Not built: the quick jump
  does not find credentials, because search does not match a credential id and that would need a new index.
  Depends on: B14, F2, F4, F5.
  Done 2026-11-28.
- [x] **F12. Hint when "advance" is picked on a started shift.** Asked by the owner 2026-11-28. The cancel
  pair shows "Shift started. Pick advance only if notice came before the start." under the select and the
  button. Display only: either reason is still accepted (rule 29), so the spec's seed shifts, all dated in the
  past, can still be cancelled with `advance`.
  Depends on: F3, F4.
- [x] **F13. Lay the nurse's page out for a person: my shifts beside open shifts.** Asked by the owner
  2026-11-28 ("it doesn't feel very human to use"; "my shifts first and then the open shifts on another
  side"). The page stays one page with every section and every test ID in it from the first paint. What
  changes is how it is shown: the order is My shifts, Open shifts, Credential, Timesheets; from 1024 px
  the sections sit two by two (My shifts beside Open shifts, Credential beside Timesheets); a shift is two
  lines at every width (when, then what) with its action beside it, and the column headings give way to
  the sort select; a credential that blocks claims is a tinted notice under the name, not a muted
  sentence; the credential list is three columns. Nothing asked, captured, shown or enforced is removed.
  `docs/DESIGN.md` (section 7, "Nurse") is updated in the same pull request.
  Depends on: F10, F11, F12.
- [x] **F14. Lay the agency's and the admin's pages out the same way: work on top, records two by two.**
  Asked by the owner 2026-11-28, after F13 ("all the screens look the same, and only the nurse's was
  redesigned"). Each page stays one page, with every section and every test ID in it from the first
  paint, in the order it always had. What changes is how it is shown. The lists a person acts on keep the
  whole width: Shifts on both pages, and Credentials for the admin. Under them the records of what
  happened sit two by two from 1280 px: Cancellations beside Timesheets for the agency; Cancellations
  beside the Audit log, then Timesheets beside Emails, for the admin. So that a table fits half a page,
  a fact that had a column of its own becomes the second line of a cell (who cancelled, under the time;
  role, nurse and agency, under the date; the action, target and detail, under the actor; kind and time
  built, under the subject), and the sort select in the bar sorts by what lost its heading. Nothing
  asked, captured, shown or enforced is removed. `docs/DESIGN.md` (section 7, "Agency" and "Admin") is
  updated in the same pull request.
  Depends on: F13.
- [x] **F15. No "Shift started" hint for a nurse.** Decided by the owner 2026-11-29. The hint from F12 shows
  when `advance` is picked on a started shift. A nurse's reason starts on `advance`, so she saw the line
  under every started shift she holds, without picking anything. Now only an agency and the admin get it.
  Display only: a nurse can still cancel with either reason (rule 29). `docs/DESIGN.md` ("The cancel
  pair") is updated in the same pull request.
  Depends on: F12, F13.
- [x] **F16. Center the sign-in card on a phone.** Asked by the owner 2026-11-29 ("it looks pushed up; it
  should be centered"). Under 720 px the card started at the top of the window. Now it sits in the middle
  of the space above the Privacy line, as it does on wider windows. Nothing on the form changes.
  `docs/DESIGN.md` ("Sign in") is updated in the same pull request.
  Depends on: F10.
- [x] **F17. A real logo: the roster mark.** Asked by the owner 2026-11-29 ("we don't have one"). The
  owner picked option 01, "Roster Matrix & Patch", from six options generated in Stitch (project
  "ShiftPatch Dashboard Redesign"). A 3x3 duty roster in brand teal whose middle cell, the gap, is filled
  by a patch in the open-shift blue. It replaces the plus-sign badge in the wordmark (top bar, sign-in
  page, `/privacy`), "Patch" takes the brand ink, and `src/app/favicon.ico` becomes the same mark on a
  white tile (16, 32 and 48 px). Display only: no route, test ID or copy changes. `docs/DESIGN.md`
  ("Navigation", "Colors") is updated in the same pull request. It also opens the Loom video (X2).
  Depends on: F10.
  Done 2026-11-29: merged in #67 and released to production the same day.
- [x] **F18. An agency can delete an open shift.** Merged in pull request #70 (2026-11-30). Asked by the owner 2026-11-30 ("as an agency I can't
  delete a shift... this doesn't make any sense"). Cancel only takes the nurse off and reopens the shift,
  so an agency had no way to take back a shift it no longer needs. Owner decision the same day: only an
  open shift can be deleted; a filled one is cancelled first, so the nurse is told. New route
  `DELETE /api/shifts/:id` (owning agency or admin; 204; 409 on a filled shift), a `deleted_at` column
  (migration 0011) so the row, its audit rows and its cancellations stay, and a check that a deleted
  shift can never be filled. Every list, count and lookup leaves a deleted shift out. "Delete" with a
  one-step confirm on open rows of the agency's list, the admin's table and the shift's own page. New
  server analytics event `shift_deleted` (role and agency group only, rule 56). `AGENTS.md` rule 36,
  `README.md` and `docs/DESIGN.md` ("Deleting a shift") are updated in the same pull request.
  Depends on: B14, F5.

- [x] **F19. A date picker with a calendar on every list, for every role.** Asked by the owner 2026-11-30 ("all dates" alone
  is not a real date filter; "every table and every role"). The "Dates" select and its two date fields become one button
  that names the window ("All dates", "This week", "Oct 1 – 3, 2026", a cross beside it to clear) and opens a panel: quick
  choices, a two-month calendar (one on a phone, as a sheet from the bottom) where the first click is the start and the
  second the end, month and year selects, arrow keys, and the From and To fields to type a date. The URL keys stay
  `{list}.dates`, `{list}.from` and `{list}.to`. New quick choices: Tomorrow, Next week, This month, Next month on shift
  lists; Today, Yesterday, Last 7 days, Last 30 days, This month, Last month on lists of things that happened. Those lists
  get a date window for the first time: cancellations (admin, agency), the audit log and its CSV export, credentials by
  upload date (admin, nurse) and emails. Their routes take `from`, `to` and `tz` (the viewer's time zone, default UTC),
  filtering `created_at` (`AGENTS.md` rule 37, `README.md`, `docs/DESIGN.md` "The date window" updated). With no
  parameters every answer is unchanged. The owner had it pushed straight to `qa` and `main` without a pull request,
  this once (2026-11-30).
  Depends on: B15, F1.
- [x] **F20. Lists, paging and speed for 10,000 nurses, 10,000 agencies and several admins.** Merged in pull request #74 (2026-11-30). Asked 2026-11-30 (the lead
  thread's brief). Display, scale and opt-in additions only: every spec route, status code, answer shape and test ID is
  unchanged with no new parameters. What changes:
  - **Paging.** Every list opens on 5 rows; "Rows" offers 5, 10, 15, 25, 50, 100. The pager is always in the pinned bar above
    the list, even with one page: arrows, page numbers (`1 … 4 5 6 … 2,000`, current `aria-current="page"`), and from 8 pages
    "Go to page". Filter numbers of 10,000 or more are short (`12.4k`). On a phone the numbers give way to the arrows.
  - **Fewer requests.** A section scrolled off screen stops its 15-second refresh and asks again when it comes back. The
    numbers beside a filter come with the rows (`includeCounts=1`), not one request per value: `/admin` went from about 16
    requests every 15 seconds to one per visible section. The nurse's standing line asks for one credential, not 100. The
    shift page skips its second cancellations request when the table already holds the newest. The names cache is bounded
    (2,000) and forgets other people on sign-out.
  - **Quick jump.** Newest shifts first; an agency finds only its own shifts; "People · showing 6 of 420" when there is more;
    the admin also finds people by id or email.
  - **Admin.** A People section (`#people`): every person, by role, searchable by name, id or email (`GET /api/directory?browse=1`,
    admin only). The review inbox (`pending`) reads oldest first. An action filter on the audit log (and its export). Shift
    search also finds the holding nurse's name (admin, and an agency in its own list). Cancelling more than one selected shift
    asks once more ("Confirm cancel N shifts" / "Keep selected") and shows "Cancelling 8 of 25…"; one shift is still one click.
  - **Nurse.** Search on My shifts; a role filter and an "Upcoming" date choice on Open shifts ("All dates" stays the default).
  - **Timesheets.** "· 84.5 h total" for the matching lines (`X-Total-Hours`) on every role's timesheets.
  - **Record pages.** Cancellations on `/nurses/[id]` and `/agencies/[id]` (the admin's `nurseId` and `agencyId` filters).
  - **Server.** CSV exports page by keyset on their default order (no OFFSET, no row repeated or lost while new rows arrive);
    "Export CSV" asks once above 5,000 rows. `EMAIL_DAILY_CAP` (default 50; `0` or `unlimited` turns the cap and its lock off).
    A serverless-sized Postgres pool (`PG_POOL_MAX`, default 5). Migration 0012: trigram indexes on `users.id` and
    `users.email`, name order indexes for People, `(status, created_at, id)` for the review inbox, `(action, created_at, id)`
    for the audit filter, `(lower(role), date, ...)` for the role filter. `credentials` pages are picked before the join (F7).
  `AGENTS.md` rules 36 and 37, `README.md` and `docs/DESIGN.md` are updated in the same pull request. Checked with
  `tests/volume.test.ts` (12,003 shifts, 12,000+ people, 50,000 audit rows; every new parameter probed, all within budget).
  Depends on: F19.

- [x] **F21. The credential form uploads only when its button is pressed.** Merged in pull request #73 (2026-11-30). Asked by the owner 2026-11-30 ("when you
  choose a file and then choose a date it automatically uploads the credential... what if I choose the wrong dates?"
  and "just let me press the button once I'm ready... disabled button also while the file and date are not selected").
  It replaces the owner's 2026-11-26 decision that the form also uploads by itself 600 ms after both fields are set. Now
  nothing is sent until "Upload credential" (or Enter in a field) is pressed, and the button is greyed out (`disabled`)
  until a file is chosen and the date is a full date. The test IDs stay where they were. `docs/DESIGN.md` ("Buttons",
  owner decision 4 and "Nurse") and the browser tests are updated.
  Depends on: F2.

- [x] **F22. The admin previews a credential's file before reviewing it.** Merged in pull request #76 (2026-11-30). Asked by the owner 2026-11-30 ("would love to have a
  preview for the credentials on the admin site"). "Preview" on each row of the admin's Credentials list (and a nurse's record
  page) opens the file in a dialog: the file name, nurse, expiry (with `expired`), status, the file itself (a PDF in the browser's
  viewer, a PNG or JPEG fitted whole), "Download", and "Approve" and "Reject" while it is pending. The credential's own page shows
  the file beside its facts for the admin. No new route: the page fetches the existing private file route with the session cookie
  and shows a `blob:` copy typed PDF, PNG or JPEG only, so the page policy gets `frame-src blob:` (`src/lib/csp.ts`, README
  "Security headers"). `ReviewButtons` moves to its own file. `docs/DESIGN.md` ("Admin" and "Record pages") is updated.
  Depends on: F4, F11, I5, F21 (pull request #73: the tests press the upload button).

## Delivery

- [ ] **X1. Give the recruiter access to the repo.** It is private today.
  Depends on: nothing. Do it when submitting.
- [ ] **X2. Loom video.** Five minutes for the founder, no jargon: what was built, what was not, and
  why.
  Depends on: F7, and every stretch task that will ship.
- [x] **X3. Last read of `README.md`, `PENDING.md` and `ESCALATION.md`** so they match what shipped.
  Depends on: every Backend, Infrastructure and Frontend task that will ship.
  Done 2026-11-27: every route, parameter, status code, header, env var, command, path and number in `README.md` was checked against the
  code on `qa`; the volume test was run again at the standard size and at ten times, `pnpm e2e` ran on the Windows PC (64 passed), and
  the Vercel environment list was read for names and scopes. Corrected in `README.md`: the volume numbers (new run, now with the 20,000
  emails and the 3.3 GB measured at ten times) and the claim that both volume runs pass (at ten times one test fails by 19 rows, now
  stated); the F7 section (it predates B8 and I7, and its check does not call `/api/emails` or `/api/me/analytics`); the `/privacy` page
  path in the page-view list; which file holds `planAnalytics`, `POSTHOG_CONFIG` and the browser's event list; `/ingest` caching (a script
  file is cached); the `reserved-address` row (with a demo inbox a reserved address is sent to the inbox); the timesheet route's admin
  filters; the status codes (405, 404 `Not found`, a 409 for an already reviewed credential). Added to `README.md`: where it runs, what is
  built and what is not (the wish list), known gaps, the six CI jobs, a table of pages and `/ingest`, the Windows PC note (`corepack
  pnpm`), and which Vercel environments hold the email and analytics settings. `PENDING.md` now says no question is open and that only
  the X4 reset remains. `ESCALATION.md`: a dated status line, and the line naming the rules that likely apply (HIPAA, the ADA's rule on employee medical
  records, Florida law; for counsel to confirm). The email escalation was removed by the owner the same day: email is not something we
  refused to build, it is built and sending, and what remains is a launch step (README, "What's needed to go live").
  Here: D3 got a dated note, and the "pull request open" notes on B8, F1, F3 and F5 now say merged. Two code problems it found were
  fixed in #46: a cancel that lost a race answered 409 with no audit row (rule 33), and `.env.example` lacked the four email settings.
- [x] **X4. Final live check.** With the production database address in `DATABASE_URL` (Neon
  branch `main`; `vercel env pull` no longer gives it): `pnpm db:seed --production`,
  `pnpm smoke <url> --production`, `pnpm db:seed --production` again, then do not touch the live
  app (`PENDING.md` item 1).
  Depends on: X3, and everything merged into `main`.
  Done 2026-11-27 (owner's OK the same day), after the release (#47, `qa` into `main`) deployed: the production build ran its
  migrations (0007 to 0009, "db migrate: done"), and the live site answered 200 with the CSP on `/` and `/privacy`, 401 with the API
  policy on `/api/shifts` and `/api/emails`, and a good admin login. Then `pnpm db:seed --production`, `pnpm smoke
  https://shiftpatch-vert.vercel.app --production` (25 checks passed), and `pnpm db:seed --production` again. Checked read-only in
  the database afterwards: 5 users, 3 shifts (shift-1 open, shift-2 filled by nurse-1, shift-3 open), 2 credentials, and an empty
  audit log, email log and cancellations list.
  Redone 2026-11-30 (X7): checks of the F21 and F22 releases signed in on the live app and changed its data (shift-1 and
  shift-3 claimed, a new approved credential for nurse-2), so the spec's claim and expired-credential examples would have failed
  there. Reset again with `pnpm db:seed --production` (owner's OK the same night) and checked read-only in the database: 5 users,
  3 shifts as in the spec, 2 credentials, and an empty audit log, email log and cancellations list. Check a release on QA or a
  local build, never by signing in on the live app.
- [ ] **X5. Transcripts.** Run `pnpm transcripts` one last time, read its `INDEX.md`, and search the
  folder for any private word before sending it. Tell the recruiter that private details are
  redacted and marked.
  Depends on: X4. This is the last task, so the last session is included.
- [x] **X6. A short demo video at the top of the README.** Asked by the owner 2026-11-30, so anybody who opens the repo sees
  how the app works before reading. It is the 38-second clip made to open the Loom video (X2): an agency posts a shift, a nurse
  whose credential expired is refused, another nurse claims it, the admin sees it filled and the refused try in the audit log, and
  the agency cancels a filled shift as a no-show. Every screen is the real app, run locally on a throwaway database with the sample
  seed; only the new shift on 2026-12-05 was added for the clip. The file is a GitHub attachment (8 MB, under the 10 MB limit of a
  free plan), not committed to the repo. README only: no code changes.
  Depends on: F17.
  Done 2026-11-30: added straight to `qa` and `main` without a pull request, at the owner's request ("lo quiero ahora mismo en el
  readme sin PR"). Pull request #71 shows as merged because `qa` now holds its commits.
- [x] **X7. Last sweep against the spec before submitting.** Asked by the owner 2026-11-30 ("one last sweep of testing everything and
  checking that we actually are on par with the spec").
  Depends on: X4, and everything merged into `main`.
  Done 2026-11-30 on a clean copy of `main` at 80c71ab, the commit production runs: `pnpm verify` (type check, lint, 900 tests in
  36 files) and `pnpm build` in WSL; `pnpm e2e` on the Mac (96 passed); `pnpm smoke` against that build on a throwaway database (25
  checks); probes written from the spec text alone (every spec example answered exactly, field order included; a claim with
  `Content-Type: application/json` and no body, with `{}` and with `null`; the three cancel callers; forged, expired and `alg: none`
  tokens); CI's six jobs green on the commit. Six reviewers each checked one part of the spec (seed, the read routes, the write
  routes, the 15 test IDs, errors and auth, delivery), a skeptic tried to refute every finding, and a critic listed what nobody had
  checked, which got its own review: 156 checks, no gap against the spec. What survived: F18, F20 and F22 were not ticked, the README
  still described the 2026-11-27 release and missed migrations 0010 to 0012, and the `ESCALATION.md` heading read `Impact / urgency`
  (all fixed here; B17, merged in #65, was ticked too at the owner's request), plus the badge never reading `cancelled`, which is the owner's decision in `PENDING.md` item 3. The live
  database had drifted from the seed and was reset (X4).
