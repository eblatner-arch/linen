"""Domain logic for Linen: timezone helpers, chore freshness math, pick-one, HA notify, SSE broker."""

from __future__ import annotations

import asyncio
import base64
import json
import random
import sqlite3
from datetime import date, datetime, timedelta
from typing import Any

import httpx
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import ec

from .config import get_supervisor_token, get_tz
from .recurrence import (
    compute_next_occurrence,
    estimate_cycle_days,
    format_recurrence_label,
    normalize_recurrence,
)

WEEKDAY_NAMES = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]
DEFAULT_ROOMS = ["Kitchen", "Living", "Bedroom", "Bath", "Laundry", "Entry", "General"]


def parse_rooms_list(raw: list[str] | str | None) -> list[str]:
    if isinstance(raw, str):
        try:
            parsed = json.loads(raw)
        except ValueError:
            parsed = []
    elif isinstance(raw, list):
        parsed = raw
    else:
        parsed = []
    seen: set[str] = set()
    cleaned: list[str] = []
    for item in parsed:
        name = str(item or "").strip()[:40]
        if not name:
            continue
        low = name.lower()
        if low not in seen:
            seen.add(low)
            cleaned.append(name)
    return cleaned or list(DEFAULT_ROOMS)


def get_configured_rooms(settings: dict[str, str]) -> list[str]:
    return parse_rooms_list(settings.get("rooms_json"))


def local_now(tz_name: str) -> datetime:
    return datetime.now(get_tz(tz_name))


def local_today(tz_name: str) -> date:
    return local_now(tz_name).date()


def day_key_for_routine(time_of_day: str, tz_name: str) -> str:
    today = local_today(tz_name)
    if time_of_day == "weekly":
        iso_year, iso_week, _ = today.isocalendar()
        return f"{iso_year}-W{iso_week:02d}"
    return today.isoformat()


def get_settings_dict(conn: sqlite3.Connection) -> dict[str, str]:
    rows = conn.execute("SELECT key, value FROM settings").fetchall()
    return {row["key"]: row["value"] for row in rows}


def _parse_iso_date(val: str | None, tz_name: str) -> date | None:
    if not val:
        return None
    try:
        if "T" in val:
            dt = datetime.fromisoformat(val)
            if dt.tzinfo is not None:
                return dt.astimezone(get_tz(tz_name)).date()
            return dt.date()
        return date.fromisoformat(val[:10])
    except ValueError:
        return None


def next_weekday_date(from_date: date, weekdays: list[int], inclusive: bool = False) -> date:
    """Return the next date whose weekday (0=Mon..6=Sun) is in weekdays."""
    clean = sorted({int(d) % 7 for d in weekdays})
    if not clean:
        return from_date + timedelta(days=7)
    start_offset = 0 if inclusive else 1
    for offset in range(start_offset, 8):
        cand = from_date + timedelta(days=offset)
        if cand.weekday() in clean:
            return cand
    return from_date + timedelta(days=7)


def compute_next_due_date(
    cadence_type: str,
    interval_days: int,
    weekdays: list[int],
    reference_date: date,
    inclusive_weekday: bool = False,
) -> date:
    if cadence_type == "fixed_weekdays":
        return next_weekday_date(reference_date, weekdays, inclusive=inclusive_weekday)
    return reference_date + timedelta(days=max(1, int(interval_days)))


def enrich_chore(row: sqlite3.Row | dict[str, Any], tz_name: str) -> dict[str, Any]:
    data = dict(row)
    today = local_today(tz_name)
    try:
        weekdays = [int(d) % 7 for d in json.loads(data.get("weekdays_json") or "[]")]
    except (ValueError, TypeError):
        weekdays = []
    weekdays = sorted(set(weekdays))
    data["weekdays"] = weekdays

    cadence_type = data.get("cadence_type") or "after_completion"
    interval_days = max(1, int(data.get("interval_days") or 7))

    raw_rec = None
    if data.get("recurrence_json"):
        try:
            raw_rec = json.loads(data["recurrence_json"])
        except (ValueError, TypeError):
            raw_rec = None
    rec = normalize_recurrence(
        raw_rec,
        fallback_cadence_type=cadence_type,
        fallback_interval_days=interval_days,
        fallback_weekdays=weekdays,
    )
    data["recurrence"] = rec

    last_date = _parse_iso_date(data.get("last_completed_at"), tz_name)
    stored_next = _parse_iso_date(data.get("next_due_date"), tz_name)

    if stored_next is not None:
        due = stored_next
    elif last_date is not None:
        due = compute_next_occurrence(rec, last_date, inclusive=False)
    else:
        # Never completed yet: treat as gently ready to start
        due = today

    days_since_done = (today - last_date).days if last_date is not None else None
    days_until_due = (due - today).days
    cycle_len = estimate_cycle_days(rec)

    if last_date is None and stored_next is None:
        freshness_pct = 0
    elif days_until_due <= 0:
        freshness_pct = 0
    else:
        freshness_pct = max(5, min(100, round((days_until_due / cycle_len) * 100)))

    if days_until_due <= 0:
        freshness_state = "ready"
        if last_date is None:
            status_label = "Ready whenever you are"
        elif days_until_due == 0:
            status_label = "Ready today"
        else:
            status_label = "Ready for a refresh"
    elif days_until_due == 1:
        freshness_state = "soon"
        status_label = "Due tomorrow"
    elif days_until_due == 2 and cycle_len >= 5:
        freshness_state = "soon"
        status_label = f"Fresh · {days_until_due}d left"
    else:
        freshness_state = "fresh"
        status_label = f"Fresh · {days_until_due}d left"

    data["next_due_date"] = due.isoformat()
    data["days_since_done"] = days_since_done
    data["days_until_due"] = days_until_due
    data["freshness_pct"] = freshness_pct
    data["freshness_state"] = freshness_state
    data["status_label"] = status_label
    data["cadence_label"] = format_recurrence_label(rec)
    data["is_top3"] = bool(data.get("is_top3"))
    data["is_essential"] = bool(data.get("is_essential"))
    et = str(data.get("essential_time") or "anytime").lower()
    data["essential_time"] = et if et in ("anytime", "morning", "evening") else "anytime"
    return data


