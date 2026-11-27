# Founder brief and wish list

The trial brief we were given, copied on 2026-11-27 for every agent to read. Only the parts about the
product and the delivery are kept. The hiring company's name is left out on purpose (AGENTS.md rule 2).
`docs/ShiftPatch-Technical-Spec.md` holds the exact routes, sample data and test IDs. "Not in the spec"
never means "not wanted": the wish list below is what the founder asked for.

## The product

Healthcare facilities post open nursing shifts when they need someone on short notice. Nurses browse
those openings and pick up the ones that work for them. Meanwhile, an administrator keeps an eye on
everything as it happens, tracking which shifts are still open and which have been filled.

## Founder's brief

> My name is Juan, and I run operations for a large hospital network in Florida. Over the past few years
> we've grown fast, and problems that used to be simple are now a real headache—with nursing staffing
> being the biggest one. Currently, when we're short-staffed, filling shifts is a manual, time-consuming
> nightmare. To solve this, we are exploring a new pre-launch software concept called ShiftPatch. The idea
> is a platform where available shifts are posted to a real-time dashboard so our team always knows which
> shifts are covered and by whom. Before we invest in building this software, we need to validate the
> demand. We want to know if other hospital operations managers and healthcare staffing directors (our
> target customers) experience this same pain point and would be interested in buying this solution. We
> will use public state nursing registries and hospital directories as our public dataset for prospect
> verification.

## The founder's full wish list

| | | |
|---|---|---|
| Three roles with real permissions: agency, nurse, admin | Authentication | Credential upload with expiry dates |
| Shift matching that blocks nurses with lapsed credentials | Cancellation and no-show handling | Email notifications |
| Timesheets | Admin dashboard with reporting | Audit log |
| One-click export of nurses' license documents and TB test results, so we can hand it to the state inspector when they ask. | PostHog analytics set up. | Deployed to a real URL |

Our scope for each item is decision D3 in `TASKS.md`. What we escalated instead of building as asked is in
`ESCALATION.md`.

## What's fixed, and what's ours to decide

- **Fixed:** a fictional, neutral brand; the sample data (two agencies and one nurse roster), loaded
  exactly; the required API routes (login plus five shift routes) with exact request and response formats;
  about 15 test IDs on key UI elements; TypeScript.
- **Ours:** how the code is organized and which frameworks; the entire UI beyond the test IDs; any API route
  beyond the required ones; what to build first and what to leave out. "Not every request in the founder
  brief should be built as asked." If we escalate something, it goes in `ESCALATION.md` (Problem, Root
  cause, Alternative solutions considered, Recommended solution, Impact/urgency), committed the moment we
  hit it, and only when it is genuinely warranted.

## Deliverables

1. Deployed app at a real URL, loaded with the sample data and working.
2. Repo with passing CI: type checks, lint and our own tests green; no secrets in git history.
3. Our agentic setup as we actually use it (AGENTS.md, CLAUDE.md, skills and commands).
4. A 5-minute Loom video for the founder: what we built and what we didn't, to a non-technical person.
5. Full AI session transcripts, every session, unedited.

## How it is judged

Automated tests through the test IDs and the required routes; a senior engineer clicking through like a
client; security (misuse attempts, OWASP static analysis, dependency audit, type check); code health;
the quality of AI direction in the transcripts (a plan first, parallel work, a real verification loop,
reusable commands or skills); and the Loom for the founder.
