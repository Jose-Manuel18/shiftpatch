# Pending

Questions we sent the recruiter, and what we decided. **No question is open.**

Each one was emailed to the recruiter on 2026-11-26. All three were answered the same day: "for all three, it's up to your
judgment." Items 1 and 2 kept their fallbacks; item 3 was updated by the owner on 2026-11-27 to show only the shift's real
status (`open` or `filled`). The notes below keep both what was asked and what we decided. Nothing is open.

When a question gets a different answer later: apply the change, update `AGENTS.md` if a rule changes, and note the answer and its
date on the item.

These are clarifying questions, not escalations. `ESCALATION.md` is only for a real problem with something we were asked to build
(`AGENTS.md`, rule 18).

## 1. Seed data and repeated runs

- **Status:** answered 2026-11-26: up to our judgment. Decision made, and the reset is done (`TASKS.md` X4, 2026-11-27, and again 2026-11-30 after release checks changed the live data).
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

- **Status:** answered 2026-11-26: up to our judgment. Updated by owner decision on 2026-11-27.
- **Decision:** the badge shows only the shift's real status (`open` or
  `filled`), never both `open` and `cancelled` together. Because cancelling a
  shift reopens it (`status: "open"`), showing two contradictory badges on one
  row was confusing. Cancellation traceability lives in the **Cancellations**
  history section on the agency and admin pages (reached from the toolbar's
  `"N reopened by a cancel"` link) and on each shift's own page (`/shifts/[id]`).
  The shift counts (`GET /api/shifts/counts`) keep the `cancelled` count for
  that link. The badge keeps the test ID `admin-shift-status-badge` on the
  admin's shift table and on a shift's own page.
- **Asked:** `admin-shift-status-badge` lists open/filled/cancelled, but the
  cancel route returns the shift as "open". When should the badge read
  "cancelled"?
- **Why it matters:** one badge check may fail.
- **Fallback (replaced 2026-11-27):** showing `open` plus a `cancelled` marker
  on reopened shifts. Replaced with the single real status after owner review.