def _typical_weekday_gap(weekdays: list[int]) -> int:
    if len(weekdays) <= 1:
        return 7
    sorted_days = sorted(set(weekdays))
    gaps = [sorted_days[i + 1] - sorted_days[i] for i in range(len(sorted_days) - 1)]
    gaps.append(7 - sorted_days[-1] + sorted_days[0])
    return max(1, round(sum(gaps) / len(gaps)))


def fetch_tasks(conn: sqlite3.Connection, status: str | None = None, owner: str | None = None) -> list[dict[str, Any]]:
    clauses: list[str] = []
    params: list[Any] = []
    if status:
        clauses.append("status = ?")
        params.append(status)
    if owner and owner != "all":
        clauses.append("owner = ?")
        params.append(owner)
    where = f"WHERE {' AND '.join(clauses)}" if clauses else ""
    rows = conn.execute(
        f"""SELECT * FROM tasks {where}
            ORDER BY is_top3 DESC, sort_order ASC, created_at ASC""",
        params,
    ).fetchall()
    task_ids = [r["id"] for r in rows]
    sub_map: dict[int, list[dict[str, Any]]] = {tid: [] for tid in task_ids}
    if task_ids:
        placeholders = ",".join("?" for _ in task_ids)
        subs = conn.execute(
            f"SELECT * FROM subtasks WHERE task_id IN ({placeholders}) ORDER BY sort_order ASC, id ASC",
            task_ids,
        ).fetchall()
        for s in subs:
            sub_map[s["task_id"]].append(dict(s))
    result = []
    for r in rows:
        item = dict(r)
        item["is_top3"] = bool(item["is_top3"])
        item["is_essential"] = bool(item.get("is_essential"))
        et = str(item.get("essential_time") or "anytime").lower()
        item["essential_time"] = et if et in ("anytime", "morning", "evening") else "anytime"
        item["is_sample"] = bool(item["is_sample"])
        raw_rec = None
        if item.get("recurrence_json"):
            try:
                raw_rec = json.loads(item["recurrence_json"])
            except (ValueError, TypeError):
                raw_rec = None
        rec = normalize_recurrence(raw_rec) if raw_rec else None
        item["recurrence"] = rec
        item["recurrence_label"] = format_recurrence_label(rec) if rec else ""
        subs_list = sub_map.get(item["id"], [])
        for s in subs_list:
            s["is_done"] = bool(s["is_done"])
        item["subtasks"] = subs_list
        result.append(item)
    return result


def fetch_chores(conn: sqlite3.Connection, tz_name: str, include_inactive: bool = False) -> list[dict[str, Any]]:
    sql = "SELECT * FROM chores"
    if not include_inactive:
        sql += " WHERE is_active = 1"
    rows = conn.execute(sql).fetchall()
    enriched = [enrich_chore(r, tz_name) for r in rows]
    state_rank = {"ready": 0, "soon": 1, "fresh": 2}
    enriched.sort(
        key=lambda c: (
            state_rank.get(c["freshness_state"], 2),
            c["days_until_due"],
            c["room"].lower(),
            c["title"].lower(),
        )
    )
    return enriched


