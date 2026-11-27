# Pending

Questions we sent the recruiter, and what we decided. **No question is open.**

Each one was emailed to the recruiter on 2026-11-26. All three were answered the same day: "for all three, it's up to your
judgment." So the fallback we had built for each one is now our decision, and the notes below keep both what was asked and what we
decided. One action is left, and it is ours, not the recruiter's: item 1 asks us to reset the live database right before
submitting. That is task X4 in `TASKS.md`, and it is not done yet.

When a question gets a different answer later: apply the change, update `AGENTS.md` if a rule changes, and note the answer and its
date on the item.

These are clarifying questions, not escalations. `ESCALATION.md` is only for a real problem with something we were asked to build
(`AGENTS.md`, rule 18).

## 1. Seed data and repeated runs

- **Status:** answered 2026-11-26: up to our judgment. Decision made. One action left: the reset in `TASKS.md` X4.
- **Decision:** the fallback. Reset the live database to the seed right before submitting (`pnpm db:seed --production`), run the
  spec's examples against it (`pnpm smoke <url> --production`), reset it again, then do not touch the live app (`TASKS.md` X4).
- **Asked:** Do your automated checks expect the deployed app to hold exactly
  the seed data when they run, and could they run more than once? Some calls
  only succeed once (claiming shift-1, cancelling shift-2).
- **Why it matters:** if the live database was already used, their checks fail.
- **Fallback:** reset the live database to the seed right before submitting,
  then do not touch the live app.

## 2. Who calls cancel

- **Status:** answered 2026-11-26: up to our judgment. Decision built and shipped.
- **Decision:** the fallback, unchanged. The holder nurse, the owning agency and
  the admin can all cancel, with either reason (`AGENTS.md` rule 29). Whichever
  role a check uses, it is let in. Any other caller gets 403.
- **Asked:** The example cancels shift-2 with reason "no-show". Which role makes
  that call in your checks: the nurse who claimed it, the agency that posted
  it, or the admin?
- **Why it matters:** if we refuse the role their script uses, the cancel check
  fails with a 403.
- **Fallback:** `AGENTS.md` rule 29. The nurse who holds the shift, the agency
  that owns it and the admin can all cancel, with either reason.

## 3. When the badge reads "cancelled"

- **Status:** answered 2026-11-26: up to our judgment. Decision built and shipped.
- **Decision:** the fallback. The badge shows the real status (`open` or
  `filled`), plus a "cancelled" marker on an open shift that a cancel reopened
  (the badge then reads "open cancelled"). The marker goes away once a nurse
  claims the shift again. The shift counts (`GET /api/shifts/counts`) use the
  same meaning. The admin table finds the marked shifts with one call per page:
  `GET /api/cancellations?shiftId=` takes a comma list of up to 100 shift ids.
  The badge keeps the test ID `admin-shift-status-badge` on the admin's shift
  table and on a shift's own page.
- **Asked:** `admin-shift-status-badge` lists open/filled/cancelled, but the
  cancel route returns the shift as "open". When should the badge read
  "cancelled"?
- **Why it matters:** one badge check may fail.
- **Fallback:** the badge shows the real status, plus a "cancelled" marker on
  shifts that were reopened by a cancel.
