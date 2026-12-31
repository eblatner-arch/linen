# Changelog

## 1.9.6
- Added a **`Push to tomorrow`** button to the **Pick one for me** spotlight sheet so you can defer either a task or a chore right from the random suggestion and automatically draw the next one.

## 1.9.5
- Collapsed the **`Pinned for tomorrow`** tray inside **Today's Anchor** by default so tomorrow's plans stay tucked away until you tap to peek.

## 1.9.4
- Added a collapsible **`Pinned for tomorrow`** sub-section right inside **Today's Anchor** on the **Today** tab showing any tasks or chores pre-pinned for tomorrow (or later, labeled `Pre-pinned anchors`), with tap-to-edit and one-tap star unpinning.
- Added an **`Anchor`** chip next to pre-pinned tasks inside the **Upcoming** tray on **Today**.

## 1.9.3
- **Pin today / Pin tomorrow Anchors:** Replaced the single `Pin as Anchor` toggle in **Edit / New chore** (`ChoreModal`) and **Add to Linen** (`TaskInspector` for both **Task** and **Home chore**) with **`Pin today`** and **`Pin tomorrow`** buttons (plus **`Pre-pin for <date>`** when a later date is chosen).
  - Tapping **`Pin tomorrow`** moves the item off today's plate, keeps it out of tonight's **Evening Wind-Down** notification, and stages it to land in tomorrow's **Today's Anchor** and **Morning Check-In**.
- Added **`Push to Tomorrow`** inside **Edit chore** (without pinning) for chores currently due today.
- Added a subtle **`Anchor · Tomorrow`** chip on pre-pinned future chore cards in the **Home** tab.

## 1.9.2
- Added **`Pin as Anchor` / `Pre-pin as Anchor`** directly inside **New / Edit chore** (`ChoreModal`) and **Add to Linen → Home chore**, plus a quick-pin star button on every chore card in the **Home** tab (`POST /api/chores` now persists `is_top3`).

## 1.9.1
- Added a compact **Room filter** bar on the **Today** page right under the energy strip — dynamically populated only with rooms that currently have chores due today (with item counts, tapping again resets to `All rooms`).

## 1.9.0
- **Independent per-person Morning & Evening reminders:** Split **Scheduled Gentle Reminders** in Settings into separate cards for each person (**{Primary}’s Reminders** and **{Partner}’s Reminders**), each with its own toggle, time, and **Send preview**. Each person only receives their own items + Shared items at their own schedule.
- Updated notification overflow text from `(+X more)` to warmer **`(and X more)`** so it's clear when more items are waiting inside Linen.

## 1.8.3
- Restricted **swipe-down-to-dismiss** strictly to the top grabber/header bar (never inside the scrollable form body) and raised the swipe threshold so light touches never close a sheet mid-entry.
- Added **unsaved-draft protection**: accidentally swiping down or tapping outside while creating an item with text now asks **`Discard unsaved changes?` (`Keep editing` / `Discard`)** instead of closing and losing your draft.

## 1.8.2
- Unified **Add to Linen → Home chore** with **New home chore** so both show the exact same fields & order (`Chore`, `Room / Zone`, `Who`, `Repeat`, `Next due date`, `Time estimate`, `Energy / Priority`, `Notes`).
- Fixed numeric recurrence inputs (`Every ___ days/weeks/months/years` and yearly day) to use numeric text input (`inputMode="numeric"`) so you can clear `1` freely and type `2` without highlighting — and disabled Save/Add while the number is empty or invalid.

## 1.8.1
- Fixed **Send preview** ignoring an unsaved person selection in the Morning/Evening reminder dropdowns by passing `target_override` and auto-saving reminder person/time changes immediately.
- Notification error messages now show the member's real name (e.g., `No PWA device or HA notify service set for Marie.`) instead of internal `"primary"` / `"partner"`.
- Updated Morning Check-In and Evening Wind-Down descriptions in Settings to match `v1.8.0`.

## 1.8.0
- **Morning / Evening / Anytime Essentials:** Split **Essential** items by time of day so night-time essentials stay out of your morning briefing and morning essentials stay out of your bedtime ping.
- **Smarter, person-aware notifications:**
  - **Morning digest** now filters strictly to today (`due_date <= today`) and the target person (`+ Shared`), leading with specific easy-to-forget **one-off tasks and ready home chores by name** instead of essentials (showing Morning/Anytime essentials only as a quiet tail count).
  - **Evening digest** acts as a bedtime safety net for unfinished **Evening Essentials**, **Evening Routine steps**, and open **Anytime Essentials** (excluding morning essentials).