def fetch_routines(conn: sqlite3.Connection, tz_name: str) -> list[dict[str, Any]]:
    routines = conn.execute(
        "SELECT * FROM routines ORDER BY sort_order ASC, id ASC"
    ).fetchall()
    r_ids = [r["id"] for r in routines]
    steps_map: dict[int, list[dict[str, Any]]] = {rid: [] for rid in r_ids}
    if r_ids:
        placeholders = ",".join("?" for _ in r_ids)
        steps = conn.execute(
            f"SELECT * FROM routine_steps WHERE routine_id IN ({placeholders}) ORDER BY sort_order ASC, id ASC",
            r_ids,
        ).fetchall()
        comp_rows = conn.execute(
            f"SELECT step_id, day_key, completed_at FROM routine_completions WHERE routine_id IN ({placeholders})",
            r_ids,
        ).fetchall()
        comp_lookup = {(c["step_id"], c["day_key"]): c["completed_at"] for c in comp_rows}
        routine_tod = {r["id"]: r["time_of_day"] for r in routines}
        for s in steps:
            dk = day_key_for_routine(routine_tod[s["routine_id"]], tz_name)
            sd = dict(s)
            sd["is_done"] = (s["id"], dk) in comp_lookup
            sd["completed_at"] = comp_lookup.get((s["id"], dk))
            steps_map[s["routine_id"]].append(sd)

    out = []
    for r in routines:
        rd = dict(r)
        rd["is_sample"] = bool(rd["is_sample"])
        rd["day_key"] = day_key_for_routine(rd["time_of_day"], tz_name)
        s_list = steps_map.get(r["id"], [])
        rd["steps"] = s_list
        rd["done_count"] = sum(1 for s in s_list if s["is_done"])
        rd["total_count"] = len(s_list)
        out.append(rd)
    return out


def fetch_lists(conn: sqlite3.Connection) -> list[dict[str, Any]]:
    lists = conn.execute("SELECT * FROM lists ORDER BY sort_order ASC, id ASC").fetchall()
    l_ids = [l["id"] for l in lists]
    items_map: dict[int, list[dict[str, Any]]] = {lid: [] for lid in l_ids}
    if l_ids:
        placeholders = ",".join("?" for _ in l_ids)
        items = conn.execute(
            f"""SELECT * FROM list_items WHERE list_id IN ({placeholders})
                ORDER BY is_checked ASC, sort_order ASC, id ASC""",
            l_ids,
        ).fetchall()
        for it in items:
            d = dict(it)
            d["is_checked"] = bool(d["is_checked"])
            items_map[it["list_id"]].append(d)

    out = []
    for l in lists:
        ld = dict(l)
        ld["is_sample"] = bool(ld["is_sample"])
        il = items_map.get(l["id"], [])
        ld["items"] = il
        ld["open_count"] = sum(1 for i in il if not i["is_checked"])
        ld["checked_count"] = sum(1 for i in il if i["is_checked"])
        out.append(ld)
    return out


def fetch_today_focus_minutes(conn: sqlite3.Connection, tz_name: str) -> int:
    today_prefix = local_today(tz_name).isoformat()
    row = conn.execute(
        """SELECT COALESCE(SUM(duration_minutes), 0) AS total
           FROM focus_sessions
           WHERE completed = 1 AND substr(started_at, 1, 10) = ?""",
        (today_prefix,),
    ).fetchone()
    return int(row["total"]) if row else 0


def resolve_actor(email_header: str | None, settings: dict[str, str]) -> dict[str, Any]:
    email = (email_header or "").strip().lower()
    primary_email = (settings.get("primary_member_email") or "").strip().lower()
    partner_email = (settings.get("partner_member_email") or "").strip().lower()
    if email and primary_email and email == primary_email:
        return {
            "email": email,
            "member": "primary",
            "name": settings.get("primary_member_name") or "Me",
        }
    if email and partner_email and email == partner_email:
        return {
            "email": email,
            "member": "partner",
            "name": settings.get("partner_member_name") or "Partner",
        }
    return {"email": email or None, "member": None, "name": None}


def build_bootstrap(
    conn: sqlite3.Connection,
    current_user: dict[str, Any] | None = None,
) -> dict[str, Any]:
    settings = get_settings_dict(conn)
    tz_name = settings.get("timezone") or "America/New_York"
    now = local_now(tz_name)
    tasks = fetch_tasks(conn)
    chores = fetch_chores(conn, tz_name)
    routines = fetch_routines(conn, tz_name)
    lists = fetch_lists(conn)
    rooms = get_configured_rooms(settings)

    today_str = now.date().isoformat()
    done_today = [
        t
        for t in tasks
        if t["status"] == "done" and (t.get("completed_at") or "")[:10] == today_str
    ]
    today_open = [
        t
        for t in tasks
        if t["status"] == "today" and (not t.get("due_date") or t["due_date"] <= today_str)
    ]
    ready_chores = [c for c in chores if c["freshness_state"] == "ready"]

    return {
        "settings": sanitize_settings_for_client(settings),
        "current_user": current_user or {"email": None, "member": None, "name": None},
        "push_subscriptions": fetch_push_subscriptions(conn),
        "today": today_str,
        "server_time": now.isoformat(timespec="seconds"),
        "hour": now.hour,
        "summary": {
            "today_open": len(today_open),
            "done_today": len(done_today),
            "inbox_count": sum(1 for t in tasks if t["status"] == "inbox"),
            "ready_chores": len(ready_chores),
            "focus_minutes_today": fetch_today_focus_minutes(conn, tz_name),
        },
        "tasks": tasks,
        "chores": chores,
        "routines": routines,
        "lists": lists,
        "rooms": rooms,
    }


