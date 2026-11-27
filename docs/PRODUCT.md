# Product

The strategic side of ShiftPatch's frontend: who uses it, what it is for, how it should feel.
The visual side is in [DESIGN.md](DESIGN.md). Project rules are in [AGENTS.md](../AGENTS.md); if this
file and a rule there disagree, the rule wins.

## Register

product

## Users

Three people sign in. A fourth reader never does.

- **The nurse** (Maria Lopez, James Cook). On a phone, one hand, a minute or two: in a break room
  between rounds, or at 07:30 after a night shift. The job: see what I can pick up, claim it before
  someone else does, know whether my credential lets me, check what I hold and what I worked.
- **The agency coordinator** (Sunrise Health Staffing, Metro Care Partners). At a desk all day, on a
  monitor, often with a phone on the shoulder. The job: post shifts fast, see what is still open,
  react when a nurse does not show at 19:00, hand the hours to payroll.
- **The admin** (Alex Kim). At a desk, watching everything live across every agency. The job: see
  every shift and its status, read a credential document and approve or reject it, find out who did
  what in the audit log, check the timesheets.
- **The reviewer's script.** The trial is checked by automated tests that find 15 `data-testid`s and
  read the text inside them. It is a real user of this interface. Whatever the server returns must be
  on screen in the same words.

An account can hold 10,000 nurses, 50 staff and years of shifts. Every screen is designed for that
day, not for the three seed shifts.

## Product Purpose

ShiftPatch is a nurse shift marketplace. Agencies post open nursing shifts. Any nurse on the shared
roster can claim any agency's shift, if their credential is approved and still valid on the day of the
shift. An admin watches all of it. When a nurse cancels or does not show, the shift opens again.

A gap in a roster is a patient without a nurse. The product exists to close that gap with the least
friction, and to leave a clear record of who did what.

Success looks like this:

- A nurse claims a shift with one tap and knows at once whether it worked, in the server's own words.
- A coordinator posts a shift in under ten seconds and sees every unfilled one without scrolling a
  dashboard of decorations.
- The admin can answer "what happened to shift-2?" from a link.
- The 15 test IDs are where the spec says, and the automated checks pass on the first run.

## Brand Personality

**Exact. Calm. Plain-spoken.**

ShiftPatch sounds like a good charge nurse at handover: facts first, in order, nothing left out,
nothing added. It is a fictional, neutral brand. It never uses the name or assets of the company
running the trial (AGENTS.md rule 2).

- **Voice:** short sentences, common words, the same word for the same thing every time.
- **Tone on success:** one flat line. "Shift claimed". No exclamation marks, no celebration.
- **Tone on refusal:** the server's exact message, unchanged. The interface never softens it,
  rewrites it or blames the person.
- **Feeling to leave:** "I know exactly where things stand."

## Anti-references

What this must not look or feel like.

- **The healthcare stock look.** White and teal or hospital blue, stethoscope and heart icons, smiling
  stock photos, soft pastel "care" gradients.
- **The SaaS dashboard template.** Hero-metric cards with one big number each, identical icon card
  grids, purple gradients, glass panels, a sidebar full of sections nobody opens.
- **The gig-app hustle.** Confetti on a claim, streaks, countdown timers, "3 nurses are looking at
  this shift". A nurse is not a slot machine player.
- **AI-made card decoration** (the owner's rules): colored side or top stripes on cards, stacked or
  double-edge cards, a pinned bar drawn as its own bordered, rounded card.
- **The cautious interface.** Disabled buttons that guess what the server would say, "are you sure?"
  dialogs before every action, friendly rewrites of error messages.

## Design Principles

1. **The data is the interface.** Print what the server sends: ids, ISO dates, 24-hour times,
   lowercase statuses, exact messages. A person and a test script read the same words.
2. **One page holds the whole job.** Everything a role does is on that role's page, in view, with no
   menu between the person and the task. Record pages add depth. They never hide a task.
3. **Designed for the ten-thousandth row.** Every list is searched, filtered, sorted and paged by the
   server, says "showing X of N", and keeps its state in the URL.
4. **One click, then the truth.** Claim and cancel act at once. The server decides. The banner says
   what it decided and stays until the next action.
5. **Highlight means "look here".** One marker color, used for the thing that needs someone: an open
   shift. Everything else is ink on paper.

## Accessibility & Inclusion

- WCAG 2.2 AA is the floor: 4.5:1 for text, 3:1 for control edges and focus rings, in both themes.
- Everything works from the keyboard, in a sensible order, with a focus ring that is always visible.
- Status is never color alone. Every status is a word.
- The banner is a live region, so a screen reader hears the result of each action.
- Touch targets are at least 44 px on a phone. The page works at 200% zoom and 320 px wide.
- Motion only reports a change of state, and stops when the system asks for reduced motion.
- The typeface is chosen for legibility, so `07:00` is not read as `01:00` and `shift-1` is not read
  as `shift-l`.

## Assumptions made without an interview

The teach flow normally asks the owner these. They were answered from the repo's docs instead, as the
owner asked. Each one is a call the owner can overrule.

| Question | Answer used | Source |
|---|---|---|
| Brand or product register? | Product: every screen is a signed-in tool. | Spec: six routes, 15 test IDs, no marketing page |
| Who uses it, on what? | Nurses on phones; coordinators and the admin on desktops. | Assumed from the roles. Not stated anywhere |
| Personality in three words? | Exact, calm, plain-spoken. | AGENTS.md's own voice; rule 32 ("the server's exact message") |
| References? | A printed timetable, a ward's duty roster, Linear's list density. | Assumed |
| Anti-references? | The list above. | Owner's UI rules, plus the design lead's judgment |
| Accessibility level? | WCAG 2.2 AA. | `TASKS.md` F7 (keyboard, contrast, phone widths) |
| Languages? | English only. | The spec and seed data are English |
