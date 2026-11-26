# Tasks

Everything still pending, as of 2026-11-26. One task is one piece of work for one thread or one
subagent. When a task is done: `pnpm verify` is green, tick it here, and say in one line what
changed. New work that comes up goes here too.

Questions waiting on the recruiter live in `PENDING.md`. Rules live in `AGENTS.md`.

## Decisions (owner)

These block other tasks. Each names what it blocks.

- [ ] **D1. How the frontend keeps the login token.** Today the backend only accepts the token in
  the `Authorization` header. The safer option is a cookie that page scripts cannot read, which
  needs a backend change (B7). Blocks: F1, B7.
- [ ] **D2. Limit login attempts or not.** It stops password guessing, but a tight limit could lock
  out the reviewers' own scripts. Blocks: B6.
- [ ] **D3. Final scope.** Confirm what is in and out: email notifications (B8), PostHog (I4),
  reporting beyond counts. Send the "by the deadline I'll deliver up to here" email to the
  recruiter if it has not gone out. Blocks: B8, I4.
- [x] **D4. Private details in the transcripts.** Decided 2026-11-26: private details unrelated to
  this project are replaced with visible `[REDACTED: ...]` markers. Nothing else is edited.

## Backend

- [x] **B1. "Who am I" route.** `GET /api/me` answers `{ id, name, role }` for the token. The
  frontend needs it after a page reload. Done when: tested, listed in README. Done 2026-11-26:
  answered from the token alone, 401 for a missing, tampered or expired token, never cached.
- [ ] **B2. Counts route.** Shift counts per status, for the admin dashboard and each agency's own
  page. Computed in the database. Done when: tested with the seed (2 open, 1 filled), in README.
- [ ] **B3. Search and sort on lists.** Server-side `q` and `sort` on shifts, credentials, audit log
  and timesheets. The two spec lists must answer exactly as today when no parameter is given.
- [ ] **B4. Export to a file.** CSV download of the audit log and the timesheets, with the same
  filters and permissions as the lists. This is not the inspector export (see `ESCALATION.md`).
- [ ] **B5. Volume test.** Load 10,000+ shifts and audit rows into the test database and check every
  list stays paged and fast. Add indexes where a query scans the whole table. Note: the shift list
  sorts on an expression (`length(id), id`).
- [ ] **B6. Login attempt limit.** Needs D2. Must be generous enough for scripted logins.
- [ ] **B7. Cookie sign-in.** Needs D1. Login also sets the cookie, routes accept header or cookie,
  and cookie requests are protected against cross-site calls. The spec's header flow stays as is.
- [ ] **B8. Email notifications.** Needs D3. On claim, cancel and credential review. Never send to
  the seed addresses (`example.com`, `.example`).
- [ ] **B9. Apply the recruiter's answers.** `PENDING.md` items 2 (who may cancel) and 3 (when the
  badge reads "cancelled"). Update `AGENTS.md` rule 29 if it changes.
- [ ] **B10. Close the review leftovers.** Decide and record each: a shift whose end time equals its
  start time (today it counts as 24 hours); 403 versus 404 on another nurse's credential file;
  audit rows for bad input, missing token and unknown ids (today: none).
- [ ] **B11. Credential type.** License or TB test. Only if the escalation is answered that way.

## Infrastructure

- [ ] **I1. A second database for local and preview.** Today production, preview deploys and local
  machines share one database, so a local `pnpm db:seed` or `pnpm smoke` hits the live app.
- [ ] **I2. Working preview deploys.** After I1: give previews the token secret and their own
  database, so a branch build never migrates production.
- [ ] **I3. Security checks in CI.** A static scan with OWASP rules and a dependency audit, both
  green. The reviewers run both on the repo.
- [ ] **I4. PostHog.** Needs D3. Privacy-safe setup only: no session replay, no names, emails or
  document data in events.
- [ ] **I5. Content-Security-Policy header.** Once the frontend exists, so it covers the real
  scripts and styles.

## Frontend (owner's thread)

- [ ] **F1. The screens.** All 15 test IDs exactly as named, following `AGENTS.md` rule 32. Routes
  and parameters are in `README.md`. Needs D1. Wants B1 and B2.

## Delivery

- [ ] **X1. Give the recruiter access to the repo.** It is private today.
- [ ] **X2. Loom video.** Five minutes for the founder, no jargon: what was built, what was not, and
  why.
- [ ] **X3. Transcripts.** Run `pnpm transcripts` one last time, read its `INDEX.md`, and search the
  folder for any private word before sending it. Tell the recruiter that private details are
  redacted and marked.
- [ ] **X4. Final live check.** `pnpm db:seed`, `pnpm smoke <url>`, `pnpm db:seed` again, then do
  not touch the live app (`PENDING.md` item 1).
- [ ] **X5. Last read of `README.md`, `PENDING.md` and `ESCALATION.md`** so they match what shipped.