def pick_one_suggestion(
    conn: sqlite3.Connection,
    tz_name: str,
    energy: str | None = None,
    owner: str | None = None,
    exclude_keys: set[str] | None = None,
) -> dict[str, Any] | None:
    exclude = exclude_keys or set()
    candidates: list[tuple[int, dict[str, Any]]] = []

    today_str = local_today(tz_name).isoformat()
    for t in fetch_tasks(conn, status="today"):
        if t.get("due_date") and t["due_date"] > today_str:
            continue
        if owner and owner != "all" and t["owner"] != owner:
            continue
        if energy and energy != "all" and not t["is_essential"] and t["energy"] != energy:
            continue
        key = f"task:{t['id']}"
        weight = 3 if t["is_top3"] else 2
        if energy == "low" and (t.get("est_minutes") or 15) <= 10:
            weight += 2
        candidates.append(
            (
                weight,
                {
                    "key": key,
                    "kind": "task",
                    "id": t["id"],
                    "title": t["title"],
                    "notes": t.get("notes") or "",
                    "energy": t["energy"],
                    "est_minutes": t.get("est_minutes") or 15,
                    "owner": t["owner"],
                    "is_top3": t["is_top3"],
                    "is_essential": bool(t["is_essential"]),
                    "subtasks": t.get("subtasks") or [],
                },
            )
        )

    for c in fetch_chores(conn, tz_name):
        if c["freshness_state"] != "ready":
            continue
        if owner and owner != "all" and c["owner"] != owner:
            continue
        if energy and energy != "all" and not c["is_essential"] and c["energy"] != energy:
            continue
        key = f"chore:{c['id']}"
        weight = 3 if c.get("is_top3") else 2
        if energy == "low" and (c.get("est_minutes") or 10) <= 10:
            weight += 1
        candidates.append(
            (
                weight,
                {
                    "key": key,
                    "kind": "chore",
                    "id": c["id"],
                    "title": c["title"],
                    "room": c["room"],
                    "notes": c.get("notes") or "",
                    "energy": c["energy"],
                    "est_minutes": c.get("est_minutes") or 10,
                    "owner": c["owner"],
                    "is_top3": bool(c.get("is_top3")),
                    "is_essential": bool(c["is_essential"]),
                    "status_label": c["status_label"],
                },
            )
        )

    if not candidates:
        return None

    filtered = [pair for pair in candidates if pair[1]["key"] not in exclude]
    pool = filtered if filtered else candidates
    pool.sort(key=lambda pair: pair[0], reverse=True)
    top_weight = pool[0][0]
    top_tier = [p[1] for p in pool if p[0] >= top_weight - 1]
    return random.choice(top_tier)


def build_notification_url(app_url: str, tab: str | None = None) -> str | None:
    clean = (app_url or "").strip().rstrip("/")
    if not clean:
        return None
    if not (clean.startswith("https://") or clean.startswith("http://") or clean.startswith("/")):
        return None
    if tab and (clean.startswith("https://") or clean.startswith("http://")):
        sep = "&" if "?" in clean else "?"
        return f"{clean}{sep}tab={tab}"
    return clean


def parse_hhmm(val: str | None, fallback: tuple[int, int]) -> tuple[int, int]:
    raw = (val or "").strip()
    if ":" not in raw:
        return fallback
    parts = raw.split(":", 1)
    try:
        h, m = int(parts[0]), int(parts[1])
        if 0 <= h <= 23 and 0 <= m <= 59:
            return h, m
    except ValueError:
        pass
    return fallback


def _owner_matches_target(owner: str, target: str) -> bool:
    if target == "both":
        return True
    if target == "partner":
        return owner in ("partner", "shared")
    return owner in ("primary", "shared")


def compose_morning_digest(
    conn: sqlite3.Connection,
    tz_name: str,
    target: str = "primary",
) -> tuple[str, str] | None:
    today_str = local_today(tz_name).isoformat()
    today_tasks = [
        t
        for t in fetch_tasks(conn, status="today")
        if (not t.get("due_date") or t["due_date"] <= today_str)
        and _owner_matches_target(t["owner"], target)
    ]
    ready_chores = [
        c
        for c in fetch_chores(conn, tz_name)
        if c["freshness_state"] == "ready"
        and _owner_matches_target(c["owner"], target)
    ]

    anchors = (
        [t["title"] for t in today_tasks if t["is_top3"]]
        + [c["title"] for c in ready_chores if c.get("is_top3")]
    )[:3]
    notable_tasks = [
        t["title"] for t in today_tasks if not t["is_top3"] and not t["is_essential"]
    ]
    notable_chores = [
        c["title"] for c in ready_chores if not c.get("is_top3") and not c["is_essential"]
    ]
    morning_essentials_count = sum(
        1
        for item in (*today_tasks, *ready_chores)
        if item["is_essential"] and item.get("essential_time", "anytime") in ("morning", "anytime")
    )

    if not anchors and not notable_tasks and not notable_chores and morning_essentials_count == 0:
        return None

    parts: list[str] = []
    if anchors:
        parts.append(f"Anchors: {', '.join(anchors)}")
    if notable_tasks:
        preview = ", ".join(notable_tasks[:2])
        extra = f" (and {len(notable_tasks) - 2} more)" if len(notable_tasks) > 2 else ""
        parts.append(f"Today: {preview}{extra}")
    if notable_chores:
        preview = ", ".join(notable_chores[:2])
        extra = f" (and {len(notable_chores) - 2} more)" if len(notable_chores) > 2 else ""
        parts.append(f"Home: {preview}{extra}")
    if morning_essentials_count > 0:
        parts.append(f"{morning_essentials_count} essential{'s' if morning_essentials_count != 1 else ''}")

    return "Linen · Good morning", " · ".join(parts) + "."


