---
name: ShiftPatch
description: A nurse shift marketplace drawn like a printed duty roster. Ink on paper, one marker.
colors:
  paper: "oklch(0.985 0.004 100)"
  surface: "oklch(0.962 0.007 100)"
  sunken: "oklch(0.935 0.009 100)"
  rule: "oklch(0.885 0.01 100)"
  rule-strong: "oklch(0.6 0.015 100)"
  ink: "oklch(0.215 0.012 100)"
  ink-hover: "oklch(0.33 0.012 100)"
  ink-muted: "oklch(0.46 0.014 100)"
  marker: "oklch(0.925 0.155 103)"
  on-marker: "oklch(0.215 0.012 100)"
  ok: "oklch(0.44 0.11 150)"
  ok-tint: "oklch(0.955 0.035 150)"
  bad: "oklch(0.47 0.17 27)"
  bad-tint: "oklch(0.955 0.022 27)"
  paper-dark: "oklch(0.175 0.006 100)"
  surface-dark: "oklch(0.215 0.008 100)"
  sunken-dark: "oklch(0.255 0.01 100)"
  rule-dark: "oklch(0.31 0.01 100)"
  rule-strong-dark: "oklch(0.56 0.012 100)"
  ink-dark: "oklch(0.94 0.006 100)"
  ink-hover-dark: "oklch(0.85 0.006 100)"
  ink-muted-dark: "oklch(0.72 0.01 100)"
  marker-dark: "oklch(0.37 0.075 103)"
  on-marker-dark: "oklch(0.91 0.14 103)"
  ok-dark: "oklch(0.8 0.12 150)"
  ok-tint-dark: "oklch(0.28 0.05 150)"
  bad-dark: "oklch(0.8 0.11 27)"
  bad-tint-dark: "oklch(0.29 0.06 27)"
typography:
  display:
    fontFamily: "Atkinson Hyperlegible Next, ui-sans-serif, system-ui, sans-serif"
    fontSize: "2rem"
    fontWeight: 700
    lineHeight: 1.2
    letterSpacing: "-0.02em"
  headline:
    fontFamily: "Atkinson Hyperlegible Next, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.5rem"
    fontWeight: 700
    lineHeight: 1.25
    letterSpacing: "-0.012em"
  title:
    fontFamily: "Atkinson Hyperlegible Next, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.125rem"
    fontWeight: 700
    lineHeight: 1.3
  body:
    fontFamily: "Atkinson Hyperlegible Next, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.5
  data:
    fontFamily: "Atkinson Hyperlegible Next, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.9375rem"
    fontWeight: 400
    lineHeight: 1.5
  label:
    fontFamily: "Atkinson Hyperlegible Next, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.8125rem"
    fontWeight: 600
    lineHeight: 1.3
  mono:
    fontFamily: "Atkinson Hyperlegible Mono, ui-monospace, SF Mono, Menlo, monospace"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.5
rounded:
  tag: "3px"
  control: "6px"
  overlay: "10px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "12px"
  lg: "16px"
  xl: "24px"
  2xl: "36px"
  3xl: "56px"
components:
  button-primary:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.paper}"
    typography: "{typography.data}"
    rounded: "{rounded.control}"
    padding: "0 14px"
    height: "36px"
  button-primary-hover:
    backgroundColor: "{colors.ink-hover}"
  button-secondary:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
    padding: "0 14px"
    height: "36px"
  button-secondary-hover:
    backgroundColor: "{colors.sunken}"
  button-danger:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.bad}"
    rounded: "{rounded.control}"
    padding: "0 14px"
    height: "36px"
  button-danger-hover:
    backgroundColor: "{colors.bad-tint}"
  input:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    typography: "{typography.body}"
    rounded: "{rounded.control}"
    padding: "0 10px"
    height: "36px"
  toolbar:
    backgroundColor: "{colors.surface}"
    padding: "8px 12px"
  filter-current:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.paper}"
    rounded: "{rounded.control}"
    height: "36px"
  tag:
    backgroundColor: "{colors.sunken}"
    textColor: "{colors.ink-muted}"
    typography: "{typography.mono}"
    rounded: "{rounded.tag}"
    padding: "1px 6px"
  tag-open:
    backgroundColor: "{colors.marker}"
    textColor: "{colors.on-marker}"
  tag-bad:
    backgroundColor: "{colors.bad-tint}"
    textColor: "{colors.bad}"
  tag-ok:
    backgroundColor: "{colors.ok-tint}"
    textColor: "{colors.ok}"
  banner-ok:
    backgroundColor: "{colors.ok-tint}"
    textColor: "{colors.ink}"
    padding: "10px 24px"
  banner-bad:
    backgroundColor: "{colors.bad-tint}"
    textColor: "{colors.ink}"
    padding: "10px 24px"
  theme-choice:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    typography: "{typography.label}"
    rounded: "{rounded.control}"
    padding: "0 10px"
    height: "28px"
  theme-choice-current:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.paper}"
---

# Design System: ShiftPatch

The visual side of ShiftPatch's frontend. The strategic side is in [PRODUCT.md](PRODUCT.md). Static
mockups of every screen are in [design/mockups/](design/mockups/). Open them in a browser: they use
these tokens and the spec's seed data, and carry the 15 test IDs on the right elements.
Pictures of them are in [design/screenshots/](design/screenshots/).

Sections 1 to 6 follow the DESIGN.md format the `impeccable` skill reads. Sections 7 and 8 are extra,
asked for by the owner: the shape of each screen, and how tasks F1 to F7 use this file.

The colors above are OKLCH on purpose. Tailwind v4 uses OKLCH, and these values are the source of
truth. Every text pair was checked: 4.5:1 or better in both themes (the lowest is muted text on a dark
marker tag, 4.2:1, which is never used).

**Owner decisions, 2026-11-26.** The owner answered the questions F0 left open. Each answer is written
into the section named here.

1. **Date window:** yes. Each shift list and timesheet bar gets a "Dates" control. Lists still open on
   every date. The two counts routes take the same dates, so the status filter keeps its numbers
   (section 7, "The date window"; B15 in section 8).
2. **Names:** the admin sees every name, an agency sees the nurses who hold or held its shifts, a nurse
   sees only their own. Agency names show to every role. Where a name is not visible, the id shows
   (section 7, "Names"; B14 in section 8).
3. **`shift-list-item`:** on the nurse's Open shifts and the agency's shift rows, not on "My shifts".
   Confirmed, unchanged.
4. **Credential form:** it also uploads by itself once a file and an expiry date are both set. The
   button stays (section 7, "Nurse"). *Replaced by the owner 2026-11-30 (task F21): it uploads only
   when the button is pressed, and the button is greyed out until a file and a date are set.*
5. **The 15-second refresh:** kept.
6. **Theme:** the person chooses System, Light or Dark. System is the default (sections 1 and 5,
   "Theme choice"; the tokens in section 8).
7. **`AGENTS.md`** names this file as the source for every screen's look, layout, copy and test ID
   placement.
8. **Nurse cancel:** on the nurse's page the reason is preset to `advance` (section 5, "The cancel
   pair").

**Owner decisions, 2026-11-27 (tasks F8, F9, F10).** Applied in `src/app/globals.css` and the role pages:

1. **Theme choice (F8):** shown inside the signed-in top bar only, not on `/`. The `theme` cookie still styles `/`.
2. **Single shift status badge (F9):** every shift row (agency, admin `admin-shift-status-badge`, `/shifts/[id]`) shows only the real status (`open` or `filled`), never `open` and `cancelled` together.
3. **Stitch visual polish (F10):** clinical teal primary (`--brand: #0f6b5e` light, `#2dd4bf` dark), blue `open` tag (`--marker`), green `filled`/`approved`/`sent`/`ok` and amber `pending`/`held` pill tags (`999px` radius), single-border paper containers (`--paper` on `--canvas`, no card shadows), plain borderless pinned bars (`.banner`, `.sectionbar`, `.toolbar`), centered `.login-card` with password visibility toggle, and WCAG 3:1 control borders (`--rule-strong: #8a94a6` light, `#64748b` dark). Typography remains Atkinson Hyperlegible Next and Mono with 16 px inputs.
4. **Silent background refresh (F10):** the 15-second refresh, tab-focus refresh, and post-action syncs (`refreshKey`) update rows and `"Updated HH:MM:SS"` silently in place with no dimming or skeleton flicker. Only slow (>200 ms) user-triggered filter, search, sort or page changes dim old rows (`opacity: 0.65`).

**Owner decision, 2026-11-28 (task F13): the nurse's page is laid out for a person.** The owner asked for it ("it doesn't feel
very human to use"; "my shifts first and then the open shifts on another side"). It is still one page, with every section and every
test ID in it from the first paint. Only how it is shown changes. None of it changes what the page asks, captures, shows or enforces.
Each point is written into the section named here.

1. **The order is the nurse's:** My shifts, Open shifts, Credential, Timesheets (section 7, "Nurse").
2. **Two by two on a desk.** From 1024 px, My shifts sits beside Open shifts, and Credential beside Timesheets under them. Under
   1024 px it is one column in the same order (section 1, "Layout and spacing"; section 7, "Nurse").
3. **A shift is two lines at every width** on this page: when, then what, with its action beside them. The heading row of column
   names is gone, and the sort is the select in the bar (section 5, "The shift list and the tables").
4. **A credential that blocks claims is a notice under the name**, tinted, with the way to the Credential section. In good standing
   it stays one quiet line (section 7, "Nurse").

