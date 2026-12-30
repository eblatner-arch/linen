"""SQLite WAL schema, connection helper, and tasteful first-run starter seed."""

from __future__ import annotations

import json
import sqlite3
from datetime import datetime, timedelta
from pathlib import Path
from typing import Iterator
from contextlib import contextmanager

from .config import get_database_path, get_runtime_options, get_tz


SCHEMA_SQL = """
CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS tasks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    notes TEXT DEFAULT '',
    status TEXT NOT NULL DEFAULT 'today' CHECK(status IN ('today','inbox','someday','done')),
    is_top3 INTEGER NOT NULL DEFAULT 0,
    is_essential INTEGER NOT NULL DEFAULT 0,
    essential_time TEXT NOT NULL DEFAULT 'anytime' CHECK(essential_time IN ('anytime','morning','evening')),
    energy TEXT NOT NULL DEFAULT 'medium' CHECK(energy IN ('low','medium','high')),
    est_minutes INTEGER DEFAULT 15,
    owner TEXT NOT NULL DEFAULT 'primary' CHECK(owner IN ('primary','partner','shared')),
    due_date TEXT,
    recurrence_json TEXT,
    spawned_task_id INTEGER,
    sort_order INTEGER NOT NULL DEFAULT 0,
    completed_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    is_sample INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS subtasks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    task_id INTEGER NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    is_done INTEGER NOT NULL DEFAULT 0,
    sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS chores (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    room TEXT NOT NULL DEFAULT 'General',
    notes TEXT DEFAULT '',
    cadence_type TEXT NOT NULL DEFAULT 'after_completion' CHECK(cadence_type IN ('after_completion','fixed_weekdays')),
    interval_days INTEGER NOT NULL DEFAULT 7,
    weekdays_json TEXT NOT NULL DEFAULT '[]',
    energy TEXT NOT NULL DEFAULT 'low' CHECK(energy IN ('low','medium','high')),
    est_minutes INTEGER DEFAULT 10,
    owner TEXT NOT NULL DEFAULT 'shared' CHECK(owner IN ('primary','partner','shared')),
    last_completed_at TEXT,
    last_completed_by TEXT,
    next_due_date TEXT,
    recurrence_json TEXT,
    is_top3 INTEGER NOT NULL DEFAULT 0,
    is_essential INTEGER NOT NULL DEFAULT 0,
    essential_time TEXT NOT NULL DEFAULT 'anytime' CHECK(essential_time IN ('anytime','morning','evening')),
    is_active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL,
    is_sample INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS chore_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    chore_id INTEGER NOT NULL REFERENCES chores(id) ON DELETE CASCADE,
    completed_at TEXT NOT NULL,
    completed_by TEXT NOT NULL DEFAULT 'primary'
);

CREATE TABLE IF NOT EXISTS routines (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    time_of_day TEXT NOT NULL DEFAULT 'morning' CHECK(time_of_day IN ('morning','afternoon','evening','weekly','anytime')),
    owner TEXT NOT NULL DEFAULT 'primary' CHECK(owner IN ('primary','partner','shared')),
    sort_order INTEGER NOT NULL DEFAULT 0,
    is_sample INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS routine_steps (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    routine_id INTEGER NOT NULL REFERENCES routines(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    est_minutes INTEGER DEFAULT 3,
    sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS routine_completions (
    step_id INTEGER NOT NULL REFERENCES routine_steps(id) ON DELETE CASCADE,
    routine_id INTEGER NOT NULL REFERENCES routines(id) ON DELETE CASCADE,
    day_key TEXT NOT NULL,
    completed_at TEXT NOT NULL,
    PRIMARY KEY(step_id, day_key)
);

CREATE TABLE IF NOT EXISTS lists (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    accent TEXT NOT NULL DEFAULT 'fig',
    icon TEXT NOT NULL DEFAULT 'shopping-bag',
    sort_order INTEGER NOT NULL DEFAULT 0,
    is_sample INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS list_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    list_id INTEGER NOT NULL REFERENCES lists(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    note TEXT DEFAULT '',
    owner TEXT NOT NULL DEFAULT 'shared' CHECK(owner IN ('primary','partner','shared')),
    is_checked INTEGER NOT NULL DEFAULT 0,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    checked_at TEXT
);

CREATE TABLE IF NOT EXISTS focus_sessions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    task_id INTEGER,
    chore_id INTEGER,
    label TEXT NOT NULL,
    duration_minutes INTEGER NOT NULL,
    completed INTEGER NOT NULL DEFAULT 0,
    started_at TEXT NOT NULL,
    ended_at TEXT
);

CREATE TABLE IF NOT EXISTS push_subscriptions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    member TEXT NOT NULL DEFAULT 'primary' CHECK(member IN ('primary','partner')),
    device_label TEXT NOT NULL DEFAULT '',
    endpoint TEXT NOT NULL UNIQUE,
    p256dh TEXT NOT NULL,
    auth TEXT NOT NULL,
    created_at TEXT NOT NULL,
    last_used_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_tasks_status ON tasks(status, sort_order);
CREATE INDEX IF NOT EXISTS idx_subtasks_task ON subtasks(task_id, sort_order);
CREATE INDEX IF NOT EXISTS idx_chores_active ON chores(is_active, room);
CREATE INDEX IF NOT EXISTS idx_chore_logs_chore ON chore_logs(chore_id, completed_at DESC);
CREATE INDEX IF NOT EXISTS idx_routine_steps_routine ON routine_steps(routine_id, sort_order);
CREATE INDEX IF NOT EXISTS idx_list_items_list ON list_items(list_id, is_checked, sort_order);
CREATE INDEX IF NOT EXISTS idx_focus_sessions_started ON focus_sessions(started_at DESC);
CREATE INDEX IF NOT EXISTS idx_push_subs_member ON push_subscriptions(member);
"""


