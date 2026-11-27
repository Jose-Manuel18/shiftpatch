# Escalation: one-click export of license documents and TB test results

Raised on 2026-11-26, to the founder. Status: escalated. This delivery ships without the export and
does not wait for an answer.

Status, 2026-11-27 (final read): unchanged. No answer came and the export is still not built. The only exports that shipped are
the audit-log and timesheets CSV files (`README.md`, "CSV export"), which hold no license documents and no TB results. The groundwork
described under "Recommended solution" is as built.

## Problem

The wish list asks for a "one-click export of nurses' license documents and TB test results, so we
can hand it to the state inspector when they ask."

Built as asked, one click would produce a file with identity documents and health records for every
nurse on the platform. That file then leaves the system: on a laptop, in an email, on a USB stick.
From that moment nobody can say who has it or take it back.

Three things in the request are not defined, and each one changes what is safe to build:

1. **Who is "we"?** Nurses do not belong to one agency. The roster is shared, and any nurse can work
   for any agency. If an agency can export, it can pull records of nurses who never worked for it.
2. **What does the inspector actually ask for?** Every nurse on the platform, or only the nurses who
   worked at one facility in a given period? The first is almost never what an inspection needs.
3. **Do we need to hold TB test results at all?** The product blocks nurses on an expiry date. It
   needs to know "TB test checked on this date, valid until that date". It does not need the result
   document.

## Root cause

The request describes the outcome (hand papers to an inspector quickly) and not the control around
it. It also treats two very different kinds of data as one:

- A nursing license is close to public. States publish who holds one, and the brief itself plans to
  use public nursing registries.
- A TB test result is health information about a named person.

"One click, everything" removes the three protections this data needs: a limit on whose records
come out, a reason for taking them out, and a record that it happened.

Rules that likely apply, for counsel to confirm: HIPAA, since the customers are hospitals; the rule
that an employer keeps an employee's medical records confidential and apart from other files (the
ADA); and Florida's own privacy and data-breach law. I have not taken legal advice, and which of these
binds which party is a question for someone qualified. The risk above does not depend on the answer.

## Alternative solutions considered

| Option | What it is | Why not, or why |
|---|---|---|
| A. Build it as asked | One button, all nurses, licenses and TB results in one file | Fast to build. One mistaken click or one stolen admin login exposes everyone's health records, with no trace |
| B. Do not build any export | Inspectors get nothing from the product | Safe, but the founder's need is real: inspections happen and collecting papers by hand is slow |
| C. Scoped and recorded export | Admin only. Pick the nurses or the facility and period the inspector named, type the reason. Licenses by default, TB records as a separate explicit choice. Every export is written to the audit log | Meets the inspection need. Limits what leaves, and leaves a trace of who took what and why |
| D. Inspector read-only access | A link that expires, showing only the requested nurses, with nothing downloaded | Strongest control. More to build, and inspectors may still require files |
| E. Store less | Keep "TB test verified on X, valid until Y", not the result document | Removes most of the sensitive data. Works together with C or D |

## Recommended solution

Do not build the one-click export in this version. Build option C next, together with option E,
once the founder answers the three questions under "Problem".

What this version already has, as the groundwork:

- Nurses upload a credential document with its expiry date. Files are private.
- An admin approves or rejects each one. Only an approved, unexpired credential lets a nurse claim.
- One document at a time can be opened, only by the nurse it belongs to and by the admin, and every
  download is written to the audit log.

## Impact / urgency

- **On this delivery:** none. Nothing else depends on the export, and no export exists, so nothing
  can leak through it.
- **Urgency:** low today, because the app holds only sample data. It becomes high the day real
  nurses upload real documents. The decision should be made before that day.
- **Cost of waiting:** small now. If option A shipped and had to be undone after launch, the
  exported files could not be recalled.
