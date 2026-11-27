# Escalations

Two escalations, newest last. Each says what we can't build as asked, why, and to whom. No reply comes
during the trial, so nothing waits for one.

1. One-click export of license documents and TB test results (2026-11-26).
2. Email notifications: no sending service was provided (2026-11-27).

# Escalation 1: one-click export of license documents and TB test results

Raised on 2026-11-26, to the founder. Status: escalated. This delivery ships without the export and
does not wait for an answer.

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

I have not taken legal advice. Whether a specific law applies to these records is a question for
someone qualified. The risk above does not depend on the answer.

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

# Escalation 2: email notifications have no sending service

Raised on 2026-11-27, to the founder. Status: escalated. This delivery builds the notifications up to
the point of sending, keeps every one in a log, and sends nothing. It does not wait for an answer.

## Problem

The wish list asks for "Email notifications". Sending real email needs two things the trial packet does
not give us:

1. **A sending service** (for example Resend, Postmark or Amazon SES) with an account in the
   company's name.
2. **A sending domain the company owns**, with its DNS records set, so the mail is trusted and does not
   land in spam. Services refuse to send to other people without one.

Also, every sample user in the spec has an `example.com` address. Those addresses are reserved and can
never receive mail, so even with a service, the sample data would get nothing.

## Root cause

The spec defines no email at all (checked with `/spec-check`: NOT IN SPEC), and the packet names no
service, account or domain to send from. Email is not something we can borrow: whatever we send from is
the company's name in a nurse's inbox.

## Alternative solutions considered

| Option | What it is | Why not, or why |
|---|---|---|
| A. Buy a domain and open a service account ourselves | A new domain on a personal card, verified on a service | It would send in the company's name from an account the company does not own, and we would hold its keys after the trial |
| B. A service's test mode | Sends only to the account owner's own inbox | Not a notification: no nurse or agency ever gets it |
| C. A personal mailbox (SMTP) | Send from someone's own address | Mail from a private person, not the company. Easily marked as spam. Puts a personal account in the product |
| D. Build everything up to sending, and log it | Each notification is written to a log the admin can read: who it is for, subject, text, and "held: no sending service" or "held: reserved address". Sending sits behind one small interface | Proves the notifications work end to end. Ready to switch on with a service key and a domain, with no change to the screens or routes |

## Recommended solution

Option D now. When the founder gives us a sending service account and a domain, connect it through the
one sending interface and set its key and the "from" address in the hosting settings. Sample users keep
`example.com` addresses, which are never sent to.

## Impact / urgency

- **On this delivery:** small. Every notification is built and visible in the admin's log; it just does
  not leave the system. The in-app banner and the live lists already tell each person what happened.
- **Urgency:** low while the app holds sample data. It becomes high on the first day with real nurses,
  who would otherwise not hear about a cancelled shift until they open the app.
- **Cost of waiting:** small. Connecting a service is one interface and two settings.