def connect(db_path: Path | None = None) -> sqlite3.Connection:
    path = db_path or get_database_path()
    conn = sqlite3.connect(str(path), check_same_thread=False, timeout=15.0)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL")
    conn.execute("PRAGMA foreign_keys=ON")
    conn.execute("PRAGMA busy_timeout=5000")
    return conn


@contextmanager
def get_conn() -> Iterator[sqlite3.Connection]:
    conn = connect()
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def init_db() -> None:
    """Create schema, sync defaults from runtime options if absent, and seed starter items once."""
    with get_conn() as conn:
        conn.executescript(SCHEMA_SQL)

        # Forward-compatible migrations for existing SQLite databases
        task_cols = {
            row["name"] for row in conn.execute("PRAGMA table_info(tasks)").fetchall()
        }
        if "recurrence_json" not in task_cols:
            conn.execute("ALTER TABLE tasks ADD COLUMN recurrence_json TEXT")
        if "is_essential" not in task_cols:
            conn.execute("ALTER TABLE tasks ADD COLUMN is_essential INTEGER NOT NULL DEFAULT 0")
        if "essential_time" not in task_cols:
            conn.execute("ALTER TABLE tasks ADD COLUMN essential_time TEXT NOT NULL DEFAULT 'anytime'")
        if "spawned_task_id" not in task_cols:
            conn.execute("ALTER TABLE tasks ADD COLUMN spawned_task_id INTEGER")

        chore_cols = {
            row["name"] for row in conn.execute("PRAGMA table_info(chores)").fetchall()
        }
        if "is_top3" not in chore_cols:
            conn.execute("ALTER TABLE chores ADD COLUMN is_top3 INTEGER NOT NULL DEFAULT 0")
        if "recurrence_json" not in chore_cols:
            conn.execute("ALTER TABLE chores ADD COLUMN recurrence_json TEXT")
        if "is_essential" not in chore_cols:
            conn.execute("ALTER TABLE chores ADD COLUMN is_essential INTEGER NOT NULL DEFAULT 0")
        if "essential_time" not in chore_cols:
            conn.execute("ALTER TABLE chores ADD COLUMN essential_time TEXT NOT NULL DEFAULT 'anytime'")

        runtime = get_runtime_options()
        defaults = {
            "primary_member_name": runtime["primary_member_name"],
            "partner_member_name": runtime["partner_member_name"],
            "primary_member_email": "",
            "partner_member_email": "",
            "timezone": runtime["timezone"],
            "primary_notify_service": runtime["primary_notify_service"],
            "partner_notify_service": runtime["partner_notify_service"],
            "notify_app_url": runtime["app_url"],
            "notify_morning_enabled": "0",
            "notify_morning_time": "08:30",
            "notify_morning_target": "primary",
            "notify_evening_enabled": "0",
            "notify_evening_time": "20:30",
            "notify_evening_target": "primary",
            "notify_primary_morning_enabled": "0",
            "notify_primary_morning_time": "08:30",
            "notify_primary_last_morning_date": "",
            "notify_primary_evening_enabled": "0",
            "notify_primary_evening_time": "20:30",
            "notify_primary_last_evening_date": "",
            "notify_partner_morning_enabled": "0",
            "notify_partner_morning_time": "08:30",
            "notify_partner_last_morning_date": "",
            "notify_partner_evening_enabled": "0",
            "notify_partner_evening_time": "20:30",
            "notify_partner_last_evening_date": "",
            "notify_handoff_enabled": "0",
            "notify_handoff_lists": "0",
            "notify_last_morning_date": "",
            "notify_last_evening_date": "",
            "gemini_api_key": "",
            "gemini_model": "gemini-3.1-flash-lite",
            "rooms_json": json.dumps(["Kitchen", "Living", "Bedroom", "Bath", "Laundry", "Entry", "General"]),
            "theme": "light",
        }
        for k, v in defaults.items():
            conn.execute(
                "INSERT OR IGNORE INTO settings(key, value) VALUES (?, ?)",
                (k, v),
            )

        # Migrate legacy shared reminder settings into per-person keys once
        migrated_pp = conn.execute(
            "SELECT value FROM settings WHERE key = 'notify_per_person_migrated'"
        ).fetchone()
        if not migrated_pp:
            existing_s = {
                r["key"]: r["value"]
                for r in conn.execute("SELECT key, value FROM settings").fetchall()
            }
            for kind, fallback_tm in (("morning", "08:30"), ("evening", "20:30")):
                en = existing_s.get(f"notify_{kind}_enabled", "0")
                tm = existing_s.get(f"notify_{kind}_time", fallback_tm)
                tgt = existing_s.get(f"notify_{kind}_target", "primary")
                for who in ("primary", "partner"):
                    if tgt in (who, "both"):
                        conn.execute(
                            "INSERT INTO settings(key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
                            (f"notify_{who}_{kind}_enabled", en),
                        )
                        conn.execute(
                            "INSERT INTO settings(key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
                            (f"notify_{who}_{kind}_time", tm),
                        )
            conn.execute(
                "INSERT INTO settings(key, value) VALUES ('notify_per_person_migrated', '1')"
            )

        # Migrate installs still on deprecated gemini-2.5-flash-lite default
        conn.execute(
            "UPDATE settings SET value = 'gemini-3.1-flash-lite' "
            "WHERE key = 'gemini_model' AND value = 'gemini-2.5-flash-lite'"
        )

        seeded = conn.execute(
            "SELECT value FROM settings WHERE key = 'starter_seeded'"
        ).fetchone()
        if not seeded:
            _seed_starter_data(conn, runtime["timezone"])
            conn.execute(
                "INSERT INTO settings(key, value) VALUES ('starter_seeded', '1')"
            )