def compose_evening_digest(
    conn: sqlite3.Connection,
    tz_name: str,
    target: str = "primary",
) -> tuple[str, str] | None:
    today_str = local_today(tz_name).isoformat()
    today_tasks = [
        t
        for t in fetch_tasks(conn, status="today")
        if (not t.get("due_date") or t["due_date"] <= today_str)
        and _owner_matches_target(t["owner"], target)
    ]
    ready_chores = [
        c
        for c in fetch_chores(conn, tz_name)
        if c["freshness_state"] == "ready"
        and _owner_matches_target(c["owner"], target)
    ]

    remaining: list[str] = []
    seen: set[str] = set()

    def _add(title: str) -> None:
        clean = (title or "").strip()
        key = clean.lower()
        if clean and key not in seen:
            seen.add(key)
            remaining.append(clean)

    # 1. Evening essentials first
    for item in (*today_tasks, *ready_chores):
        if item["is_essential"] and item.get("essential_time") == "evening":
            _add(item["title"])

    # 2. Unfinished evening routine steps
    for r in fetch_routines(conn, tz_name):
        if r["time_of_day"] == "evening" and _owner_matches_target(r["owner"], target):
            for s in r["steps"]:
                if not s["is_done"]:
                    _add(s["title"])

    # 3. Unfinished anytime essentials still open tonight (excludes morning essentials)
    for item in (*today_tasks, *ready_chores):
        if item["is_essential"] and item.get("essential_time", "anytime") == "anytime":
            _add(item["title"])

    if not remaining:
        return None

    preview = ", ".join(remaining[:3])
    extra = f" (and {len(remaining) - 3} more)" if len(remaining) > 3 else ""
    return (
        "Linen · Evening wind-down",
        f"Still open tonight: {preview}{extra}.",
    )


async def send_ha_notification(
    service_name: str,
    title: str,
    message: str,
    url: str | None = None,
    tag: str | None = None,
) -> dict[str, Any]:
    clean = service_name.strip()
    if clean.startswith("notify."):
        clean = clean[len("notify.") :]
    if not clean:
        return {"sent": False, "detail": "No notify service configured."}

    token = get_supervisor_token()
    if not token:
        return {
            "sent": False,
            "detail": "Home Assistant Supervisor API is unavailable in local dev mode.",
        }

    ha_url = f"http://supervisor/core/api/services/notify/{clean}"
    headers = {"Authorization": f"Bearer {token}", "Content-Type": "application/json"}
    payload: dict[str, Any] = {"title": title, "message": message}
    data_block: dict[str, Any] = {"group": "linen"}
    if url:
        data_block["url"] = url
        data_block["clickAction"] = url
    if tag:
        data_block["tag"] = tag
    if len(data_block) > 1:
        payload["data"] = data_block

    try:
        async with httpx.AsyncClient(timeout=8.0) as client:
            resp = await client.post(ha_url, headers=headers, json=payload)
        if 200 <= resp.status_code < 300:
            return {"sent": True, "detail": f"Sent to {clean}"}
        return {"sent": False, "detail": f"HA returned HTTP {resp.status_code}"}
    except httpx.HTTPError as exc:
        return {"sent": False, "detail": f"Could not reach HA notify service: {exc}"}


def sanitize_settings_for_client(settings: dict[str, str]) -> dict[str, str]:
    raw_gemini = (settings.get("gemini_api_key") or "").strip()
    out = {
        k: v
        for k, v in settings.items()
        if not k.startswith("vapid_private") and k != "gemini_api_key"
    }
    out["gemini_configured"] = "1" if raw_gemini else "0"
    out["gemini_key_hint"] = f"••••{raw_gemini[-4:]}" if len(raw_gemini) >= 4 else ""
    return out