**Owner decision, 2026-11-28 (task F14): the agency's and the admin's pages follow.** The owner asked for it after F13 ("all the
screens look the same, and only the nurse's was redesigned") and took the recommendation to fit each role, not to copy the nurse's
page. Each is still one page, with every section and every test ID in it from the first paint, in the order it always had. None of
it changes what a page asks, captures, shows or enforces.

1. **What a person acts on keeps the whole width:** Shifts on both pages, Credentials for the admin (open the file, approve or
   reject). These tables keep every column.
2. **The records sit two by two from 1280 px:** Cancellations beside Timesheets (agency); Cancellations beside the Audit log, then
   Timesheets beside Emails (admin). Under 1280 px it is one column (section 1, "Layout and spacing").
3. **A record's table fits half a page.** A fact that had a column of its own is the second line of a cell, and the sort select in
   the bar sorts by what lost its heading (section 7, "Agency" and "Admin").
5. **The credential list is three columns** (credential, expires, status), so it fits half a page. The file and the upload time sit
   under the id. Nothing is left out (section 7, "Nurse").
6. **Section links know about side-by-side sections** (section 5, "Navigation").

**Design lead decisions, 2026-11-27 (task F7, the phone and accessibility pass).** Each one is written
into the section named here. None changes what a screen asks, captures, shows or enforces.

1. **The bar on a phone is compact, and its filters open on request** (section 5, "The bar on a
   phone"). Pinned, a list's bar is "Filters", the search and the paging arrows, then the count and
   the section's main button. The status filter, dates, sort and rows per page open from "Filters".
   An open bar does not pin.
2. **The section links are 44 px on a phone**, with the focus ring drawn inside (section 5,
   "Navigation").
3. **Focus stays where the person was** after a row leaves a list, and is never hidden under a pinned
   bar (section 7, "Keyboard").
4. **The banner is announced once** (section 5, "The banner").
5. **Sort state on a shift list is said by the button**, because a list has no column headings
   (section 5, "The shift list and the tables").
6. **A wide table's box is a Tab stop while it overflows** (section 5, "The shift list and the
   tables").
7. **The quick jump has a "Close" button on a phone**, and its chosen line is an ink fill (section 5,
   "Navigation").
8. **In Windows high contrast, "current" uses the system highlight** (section 2, "Named Rules").
9. **Every touch target is 44 px on a phone, links inside rows included** (section 5, "Buttons").

What was checked is at the end of section 7 ("Phone and accessibility check").

## 1. Overview

**Creative North Star: "The Duty Roster"**

Every ward has one: a printed sheet on the wall with dates down the side, times in 24-hour figures,
names in the boxes, and a highlighter stroke over the gap nobody has filled yet. ShiftPatch is that
sheet. Paper, ink, hairlines, tabular figures, and one marker. The marker goes on the open shift,
because that is the thing that needs someone. Nothing else on the page is colored to be pretty.

The scene that decides the theme: a coordinator at a desk under office light at three in the
afternoon, phone on the shoulder, reading down a column of tomorrow's shifts; and a nurse in a bright
break room with a phone in one hand. Both are in daylight, reading. So the product is **light first**:
ink on paper, and that is what the light theme is designed around. A nurse on a dim ward at 03:00
needs the dark one.

**The person chooses the theme: System, Light or Dark.** System is the default and follows the
device, so a phone in dark mode gets the dark theme with nothing to set. Light and Dark hold whatever
the device says: the ward's shared computer may be locked to light, and the nurse on nights still
wants dark. The choice is remembered in that browser. The control is the "Theme choice" in section 5.

This system rejects, by name, what PRODUCT.md rejects: the healthcare stock look, the SaaS dashboard
template, the gig-app hustle, AI-made card decoration and the cautious interface.

References: a printed railway timetable (dense, aligned, no boxes), a ward's duty roster with
highlighter marks, and Linear's lists (row density, keyboard reach, no ornament).

**Key Characteristics:**

- Crisp surfaces, one plain border or none, no card shadows, no decorative stripes, no gradients.
- Brand teal (`--brand`) for primary actions, active filters/controls and the wordmark, paired with a soft blue open-shift marker (`--marker`) and semantic status pills (`ok`, `warn`, `bad`).
- Data is printed as the server sends it: `shift-2`, `2026-10-03`, `07:00`, `open`.
- Every list has its own plain, borderless pinned bar above it with search, filters, count and paging.
- One long page per role. Nothing hidden behind a tab or a menu.
- Legibility over style: a typeface made for it, 24-hour figures in a fixed-width face.

### Layout and spacing

- **One column of sections.** A role page is a page head, then its sections stacked in order of
  importance. Width is capped at 78rem and centered. The gutter is 24 px, 16 px on a phone.
- **The nurse's page is two by two on a desk** (task F13). From 1024 px its four sections sit in two
  equal columns, 40 px apart: My shifts beside Open shifts, then Credential beside Timesheets. The two
  lists a nurse acts on are on screen together, so a claim is seen moving from one to the other and
  neither list pushes the other down. Under 1024 px it is one column in the same order. The order on
  screen is the order in the page at every width: nothing is reordered for the eye.
- **The agency's and the admin's pages: work on top, records two by two** (task F14). The lists a person
  acts on keep the whole width: Shifts on both pages, and Credentials for the admin. Under them, from
  1280 px, the records of what happened sit in the same two equal columns: Cancellations beside
  Timesheets for the agency; Cancellations beside the Audit log, then Timesheets beside Emails, for the
  admin. Their tables hold more than a nurse's lists, so the two columns start at 1280 px, not 1024 px:
  in half of a narrower page a table would scroll sideways. Under 1280 px it is one column. The order in
  the page never changes.
- **Rhythm.** 56 px between sections, 10 px from a section's heading to its bar, 0 between the bar and
  its list. Tight inside a group, wide between groups. Never the same gap everywhere.
- **Rows.** A list row is 52 px tall on a desk. On a phone a shift row restacks to two or three lines
  and every control is 44 px tall.
- **The pinned stack.** The banner pins to the top of the window. The section links pin right under it
  (on a page with several sections, see "Navigation"). Each section's bar pins under those while that
  section is on screen. The top bar scrolls away: it only holds the theme choice, the
  name and sign out. On a phone the stack is kept short, so the list keeps the screen: the section
  links are 44 px, and a list's bar is 56 to 106 px (section 5, "The bar on a phone").
- **Breakpoint.** One: 720 px. Under it, shift lists restack, bars turn compact (section 5, "The bar on
  a phone"), the quick-jump button is its magnifier alone, the top bar becomes two lines (the wordmark,
  the quick jump and the theme choice, then the name and "Sign out"), and wide tables scroll sideways
  inside their own box. Two smaller steps only tidy what is already there: under 420 px the "From" and
  "To" dates each take a row, and under 360 px the "Filters" button is its icon alone.
- **A shift list restacks where its line stops fitting.** One line per shift needs 1240 px on the
  agency's list (it carries the status, the nurse and the cancel pair). Under that the rows restack as
  on a phone and the sort is the select in the bar, while the bar itself stays the desk's bar. The
  nurse's lists are two lines at every width (section 5, "The shift list and the tables").
- **A bar in half a page** (the nurse's page from 1024 px) is two short rows: what narrows the list
  (search, dates, sort), then where you are in it (the count, rows per page, the arrows, "Export CSV").
  Every bar breaks the same way, so two lists side by side start level. A custom date range adds a row.
  A control that takes focus is scrolled 176 px clear of the pinned bars there, not 120 px.
- **Touch, at any width.** On a touch screen (`pointer: coarse`) every target is 44 px, so a tablet
  gets the desk's layout with a finger's targets.
- **Stacking order:** section bar 20, section links 25, banner 30, quick jump 40.

### Motion

Motion reports a change of state and nothing else. No page-load sequences, no scroll effects.

- Hover and press: background color, 120 ms, `cubic-bezier(0.25, 1, 0.5, 1)`.
- A row that just changed (claimed, posted, cancelled) holds a marker-tinted background, then fades
  to plain over 1.2 s. With reduced motion it holds for 1.2 s and switches off.
- A busy button shows a small spinning ring before its label. With reduced motion the ring is still.
- The banner, the post form and list updates appear at once. Nothing slides and no height animates.
- A change of theme swaps every color at once. No fade.

### Copy voice

- **Print what the server sends.** Ids, dates (`YYYY-MM-DD`), times (`HH:MM`), statuses and error
  messages appear exactly as the API returns them, in the same case. No `text-transform`.
- **Success lines are ours**, because the server sends none. They are flat and fixed:
  `Shift claimed`, `Shift cancelled`, `Shift posted`, `Credential uploaded`, `Credential approved`,
  `Credential rejected`. No exclamation marks. "Shift claimed" is the spec's own example.
- **Buttons say the verb and the thing:** "Claim", "Cancel shift", "Post a shift", "Post shift",
  "Upload credential", "Approve", "Reject", "Export CSV", "Sign in", "Sign out".
- **Hours are printed two ways, on purpose.** A timesheet's Hours column prints the decimal number the
  API and the CSV export carry (`12 h`, `7.5 h`), so the screen matches the file payroll compares it with.
  A shift's length beside its times (lists, the shift page) is hours and minutes (`12 h`, `7 h 30 min`).
  The post form's hint spells it out ("07:00 to 19:00 is 12 hours").
- **One word per thing.** Shift, nurse, agency, credential, timesheet, cancellation, audit log.
  "Sign in" and "sign out", never "log in". "Cancel" only ever means cancelling a shift: the button
  that closes a form says "Close".
- **Section hints are one sentence** and say something the heading does not.
- **Empty lists teach:** what will appear here, and when. Never "No data".
- **No em dashes** in any copy. Use a period or a comma.

## 2. Colors

A clinical, high-contrast roster (updated in task F10): cool slate neutrals, teal brand actions, a soft blue marker for open shifts, and restrained semantic pills.

### Primary

- **Clinical Teal** (`brand`, text on it `on-brand`, ink `brand-ink`, tint `brand-tint`, selected-row `row-highlight`): primary buttons, the current filter/theme/section selection, focus rings, the eight cells of the roster mark and the "Patch" half of the wordmark, and a row that just changed or is ticked for bulk action.
- **Open Marker Blue** (`marker`, text on it `on-marker`, border `marker-border`): fills the `open` status pill so open shifts stand out without judgment. Its text color (`on-marker`) also fills the patch in the roster mark.

### Secondary

- **Signed Green** (`ok` on `ok-tint`, border `ok-border`): something was accepted or filled. The success banner and the `approved`, `filled`, `sent` and `ok` pills.
- **Pending Amber** (`warn` on `warn-tint`, border `warn-border`): waiting on a person or held for delivery. The `pending` and `held` pills.
- **Refusal Red** (`bad` on `bad-tint`, border `bad-border`): something was refused, or undoes something. The error banner, the `rejected`, `expired`, `denied` and `failed` pills, and the text of the "Cancel shift" and "Reject" buttons.

### Neutral

- **Canvas** (`canvas`): the outer page canvas.
- **Paper** (`paper`): list containers, the sign-in card, inputs and secondary buttons.
- **Surface** (`surface`): pinned bars, form panels, table headers and row hover.
- **Sunken** (`sunken`): neutral tags, button hover and skeleton bars.
- **Hairline** (`rule`): 1 px dividers and plain single-border frames.
- **Field Edge** (`rule-strong`): the 1 px edge of inputs and secondary buttons. Holds at least 3:1 against paper in both light and dark modes.
- **Ink** (`ink`, hover `ink-hover`): primary text and headings.
- **Faded Ink** (`ink-muted`): secondary text, column headings and hints.

### Named Rules

**The Restraint Rule.** Teal (`brand`) carries interactive emphasis and the `open` marker blue calls out open shifts. Neither is used as decorative card stripes, gradients or ornament.

**The Word First Rule.** No status is shown by color alone. Every tag is a word, and the word is the server's own.

**The Neutral Open Rule.** An open shift is good news to a nurse and a problem to an agency. So `open` is never green or red. It is the blue marker: "look here", with no judgment.

**The Current Is Brand Rule.** The thing that is chosen (the current filter, the section being read, the theme, the open "Filters" button, the line picked in the quick jump) uses the brand fill (`brand` / `on-brand`, or `brand-tint` / `brand-ink` on subtle pills), clear at a glance in both themes.
16:1. A tone one step from the paper (1.2:1) never marks a choice by itself. In Windows high contrast
(forced colors), where backgrounds are dropped, the same things use the system's Highlight and
HighlightText, and a tag gets a 1 px edge.

## 3. Typography

**Display Font:** Atkinson Hyperlegible Next (with ui-sans-serif, system-ui, sans-serif)
**Body Font:** Atkinson Hyperlegible Next
**Label/Mono Font:** Atkinson Hyperlegible Mono (with ui-monospace, SF Mono, Menlo, monospace)

**Character:** One family, built by the Braille Institute so that similar characters cannot be
confused. It was chosen for the job, not the look: a nurse must not read `07:00` as `01:00`, or
`shift-1` as `shift-l`. The mono cut carries everything that is data, so dates, times and ids line up
in columns like a timetable. It replaces Geist from the scaffold. Both are on Google Fonts and load
through `next/font/google`.

### Hierarchy

- **Display** (700, 2rem, 1.2): the wordmark on the sign-in page only.
- **Headline** (700, 1.5rem, 1.25): the page title, one per page. The person's or agency's name.
- **Title** (700, 1.125rem, 1.3): a section heading.
- **Body** (400, 1rem, 1.5): sentences, form fields, the banner (600). Capped at 65 to 75 characters.
- **Data** (400, 0.9375rem): names and words inside lists and tables; buttons (600).
- **Label** (600, 0.8125rem, 1.3): field labels, column headings, hints (400). Sentence case, no
  capitals, no letter spacing.
- **Mono** (400, 0.875rem; 600 for the date): ids, dates, times, hours, counts, status tags, audit
  actions. Ligatures off.

The scale is fixed rem, not fluid. Text never goes under 13 px, and form fields are 16 px so a phone
does not zoom in on focus.

### Named Rules

**The Timetable Rule.** Anything a person would read off a timetable is set in the mono cut: every
date, time, id, count and status. Anything they would say out loud is set in the sans: names, roles,
sentences.

**The Twenty-Four Hour Rule.** Times are typed and shown as `HH:MM`. Never use `<input type="time">`:
the browser shows it as AM and PM in some regions. A time field is a text input with
`inputmode="numeric"` and a pattern. A shift that ends the next day shows a small `+1` after its end
time.

## 4. Elevation

Flat. Depth comes from three layers of paper (`paper`, `surface`, `sunken`), not from shadow. A pinned
bar is a plain `surface` rectangle with no border, no rounding and no shadow: the change of tone is
enough to separate it from the rows passing under it.

### Shadow Vocabulary

- **Overlay** (`box-shadow: 0 16px 40px -12px oklch(0.2 0.02 100 / 0.35)`): the quick jump (Cmd+K)
  only. It is the one thing that really floats above the page, so it is the one shadow.

### Named Rules

**The Flat Sheet Rule.** If something is not floating above the page, it has no shadow. Bars, panels,
tags, buttons, banners and rows are all flat. If a second shadow appears anywhere, it is a mistake.

**The No Card Rule.** There are no cards. A section is a heading, a bar and a list, separated from the
next one by space. Nothing is wrapped in a rounded box, so there is nothing to put a stripe on.

## 5. Components

Plain and exact: a control looks like a control, and the same control looks the same everywhere. The
full CSS for each one is in the `<style>` block of [design/mockups/states.html](design/mockups/states.html),
which also shows every state side by side.

### Buttons

- **Shape:** softly squared (6 px radius), 36 px tall, 44 px on a phone, 600 weight, one line.
- **Primary:** ink fill, paper text. One per section at most: "Claim", "Post a shift", "Post shift",
  "Upload credential", "Sign in".
- **Secondary:** paper fill, 1 px field edge. "Approve", "Export CSV", "Try again", paging arrows.
- **Danger:** secondary with refusal-red text. "Cancel shift", "Reject". Hover fills `bad-tint`.
- **Quiet:** underlined text, no edge. "Sign out", "Close", "Clear selection".
- **Hover / active:** background steps one layer darker (120 ms). No lift, no scale.
- **Focus:** a 2 px ink ring, 2 px away from the edge, on keyboard focus only. Same ring on every
  control and link. Inside a row that scrolls sideways (the section links on a phone) the ring is
  drawn inside the link, in paper on the ink-filled current one, so it is never cut off.
- **Touch:** on a phone every target is at least 44 by 44 px: buttons, selects, fields, filter links,
  the theme segments, the wordmark, sortable headings, checkboxes, and the links inside rows and
  facts (a shift id, a name, a file). A link in a line of text keeps its size and gets the area as
  padding, so the row is no taller.
- **Busy:** `aria-busy="true"`, a small spinning ring before the label, same width. A second click
  while busy is ignored. **A button is never `disabled` to guess the server's answer** (AGENTS.md
  rule 32 for claim; the same everywhere). The one exception is a form with nothing to send yet: the
  credential form's "Upload credential" is greyed out (half opacity, a not-allowed cursor) until a
  file and a date are set (owner, 2026-11-30, task F21; section 7, "Nurse").

### Chips

- **Status tag:** a pill (`--radius-tag: 999px`) in the mono cut, printing the server's word verbatim
  with no `text-transform`. Neutral by default (`sunken` fill, muted ink): `no-show`, `advance`,
  `cancelled` (as an email kind), and the role tag in the top bar.
- **Variants:** `open` gets the blue marker (`marker` / `on-marker`). `approved`, `filled`, `sent`
  and `ok` get signed green (`ok-tint` / `ok`). `pending` and `held` get amber (`warn-tint` / `warn`).
  `rejected`, `expired`, `denied` and `failed` get refusal red (`bad-tint` / `bad`).
- **Status filter:** a row of links in a pinned bar, each a word and its count (`open 2`). The current
  one uses the brand fill (`brand` / `on-brand`) and `aria-current="true"`. The counts come from the server.

### Theme choice

One small group of three, in the signed-in top bar: **System**, **Light**, **Dark**, in that order.

- **Shape:** three segments side by side inside one 1 px field edge, 6 px radius. Each is a word in the
  label size (0.8125rem, 600). 28 px tall on a desk, 44 px on a phone. The chosen segment is an ink
  fill with paper text, the same "current" look as the status filter. The others are paper with ink
  text, and step to `sunken` on hover. Words only, no sun or moon icons.
- **Markup:** a `<fieldset>` with `<legend>Theme</legend>` and three native
  `<input type="radio" name="theme">` with the values `system`, `light` and `dark`, each inside its
  `<label>`. The inputs are hidden from sight only, never with `display: none`. It has no test ID.
- **Label:** the legend, visually hidden in the top bar where "System, Light, Dark" explain
  themselves.
- **Where:** in the top bar, between the quick jump and the signed-in name (owner decision,
  2026-11-27: shown inside the signed-in app only, not on the sign-in page). Under 720 px the top bar
  is two lines: the wordmark and the group, then the name and "Sign out". What you see and the Tab
  order stay the same at every width. It is never inside a menu.
- **Keyboard:** one Tab stop. Left and Right (or Up and Down) move between the three and choose at
  once, as native radios do. The focus ring is the usual 2 px ink ring around the focused segment.
- **Screen reader:** it is read as "Theme, group", then "System, radio button, 1 of 3, selected". The
  change is not announced through the banner.
- **Behavior:** choosing applies at once, with no reload and no fade. It is not an action: the banner
  stays as it is, focus stays on the group, nothing scrolls. Nothing is sent to the API.
- **Memory:** a cookie named `theme`, set in the browser: `light` or `dark`, one year, `Path=/`,
  `SameSite=Lax`. Choosing System deletes it. The cookie holds only that word. It is per browser, not
  per account, so it also holds on the sign-in page and after signing out.
- **No flash:** the server reads the cookie and renders `<html data-theme="light">` or
  `<html data-theme="dark">`. With no cookie it renders no `data-theme`, and the CSS follows the
  device (the tokens in section 8). So the first paint is already right, with no script in the
  `<head>`. Another open tab picks the change up on its next load.

### Cards / Containers

- **Single plain border or none, no card shadow.** The sign-in form sits in a centered single-border
  `.login-card` on `paper` (no shadow, no decorative stripe), and lists/tables sit inside clean single-border
  `paper` frames.
- **Panel:** the post-a-shift form and the credential upload form sit on a plain `surface` rectangle,
  with no shadow and no decorative accent stripe.
- **Internal padding:** 8 px by 12 px for bars, 12 px for panels.

### Inputs / Fields

- **Style:** paper fill, 1 px field edge, 6 px radius, 36 px tall (44 px on a phone), 16 px text. The
  label is always visible above the field. A placeholder only shows the format.
- **Focus:** the edge turns ink and the 2 px ink ring appears.
- **Error:** the edge turns refusal red and one line of red text appears under the field, linked with
  `aria-describedby`. Fields are checked when the person leaves them, never on each key. The server
  still has the last word: its message goes in the banner.
- **Native controls stay native:** the date picker, the file picker, the reason select, the "Dates"
  select and the theme's radio buttons. They work
  with a keyboard, a screen reader and a phone without help. The file input is visible, not hidden
  behind a custom button.
- **Search:** a field with a magnifier inside, in the bar above its list. It asks the server 300 ms
  after typing stops.
- **Names:** every field's `name` is the API's field name (`email`, `password`, `role`, `date`,
  `startTime`, `endTime`, `file`, `expiresOn`, `reason`).

### Navigation

- **The wordmark** (task F17, made in Stitch from option 01 "Roster Matrix & Patch"): the roster mark, then
  "Shift" in ink and "Patch" in `brand-ink`, bold. The mark is a 3x3 duty roster: eight `brand` cells
  and, in the middle, the gap filled by a slightly larger patch in `on-marker` (the open-shift blue), with
  a `paper` edge. No badge behind it. 1.875rem in the top bar and on `/privacy`, 2.25rem on the sign-in
  page. The browser tab icon (`src/app/favicon.ico`) is the same mark on a white rounded tile, so it reads
  on light and dark tab bars. It replaces the earlier plus-sign badge.
- **Top bar:** the wordmark (links to `/`), the quick-jump button, the theme choice, the signed-in name
  with the role as a tag, and "Sign out". One hairline under it. It is not pinned. Under 720 px it is
  two lines: the wordmark and the theme choice, then the name and "Sign out".
- **Section links:** a bar of links under the page head that scroll to each section of the same page. It is a table
  of contents, not a menu or tabs: every section is already on the page, so nothing hides behind a link and the test
  IDs are always there (owner, 2026-11-27, after weighing tabs against the automated checks). The bar pins under the
  banner (a plain `surface` strip, no border, no rounding), and each section's own bar pins under it. The section being
  read is marked like the current filter (`aria-current="location"`, ink fill). A link that was just pressed stays
  marked even when the page is too short to scroll to its section. Sections that sit side by side (the nurse's page on a
  desk) share a top edge, so scrolling cannot tell them apart: the first of the row is marked, unless the person just chose
  another one in that row. That holds at the bottom of the page too: the first of the last row, not always the last section. Any link
  to a section chooses it, not only a section link (the nurse's "Go to Credential", the quick jump). A page that fits in the window
  was never scrolled, so its first section is the one marked. On a phone it stays one row, links 44 px tall,
  with no padding above or below (44 px in all). When the row is wider than the screen it scrolls sideways, and the link of
  the section being read is brought into view. Only the row moves, never the page.
- **Back link:** on a record page, an arrow and the name of the role page.
- **Quick jump (Cmd+K, Ctrl+K):** the one overlay. A search field over a short list grouped as People
  (the admin only), Shifts and On this page. Arrow keys move, Enter opens, Escape closes and returns focus. It is a
  native `<dialog>`. The line the arrows are on is an ink fill with paper text. A group's name is plain text, not a
  heading: a listbox may hold only groups and options. On a phone there is no Escape key and the results can cover the
  backdrop, so a "Close" button (an X, 44 px, named "Close search") sits at the end of the field, lines are 44 px tall
  and the key hints are left out.
  F20: shifts come latest date first. An agency finds only its own shifts (another agency's shift is not its work). The admin
  also finds a person by id or email. When the server found more than a group shows, its name says so: "People · showing 6
  of 420", "Shifts · showing 6 of 1,850", so the person knows to type more.

### The banner

The signature component, and the one the automated checks read most.

- **Shape:** a full-width strip, `ok-tint` or `bad-tint`, an icon and one line of 600-weight ink text.
  No border, no rounding, no close button. Pinned to the top of the window. On the sign-in page it
  sits in the form's column instead.
- **Test ID:** `notification-banner` goes on the strip itself. **The only text inside it is the
  message.** The icon is an `aria-hidden` SVG with no text.
- **Words:** on a refusal, the server's `error` string, unchanged. On success, the fixed line from
  "Copy voice".
- **Life:** it stays until the next action. When an action starts, the old banner is removed at once,
  so an old message is never read as the new result. Filtering, sorting, paging and the 15-second
  refresh are not actions and leave it alone. Reloading or navigating to another page clears it
  (except a 401 session-expired redirect, which carries its banner onto `/`).
- **Announcing:** the strip is `role="status"` (success) or `role="alert"` (refusal). A success strip
  is put into a wrapper that is in the page from the first paint with `aria-live="polite"`: a status
  that only appears together with its text is skipped by some screen readers. A refusal is an alert,
  which is read the moment it is added, so it sits beside that wrapper, not in it, and is never read
  twice. The wrapper's `aria-live` never changes. The message is the server's exact text either way.

### The shift list and the tables

- **Shift list** (agency): one line per shift, in timetable order: weekday and date, time
  and length, role, then who and which. The action sits at the right end of the line. Under 720 px a
  line restacks: when, then what, then the action.
- **Shift list** (nurse, task F13): two lines per shift at every width, read the way a person says
  it. The first line is when: weekday, date, start and end, length. The second is what: role, agency,
  shift id. The action sits beside the two lines, so the eye never crosses the page to find the
  button. Where it does not fit beside them (the cancel pair in a column under about 620 px, or on a
  phone) it drops under them, left aligned, for every row of the list, so the rows keep one shape, and
  14 px under the words, so the shift id's touch area never reaches the cancel button.
  A nurse's cancel pair never has a hint under it (task F15), so every row keeps one shape.
  There is no heading row of column names.
- **Table** (admin shifts, credentials, cancellations, audit log, timesheets): a real `<table>` with a
  heading row (`<th scope="col">`). A sortable heading is a button; the sorted one shows an arrow and
  sets `aria-sort` on its `<th>`. Only the fields the API can sort by are sortable.
- **Sort on a shift list.** The agency's shift list is a list, not a table, so its
  heading row has no column headings and `aria-sort` would mean nothing there. The sorted heading's
  button says it instead: "Date, sorted ascending". The arrow looks the same. The nurse's shift lists
  have no heading row: their sort is the select in the bar at every width, and it says the order in
  plain words ("Soonest first", "Role A to Z").
- **A wide table's box.** A table scrolls sideways inside its own box. While it really overflows, the
  box is a Tab stop named after its section ("Timesheets table, scrolls sideways"), so the arrow keys
  scroll it even when no cell holds a link. When the table fits, the box is not a stop.
- **Ends the next day.** The small `+1` after an end time also carries the words "(ends the next
  day)" for a screen reader, which reads no tooltip.
- **Row states:** rest (paper), hover (`surface`), selected (`sunken`), just changed (marker tint,
  fading), refreshing (the whole list at 60% opacity with `aria-busy`).
- **The bar above:** status filter, search, the "Dates" select on shift lists and timesheets (section
  7, "The date window"), then on the right the count ("Showing 26–50 of 6,002"), rows per page, the
  paging arrows, and the section's one main button or "Export CSV". Paging lives in the bar, never
  under the list.
- **Selection** (agency and admin shift lists): a checkbox on each filled shift. When any is ticked,
  the bar swaps to "3 filled shifts selected", a reason, "Cancel 3 shifts" and "Clear selection".
  One ticked shift cancels in one click (rule 32). F20: two or more ask once more, inline, the way Delete does: "Cancel 3
  shifts" turns into "Confirm cancel 3 shifts" and "Keep selected" (Escape keeps them too), because every one of those nurses
  is told at once. While the cancels run, the count reads "Cancelling 8 of 25…".
- **Export CSV** (F20): a file of more than 5,000 lines asks once, inline: "Download 12,400 rows" and "Keep". A smaller one
  downloads at once.

### The bar on a phone

Under 720 px a full bar was 143 to 190 px tall, and 295 px with a custom date range open. With the
banner (44 px) and the section links (52 px) pinned above it, 240 to 390 px of a 667 px screen was
bars. So on a phone the bar has two states.

- **Closed, and pinned.** One or two short rows:
  1. "Filters" (a button), the search, the paging arrows.
  2. The count, and the section's main button ("Post a shift", "Export CSV").

  A bar with no search and no main button is one row. Height: 56 px for one row, 81 px with the
  count under it, 106 px with a main button. A custom date range adds nothing: the count names the
  dates ("Showing 2 of 2, dated 2026-10-01 to 2026-10-31").
- **What "Filters" holds:** the status filter with its counts, "N reopened by a cancel", the "Dates"
  select and its From and To fields, the sort select, and "Rows". Nothing is removed and nothing is
  preset: these are the same controls, in the same order as on a desk.
- **The button says what is on.** "Filters 2" when two things narrow the list (a status other than
  "all", a date window). It is read as "Filters, 2 on". It has `aria-expanded`. Open, it is an ink
  fill, like every "current" thing.
- **Open, and not pinned.** Pressing "Filters" shows every control, in the desk's order, wrapped
  over as many rows as they need. While it is open the bar stops pinning and scrolls away with the
  list, so open filters never cover the rows. If the bar was pinned when it was opened, the page
  scrolls it into view under the section links. Pressing "Filters" again, or Escape (outside a text
  field), closes it and it pins again. It stays open while filters change, so several can be set in
  one go.
- **Why not pin the open bar:** an open bar with a custom range is 300 px. Pinned, it would be the
  problem again. Why not hide the search too: finding a shift is the nurse's first move, so it costs
  no extra tap.
- **Still the owner's rules.** The bar is a plain `surface` strip with no border and no rounding.
  Filters, paging and the main button are above the list and never under it.
- **Where it applies:** every list bar that has something to collapse. A bar that is only a count
  and paging (the nurse's Credentials, a shift's Cancellations) is already one row and has no
  "Filters". The selection bar ("3 filled shifts selected") is unchanged.
- **On a desk** nothing changes: every control is in the bar, and there is no "Filters" button.

### The cancel pair

Cancel needs a reason, and it must be one click (rule 32). So every filled shift carries a small
reason select next to its "Cancel shift" button. The select is already set, so one click on the button
cancels with the reason shown:

- **For a nurse: always `advance`.** On the nurse's page, and for the nurse who holds the shift on its
  record page. A nurse who gives a shift back is giving advance notice. A no-show is something the
  agency or the admin reports. The nurse can still pick `no-show`: the API allows either reason
  (AGENTS.md rule 29).
- **For an agency and the admin:** `no-show` when the shift has started, `advance` when it has not.
- **A hint, never a block, and only for an agency and the admin.** When one of them picks `advance`
  on a shift that has started, one muted line in the label size sits under the pair: "Shift started.
  Pick advance only if notice came before the start." The select points to it (`aria-describedby`).
  The reason means when the notice came, not when it is recorded, so the cancel still goes through
  with the reason shown (AGENTS.md rule 29).
- **A nurse never gets the hint** (owner decision 2026-11-29, task F15). Her reason starts on
  `advance`, so the line sat under every started shift she holds without her picking anything. That
  is true on her page and on the shift's record page.

There is no confirm dialog. The banner says "Shift cancelled", the row updates, and the cancellation
is listed.

### Deleting a shift

An agency takes back a shift it no longer needs (task F18, owner decision 2026-11-30). Cancel is not
that: it only takes the nurse off and puts the shift back on the open list.

- **Only an open shift has "Delete".** It sits where a filled row has the cancel pair: on the agency's
  Shifts list, on the admin's shift table, and in the pinned bar of the shift's own page (for its agency
  and the admin). A filled shift is cancelled first, so the nurse who holds it gets the cancel email; the
  server answers a delete on it with 409 "Shift is filled. Cancel it before deleting it".
- **Two clicks, not one.** Claim and cancel are one click (rule 32) because both can be put right on
  the screen. A delete cannot, so "Delete" (danger style, labelled "Delete shift-4") turns into
  "Delete `shift-4`?" with **Delete** (danger) and **Keep** (quiet). Focus moves to the second Delete.
  Keep or Escape puts the single button back and focus on it. No dialog, no extra page.
- **After:** the banner says "Shift deleted" and the row leaves the list and the counts. On the shift's own
  page, the person goes back to their list. A refusal (a nurse claimed it a moment before) shows the
  server's exact words and the row shows the truth.
- **What stays:** the database keeps the row, marked deleted, so the audit log ("shift.delete") and the
  cancellation history still point at it. Every list, count and lookup leaves it out, and its own page
  answers "not found".

## 6. Do's and Don'ts

### Do:

- **Do** print the server's values as they come: `shift-2`, `2026-10-03`, `07:00`, `open`, and every
  error message word for word.
- **Do** put `data-testid` on the element that does the thing: the `<input>`, the `<button>`, the
  `<table>`, the row.
- **Do** keep every button enabled. Show `aria-busy` while it works and let the server refuse.
- **Do** put search, filters, count, paging and the main button in the pinned bar above the list.
- **Do** say "Showing X of N" on every list, with N from `X-Total-Count`.
- **Do** keep each list's search, filter, sort and page in the URL.
- **Do** give every control a visible 2 px ink focus ring and a 44 px target on a phone.
- **Do** use the marker for open shifts only.
- **Do** build every color from the tokens, so System, Light and Dark all work without a second rule.

### Don't:

- **Don't** build the healthcare stock look: white and teal or hospital blue, stethoscope and heart
  icons, smiling stock photos, soft pastel "care" gradients.
- **Don't** build the SaaS dashboard template: hero-metric cards with one big number each, identical
  icon card grids, purple gradients, glass panels, a sidebar full of sections nobody opens.
- **Don't** build the gig-app hustle: confetti on a claim, streaks, countdown timers, "3 nurses are
  looking at this shift".
- **Don't** add AI-made card decoration: colored side or top stripes (`border-left` or `border-top`
  wider than 1 px as an accent), stacked or double-edge cards, a pinned bar drawn as its own bordered,
  rounded card.
- **Don't** build the cautious interface: disabled buttons that guess what the server would say,
  "are you sure?" dialogs before an action, friendly rewrites of error messages.
- **Don't** hide a section behind a tab, an accordion or a menu. Every test ID on a role's page is in
  the page from the first paint.
- **Don't** use `<input type="time">`, `text-transform`, or a 12-hour clock.
- **Don't** put a button, a filter or a pager under a list that can grow.
- **Don't** load a whole list into the browser to filter, sort or count it there.
- **Don't** use a dropdown that lists every nurse, agency or shift. Use a search field that asks the
  server.
- **Don't** add gradients, gradient text, backdrop blur, decorative card shadows or extra accent colors outside the tokens.
- **Don't** use Tailwind's `dark:` variant or a raw color. The tokens already swap with the theme.
- **Don't** open a list on a date window. Every list opens on every date.
- **Don't** use the name or assets of the company running the trial.

## 7. Screens

The shape of each screen: its sections in order, what each one lists, with which filters, where each
test ID sits, and its states. Mockups: [login](design/mockups/login.html),
[nurse](design/mockups/nurse.html), [agency](design/mockups/agency.html),
[admin](design/mockups/admin.html), [shift record](design/mockups/shift.html) and the
[state sheet](design/mockups/states.html).

No image tool was available in this session, so the skill's visual direction probes were skipped. The
mockups play that part.

### What every screen shares

**Addresses.**

| Address | Who | What |
|---|---|---|
| `/` | anyone | The sign-in form. Always, even when signed in |
| `/nurse` | nurse | The nurse's page |
| `/agency` | agency | The agency's page |
| `/admin` | admin | The admin's page |
| `/shifts/[id]` | any role | One shift (task F5) |
| `/nurses/[id]` | admin | One nurse (task F5) |
| `/agencies/[id]` | admin | One agency (task F5) |
| `/privacy` | anyone | What is measured, what never is, and the "Don't measure my use" switch (task I7). Public: it needs no sign-in |

Someone who is not signed in is sent to `/`. Someone who opens another role's page is sent to their
own. A nurse who opens their own `/nurses/[id]`, or an agency its own `/agencies/[id]`, is sent to
their role page.

**One page per role, and a URL per record (rule 32 against the scale rules).** Rule 32 says each
role's page shows everything for that role with no menu. The scale rules say every record has its own
URL and all-day screens have a quick jump. They only pull apart if a record page takes a task away
from the role page. So the line is:

- The **role page holds every task**. Claim, cancel, post, upload, review, export, every list and
  every test ID are on it, in view, from the first paint. Nobody ever has to leave it to do the job.
- A **record page is a place to look**, reached by a link in a row or by the quick jump: one shift
  with its history, one nurse, one agency. It can repeat an action (cancel this shift), with the same
  test ID, but no action lives only there.
- The **quick jump** and the section links only move you. They are shortcuts, not the way in.

So the automated checks and a new user find everything on one page, and a coordinator can still paste
a link to shift-2 into a message.

**Record pages need one-record routes: B14 is yes.** A record page opened in a new tab has nothing
loaded, so it must be able to fetch one record by id. Today it cannot: the lists only take a
"contains" search, where `shift-7` also matches `shift-70`. See section 8 for the two routes.

**"Mine and today", and why the lists still show October.** The owner's rule is that dashboards open
on "mine / today" and never on everyone at once. Each screen applies it as far as the data allows:

- "Mine" is built in. A nurse's page is their shifts, credential and hours. An agency's page is its
  own shifts. The admin's credential list opens on `pending`, their inbox.
- Nothing shows "everyone at once": every list is one page of 5 rows (F20) with a count.
- "Today" cannot be the default. The spec's seed shifts are all dated October 2026, in the past, and
  must stay claimable (AGENTS.md rule 19): the automated checks look for them in the open-shifts
  list. A default of "from today" would hide the very rows the checks click.
- So the shift lists open on every date, and the admin and agency lists open on every status, because
  a check may sign in as either to press `shift-cancel-button` on the filled seed shift. "Today" is
  one choice away, in the date window below (owner's answer, 2026-11-26).

**The date window (task B15).** The shift lists and the timesheets can be narrowed to a window of
dates. It is a filter the person turns on. It is never the default.

- **Which lists:** the nurse's Open shifts, My shifts and Timesheets; the agency's Shifts and
  Timesheets; the admin's Shifts and Timesheets; and the same sections on the nurse and agency record
  pages. Also the credentials (by upload date), cancellations, audit log and email log: their routes take
  `from`, `to` and `tz` (the device's time zone, so a day matches the times on screen).
- **The control (F19):** one button in the bar, after the search: a calendar icon and the window's name ("All dates",
  "This week", "Oct 1 – 3, 2026"). Its accessible name is "Dates for {list}: {window}". With a window on it takes the
  brand tint, and a small cross beside it ("Show all dates for {list}") clears it. The button opens a panel (a dialog
  named "Dates for {list}"):
  - Quick choices on the left. They apply at once and close the panel.
    - Shift lists: All dates, Upcoming (today on, F20), Today, Tomorrow, This week, Next week, This month, Next month.
    - Timesheets: All dates, This week, Last week, This month, Last month. Payroll asks for a closed week or month.
    - Lists of things that happened (cancellations, credentials, emails, the audit log): All dates, Today, Yesterday,
      Last 7 days, Last 30 days, This month, Last month.
  - A calendar of two months (one under 760 px), Monday first, with month and year selects, previous and next, and a
    "Today" jump. The first click is the start, the second the end; a second click before the start swaps them. The
    range is tinted, and hovering previews it. Arrow keys move a day or a week, Page Up and Page Down a month (with
    Shift, a year), Home and End the week.
  - "From" and "To" fields under it, to type a date. Either can stay empty: only From means "from that date on", only
    To means "through that date". Both ends are included. If From is after To, the To field shows "To must be on or
    after From" and "Apply" is off.
  - "Reset" empties the draft, "Apply" sends it. Escape or a click outside closes the panel and changes nothing, and
    focus goes back to the button.
  - On a phone the panel is a sheet at the foot of the screen, quick choices on top.
- **What it sends:** `from` and `to` as `YYYY-MM-DD`, both inclusive. Today is `from` and `to` on the
  same date. A week runs Monday to Sunday. "Today" is the date on the person's own device, because
  shift dates are facility-local and carry no time zone (AGENTS.md rule 5).
- **The count names the window**, so the exact dates are always in print: "Showing 2 of 2, dated
  2026-11-23 to 2026-11-29". One day: "dated 2026-11-26". Open-ended: "dated from 2026-11-01" or
  "dated through 2026-11-30". With "All dates" the count is as before.
- **URL:** a preset is `{list}.dates` (`today`, `week`, `last-week`, `month`, `last-month`), so a
  saved link to "Today" still means today tomorrow. A custom range is `{list}.from` and `{list}.to`.
  "All dates" is the default and is left out. Changing the window sets the page back to 1.
- **Refresh:** a preset is worked out again on each 15-second refresh, so "Today" rolls over at
  midnight by itself.
- **Counts:** the two counts routes take the same `from` and `to` (owner's yes, 2026-11-27). The
  status filter asks for its numbers with the list's window, so "open 2" always counts the same
  dates the list shows. A number never disagrees with the list under it.
- **Export CSV** carries the window, like the search and the sort.
- **Empty:** "No open shifts dated 2026-11-26." and a "Show all dates" button, as for a search.
- **On a phone:** the button is behind the bar's "Filters" button, beside the sort select (section 5,
  "The bar on a phone"), and takes a row of its own. With "Filters" closed, the count still names the window.

**URL state.** Each list keeps its state in the query string under its own prefix:
`{list}.q`, `{list}.status` (or `.reason`, `.outcome`), `{list}.sort`, `{list}.page`, `{list}.rows`,
and on shift lists and timesheets `{list}.dates` or `{list}.from` and `{list}.to`.
Example: `/admin?shifts.status=open&shifts.sort=date&audit.outcome=denied&audit.page=3`. A value equal
to the default is left out. Filters are links, so "open in a new tab" works. Back, forward and reload
keep the place. Changing a filter or a search sets that list's page back to 1.

**Paging (F20, owner 2026-11-30).** Every list opens on 5 rows, so a role page that stacks six lists stays short at first
paint, with every section and test ID in it. "Rows" offers 5, 10, 15, 25, 50 and 100 (the API's limit). The pager is always
in the bar above the list, even with one page, so a person always sees where they are: "Rows", then the previous arrow, the
page numbers and the next arrow. The numbers are the first page, the last, and the ones next to the current one, with a gap
for the rest: `1 … 4 5 6 … 2,000`. The current page is an ink fill marked `aria-current="page"`; an arrow with nowhere to go
is drawn muted and is not a stop. Past 7 pages a "Go to page" field follows (Enter goes; a number past the end goes to the
last page). Every page is a link with its own address. The count always shows: "Showing 3 of 3", or "Showing 26–50 of
6,002". A filter's number of 10,000 or more is short, `12.4k` or `1.2M`, so a half-page bar keeps its rows; the exact number
is its tooltip and is read out. On a phone the numbers give way to the arrows alone, and "Rows", "Go to page" and a one-page
list's pager wait behind "Filters", so the pinned bar keeps its height.

**Fresh data.** Every list on a role page asks again every 15 seconds while the tab is visible, and
when the tab gets focus (kept by the owner, 2026-11-26). The agency and admin page heads say when ("Updated 14:07:19", the viewer's
clock). Background 15-second polls, focus refreshes and post-action syncs run silently in place so the page never flickers or dims
(owner decision, 2026-11-27, F10). A refresh never moves focus, never scrolls, never clears the banner, and waits while rows are
selected or a request for that list is running. A row that changed is marked for a moment.
F20: the background refresh runs only for the sections on screen (within 200 px of the window). A section scrolled away stops
asking, and asks at once when it comes back if its rows are older than 15 seconds. Every list still loads on the first paint.

**Counts.** The numbers in a shift filter come from the two counts routes. The numbers in the other
filters (credential status, cancel reason, audit outcome, email kind, people's role) come in the same answer as the rows
(`includeCounts=1`, F20), where they used to be one `limit=1` request per value every 15 seconds. Nothing is counted in the
browser.

**Names.** The spec's shift shape gives `claimedBy` as an id. A name is better, so a small component
shows the person's name once it is known (from the directory route in B14) and the id until then.
Nothing waits for it. Who may see which name is the owner's decision (2026-11-26), and the server
enforces it:

| Viewer | Names they see |
|---|---|
| Admin | Everyone: every nurse, every agency, the admin |
| Agency | Its own name, and the nurses who hold or held one of its shifts |
| Nurse | Only their own |
| Every role | Every agency's name (it is already in each shift as `agencyName`) |

**Where a name is not visible, the screen prints the id**, in the mono cut, in the same place:
`nurse-2`, `admin-1`. It is never blank, never "Unknown" and never a guess. So a nurse who reads the
cancellations of a shift sees an agency by name and another nurse or the admin by id. An agency sees
`admin-1` when the admin cancelled one of its shifts. The directory simply leaves out the ids the
viewer may not see, and the component keeps showing the id it already has.

**Theme.** Signed-in role and record pages carry the theme choice in the top bar (section 5, F8). The `theme` cookie still styles `/` and `/privacy` once chosen.

**States of every list.**

| State | What shows |
|---|---|
| Loading (first load) | Three skeleton rows in the list's own columns. The bar is already usable |
| Refreshing | Silent for background 15-second polls and post-action syncs (no dimming, no flicker). User-driven filter, search, sort or page changes keep old rows and dim to 65% opacity (`aria-busy`) only if the answer takes over 200 ms |
| Empty | One bold line and one sentence that says what will appear here and when |
| Empty because of a search or filter | "No open shifts match "icu"." and a "Clear search" button |
| Failed to load | "These shifts did not load." then "The server answered: {message}" and "Try again". In the list, not in the banner: no action was taken |

**States of every action.** Click: the old banner goes, the button turns busy. Answer 2xx: the success
line in the banner, the row updates and is marked, the counts refresh. Answer 4xx or 5xx: the server's
`error` in the banner, the list refreshes so the row shows the truth. No answer at all: "Could not
reach the server. Check the list before trying again." Answer 401: go to `/` and show the server's
"Not signed in" there.

**Keyboard.** Tab order follows the page: top bar (wordmark, quick jump, theme, sign out), section
links, then each section's bar and rows. It is the order things are in the page at every width:
nothing is reordered for the eye only (the one exception: on a phone the count is drawn after the
paging arrows, and the count is not a stop). A
"Skip to content" link is first. `/` focuses the search of the section in view (not while typing in a
field, and not over the quick jump). Cmd+K or Ctrl+K opens
the quick jump, and the same keys close it. Escape closes the quick jump, the post form or a phone's
open "Filters", and returns focus to what opened it.

- **Focus is not lost when a row goes.** A claim takes the row out of Open shifts. A cancel takes the
  cancel pair off its row. A review takes "Approve" and "Reject" away. The browser would drop focus
  to the top of the page. Instead focus goes to the row itself when it is still there, to the row
  that took its place when it is not, and to the section's heading when the list is now empty. It
  lands on the row, never on a button: a key still held down must not claim or cancel the next
  shift. Nothing scrolls, and nothing moves if the person has already focused something else.
- **Paging keeps focus.** On the first and the last page one arrow is muted and is not a stop. When the
  link just used goes away (that arrow, or the page number that is now the current page), focus moves to
  the current page's number, or on a phone to the arrow that is left.
- **Focus is not hidden.** A control in a list that takes focus is scrolled clear of the banner, the
  section links and its section's bar, whichever way Tab is going (WCAG 2.2, 2.4.11).
- **No traps.** The quick jump is a native `<dialog>`, which holds Tab while it is open and gives it
  back when it closes. Nothing else holds focus.

### Sign in (`/`)

One narrow card, 26rem wide at most, centered across the window and down it: it sits in the middle of the
space above the Privacy line, at every width, phones included (owner decision 2026-11-29, task F16: on a
phone it used to start at the top). When the window is shorter than the card, the card starts 2rem from
the top and the page scrolls.

1. The wordmark, large.
2. One line: "Agencies post nursing shifts. Nurses claim them."
3. The form, headed "Sign in": the banner when there is one, Email, Password, the button.
4. A foot line: "Nurses, agencies and the admin all sign in here. Times are 24-hour, local to the
   facility."
5. A "Privacy" link on its own line under the foot line (task I7), in the label size. It opens `/privacy`.

| Test ID | Element |
|---|---|
| `login-email-input` | `<input type="email" name="email" autocomplete="username">` |
| `login-password-input` | `<input type="password" name="password" autocomplete="current-password">` |
| `login-submit-button` | `<button type="submit">Sign in</button>` |
| `notification-banner` | The strip between the heading and the Email field |

- **The root always shows this form** (rule 32), even to someone signed in. There is no test ID for
  signing out, so a check that changes user can only come back here and sign in again. When a session
  exists, one line sits above the form: "Signed in as Maria Lopez. Go to your page." Submitting the
  form replaces the session.
- **Success:** go to `/nurse`, `/agency` or `/admin` by the `role` in the answer. No banner: the page
  is the confirmation, and a leftover "Signed in" line must never be read as the result of a claim.
- **Refused:** the server's line in the banner: "Invalid email or password", or "Too many failed
  logins, try again later". The email stays, the password clears, focus goes to the password.
- **Busy:** the button shows the ring. Enter in either field submits.
- **Empty fields:** the browser's own "required" message. Nothing is sent.

### Nurse (`/nurse`)

Designed for a phone first, and laid out for a person (task F13, owner's request 2026-11-28). Page
title: the nurse's name, with the id under it.

**Where the credential stands** is said under the name, in the same words as before. It is information
only. It never disables a claim button.

- *In good standing:* one quiet line beside the id, with a green tick: "Credential approved. It covers
  shifts dated through 2027-01-01."
- *Blocking claims:* a notice under the name, with one plain border and a tinted fill (no stripe), an
  icon, the sentence and a "Go to Credential" link drawn as a secondary button. For James Cook, in
  red, as the `expired` tag is: "Credential expired on 2026-06-01. Claims for later shifts are refused
  until an admin approves a new one." With no approved credential, in amber, as `pending` is: "No
  approved credential yet. Upload one below." or "No approved credential yet. An upload is waiting for
  review." On a phone the link sits under the sentence. The notice appears once the server has
  answered, and is not a live region: it is a standing fact, not the result of an action.

**The order is the nurse's:** what I hold, what I can pick up, whether I am cleared, what I worked.
From 1024 px the sections sit two by two: My shifts beside Open shifts, then Credential beside
Timesheets. Under 1024 px they are one column in this order.

| # | Section | Lists | Bar | Request |
|---|---|---|---|---|
| 1 | My shifts | Shifts this nurse holds, latest first, 5 rows | Search (agency, role, shift id; F20); dates; sort; count; paging | `GET /api/shifts?claimedBy={me}&sort=-date` |
| 2 | Open shifts | Every open shift from every agency, soonest first, 5 rows | Search (role, agency, shift id); role (one role, any case, with RN, LPN and CNA offered as you type; F20); dates (with "Upcoming", F20); sort by date, role or agency; count; paging | `GET /api/shifts?status=open&sort=date` |
| 3 | Credential | The upload form, then this nurse's credentials, newest first, 5 rows | The form itself | `GET /api/credentials`, `POST /api/credentials` |
| 4 | Timesheets | One line per shift this nurse filled up to today, latest first, 5 rows | Search; dates; sort by date or hours; count with the hours of every matching line (F20); paging; Export CSV | `GET /api/timesheets?sort=-date`, `GET /api/timesheets/export` |

| Test ID | Element |
|---|---|
| `shift-list-item` | Each row (`<li>`) of **Open shifts**. Not on "My shifts": the spec says "the open-shifts list" (confirmed by the owner, 2026-11-26) |
| `shift-claim-button` | The "Claim" button in each open-shift row. Primary. Never disabled |
| `shift-cancel-button` | The "Cancel shift" button in each "My shifts" row, next to its reason select, which is preset to `advance` |
| `credential-upload-input` | `<input type="file" name="file">`, visible, in the Credential form |
| `credential-expiry-date-input` | `<input type="date" name="expiresOn">`, next to it |
| `timesheet-table` | The `<table>` in Timesheets |
| `notification-banner` | The pinned strip under the top bar |

- **A row of Open shifts** prints: weekday, date, start and end time (`+1` if it ends the next day),
  length, role, agency name, shift id (a link to `/shifts/[id]`), and "Claim". It is two lines: when,
  then what, with "Claim" beside them (section 5, "The shift list and the tables"). A row of My shifts
  is the same two lines with the cancel pair.
- **Why side by side:** with the two lists stacked, a claimed shift vanished from one table and turned
  up in another one off screen. Side by side, the nurse sees it leave Open shifts and arrive, marked,
  in My shifts, and can check what they already hold while reading what is open.
- **Claim:** one click. Success: "Shift claimed". The row leaves Open shifts and appears, marked, in
  My shifts. Refused: the server's words, for example "Credential expired, cannot claim shift",
  "Shift is no longer open" or "Shift overlaps with a shift you already hold".
- **Cancel:** one click, with the reason shown in the select. On this page the select is always
  preset to `advance` (see "The cancel pair"). Success: "Shift cancelled". The row leaves My shifts
  and returns to Open shifts.
- **Credential form:** file, expiry date, "Upload credential". Hint: "PDF, JPG or PNG, 4 MB at most.
  Choose a file and an expiry date, then press Upload credential."
- **It uploads only when the person presses the button** (owner, 2026-11-30, task F21, replacing the
  owner's 2026-11-26 decision that it also uploads by itself: "what if I choose the wrong dates?").
  Choosing a file and a date sends nothing, so a wrong one can be fixed first.
  - *The button:* "Upload credential", or Enter in a field, sends what the fields hold.
  - *Greyed out until ready:* the button is `disabled` until a file is chosen and the date field holds
    a full date with a year of four digits (1000 or later): a date typed by hand passes through years
    like `0002` on the way to `2027`. This is the one disabled button in the app: it has nothing to
    send yet, it does not guess the server's answer (the claim button is never disabled, rule 32).
    The file's type and size are checked when it is pressed, so a wrong file still gets the server's
    own words.
- **Never two uploads for one answer.** One request runs at a time. A click or an Enter while it runs
  starts nothing. After a refusal the fields keep what they held, and pressing the button sends again.
- **While it uploads:** the old banner goes, as for any action. The button turns busy (ring,
  `aria-busy="true"`, same label), and the hint line reads "Uploading
  license.pdf" with the file's own name. The fields are not disabled and focus does not move.
- **The answer:** success: "Credential uploaded" in the banner, both fields clear (and the button
  greys out again), the hint returns, and the new row shows `pending`, marked. Refused: the server's exact
  words in the banner, for example "File must be a PDF, JPG or PNG under 4 MB". The fields keep what
  they held so the person can change one. No answer: "Could not reach the server. Check the list
  before trying again."
- **Credential list:** three columns, so it fits half a page (task F13). "Credential": the id (a link to
  the credential's page, task F11), and under it the file name (a link that opens the nurse's own file)
  or "No file (seed data)" for a seed credential, then when it was uploaded ("No file (seed data),
  uploaded 2026-11-27 21:54"). "Expires": the expiry date, with an `expired` tag when the date has
  passed. "Status": the server's word (`pending`, `approved`, `rejected`). The upload time shows on a
  phone too.
- **The upload form in half a page:** the file takes the row, the expiry date and "Upload credential"
  sit under it.
- **Two links in one cell, on a touch screen:** the id and the file each get a line 44 px tall of their
  own, so their touch areas never overlap.
- **Empty states:** Open shifts: "No open shifts right now. New shifts appear here as agencies post
  them." My shifts: "You hold no shifts. Claim an open shift and it shows here." (Open shifts is no
  longer "above": it is beside on a desk and below on a phone.) Credentials: "No
  credential on record. Upload your license above. An admin reviews it before you can claim."
  Timesheets: "No hours yet. A shift you filled shows here from its date on."
- **On a phone:** the top bar is two lines: the wordmark and the theme choice, then the name and
  "Sign out". One column: My shifts, Open shifts, Credential, Timesheets. A shift row is its two lines
  (three when a line wraps) with
  "Claim" on the right, 44 px tall. In My shifts the reason and the cancel button go on their own
  line. The upload form stacks. The sort select is next to the
  "Dates" select, behind the bar's "Filters" button. The parts of a shift's second line (role, agency,
  shift id) are set apart by space, weight and face, with no dots between them, so a part that wraps
  never starts its line with a dot. An agency's name wraps and is never cut with an ellipsis.

### Agency (`/agency`)

Designed for a desk, works on a phone. Page title: the agency's name. Under it, the id and when the
lists were last updated.

| # | Section | Lists | Bar | Request |
|---|---|---|---|---|
| 1 | Shifts | This agency's shifts, newest post first, 25 rows | Status filter with counts (all, open, filled); search (role, shift id); dates; "N reopened by a cancel" when above zero (a link to section 2); count; paging; **Post a shift** | `GET /api/agencies/{id}/shifts?sort=-id`, `GET /api/agencies/{id}/shifts/counts` |
| 2 | Cancellations | Each cancel of one of its shifts, newest first, 10 rows | Reason filter with counts (all, no-show, advance); search (nurse, shift id); count; paging | `GET /api/cancellations` |
| 3 | Timesheets | One line per filled shift up to today, latest first, 10 rows | Search; dates; sort; count; paging; Export CSV | `GET /api/timesheets?sort=-date`, `GET /api/timesheets/export` |

| Test ID | Element |
|---|---|
| `agency-post-shift-button` | The primary "Post a shift" button, at the right end of the Shifts bar |
| `agency-post-shift-submit-button` | The "Post shift" button inside the form that opens under the bar |
| `shift-list-item` | Each row (`<li>`) of the Shifts list |
| `shift-cancel-button` | The "Cancel shift" button on each filled row, next to its reason select. An open row has "Delete" there instead (no test ID; "Deleting a shift") |
| `timesheet-table` | The `<table>` in Timesheets |
| `notification-banner` | The pinned strip under the top bar |

- **Post a shift:** the button opens the form in place, under the bar, on the same `surface`. It is
  not a dialog. The button only ever opens: a second click leaves the form open. "Close" and Escape
  close it. Fields: Role (free text, with RN, LPN and CNA suggested), Date (native picker), Start time
  and End time (`HH:MM` text). A live line under them reads back the shift: "07:00 to 19:00 is
  12 hours", or "19:00 to 07:00 ends the next day, 12 hours". Focus lands on Role.
- **Submit:** success: "Shift posted", the form closes, the new shift is the first row, marked. Next
  time the form opens, Role and the two times hold the last values and Date is empty, so a week of
  the same shift is quick to post. Refused: the server's words in the banner, the form stays open with
  what was typed.
- **A row of Shifts** prints: weekday, date, times, length, role, status tag (`open` or `filled`), the nurse's name or
  "Nobody yet", shift id (a link). An agency may see the name of any nurse who holds or held one of
  its shifts, so every nurse in its lists has a name (see "Names"). Cancellation history lives in the
  Cancellations section below (linked from `"N reopened by a cancel"` in the bar). A filled row ends with
  the cancel pair.
- **Selection (F5):** a checkbox on each filled row. See "Selection" in section 5.
- **Empty states:** Shifts: "No shifts posted yet. Post the first one. Nurses see it at once." with a
  "Post a shift" button. Cancellations: "No cancellations yet. When a nurse cancels or does not show,
  the shift opens again and the cancellation is listed here." Timesheets: "No hours yet. A filled
  shift shows here from its date on."
- **Layout (task F14):** Shifts keeps the whole width. From 1280 px Cancellations and Timesheets sit side
  by side under it; under 1280 px they are one column. Each bar in half a page is two rows, as on the
  nurse's page.
- **Cancellations** is four columns: cancelled at, with "by" and who cancelled as its second line; shift
  (a link); reason; the nurse who held it.
- **Timesheets** is four columns: date, with the role and the nurse as its second line ("LPN · Maria
  Lopez"); time; hours; shift (a link). The nurse has no heading to sort by, so the sort select is in the
  bar at every width.
- **On a phone:** the Shifts bar is "Filters", the search and the paging arrows, then the count and
  "Post a shift" (106 px). The form shows two fields per row. Shift rows restack. The timesheet table
  scrolls sideways.

### Admin (`/admin`)

Designed for a desk. Page title: "All agencies". Under it, the id and when the lists were last
updated.

| # | Section | Lists | Bar | Request |
|---|---|---|---|---|
| 1 | Shifts | Every shift from every agency, latest date first, 5 rows | Status filter with counts (all, open, filled); search (agency, role, nurse, shift id); dates; "N reopened by a cancel" when above zero (a link to section 3); count; paging | `GET /api/shifts?sort=-date`, `GET /api/shifts/counts` |
| 2 | Credentials | Uploads to review. Opens on `pending`, oldest first (F20: first in, first reviewed, so with several admins no upload waits for ever); every other status newest first; 5 rows | Status filter with counts (pending, approved, rejected, all); search (nurse, file name); count; paging | `GET /api/credentials?status=pending&sort=createdAt&includeCounts=1` |
| 3 | Cancellations | Every cancel, newest first, 5 rows | Reason filter with counts; search (nurse, shift id); count; paging | `GET /api/cancellations?includeCounts=1` |
| 4 | Audit log | Every change and refused attempt, newest first, 5 rows | Outcome filter with counts (all, ok, denied); action select (any, or one named action, F20); search (actor, action, target); count; paging; Export CSV | `GET /api/audit-log?includeCounts=1`, `GET /api/audit-log/export` |
| 5 | Timesheets | One line per filled shift up to today, latest first, 5 rows | Search (nurse, agency, role, shift id); dates; sort; count with the hours of every matching line ("· 84.5 h total", F20); paging; Export CSV | `GET /api/timesheets?sort=-date`, `GET /api/timesheets/export` |
| 6 | Emails | Every notification the app built, newest first, 5 rows | Kind filter with counts (all, claimed, cancelled, credential); status select (any, held, sent, failed); search (recipient, subject); count; paging | `GET /api/emails?includeCounts=1` |
| 7 | People | Every nurse, agency and admin who signs in, by name, 5 rows (F20). A name opens the nurse's or the agency's page. The whole width, after the four records | Role filter with counts (all, nurses, agencies, admins); search (name, id, email); count; paging | `GET /api/directory?browse=1&includeCounts=1` |

| Test ID | Element |
|---|---|
| `admin-dashboard-shift-table` | The `<table>` in Shifts |
| `admin-shift-status-badge` | In each row's Status cell: one element that wraps the status tag (`open` or `filled`) |
| `shift-cancel-button` | The "Cancel shift" button on each filled row, next to its reason select |
| `audit-log-table` | The `<table>` in Audit log |
| `timesheet-table` | The `<table>` in Timesheets |
| `notification-banner` | The pinned strip under the top bar |

- **The status badge** (`PENDING.md` item 3, owner decision 2026-11-27). Its text is the shift's real
  status only: `open` or `filled`, lowercase as the server sends it. A cancelled shift reopens as `open`
  rather than showing two competing tags; cancellation history lives in the Cancellations section
  (linked from `"N reopened by a cancel"` in the bar) and on `/shifts/[id]`.
- **A row of Shifts** prints: checkbox (filled rows), weekday, date, times, role, agency (a link to
  `/agencies/[id]`), the badge, the nurse (a link to `/nurses/[id]`) or "Nobody yet", shift id (a
  link), and the cancel pair on filled rows.
- **Credentials:** nurse (name, with nurse id and credential id under it; the credential id links to its
  page), file name (opens `GET /api/credentials/{id}/file` in a new tab; "No file (seed data)" for seed rows), expiry date,
  uploaded at, status, then "Preview" on every row with a file, and "Approve" and "Reject" on pending
  rows. One click each. Success: "Credential approved" or "Credential rejected". Refused: the server's
  words, for example "Credential was already reviewed". **There is no bulk approve.** Approving means
  someone looked at the document, one at a time.
- **Credential preview (task F22, asked by the owner 2026-11-30).** "Preview" opens the file in a
  modal dialog (native `<dialog>`: the page behind is inert, Escape or the backdrop or the close
  button closes it, focus goes back to "Preview"). Head: the file name, then nurse name, nurse id and
  credential id. Under it: expiry date (with the `expired` tag) and status. Then the file, as large as
  the dialog allows: a PDF in the browser's own viewer, a PNG or JPEG fitted whole. Foot: "Download"
  (the same private file route), and "Approve" and "Reject" while the credential is pending. A review
  closes the dialog so the banner shows its answer. The file is fetched with the session cookie and
  shown from a `blob:` copy whose type the page sets to PDF, PNG or JPEG only (README, "Security
  headers": `frame-src blob:`). Loading: "Loading the file…". A refusal: the server's words. Any
  other type: "This file cannot be shown here. Download it to open it."
- **Layout (task F14):** Shifts and Credentials keep the whole width, with every column: they are the
  two lists the admin acts on. From 1280 px the four records sit two by two under them: Cancellations
  beside the Audit log, then Timesheets beside Emails. Under 1280 px they are one column. The order in
  the page is the table above at every width.
- **Cancellations:** four columns, as on the agency page.
- **Timesheets:** four columns: date, with the role, the nurse and the agency as its second line (the
  two names are links); time; hours; shift. The sort select in the bar sorts by nurse and by agency.
- **Audit log:** three columns. Time (the viewer's zone, named in the section's hint; the exact instant
  in the cell's `<time datetime>`). Actor and action: the name (or "Not signed in" for a failed sign-in
  with no account), under it the action and its target in the mono cut (a link when it is a shift), and
  under that the detail (the JSON as sent, one line, cut with an ellipsis, the full text in `title`).
  Outcome tag (`ok`, `denied`). The heading sorts by actor; the sort select in the bar also sorts by
  action.
- **Emails (task B8):** the log of every notification, and what became of it. The section's one-line hint says which mode the
  server is in, from `mode` in the answer, and never names an address: log-only, "Held, not sent: no email service is connected
  yet, so each notification waits here exactly as it would be sent."; demo, "Demo mode: every email is sent to one test inbox,
  not to the recipient shown. Sample addresses are never emailed directly."; live, "Each email is sent to the recipient shown.
  Sample addresses, such as example.com, are held." Three columns (task F14): to (the intended name, the
  address under it in the mono cut), subject, status. Under the subject: the kind (a neutral chip: `claimed`, `cancelled`,
  `credential`) and when it was built (a `<time>`, the viewer's zone). The sort select in the bar sorts by those two as well. The subject
  is a `<details>` summary: it opens to the exact text, in the `sunken` tone with its line breaks, then the shift it is about (a
  link) or the credential id. No JavaScript, so it works with the keyboard and a screen reader as it is. The status cell is the
  word (`held`, `sent`, `failed`) with its reason under it in the muted `sub` line, in plain words ("Reserved address: it can
  never receive mail", "Sent to the demo inbox, not to this address", "Could not send: no answer in time"). The kind filter has
  counts like the others; the status is a select behind "Filters" on a phone, and lives in the address as `emails.status`. A
  kind or status that narrows the list counts toward the "Filters" badge. Empty: "No emails yet. When a nurse claims or cancels
  a shift, or a credential is reviewed, its email is kept here." The section sits last, after Timesheets, so the five sections
  the test IDs live in keep their places.
- **Export CSV** is a link to the export route with the list's current search, filter and sort. The
  section's hint says it: "The file holds every matching line, not only this page."
- **Empty states:** Shifts: "No shifts yet. They appear here as agencies post them." Credentials on
  `pending`: "Nothing to review. A new upload from a nurse shows here." Audit log: "Nothing logged
  yet." Timesheets and Cancellations: as on the agency page.
- **On a phone:** every table scrolls sideways inside its own box. The page itself never scrolls
  sideways. Each bar is compact, with its status filter behind "Filters". Six section links do not
  fit one row, so the row scrolls sideways. This screen is for a desk, and it stays usable, not
  comfortable, on a phone.

### Privacy (`/privacy`, task I7)

A public text page, outside the app shell (it has no top bar, so it also opens from the sign-in page). One column, 42rem wide, centered:
the wordmark, the heading "Privacy", one lede sentence, then five sections in this order, each an `h2` with plain sentences or a short list:
"What is measured", "How you are named", "What is never measured", "Why", "How to turn it off". The switch sits inside the last one.
The foot, under a rule, has one link: "Back to your page" for someone signed in, "Back to sign in" for a stranger. Copy follows "Copy voice":
short sentences, "sign in", no em dashes.

- **The switch** is one native checkbox, labeled "Don't measure my use", 44 px tall to tap, checked when the person is opted out. It saves the
  moment it changes (`PUT /api/me/analytics`) and the banner (the page's own, in the switch's block) says "Your use is not measured" or
  "Your use is measured". The checkbox keeps its place while the request runs; a second change while busy is ignored, like every action.
- **States:** a stranger sees "Sign in to change this setting. It is kept on your account." and no checkbox. While the session or the setting is
  being read it says "Checking your session" or "Checking your setting". If the setting cannot be read, one line says so and to reload.
  When the browser sends Global Privacy Control or Do Not Track, a line says nothing is sent from it whatever the switch says. When the
  deployment requires consent, a line says measuring is off until the person allows it and that turning the switch off allows it.
- **The app's foot** (every signed-in page): one "Privacy" link under the page, left aligned with the page, in the label size and faded ink.
  It is not in the top bar, which is full on a phone.
- No test ID is added to any existing element. The 15 test IDs are untouched.

### Record pages (task F5)

Same top bar (with the theme choice) and banner. A back link to the role page, then the record's
title.

**Shift (`/shifts/[id]`), any role.** Title: the shift id in the mono cut, with its status badge (the
same element and test ID as the admin table). One line under it: "LPN at Sunrise Health Staffing."

1. A pinned bar with the action this viewer can take: "Claim" for a nurse on an open shift
   (`shift-claim-button`), the cancel pair for the nurse who holds it (preset to `advance`), its
   agency or the admin (`shift-cancel-button`). When there is none, a plain sentence: "Nobody holds this shift." The
   admin also gets a link to the audit log searched for this id.
2. Shift: a two-column list of facts. Date, time and length, role, agency, status, held by (a name
   where the viewer may see it, the id where not).
3. Cancellations: each cancel of this shift, newest first (`GET /api/cancellations?shiftId={id}`),
   scoped by the server to what the viewer may see.

An unknown id shows the server's "Shift not found" and the back link.

**Nurse (`/nurses/[id]`), admin only.** Title: the nurse's name, id, and the same credential line as
on the nurse's own page. Sections, built from the nurse page's own components: Credentials (with
approve and reject), Shifts held (`claimedBy`), Cancellations (F20: the shifts this nurse held and lost to a cancel,
`nurseId`), Timesheets (`nurseId`).

**Agency (`/agencies/[id]`), admin only.** Title: the agency's name and id. Sections, built from the
agency page's components without the post form: Shifts with counts, Cancellations (F20, `agencyId`), Timesheets (`agencyId`).

**Credential (`/credentials/[id]`), the nurse it belongs to and the admin (task F11, owner 2026-11-28).**
An agency goes to its own page. Loads from `GET /api/credentials/:id`. Title: the credential id in the
mono cut, with its status tag. One line under it: "Your credential." (the admin: "Maria Lopez's
credential.") and where it stands: "Approved. It covers shifts dated through 2027-01-01.", "Expired on
2026-06-01. It covers only shifts dated through that day.", "Waiting for an admin. It allows no claims
until it is approved." or "Rejected. It allows no claims."

1. A pinned bar: "Open file" when there is one; "Approve" and "Reject" for the admin on a pending
   credential (the same buttons and banner lines as the Credentials list); the admin's audit log link.
2. Credential: a two-column list of facts. Nurse, expires (with the `expired` tag), file (its name, or
   "No file. This credential comes from the seed data, which gives only its expiry date."), status,
   review ("Approved by Alex Kim on ...", "Waiting for an admin to open the file and approve or reject
   it.", or "Approved in the seed data. Nobody reviewed it in the app."), uploaded (seed: loaded).
3. File, for the admin when there is one (task F22): the file itself, beside the facts on a wide screen
   and under them on a narrow one, the same view as the Credentials preview. The nurse keeps "Open file".

A nurse who opens a credential that is not theirs, and anyone who opens an unknown id, sees
"Credential not found" and the back link: the page never says that someone else's credential exists.

A cancellation, a timesheet line and an audit row have no page of their own. A cancellation and a timesheet line live on their shift's page.
An audit row is reached by the audit log's URL with its search.

### Phone and accessibility check (task F7, 2026-11-27)

What was looked at, so the next change can be held to the same list. Volume (10,000 rows) is the other
half of F7 and is not in this list.

- **Screens:** sign in, nurse, agency, admin, a shift, a nurse and an agency record, the quick jump,
  the banner (success and refusal), the theme choice, the post form, an open "Filters", a custom date
  range, the selection bar.
- **Widths:** 320, 375 and 414 px (phone), 768 and 1024 px (tablet) and 1280 px (desk). No page scrolls
  sideways at any of them. Tables scroll inside their own box.
- **Touch targets:** every control measured at the three phone widths: none under 44 by 44 px.
- **The pinned stack on a 375 px phone**, banner showing: 239 px before (banner 44, section links 52,
  bar 143), 169 px after (44, 44, 81). With a custom date range: 391 px before, 169 px after.
- **Themes:** Light and Dark, each by the device setting and by the theme choice.
- **Contrast,** worked out from the tokens: body text 16.8:1 (light) and 15.9:1 (dark); faded ink
  never under 5.9:1; the `open` tag 14.2:1 and 8.0:1; red on its tint 6.5:1 and 7.4:1; green on its
  tint 6.6:1 and 8.0:1; control edges 3.5:1 or better against paper and `surface` in both themes.
- **Automated scan:** axe-core 4.10 (WCAG 2.0, 2.1 and 2.2, A and AA, plus best practices) on every
  screen above, in both themes: no violations left. It found one: a heading inside the quick jump's
  listbox, now a plain group name. The browser tests found two more: on a phone the quick-jump
  button had lost its name with its words (it now carries the name itself), and the nurse and agency
  shift lists scrolled the page sideways from 720 to about 1200 px.
- **Reduced motion:** every transition and animation is off, the busy ring is still, a changed row
  holds its marker for 1.2 s and switches off.
- **Known limits.** At 320 px the top bar is three lines, not two (it scrolls away, so it costs no
  pinned height), and a long count ("Showing 26–50 of 6,002, dated ...") wraps to two lines.
  The audit log's Detail cell is cut with an ellipsis and its full text is only in a tooltip. The
  selection bar is three rows on a phone.

## 8. How the frontend tasks use this

| Task | Takes from this file |
|---|---|
| **F1** App shell and sign-in | The tokens (below) with all three theme choices, the theme choice control and its cookie, both fonts, the base components of section 5 (lift the CSS from `design/mockups/states.html`), the top bar, the banner and its rules, "States of every action", the Sign in screen, the addresses table and its redirects. Also the shared list pieces every later task needs: the pinned bar, status filter, search, the "Dates" select (it sends `from` and `to` once B15 is in), count and paging, URL state, the 15-second refresh, and the five list states |
| **F2** Nurse page | The Nurse screen: four sections, seven test IDs, the cancel pair preset to `advance`, the credential form that uploads when its button is pressed, the phone layout |
| **F13** Nurse page, for a person | The Nurse screen's order, the two-by-two layout from 1024 px, the two-line shift, the credential notice and the three-column credential list. "Owner decision, 2026-11-28" at the top lists each point |
| **F14** Agency and admin pages, laid out | "Owner decision, 2026-11-28 (task F14)" at the top; the layout rule in section 1; "Layout" and the column lists under Agency and Admin |
| **F3** Agency page | The Agency screen: three sections, six test IDs, the post form, the Cancellations history |
| **F4** Admin page | The Admin screen: five sections (B8 later added a sixth, Emails), six test IDs, the badge. Cancellations is a section here too (it was not in the task before) |
| **F5** All-day tools | The three record pages, the quick jump, selection and "Cancel N shifts", names from the directory. No bulk approve |
| **F6** End-to-end tests | The test ID tables above are the checklist. Assert the banner's text exactly, and that `/` shows the form while signed in. Fill only `credential-upload-input` and `credential-expiry-date-input`, click nothing, and assert "Credential uploaded" appears once and one row was added |
| **F7** Accessibility, phone, volume | PRODUCT.md "Accessibility & Inclusion"; the 720 px breakpoint; the paging mockup in the state sheet; both themes, each reached by the device setting and by the theme choice; the theme choice by keyboard and screen reader; no wrong-theme flash on load. The phone and accessibility half is done: its decisions are listed under "Design lead decisions" at the top, and what was checked is in section 7, "Phone and accessibility check" |

**B14: yes, build it.** Two routes, both outside the spec, so both need the owner's OK and a
`/spec-check`:

1. `GET /api/shifts/:id`: one shift in the spec's shift shape, 404 `Shift not found`. Open to the same
   roles as `GET /api/shifts`. The shift record page cannot load in a new tab without it.
2. `GET /api/directory?ids=nurse-1,agency-a` and `?q=mar&role=nurse`: `{ people: [{ id, name, role }] }`,
   paged like our other lists. It turns the `claimedBy`, `previousNurseId` and `cancelledBy` ids into
   names (one call per page of rows, as the cancellations route already does with shift ids), and it
   is what the quick jump searches for people. The nurse and agency record pages take their title
   from it. Scope (owner's decision, 2026-11-26): the admin sees everyone; an agency sees itself and
   the nurses who hold or held its shifts; a nurse sees only themself; every role sees every agency's
   name. An id the viewer may not see is left out of the answer, with no error, and the screen keeps
   showing the id (section 7, "Names"). The quick jump's People group is for the admin only. A
   nurse's page and an agency's page are the admin's, so for an agency or a nurse a person would be
   a result they cannot open: the group is absent for them, and the directory route is unchanged.

F2, F3 and F4 do not wait for B14: they show the id where a name will go. F5 needs it.

**B15: yes, build it** (owner's decision, 2026-11-26). `from` and `to` (`YYYY-MM-DD`, both
inclusive, each optional) on the two shift lists, on the two shift counts routes (added by the
owner, 2026-11-27), on timesheets and on the timesheet export. With
neither, the answers are exactly as today, so the spec's two lists are untouched. The screens use it
through the "Dates" select (section 7, "The date window"), which is off by default. It still needs
its `/spec-check`. Until B15 is merged, the frontend tasks build the select and the bar but leave
"All dates" as its only working choice.

**Tokens for `src/app/globals.css`** (Tailwind v4). The names map one to one onto utilities:
`bg-paper`, `text-ink-muted`, `border-rule`, `bg-marker text-on-marker`, `rounded-control`,
`text-label`, `font-mono`.

The theme is decided in one place: the `data-theme` attribute on `<html>`.

| Choice | `<html>` | Which values apply |
|---|---|---|
| System (default) | no `data-theme` | Light, or dark when the device asks for it (`prefers-color-scheme`) |
| Light | `data-theme="light"` | Light, whatever the device says |
| Dark | `data-theme="dark"` | Dark, whatever the device says |

The dark values are written twice, once for each way in. The two blocks must stay identical.
`color-scheme` follows the same three cases, so the native date picker, selects, file button and
scrollbars match the page.

```css
@import "tailwindcss";

:root {
  --canvas: #f8fafc;
  --paper: #ffffff;
  --surface: #f1f5f9;
  --sunken: #e2e8f0;
  --rule: #e2e8f0;
  --rule-strong: #8a94a6;
  --ink: #0f172a;
  --ink-hover: #1e293b;
  --ink-muted: #475569;

  --brand: #0f6b5e;
  --brand-hover: #0b574c;
  --brand-active: #08473e;
  --brand-ink: #0f6b5e;
  --brand-tint: #f0fdfa;
  --brand-tint-border: #99f6e4;
  --row-highlight: #ccfbf1;
  --on-brand: #ffffff;

  --marker: #eff6ff;
  --on-marker: #1d4ed8;
  --marker-border: #bfdbfe;

  --ok: #047857;
  --ok-tint: #ecfdf5;
  --ok-border: #a7f3d0;

  --warn: #b45309;
  --warn-tint: #fffbeb;
  --warn-border: #fde68a;

  --bad: #b91c1c;
  --bad-tint: #fef2f2;
  --bad-border: #fecaca;

  color-scheme: light dark;
}

/* System: no data-theme. Dark only when the device asks. An explicit Light opts out. */
@media (prefers-color-scheme: dark) {
  :root:not([data-theme="light"]) {
    --canvas: #0b1116;
    --paper: #111921;
    --surface: #18232e;
    --sunken: #233140;
    --rule: #243241;
    --rule-strong: #64748b;
    --ink: #f1f5f9;
    --ink-hover: #e2e8f0;
    --ink-muted: #94a3b8;

    --brand: #2dd4bf;
    --brand-hover: #5eead4;
    --brand-active: #14b8a6;
    --brand-ink: #5eead4;
    --brand-tint: #0f2e2b;
    --brand-tint-border: #1e524c;
    --row-highlight: #0f3533;
    --on-brand: #042f2e;

    --marker: #172554;
    --on-marker: #93c5fd;
    --marker-border: #1e40af;

    --ok: #6ee7b7;
    --ok-tint: #062e23;
    --ok-border: #065f46;

    --warn: #fcd34d;
    --warn-tint: #2c1d07;
    --warn-border: #78350f;

    --bad: #fca5a5;
    --bad-tint: #311114;
    --bad-border: #7f1d1d;
  }
}

/* Light, chosen. The values are the :root ones. Only the native controls need telling. */
:root[data-theme="light"] {
  color-scheme: light;
}

/* Dark, chosen. The same values as the block above. */
:root[data-theme="dark"] {
  color-scheme: dark;
  --canvas: #0b1116;
  --paper: #111921;
  --surface: #18232e;
  --sunken: #233140;
  --rule: #243241;
  --rule-strong: #64748b;
  --ink: #f1f5f9;
  --ink-hover: #e2e8f0;
  --ink-muted: #94a3b8;

  --brand: #2dd4bf;
  --brand-hover: #5eead4;
  --brand-active: #14b8a6;
  --brand-ink: #5eead4;
  --brand-tint: #0f2e2b;
  --brand-tint-border: #1e524c;
  --row-highlight: #0f3533;
  --on-brand: #042f2e;

  --marker: #172554;
  --on-marker: #93c5fd;
  --marker-border: #1e40af;

  --ok: #6ee7b7;
  --ok-tint: #062e23;
  --ok-border: #065f46;

  --warn: #fcd34d;
  --warn-tint: #2c1d07;
  --warn-border: #78350f;

  --bad: #fca5a5;
  --bad-tint: #311114;
  --bad-border: #7f1d1d;
}

@theme inline {
  --color-canvas: var(--canvas);
  --color-paper: var(--paper);
  --color-surface: var(--surface);
  --color-sunken: var(--sunken);
  --color-rule: var(--rule);
  --color-rule-strong: var(--rule-strong);
  --color-ink: var(--ink);
  --color-ink-hover: var(--ink-hover);
  --color-ink-muted: var(--ink-muted);
  --color-brand: var(--brand);
  --color-marker: var(--marker);
  --color-on-marker: var(--on-marker);
  --color-ok: var(--ok);
  --color-ok-tint: var(--ok-tint);
  --color-warn: var(--warn);
  --color-warn-tint: var(--warn-tint);
  --color-bad: var(--bad);
  --color-bad-tint: var(--bad-tint);
}

@theme static {
  --font-sans: var(--font-atkinson), ui-sans-serif, system-ui, sans-serif;
  --font-mono: var(--font-atkinson-mono), ui-monospace, "SF Mono", Menlo, monospace;

  --text-label: 0.8125rem;
  --text-data: 0.9375rem;
  --text-heading: 1.1875rem;
  --text-title: 1.5rem;

  --radius-tag: 999px;
  --radius-control: 7px;
  --radius-card: 10px;
  --radius-overlay: 12px;

  --ease-out: cubic-bezier(0.25, 1, 0.5, 1);
  --shadow-overlay: 0 20px 44px -12px rgb(15 23 42 / 0.35);
}
```

In `src/app/layout.tsx`, load `Atkinson_Hyperlegible_Next` (weights 400, 600, 700) as
`--font-atkinson` and `Atkinson_Hyperlegible_Mono` (400, 600) as `--font-atkinson-mono` from
`next/font/google`, in place of Geist. The mockups use `light-dark()` for the same values, to stay in
one file each; the app uses the blocks above, which older Safari also reads.

Also in `src/app/layout.tsx`: read the `theme` cookie on the server and put `data-theme` on `<html>`
when it is `light` or `dark`. Any other value counts as no cookie. The theme choice (a small client
component) sets or removes the attribute and the cookie in the same click. Do not add a script to the
`<head>` for this, and do not keep the choice in `localStorage`: the server could not read it, and
the first paint would flash. Reading a cookie makes every page render on demand, the sign-in page
included. That is the price of no flash, and it is accepted.
