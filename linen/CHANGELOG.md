# Changelog

## 1.4.0
- Added a robust **shared recurrence engine** for both **Chores** and **Tasks**:
  - **Resets when done** (every N days / weeks / months / years)
  - **Fixed calendar interval** (every N days / weeks / months / years)
  - **Specific weekdays** (weekly, biweekly, every N weeks, plus Weekdays / Weekends shortcuts)
  - **Monthly on a date** (day 1–31 or Last day of the month, every 1–12 months)
  - **Monthly on a weekday** (e.g., 1st Saturday, Last Sunday, quarterly)
  - **Yearly on a specific date** (with automatic leap-year / month-end clamping)
- Added repeating **Tasks** that automatically spawn the next occurrence (with fresh unchecked subtasks) when checked off, plus a quiet collapsible **Upcoming** tray on Today so future items stay out of your way until due.
- Added optional **Due Date** (tasks) and **Next Due Date** (chores) fields plus a reusable `RecurrencePicker` with 1-tap presets and live English summaries.

## 1.3.1
- **Unified Today view:** Ready chores now live directly inside **On Today's Plate** alongside tasks (with a quick `All | Tasks | Chores` filter, Focus Timer, and tactile check-off), replacing the duplicate "Around the House" box.
- Added **Top 3 Anchor pinning** for ready chores (`chores.is_top3` with automatic SQLite migration, auto-cleared on completion).
- Accurate greeting whispers & **Done today** tray now include both tasks and chores completed today.
- Centered single-column Today layout when no routines are configured.

## 1.3.0
- Added in-app **login email fields** directly beneath each household member's name in Settings (zero HAOS config edits required) to map Cloudflare Access Google SSO logins (`Cf-Access-Authenticated-User-Email`).
- Auto-detects who is holding the phone: personalizes the Today greeting, auto-selects the right person when enabling Direct PWA Notifications, offers 1-tap **"Use for `<name>`"** linking for unrecognized logins, and defaults manual nudges to the *other* person.
- Upgraded Handoff & Shared List alerts to be **anti-self-ping** and bidirectional (always notifying the other person when you add a grocery item or assign a task/chore).

## 1.2.1
- Added side-by-side **Test `<Primary>`** and **Test `<Partner>`** direct PWA push notification buttons (with subscribed device counts) in Settings.

## 1.2.0
- Added native **PWA Web Push notifications (VAPID)** for iOS 16.4+ Home Screen PWAs and desktop browsers so tapping any reminder, handoff, or nudge launches Linen directly to the matching tab.
- Auto-generates and stores a P-256 VAPID keypair in SQLite (private key never exposed to client or exports).
- Added **Direct PWA Notifications** enrollment panel and registered devices list in Settings (with per-device test & remove buttons).
- Unified notification dispatcher sends to subscribed PWA devices and/or optional Home Assistant `notify.*` services, automatically pruning expired `404`/`410` subscriptions.

## 1.1.0
- Added customizable **Morning Check-In** and **Evening Wind-Down** scheduled reminders (toggle, local time picker, target recipient `Me` / `Partner` / `Both`, and live **Preview & Send** button).
- Added **Household Handoff Alerts** for task/chore assignments and optional shared list additions.
- Added tap-to-open **deep links** (`data.url` / `data.clickAction` + `?tab=` routing) on Home Assistant notifications via configurable `notify_app_url` (add-on option `app_url` or Settings UI).
- Added customizable **Send gentle nudge** tray inside both Tasks and Chores modals with recipient picker and editable message.
- Added live `service_override` / `app_url_override` support on the Settings notification test button.

## 1.0.0
- Initial release of **Linen — Daily Rhythm & Home** as a Home Assistant OS add-on PWA.
- Editorial Stationery UI (`Fraunces` + `DM Sans`) with Daylight & Evening Candlelight themes and zero-shame copy.
- Today Anchor (Top 3), energy-level filtering, Pick One For Me helper, and visual SVG arc Focus Timer with gentle Web Audio chime.
- Flexible recurring chores (`after_completion` and `fixed_weekdays`) with freshness bars, undo toast, and Daily/Weekly routines.
- Brain Dump inbox with multi-line batch capture and 1-tap triage into Today, Top 3, subtasks, chores, lists, or Someday.
- Shared household lists (Groceries, Errands & Calls, Home & Target, and custom lists).
- Fast PWA architecture: `localStorage` SWR hydration, background warm-up, optimistic mutations, SSE live sync, and Home Assistant mobile nudge support.