- **Clearer Anchor pre-pinning:** Future-dated tasks now show **`Pre-pin as Anchor`** / **`Pre-pinned for <date>`** inside the task editor so it's unmistakable how to stage tomorrow's focus ahead of time.

## 1.7.5
- Made **Essential** mutually exclusive with **Low / Steady / Focus** energy levels in a single **Energy / Priority** row inside Task and Chore forms (removing the separate toggle button).
- Hidden redundant energy chips on **Essential** items across **Today**, **Tasks**, and **Pick One For Me** — Essential items now always stay visible under any energy filter (`All`, `Low`, `Steady`, `Focus`) and in **Pick One For Me**.

## 1.7.4
- Fixed `<input type="date">` overflowing the modal width on iPhone (`appearance: none`, `width: 100%`, `min-width: 0`, `overflow-x: hidden`), eliminating sideways sliding inside forms.
- Locked iOS background scroll completely while any modal sheet is open (`position: fixed` body lock + `overscroll-behavior: none` + `touch-action: none` backdrop).
- Added a native iOS **swipe-down-to-cancel** gesture (with a subtle drag grabber bar) on mobile sheets, supporting both header swipes and pulling down when scrolled to the top.

## 1.7.3
- **Native iOS form sheets:** Switched all mobile form modals (**Add to Linen**, **Edit task**, **Chore**, **New list**, **New routine**, and **Smart Sort Review**) to full-height iOS sheets with **`Cancel` · Title · Primary Action** in the top header bar — completely removing the bottom footer that was colliding with the iOS 26 Liquid Glass `AutoFill Contact` keyboard accessory bar.
- Added dynamic keyboard-height bottom scroll padding inside `.modal-body` so even the lowest fields scroll smoothly above the keyboard.

## 1.7.2
- **Polished mobile Add to Linen modal:** No longer auto-opens the iOS keyboard on touch devices when tapping `+`; moved **Notes** below the core fields (`Place` / `Who` / `Due date` / `Energy` / `Repeat`); fixed the double pink focus outline on inputs; kept the backdrop full-screen so the underlying page never peeks through above the keyboard.
- **Code-review hardening:**
  - Replaced `str.startswith()` static path checks with `Path.is_relative_to()` in `main.py`.
  - Logged unexpected errors in the notification scheduler loop and handoff alerts instead of swallowing silently.
  - Moved Focus Timer completion side effects (`playSoftChime`, `api.finishFocus`, toast) out of the React state updater with a single-fire guard, and cleaned up `refreshTimerRef` on unmount.
  - Removed dead `_getCache` Map in `api.js` and unused `playTickTap()` in `sound.js`.

## 1.7.1
- Fixed duplicate repeating tasks created when unchecking/re-checking or editing a completed repeating task: Linen now tracks `spawned_task_id`, cleans up the spawned future copy when a task is unchecked, and guards against duplicate future occurrences.
- Removed the Web Audio check-off tick sound (`playTickTap`) so checking off items never beeps through the iPhone media channel while on silent mode. (Focus Timer chimes remain optional inside the timer.)
- Fixed iOS auto-zooming and modal right-edge clipping when adding an item by enforcing `16px` input font sizes on mobile and syncing `visualViewport` `left`/`width` in `SheetModal`.

## 1.7.0
- Added a dedicated **Tasks** tab (**Today** · **Tasks** · **Home** · **Dump** · **Lists**) grouping all open tasks into **Today**, **Tomorrow**, **This Week**, **Later**, and **Someday**, plus a collapsible **Completed** tray.
- Moved the mobile quick-add **`+`** button to a floating bottom-right button above the 5-tab dock for effortless thumb reach.

## 1.6.5
- Fixed iOS PWA modals (like *New list* and *Add to Linen*) being hidden behind the on-screen keyboard by tracking `window.visualViewport` in `SheetModal`.
- Fixed the iPhone status bar / Dynamic Island clipping the top half of the Linen header by integrating `safe-area-inset-top` directly into `.masthead`.

## 1.6.4
- Wrapped filter pill rails (`flex-wrap: wrap`) and shortened Today's energy pills (`All`, `Low`, `Steady`, `Focus`, `Essentials`) so every option is visible at a glance without sideways scrolling.
- Clarified the 4-tab mental model (**Today** · **Home** · **Dump** · **Lists**) with plain-English headers so it's clear where house upkeep, messy brain dumps, and lists live.
- Upgraded the universal **`+ Add`** modal with a 3-way **Task | Home chore | List item** switcher so you can add anything from any tab.