def _seed_starter_data(conn: sqlite3.Connection, tz_name: str) -> None:
    tz = get_tz(tz_name)
    now = datetime.now(tz)
    now_iso = now.isoformat(timespec="seconds")
    today = now.date()

    # 3 gentle Today tasks (1 pinned Top 3 with tiny subtasks)
    cur = conn.execute(
        """INSERT INTO tasks
           (title, notes, status, is_top3, energy, est_minutes, owner, due_date, sort_order, created_at, updated_at, is_sample)
           VALUES (?, ?, 'today', 1, 'medium', 20, 'primary', ?, 1, ?, ?, 1)""",
        (
            "Reset the kitchen counter & mail corner",
            "Just clear the horizontal surface — recycle junk mail first.",
            today.isoformat(),
            now_iso,
            now_iso,
        ),
    )
    top_task_id = cur.lastrowid
    for idx, sub in enumerate(
        [
            "Grab a tray for stray items",
            "Toss flyers & open mail",
            "Quick wipe with spray + cloth",
        ]
    ):
        conn.execute(
            "INSERT INTO subtasks(task_id, title, is_done, sort_order) VALUES (?, ?, ?, ?)",
            (top_task_id, sub, 1 if idx == 0 else 0, idx + 1),
        )

    conn.execute(
        """INSERT INTO tasks
           (title, notes, status, is_top3, energy, est_minutes, owner, due_date, sort_order, created_at, updated_at, is_sample)
           VALUES (?, ?, 'today', 0, 'low', 5, 'primary', ?, 2, ?, ?, 1)""",
        ("Reply to Sarah's dinner text", "", today.isoformat(), now_iso, now_iso),
    )
    conn.execute(
        """INSERT INTO tasks
           (title, notes, status, is_top3, energy, est_minutes, owner, due_date, sort_order, created_at, updated_at, is_sample)
           VALUES (?, ?, 'today', 0, 'high', 30, 'shared', ?, 3, ?, ?, 1)""",
        ("Book annual dentist & vet checkups", "Numbers are saved in contacts.", today.isoformat(), now_iso, now_iso),
    )

    # 2 Brain Dump items
    conn.execute(
        """INSERT INTO tasks
           (title, notes, status, is_top3, energy, est_minutes, owner, sort_order, created_at, updated_at, is_sample)
           VALUES (?, '', 'inbox', 0, 'low', 10, 'primary', 1, ?, ?, 1)""",
        ("Return the sweater to Zara", now_iso, now_iso),
    )
    conn.execute(
        """INSERT INTO tasks
           (title, notes, status, is_top3, energy, est_minutes, owner, sort_order, created_at, updated_at, is_sample)
           VALUES (?, '', 'inbox', 0, 'medium', 20, 'shared', 2, ?, ?, 1)""",
        ("Switch out hallway lightbulb", now_iso, now_iso),
    )

    # 1 Someday item
    conn.execute(
        """INSERT INTO tasks
           (title, notes, status, is_top3, energy, est_minutes, owner, sort_order, created_at, updated_at, is_sample)
           VALUES (?, '', 'someday', 0, 'high', 45, 'primary', 1, ?, ?, 1)""",
        ("Reorganize the pantry baskets", now_iso, now_iso),
    )

    # 6 Home Chores (mix of after_completion and fixed_weekdays)
    def days_ago(n: int) -> str:
        return (now - timedelta(days=n)).isoformat(timespec="seconds")

    def days_from_now(n: int) -> str:
        return (today + timedelta(days=n)).isoformat()

    starter_chores = [
        ("Wipe kitchen counters", "Kitchen", "after_completion", 2, [], "low", 5, "shared", days_ago(2), days_from_now(0)),
        ("Water indoor plants", "Living", "after_completion", 5, [], "low", 10, "primary", days_ago(2), days_from_now(3)),
        ("Vacuum living & entry", "Living", "after_completion", 7, [], "medium", 20, "shared", days_ago(6), days_from_now(1)),
        ("Change bed sheets", "Bedroom", "after_completion", 14, [], "medium", 15, "shared", days_ago(5), days_from_now(9)),
        ("Quick bathroom refresh", "Bath", "after_completion", 7, [], "medium", 15, "primary", days_ago(8), days_from_now(-1)),
        ("Trash & recycling bins", "Kitchen", "fixed_weekdays", 7, [1, 4], "low", 5, "partner", days_ago(3), days_from_now(1)),
    ]
    for title, room, ctype, interval, wdays, energy, mins, owner, last_at, next_due in starter_chores:
        conn.execute(
            """INSERT INTO chores
               (title, room, notes, cadence_type, interval_days, weekdays_json, energy, est_minutes, owner, last_completed_at, last_completed_by, next_due_date, is_active, created_at, is_sample)
               VALUES (?, ?, '', ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, 1)""",
            (title, room, ctype, interval, json.dumps(wdays), energy, mins, owner, last_at, owner, next_due, now_iso),
        )

    # 2 Routines
    r_morn = conn.execute(
        "INSERT INTO routines(name, time_of_day, owner, sort_order, is_sample) VALUES (?, 'morning', 'primary', 1, 1)",
        ("Morning Reset",),
    ).lastrowid
    for idx, (st, mins) in enumerate(
        [
            ("Water & meds", 2),
            ("Open blinds & let fresh air in", 2),
            ("5-minute kitchen tidy", 5),
            ("Glance at today's Top 3", 2),
        ]
    ):
        conn.execute(
            "INSERT INTO routine_steps(routine_id, title, est_minutes, sort_order) VALUES (?, ?, ?, ?)",
            (r_morn, st, mins, idx + 1),
        )

    r_eve = conn.execute(
        "INSERT INTO routines(name, time_of_day, owner, sort_order, is_sample) VALUES (?, 'evening', 'shared', 2, 1)",
        ("Evening Wind-Down",),
    ).lastrowid
    for idx, (st, mins) in enumerate(
        [
            ("Run the dishwasher", 3),
            ("Clear coffee table & cushions", 4),
            ("Set out tomorrow's essentials", 3),
        ]
    ):
        conn.execute(
            "INSERT INTO routine_steps(routine_id, title, est_minutes, sort_order) VALUES (?, ?, ?, ?)",
            (r_eve, st, mins, idx + 1),
        )

    # 3 Lists
    list_defs = [
        (
            "Groceries",
            "sage",
            "shopping-bag",
            [("Honeycrisp apples", "4–5"), ("Sourdough loaf", ""), ("Oat milk", "barista blend")],
        ),
        (
            "Errands & Calls",
            "chambray",
            "phone",
            [("Drop off dry cleaning", ""), ("Pick up prescription", "before 6pm")],
        ),
        (
            "Home & Target",
            "fig",
            "home",
            [("Linen hand towels", "oatmeal"), ("AA batteries", "pack of 8")],
        ),
    ]
    for l_idx, (lname, accent, icon, items) in enumerate(list_defs):
        lid = conn.execute(
            "INSERT INTO lists(name, accent, icon, sort_order, is_sample) VALUES (?, ?, ?, ?, 1)",
            (lname, accent, icon, l_idx + 1),
        ).lastrowid
        for i_idx, (ititle, inote) in enumerate(items):
            conn.execute(
                """INSERT INTO list_items(list_id, title, note, owner, is_checked, sort_order, created_at)
                   VALUES (?, ?, ?, 'shared', 0, ?, ?)""",
                (lid, ititle, inote, i_idx + 1, now_iso),
            )
