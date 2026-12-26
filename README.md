# Linen — Daily Rhythm & Home

A self-hosted, ADHD-friendly daily rhythm, tasks, flexible chores, routines, brain dump, and household lists PWA built as a Home Assistant OS add-on.

## Features
- **Low-overwhelm Today View:** Pin up to 3 Anchor tasks, filter by energy level (`Low Battery`, `Steady`, `In the Zone`), tap **Pick One For Me** when decision fatigue hits, and track an active Morning/Evening routine.
- **Visual Focus Timer:** Shrinking SVG arc dial with gentle Web Audio bell chimes, quick presets (`5m Just Start`, `15m`, `25m`, `45m`), and a live pinned pill when minimized.
- **Flexible Chores (No Guilt Piles):** Mix `after_completion` chores (resets from the day you actually did it) with `fixed_weekdays` chores, visualized with calm freshness bars (`Fresh`, `Due tomorrow`, `Ready for a refresh`).
- **Frictionless Brain Dump:** Capture single thoughts or paste multi-line lists to split into individual inbox items, then triage in 1 tap (`Today`, `Top 3`, `Break Down`, `→ Chore`, `→ List`, `Someday`).
- **Shared Household Lists:** Groceries, Errands & Calls, Home & Target, and custom lists with collapsible checked sections.
- **Optional Home Assistant Nudges:** Send gentle mobile notifications to household members via the Supervisor API.
- **Instant PWA Performance:** `localStorage` SWR hydration for 0ms launches, background cache warm-up, optimistic UI updates, SSE live sync across phones, iOS safe-area handling, and service worker asset/font caching.

## Installation on Home Assistant OS
1. Go to **Settings → Add-ons → Add-on Store → ⋮ → Repositories**.
2. Add this repository URL (no trailing slash):
   ```text
   https://github.com/eblatner-arch/linen
   ```
3. Refresh, install **Linen — Daily Rhythm & Home**, configure your timezone, member names, and optional mobile notify services, then click **Start**.
4. Open via Home Assistant Ingress or your Cloudflare Tunnel hostname (see [`linen/DOCS.md`](linen/DOCS.md)).

## Local Development
```bash
# Backend
python3 -m venv .venv && source .venv/bin/activate
pip install -r linen/backend/requirements.txt
DATABASE_PATH=/tmp/linen-dev.db uvicorn linen.backend.main:app --reload --port 8000

# Frontend (separate terminal)
cd linen/frontend
npm install
npm run dev
```

Run tests:
```bash
pytest -v
```