def ensure_vapid_keys(conn: sqlite3.Connection) -> tuple[str, str]:
    priv_row = conn.execute("SELECT value FROM settings WHERE key = 'vapid_private_key'").fetchone()
    pub_row = conn.execute("SELECT value FROM settings WHERE key = 'vapid_public_key'").fetchone()
    if priv_row and pub_row and priv_row["value"] and pub_row["value"]:
        return priv_row["value"], pub_row["value"]

    private_key = ec.generate_private_key(ec.SECP256R1())
    private_pem = private_key.private_bytes(
        encoding=serialization.Encoding.PEM,
        format=serialization.PrivateFormat.PKCS8,
        encryption_algorithm=serialization.NoEncryption(),
    ).decode("ascii")
    raw_public = private_key.public_key().public_bytes(
        encoding=serialization.Encoding.X962,
        format=serialization.PublicFormat.UncompressedPoint,
    )
    public_b64 = base64.urlsafe_b64encode(raw_public).rstrip(b"=").decode("ascii")

    conn.execute(
        "INSERT INTO settings(key, value) VALUES ('vapid_private_key', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
        (private_pem,),
    )
    conn.execute(
        "INSERT INTO settings(key, value) VALUES ('vapid_public_key', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
        (public_b64,),
    )
    return private_pem, public_b64


def get_vapid_subject(settings: dict[str, str]) -> str:
    app_url = (settings.get("notify_app_url") or "").strip().rstrip("/")
    if app_url.startswith("https://"):
        parts = app_url.split("/")
        if len(parts) >= 3 and parts[2]:
            return f"https://{parts[2]}"
    return "mailto:linen-notifications@example.com"


def fetch_push_subscriptions(conn: sqlite3.Connection) -> list[dict[str, Any]]:
    rows = conn.execute(
        """SELECT id, member, device_label, endpoint, created_at, last_used_at
           FROM push_subscriptions
           ORDER BY member ASC, id DESC"""
    ).fetchall()
    return [dict(r) for r in rows]


def _call_pywebpush(subscription_info: dict[str, Any], data: str, private_key_pem: str, subject: str) -> None:
    from py_vapid import Vapid
    from pywebpush import webpush

    vapid = Vapid.from_pem(private_key_pem.encode("ascii"))
    webpush(
        subscription_info=subscription_info,
        data=data,
        vapid_private_key=vapid,
        vapid_claims={"sub": subject},
        ttl=3600,
    )


async def send_web_push_subscription(
    sub_row: dict[str, Any],
    title: str,
    message: str,
    tab: str | None = "today",
    tag: str | None = None,
    vapid_private_key: str = "",
    vapid_subject: str = "mailto:linen-notifications@example.com",
    webpush_fn=None,
) -> dict[str, Any]:
    clean_tab = tab or "today"
    payload = json.dumps(
        {
            "title": title,
            "body": message,
            "tab": clean_tab,
            "tag": tag or "linen",
            "url": f"./?tab={clean_tab}",
        }
    )
    sub_info = {
        "endpoint": sub_row["endpoint"],
        "keys": {"p256dh": sub_row["p256dh"], "auth": sub_row["auth"]},
    }
    try:
        if webpush_fn is not None:
            res = webpush_fn(sub_info, payload, vapid_private_key, vapid_subject)
            if asyncio.iscoroutine(res):
                await res
        else:
            await asyncio.to_thread(_call_pywebpush, sub_info, payload, vapid_private_key, vapid_subject)
        return {"sent": True, "detail": f"Sent to {sub_row.get('device_label') or 'device'}"}
    except Exception as exc:
        status = getattr(getattr(exc, "response", None), "status_code", None)
        if status in (404, 410):
            return {"sent": False, "expired": True, "detail": "Subscription expired and was removed."}
        return {"sent": False, "detail": f"Web Push failed: {exc}"}


async def send_web_push_to_member(
    member: str,
    title: str,
    message: str,
    tab: str | None = "today",
    tag: str | None = None,
    webpush_fn=None,
) -> list[dict[str, Any]]:
    from .db import get_conn

    with get_conn() as conn:
        settings = get_settings_dict(conn)
        tz_name = settings.get("timezone") or "America/New_York"
        rows = conn.execute(
            "SELECT * FROM push_subscriptions WHERE member = ?",
            (member,),
        ).fetchall()
        if not rows:
            return []
        priv_pem, _pub_b64 = ensure_vapid_keys(conn)
        subject = get_vapid_subject(settings)
        subs = [dict(r) for r in rows]

    results: list[dict[str, Any]] = []
    expired_ids: list[int] = []
    used_ids: list[int] = []
    for sub in subs:
        res = await send_web_push_subscription(
            sub,
            title,
            message,
            tab=tab,
            tag=tag,
            vapid_private_key=priv_pem,
            vapid_subject=subject,
            webpush_fn=webpush_fn,
        )
        results.append(
            {
                "channel": "pwa",
                "target": member,
                "subscription_id": sub["id"],
                "device_label": sub.get("device_label") or "",
                **res,
            }
        )
        if res.get("expired"):
            expired_ids.append(sub["id"])
        elif res.get("sent"):
            used_ids.append(sub["id"])

    if expired_ids or used_ids:
        now_iso = local_now(tz_name).isoformat(timespec="seconds")
        with get_conn() as conn:
            for sid in expired_ids:
                conn.execute("DELETE FROM push_subscriptions WHERE id = ?", (sid,))
            for sid in used_ids:
                conn.execute("UPDATE push_subscriptions SET last_used_at = ? WHERE id = ?", (now_iso, sid))
    return results