## 1.6.3
- **Voice Dump** now stages your recording locally instead of immediately sending it to Gemini:
  - Mid-recording **Cancel** button discards the take immediately with zero API call.
  - Stopping shows a calm preview bar with **Play / Pause**, duration, **Re-record**, and **Discard** — nothing is sent to Gemini until you tap **Smart Sort**.
- **Settings → Rooms & Zones:** Add, rename (automatically updating existing chores in that room), or remove household rooms — synced automatically to Chore creation, Brain Dump Review, and Gemini Smart Sort.

## 1.6.2
- Made **Smart Sort** the primary button & Enter/⌘+Enter default in Brain Dump when Gemini is connected (with **Park raw** as a quiet secondary option) and added 1-tap **Smart Sort** directly onto items in *Waiting to sort* (auto-clearing the raw unsplit item after saving).
- Fixed Review modal labels so tomorrow/future dates show **`Task · Tomorrow`** or **`Task · Mon, Dec 28`** instead of `Task · Today`, and hid the duplicate transcript quote box for typed text.
- Made Review modal items editable before saving: tap owner to cycle (`primary` / `partner` / `shared`), switch item type (`Task` / `Chore` / `List`), edit due date inline, and dismiss individual suggested micro-steps.
- Fixed Brain Dump owner pill selection (`default_owner`) taking priority over the logged-in user during Smart Sort, and tightened the Gemini prompt so quick tasks don't get unnecessary subtasks.

## 1.6.1
- Switched the default Gemini model from deprecated `gemini-2.5-flash-lite` to **`gemini-3.1-flash-lite`** (with automatic migration for existing installs).
- Added **`gemini-helium`** to the model picker with automatic `thinkingConfig.thinkingLevel: "low"` (`"minimal"` on key tests) for fast, token-efficient JSON extraction; removed `gemini-2.5-flash-lite` and `gemini-3.8-flash`.
- Added a **Custom model ID** option in Settings so any future Google AI Studio model can be entered directly.

## 1.6.0
- Added **Google Gemini Smart Brain Dump (Voice + Text)**: speak or paste a messy paragraph and Gemini splits it into Tasks (with energy, duration, due dates & tiny micro-steps), Chores (with room & recurrence), and List items (routed to your real lists) in a calm review-before-saving sheet.
- Added **Settings → Smart Brain Dump (Google Gemini)** with server-side API key storage (never leaked in API responses or backups), model picker (`gemini-2.5-flash-lite` recommended, `gemini-3.1-flash-lite`, `gemini-3.5-flash-lite`, `gemini-3.8-flash`), and live **Test key** button.
- Upgraded **Suggest steps** micro-breakdown to use Gemini when configured, falling back seamlessly to built-in `$0` templates.
- Added native `MediaRecorder` audio capture (`audio/mp4` on iOS Safari, `audio/webm` on Desktop) with live elapsed timer.

## 1.5.1
- Updated app icon (`?v=3`) and matching in-app header brand mark to the soft **dusty rosewood** (`#D891A5` → `#C4768E`) with crisp **warm deep espresso** (`#231A1D`) botanical plant linework and **no inner border line**.

## 1.5.0
- **Redesigned app icon (`?v=2`):** Removed the rough inner edge border and switched to a crisp, sunlit warm linen ivory canvas with the botanical sage plant and a delicate fig-rose crown bud. Harmonized the in-app header brand mark to match.
- **All 6 ADHD & Executive Function upgrades:**
  1. **"One Thing" Curtain Mode:** Serene full-screen single-task spotlight hiding all other lists, showing only the next physical micro-step plus the embedded shrinking visual arc timer.
  2. **1-Tap "Break It Down" Micro-Step Templates:** Zero-cost instant task breakdown (`POST /api/tasks/{id}/auto-breakdown`) turning vague tasks (kitchen, laundry, cleaning, pets, phone/admin, errands, or any task) into tiny physical first steps.
  3. **Shame-Free "Fresh Slate" Re-Entry:** Detects unfinished tasks carried over from earlier days and offers a calm 1-tap **Sweep to Dump** (`POST /api/tasks/sweep-stale`).
  4. **Essentials / Low-Spoon Mode:** Mark any task or chore as **Essential** (`is_essential` with safe SQLite migration). One-tap **`Essentials`** pill shrinks Today down to only essentials and pinned anchors.
  5. **Hands-Free Voice Capture:** 1-tap Web Speech mic button inside Brain Dump and Task creation (auto-hidden when unsupported).
  6. **Time Reality Check + `2m · Just start` + 5m Transition Breather:** Displays calm total estimated time on Today, adds a 2-minute launch timer preset, and offers a gentle 5-minute transition pause when a timer finishes.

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
