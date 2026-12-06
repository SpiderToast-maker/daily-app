# Daily — personal iPhone web app (Gym · Schedule · Learn)

Date: 2026-12-06 · Status: draft for approval

## Intent and the why

One app on the user's iPhone Home Screen for three parts of their week:

1. **Gym.** Other gym apps failed because the user forgets to stop the timer. This app's main job is to
   make the "stop the timer" moment unmissable, and to keep a clean history of gym days.
2. **Schedule.** The uni timetable from TimeEdit plus the user's own events, in one place.
3. **Learn.** Weekly task lists for self-study courses: CS231n and Communication Interfaces, preloaded.
   More school courses get added later.

There is only one user. The data is private, so it stays on the phone.

## Goals

- Gym timer that **survives the app being closed**. Elapsed time is computed from a stored start
  timestamp, never from a running counter.
- At start: pick the split day, then answer "how long will you be there?". Near the end, a reminder
  that fires **even when the app is closed**. If the user isn't done, ask "how much longer?" and
  re-arm the reminder. Repeat as needed.
- **Keep the gym part minimal (user's explicit wish):** no colours and no logging of sets or exercises. Each
  session has a split day and an optional **short description** (one line of free text, e.g. "heavy bench,
  short on time"), so looking back shows broadly what was done.
- A plain gym history calendar (month grid). A gym day shows a simple mark and the split name. Tap a day to
  see, edit or delete its sessions.
- Split days are editable: add, rename, reorder, delete (no colours). Defaults are Push, Pull, Legs, Abs &
  Lower Back.
- Import a TimeEdit `.ics` file. Add, edit and delete personal events.
- Learn section with courses → weeks → tasks (checkboxes). CS231n and Communication Interfaces
  come preloaded. The user can add their own courses, weeks and tasks.
- Works offline and installs to the Home Screen.

## Non-goals

- Exercise, set and rep logging (only the split day is recorded).
- Accounts, a server, or sync between devices.
- Live TimeEdit subscription (a CORS fetch from the browser won't work). Re-importing the file is
  the update path.
- An Android or desktop-specific design. It may work there, but it isn't a target.

## Anti-goals (failure even if it "works")

- A reminder that only fires while the app is open. That's the exact failure the user had before.
- Losing data silently. iOS can clear web storage, so a backup export is required.
- Fiddly entry. Starting a gym session must take ≤ 3 taps after opening the app.

## Constraints

- iPhone Safari, installed to the Home Screen (standalone PWA). iOS freezes a PWA in the
  background: no timers, and no local notifications without a push server.
- Free hosting. The user has git; the `gh` CLI is not installed. A GitHub account is to be
  confirmed at deploy time.
- No build step. The user should be able to read and tweak the files.

## Approaches

| Approach | Trade-off | Verdict |
|---|---|---|
| **Static PWA (vanilla HTML/CSS/JS, localStorage), GitHub Pages** | Free, offline, no server. Reminders must go through iOS itself | **Chosen.** The user said "everything else is fine" to this proposal |
| PWA + push server (Web Push) | Real notifications, but needs a server, keys and hosting costs. Fragile on iOS | Rejected: too much infrastructure for one user |
| Native iOS app (Swift) | Best notifications, but needs a Mac + Xcode and the app expires every 7 days without a paid account | Rejected |
| claude.ai artifact | Instant link, but runs in an iframe: Home Screen install and storage are unreliable | Rejected |

## Design

### Files (repo `daily-app`, served as-is)
`index.html`, `styles.css`, `app.js` (or a few ES modules under `js/`), `manifest.webmanifest`,
`sw.js` (cache-first app shell), `icons/` (180 px apple-touch-icon + 192/512 px),
`data/cs231n.json`, `data/comm-interfaces.json` (seed data, loaded only on first run).

### Storage
One localStorage key `daily.v1` holding JSON:
`{ splits[], sessions[], activeSession|null, events[], courses[], settings }`.
Settings has a section to **export the backup** (download/share a JSON file) and **import a
backup**. A banner nudges the user if the last backup is more than 14 days old.

### Navigation
A bottom tab bar: **Gym · Schedule · Learn** (+ a gear icon for settings). Mobile-first, safe-area
insets, dark mode follows the system.

### Gym
- **Idle screen:** a big "Start session" button, this month's count and average duration, and the
  history calendar below.
- **Start flow:** pick the split day (chips) → pick the expected duration (chips: 45 / 60 / 75 / 90 /
  custom) → the session starts and the reminder is armed (below). The short description is optional and
  can be typed while running or when stopping (one text field, no other inputs).
- **Running screen:** a large elapsed time (from `startedAt`), the split name, the "expected end"
  time, plus **Stop**, **I need more time**, and **Re-arm reminder** buttons.
- **Reminder (the key part).** iOS can't wake a PWA. The app hands the reminder to iOS:
  1. **Primary: iOS Shortcuts → Clock timer.** The app opens
     `shortcuts://run-shortcut?name=Gym%20Timer&input=text&text=<minutes>`. The user builds one
     Shortcut once ("Gym Timer": *Start Timer* for *Shortcut Input* minutes) by following
     in-app setup steps. The native Clock timer rings even when the phone is locked.
  2. **Fallback: calendar alarm.** "Add to Calendar" makes an `.ics` event (expected end time,
     `VALARM TRIGGER:PT0M`, title "Stop gym timer") that iOS offers to add.
  Settings chooses which one runs automatically on start. The default is Shortcut once setup is
  marked done, otherwise the Calendar alarm.
- **Overdue check:** on app open, on `visibilitychange`, and every second while visible, if
  `now > expectedEnd`, show a sheet: "Still at the gym?"
  - **Done, stop now** → end = now.
  - **I left at <expectedEnd>** → end = expectedEnd. This fixes a forgotten stop.
  - **Stopped at…** → a time picker.
  - **Not done: +15 / +30 / custom** → extend `expectedEnd` and re-arm the reminder. Repeats each
    time it runs out.
- **History calendar:** a month grid with prev/next. A gym day gets one neutral mark (no colours) and
  the split name abbreviated. Tap a day for a list of its sessions (split, start–end, duration, short
  description), each one editable (split, times, description) or deletable. You can add a session by
  hand for days you forgot entirely.
- **Splits editor** (from Gym or Settings): rename, reorder, add, delete. A session stores
  `splitId` plus a `splitName` snapshot, so deleting a split keeps the history readable.

### Schedule
- **Import TimeEdit:** a file picker for `.ics`. The parser handles line unfolding, `DTSTART`/`DTEND`
  in UTC (`Z`), with `TZID`, or as dates only, `SUMMARY`, `LOCATION`, `DESCRIPTION`, text
  unescaping, and simple `RRULE` (FREQ=WEEKLY with COUNT/UNTIL) just in case. Imported events get
  `source:"timeedit"`. A re-import **replaces** all TimeEdit events and leaves personal ones alone.
  The app shows "N events imported, range X–Y".
- **Personal events:** title, date, start/end time, location, optional notes, optional "repeat
  weekly until". `source:"me"`, with a different colour.
- **Views:** an agenda list (default: today and onward, grouped by day, "Today" pinned at the top)
  and a 7-day week view with time blocks. Tap an event for details, edit, delete (personal only;
  TimeEdit ones can be hidden).
- An in-app help line explains how to export a `.ics` from TimeEdit.

### Learn
- **Course list:** name, progress bar (done/total), and the "current week" based on today.
- **Course page:** weeks in order, each showing its label (e.g. "W3"), date range, title, a warning
  note if any, and its tasks. Tasks have a checkbox, text, an optional hint (smaller text) and an
  optional reference: a URL (clickable) or a file path (shown as plain text, because the file lives
  on the Mac). The current week is expanded and auto-scrolled to; the other weeks are collapsed.
- **Dates come from the course start date + the week offset**, so a **"Push plan back one week"**
  button (from CS231n rule 4) shifts everything. The start date can be edited.
- You can add, edit, delete and reorder courses, weeks and tasks. A free-text notes field per course
  holds things like the "Rules" list.
- **Seed: CS231n** comes from `Learn & Projects/CS231n - Deep Learning for Computer Vision/PLAN.md`,
  verbatim: phases (as section headers), weeks P1–P3, W1–W12, W13–14 (a 2-week entry), tasks with
  hints and paths/URLs, and the warning notes (Math 1 midterm Dec 9, final Jan 29). The start date
  is Mon 2026-11-30. The Rules list goes in the course notes.
- **Seed: Communication Interfaces** comes from `Learn & Projects/Communication Interfaces/OVERVIEW
  GUID.pdf` ("Suggested calendar") plus the module folders. 8 weeks: W1 Module 00 + KiCad basics +
  Lab 00; W2 Module 01 + Lab 01; W3 Module 02 + Lab 02; W4 Module 03 + Lab 03; W5 Module 04 + Lab 04
  + start Module 06; W6 Module 05 + Lab 05 + finish Module 06; W7–8 Capstone (schematic, layout,
  order, solder, bring-up). Each module week becomes tasks from the "How to study" method:
  - Read the lessons (`NN_Name.pdf`).
  - Answer the Checks against `Answers.pdf`.
  - Prepare the Lab at home → do the Lab at school → analyse it at home.
  - Write the commsniff TODO for that module (`measure`, `gen/decode_uart`, …).
  - Read the Project Guide.
  
  The lesson-level tasks can be refined from each module PDF's day-by-day schedule. The start date
  defaults to **Mon 2026-12-07** and can be edited. The safety rules go in the course notes.

### Settings
Backup export/import, reminder method + Shortcut setup steps, splits editor, reset seed courses, and
an app version.

## Calls made after the builder check (marked as Claude's calls; the user can override)

- **The reminder is verified on the device first.** The first build milestone is a tiny spike page.
  It runs the Shortcut from the installed Home Screen app and downloads an `.ics`. The user tests
  it on their iPhone. Acceptance: a reminder rings while the app is closed and the phone is locked.
  The rest of the app is built only after that passes, using whichever method passed. The
  Shortcuts app briefly flashes on screen at start/extend. That's accepted.
- **Re-arming:** iOS has a single Clock timer, so *Start Timer* replaces the running one and leaves
  no stale alarm. For the calendar fallback, each extension creates a new `.ics` with the same UID
  and `SEQUENCE+1`. If iOS duplicates it, the stale event is harmless (its alarm is earlier than the
  new one). A hint tells the user they can delete it.
- **Seed data is handwritten JSON**, built once from PLAN.md and OVERVIEW GUID.pdf (+ each module
  PDF's day-by-day schedule, for lesson-level tasks). It isn't parsed at runtime. Each week is
  stored as `{label, offsetWeeks, spanWeeks, title, phase?, warning?, tasks[{text, hint?, ref?}]}`.
  CS231n: P1=0, P2=1, P3=2, W1=3 … W12=14, W13–14=15 (span 2). CI: W1=0 … W6=5, W7–8=6 (span 2).
  Phases are only a header field.
- **"Push back a week"** moves the course start date by +7 days, which shifts all weeks (completed
  ones included; their checkmarks stay). Dates are never set per week.
- **Time zones:** events are stored as UTC instants and shown in device-local time. `Z` times are
  parsed as UTC. `TZID=Europe/Amsterdam` (or any TZID) and floating times are taken as device-local
  wall-clock times (the user lives in that zone). Date-only events are all-day.
- **One active session at a time.** Editing or deleting a split while a session runs keeps the
  session's `splitName` snapshot. A backup import **replaces** all data after a confirm dialog,
  including `activeSession`.
- **Storage:** localStorage is enough (a TimeEdit semester is a few hundred events, ≈100–300 KB,
  well under 5 MB). The storage layer is one small module so it could be swapped for IndexedDB
  later.

## Left to the builder
Exact visual styling, the file/module split, the icon art, the week-view layout details, chip
values, and the wording of help text.

## Open (resolve at deploy time)
Whether the user has a GitHub account. If not, deploy with Netlify Drop or Cloudflare Pages
(drag-and-drop, also free).

## Changes after first build (user feedback, 2026-12-06)

- Design: minimal black & white, lifted from pure black (#161616 background, #222 surfaces), everything rounded.
- Gym: a big round Start in the middle of the screen. Start asks only for the expected duration. The split day + short description are asked **when stopping** ("What did you train?").
- The gym calendar is a separate view behind a Calendar button. A gym day is just a white square (no text, no dots).
- TimeEdit classes can be edited or deleted like your own events. A changed or deleted class is marked `edited` and keeps its original start (`origStart`), so re-importing TimeEdit keeps your version instead of bringing the original back.
- Gym calendar has Month / 3 months / 6 months / Year views. The longer views show small month grids (white square = gym day); tap a month to open it.
- The tab bar has a shadow and the page fades out above it, so scrolled cards don't merge with it.
- The 3 / 6 / 12 month views are one continuous grid (a row per week, Mon–Sun) with days running on across month ends, and the month name beside the week it starts. Squares get smaller in the longer views.