async def dispatch_to_target(
    settings: dict[str, str],
    target: str,
    title: str,
    message: str,
    tab: str | None = "today",
    tag: str | None = None,
    dispatcher=None,
    webpush_fn=None,
) -> list[dict[str, Any]]:
    send_fn = dispatcher or send_ha_notification
    url = build_notification_url(settings.get("notify_app_url", ""), tab)
    targets = ["primary", "partner"] if target == "both" else [target]
    results: list[dict[str, Any]] = []
    for who in targets:
        push_results = await send_web_push_to_member(
            who,
            title,
            message,
            tab=tab,
            tag=tag,
            webpush_fn=webpush_fn,
        )
        results.extend(push_results)

        key = "partner_notify_service" if who == "partner" else "primary_notify_service"
        svc = (settings.get(key) or "").strip()
        if svc:
            res = await send_fn(svc, title, message, url=url, tag=tag)
            results.append({"channel": "ha", "target": who, **res})
        elif not push_results:
            who_name = (
                settings.get("partner_member_name", "Partner")
                if who == "partner"
                else settings.get("primary_member_name", "Me")
            )
            results.append(
                {
                    "channel": "none",
                    "target": who,
                    "sent": False,
                    "detail": f"No PWA device or HA notify service set for {who_name}.",
                }
            )
    return results


async def maybe_send_handoff(
    settings: dict[str, str],
    kind_label: str,
    item_title: str,
    new_owner: str,
    prev_owner: str | None = None,
    is_list: bool = False,
    tab: str = "today",
    actor_member: str | None = None,
    dispatcher=None,
    webpush_fn=None,
) -> list[dict[str, Any]]:
    if settings.get("notify_handoff_enabled", "0") != "1":
        return []

    primary_name = settings.get("primary_member_name") or "Me"
    partner_name = settings.get("partner_member_name") or "Partner"
    actor_name = primary_name if actor_member == "primary" else partner_name if actor_member == "partner" else None

    if is_list:
        if settings.get("notify_handoff_lists", "0") != "1":
            return []
        if actor_member == "partner":
            target = "primary"
            msg = f"{partner_name} added to {kind_label}: {item_title}"
        elif actor_member == "primary":
            target = "partner"
            msg = f"{primary_name} added to {kind_label}: {item_title}"
        else:
            target = "partner"
            msg = f"Added to {kind_label}: {item_title}"
        return await dispatch_to_target(
            settings,
            target,
            "Linen",
            msg,
            tab=tab,
            tag="linen-handoff-list",
            dispatcher=dispatcher,
            webpush_fn=webpush_fn,
        )

    # Anti-self-ping: never notify the person who just made the change
    if actor_member and new_owner == actor_member:
        return []

    if actor_member in ("primary", "partner"):
        if new_owner in ("primary", "partner") and new_owner != prev_owner:
            target_name = partner_name if new_owner == "partner" else primary_name
            return await dispatch_to_target(
                settings,
                new_owner,
                "Linen",
                f"{actor_name} assigned to {target_name}: {item_title}",
                tab=tab,
                tag="linen-handoff",
                dispatcher=dispatcher,
                webpush_fn=webpush_fn,
            )
        return []

    # Fallback when actor identity isn't linked yet
    if new_owner == "partner" and prev_owner != "partner":
        return await dispatch_to_target(
            settings,
            "partner",
            "Linen",
            f"Assigned to {partner_name}: {item_title}",
            tab=tab,
            tag="linen-handoff",
            dispatcher=dispatcher,
            webpush_fn=webpush_fn,
        )
    if new_owner == "primary" and prev_owner in ("partner", "shared"):
        return await dispatch_to_target(
            settings,
            "primary",
            "Linen",
            f"Handed back to {primary_name}: {item_title}",
            tab=tab,
            tag="linen-handoff",
            dispatcher=dispatcher,
            webpush_fn=webpush_fn,
        )
    return []


