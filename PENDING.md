# Pending

Open questions that must be closed before the project is called done.

Each one was emailed to the recruiter on 2026-11-26. Until an answer arrives,
we build the fallback. When one is answered: apply the change, update
`AGENTS.md` if a rule changes, and note the answer and its date on the item.

These are clarifying questions, not escalations. `ESCALATION.md` is only for a
real problem with something we were asked to build (`AGENTS.md`, rule 18).

## 1. Seed data and repeated runs

- **Status:** waiting for an answer.
- **Asked:** Do your automated checks expect the deployed app to hold exactly
  the seed data when they run, and could they run more than once? Some calls
  only succeed once (claiming shift-1, cancelling shift-2).
- **Why it matters:** if the live database was already used, their checks fail.
- **Fallback:** reset the live database to the seed right before submitting,
  then do not touch the live app.

## 2. Who calls cancel

- **Status:** waiting for an answer.
- **Asked:** The example cancels shift-2 with reason "no-show". Which role makes
  that call in your checks: the nurse who claimed it, the agency that posted
  it, or the admin?
- **Why it matters:** if we refuse the role their script uses, the cancel check
  fails with a 403.
- **Fallback:** `AGENTS.md` rule 29. The nurse who holds the shift, the agency
  that owns it and the admin can all cancel, with either reason.

## 3. When the badge reads "cancelled"

- **Status:** waiting for an answer.
- **Asked:** `admin-shift-status-badge` lists open/filled/cancelled, but the
  cancel route returns the shift as "open". When should the badge read
  "cancelled"?
- **Why it matters:** one badge check may fail.
- **Fallback:** the badge shows the real status, plus a "cancelled" marker on
  shifts that were reopened by a cancel.
