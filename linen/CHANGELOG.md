# Changelog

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