async def run_scheduled_notifications_tick(
    now_override: datetime | None = None,
    dispatcher=None,
) -> list[dict[str, Any]]:
    from .db import get_conn

    events: list[dict[str, Any]] = []
    with get_conn() as conn:
        settings = get_settings_dict(conn)
        tz_name = settings.get("timezone") or "America/New_York"
        now = now_override.astimezone(get_tz(tz_name)) if now_override else local_now(tz_name)
        today_iso = now.date().isoformat()
        now_mins = now.hour * 60 + now.minute

        checks = [
            (
                "morning",
                "primary",
                "notify_primary_morning_enabled",
                "notify_primary_morning_time",
                (8, 30),
                "notify_primary_last_morning_date",
                "today",
                "linen-morning-primary",
                compose_morning_digest,
            ),
            (
                "evening",
                "primary",
                "notify_primary_evening_enabled",
                "notify_primary_evening_time",
                (20, 30),
                "notify_primary_last_evening_date",
                "today",
                "linen-evening-primary",
                compose_evening_digest,
            ),
            (
                "morning",
                "partner",
                "notify_partner_morning_enabled",
                "notify_partner_morning_time",
                (8, 30),
                "notify_partner_last_morning_date",
                "today",
                "linen-morning-partner",
                compose_morning_digest,
            ),
            (
                "evening",
                "partner",
                "notify_partner_evening_enabled",
                "notify_partner_evening_time",
                (20, 30),
                "notify_partner_last_evening_date",
                "today",
                "linen-evening-partner",
                compose_evening_digest,
            ),
        ]

        pending_dispatches: list[tuple[str, str, str, str, str, str, str]] = []
        for kind, target, en_key, tm_key, fallback_hm, last_key, tab, tag, composer in checks:
            if settings.get(en_key, "0") != "1":
                continue
            if settings.get(last_key, "") == today_iso:
                continue
            sh, sm = parse_hhmm(settings.get(tm_key), fallback_hm)
            sched_mins = sh * 60 + sm
            if not (sched_mins <= now_mins < sched_mins + 15):
                continue
            conn.execute(
                "INSERT INTO settings(key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
                (last_key, today_iso),
            )
            digest = composer(conn, tz_name, target=target)
            if digest is None:
                events.append({"kind": kind, "target": target, "skipped": True, "reason": "nothing_pending"})
                continue
            title, message = digest
            pending_dispatches.append(
                (kind, target, title, message, tab, tag, last_key)
            )

    for kind, target, title, message, tab, tag, _last_key in pending_dispatches:
        results = await dispatch_to_target(
            settings,
            target,
            title,
            message,
            tab=tab,
            tag=tag,
            dispatcher=dispatcher,
        )
        events.append({"kind": kind, "target": target, "title": title, "message": message, "results": results})
    return events


def suggest_micro_steps(title: str) -> list[str]:
    """Zero-cost, instant domain-smart micro-step starter templates for task initiation."""
    low = (title or "").lower()

    if any(w in low for w in ("kitchen", "dish", "dishwasher", "counter", "sink", "stove", "fridge")):
        return [
            "Clear just trash and recyclables off the counter",
            "Stack dirty dishes neatly beside the sink",
            "Load the top rack or wash 3 easy pieces",
            "Quick wipe of the main counter space",
        ]
    if any(w in low for w in ("laundry", "wash", "fold", "clothes", "sheet", "towel", "blanket")):
        return [
            "Gather the basket and carry it to the machine",
            "Toss one quick load in and press start",
            "Move the finished load or fold just 5 items",
        ]
    if any(w in low for w in ("litter", "cat", "dog", "pet", "feed", "walk")):
        return [
            "Grab the bag/scoop or leash right now",
            "Do the single quick care step (2 minutes)",
            "Wash hands and put supplies back",
        ]
    if any(w in low for w in ("clean", "tidy", "vacuum", "declutter", "closet", "room", "desk", "bath", "toilet", "shower", "sweep", "mop")):
        return [
            "Put on one song or a 5-minute timer",
            "Grab a tray/bag for trash and out-of-place items",
            "Reset one tiny surface or corner first",
            "Stop after 5 minutes — or keep going if it feels easy",
        ]
    if any(w in low for w in ("call", "email", "text", "reply", "doctor", "dentist", "vet", "appointment", "book", "schedule", "bill", "tax", "pay", "form", "cancel", "insurance")):
        return [
            "Open the app, contact, or website only",
            "Write down the one question or info you need",
            "Send the short message or tap submit",
        ]
    if any(w in low for w in ("grocery", "shop", "errand", "return", "pack", "mail", "drop off", "target", "store", "amazon")):
        return [
            "Put the item, bag, or list right by the door",
            "Check hours or grab the return code/receipt",
            "Finish the quick drop-off or order",
        ]
    return [
        "Set out the single thing you need to begin",
        "Spend just 2 minutes on the easiest tiny piece",
        "Pause and decide whether to finish or stop here",
    ]


class EventBroker:
    """Simple in-process pub/sub queue for SSE live sync across devices."""

    def __init__(self) -> None:
        self._subscribers: set[asyncio.Queue[str]] = set()

    def subscribe(self) -> asyncio.Queue[str]:
        q: asyncio.Queue[str] = asyncio.Queue(maxsize=32)
        self._subscribers.add(q)
        return q

    def unsubscribe(self, q: asyncio.Queue[str]) -> None:
        self._subscribers.discard(q)

    async def publish(self, event_type: str = "refresh", payload: dict[str, Any] | None = None) -> None:
        data = json.dumps({"type": event_type, **(payload or {})})
        dead: list[asyncio.Queue[str]] = []
        for q in self._subscribers:
            try:
                q.put_nowait(data)
            except asyncio.QueueFull:
                dead.append(q)
        for q in dead:
            self._subscribers.discard(q)
