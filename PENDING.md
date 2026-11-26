# Pending

Questions for the recruiter. The project is not done while one is open.

Each one was emailed to the recruiter on 2026-11-26. Until an answer arrives,
we build the fallback. When one is answered: apply the change, update
`AGENTS.md` if a rule changes, and note the answer and its date on the item.

All three were answered on 2026-11-26: "for all three, it's up to your
judgment." So each fallback below is now our decision. No item is open.

These are clarifying questions, not escalations. `ESCALATION.md` is only for a
real problem with something we were asked to build (`AGENTS.md`, rule 18).

## 1. Seed data and repeated runs

- **Status:** answered 2026-11-26: up to our judgment.
- **Decision:** the fallback. Reset the live database to the seed right before
  submitting, then do not touch the live app (`TASKS.md` X4).
- **Asked:** Do your automated checks expect the deployed app to hold exactly
  the seed data when they run, and could they run more than once? Some calls
  only succeed once (claiming shift-1, cancelling shift-2).
- **Why it matters:** if the live database was already used, their checks fail.
- **Fallback:** reset the live database to the seed right before submitting,
  then do not touch the live app.

## 2. Who calls cancel

- **Status:** answered 2026-11-26: up to our judgment.
- **Decision:** the fallback, unchanged. The holder nurse, the owning agency and
  the admin can all cancel, with either reason (`AGENTS.md` rule 29). Whichever
  role a check uses, it is let in.
- **Asked:** The example cancels shift-2 with reason "no-show". Which role makes
  that call in your checks: the nurse who claimed it, the agency that posted
  it, or the admin?
- **Why it matters:** if we refuse the role their script uses, the cancel check
  fails with a 403.
- **Fallback:** `AGENTS.md` rule 29. The nurse who holds the shift, the agency
  that owns it and the admin can all cancel, with either reason.

## 3. When the badge reads "cancelled"

- **Status:** answered 2026-11-26: up to our judgment.
- **Decision:** the fallback. The badge shows the real status (`open` or
  `filled`), plus a "cancelled" marker on an open shift that a cancel reopened.
  The marker goes away once a nurse claims the shift again. The shift counts
  (`GET /api/shifts/counts`) use the same meaning. The admin table finds the
  marked shifts with one call per page: `GET /api/cancellations?shiftId=` takes a
  comma list of up to 100 shift ids.
- **Asked:** `admin-shift-status-badge` lists open/filled/cancelled, but the
  cancel route returns the shift as "open". When should the badge read
  "cancelled"?
- **Why it matters:** one badge check may fail.
- **Fallback:** the badge shows the real status, plus a "cancelled" marker on
  shifts that were reopened by a cancel.
