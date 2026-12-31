"""Backend API and domain logic tests for Linen."""

from __future__ import annotations

import os
from datetime import date, timedelta

import pytest
from fastapi.testclient import TestClient

from linen.backend.services import compute_next_due_date, day_key_for_routine, enrich_chore, next_weekday_date


@pytest.fixture()
def client(tmp_path, monkeypatch):
    db_path = tmp_path / "test_linen.db"
    monkeypatch.setenv("DATABASE_PATH", str(db_path))
    from linen.backend.main import app

    with TestClient(app) as tc:
        yield tc


def test_health_and_bootstrap(client):
    r = client.get("/api/health")
    assert r.status_code == 200
    assert r.json()["status"] == "ok"

    b = client.get("/api/bootstrap")
    assert b.status_code == 200
    data = b.json()
    assert len(data["tasks"]) >= 4
    assert len(data["chores"]) == 6
    assert len(data["routines"]) == 2
    assert len(data["lists"]) == 3
    assert "settings" in data
    assert "summary" in data


def test_task_lifecycle_and_subtasks(client):
    # Create task with subtasks
    res = client.post(
        "/api/tasks",
        json={
            "title": "Pack weekend bag",
            "status": "today",
            "is_top3": True,
            "energy": "low",
            "est_minutes": 10,
            "owner": "primary",
            "subtasks": ["Toiletries", "Chargers"],
        },
    )
    assert res.status_code == 200
    task = res.json()
    assert task["is_top3"] is True
    assert len(task["subtasks"]) == 2

    # Toggle subtask
    sub_id = task["subtasks"][0]["id"]
    sr = client.patch(f"/api/subtasks/{sub_id}", json={"is_done": True})
    assert sr.status_code == 200
    assert sr.json()["is_done"] is True

    # Add subtask
    sr2 = client.post(f"/api/tasks/{task['id']}/subtasks", json={"title": "Book"})
    assert sr2.status_code == 200

    # Mark done clears Top 3 or preserves completed_at
    dr = client.patch(f"/api/tasks/{task['id']}", json={"status": "done"})
    assert dr.status_code == 200
    assert dr.json()["completed_at"] is not None

    # Push to tomorrow moves to inbox cleanly
    pr = client.post(f"/api/tasks/{task['id']}/push-tomorrow")
    assert pr.status_code == 200
    assert pr.json()["status"] == "inbox"
    assert pr.json()["is_top3"] is False
    assert pr.json()["completed_at"] is None

    # Delete task
    assert client.delete(f"/api/tasks/{task['id']}").status_code == 200


def test_batch_dump_and_promote_and_move_to_list(client):
    res = client.post(
        "/api/tasks/batch-dump",
        json={"text": "- Call florist\n• Buy birthday card\n\nOrder espresso beans", "owner": "shared"},
    )
    assert res.status_code == 200
    assert res.json()["count"] == 3
    created = res.json()["tasks"]

    # Promote first to chore
    first_id = created[0]["id"]
    cr = client.post(
        f"/api/tasks/{first_id}/promote-chore",
        json={"room": "Living", "cadence_type": "after_completion", "interval_days": 14},
    )
    assert cr.status_code == 200
    assert cr.json()["chore"]["room"] == "Living"
    assert cr.json()["chore"]["interval_days"] == 14

    # Move second to list
    lists = client.get("/api/lists").json()
    second_id = created[1]["id"]
    mr = client.post(f"/api/tasks/{second_id}/move-to-list", json={"list_id": lists[0]["id"]})
    assert mr.status_code == 200
    assert mr.json()["item"]["title"] == created[1]["title"]


def test_chore_after_completion_and_fixed_weekdays_and_undo(client):
    # Pure date math checks
    base = date(2026, 5, 4)  # Monday (0)
    assert compute_next_due_date("after_completion", 5, [], base) == date(2026, 5, 9)
    assert next_weekday_date(base, [1, 4], inclusive=False) == date(2026, 5, 5)  # Tuesday
    assert next_weekday_date(base, [0, 3], inclusive=True) == base

    # Create chore
    res = client.post(
        "/api/chores",
        json={
            "title": "Wash throw blankets",
            "room": "Living",
            "cadence_type": "after_completion",
            "interval_days": 10,
            "energy": "low",
            "owner": "shared",
        },
    )
    assert res.status_code == 200
    chore = res.json()
    assert chore["freshness_state"] == "ready"

    # Complete resets from completion date
    done = client.post(f"/api/chores/{chore['id']}/complete", json={"completed_by": "partner"})
    assert done.status_code == 200
    assert done.json()["freshness_state"] == "fresh"
    assert done.json()["last_completed_by"] == "partner"
    assert done.json()["days_until_due"] == 10

    # Undo restores prior state
    undone = client.post(f"/api/chores/{chore['id']}/undo")
    assert undone.status_code == 200
    assert undone.json()["last_completed_at"] is None
    assert undone.json()["freshness_state"] == "ready"


def test_routines_toggle_and_reset(client):
    # Check day_key format
    assert len(day_key_for_routine("morning", "America/New_York")) == 10
    assert "-W" in day_key_for_routine("weekly", "America/New_York")

    r = client.post(
        "/api/routines",
        json={"name": "Afternoon Reset", "time_of_day": "afternoon", "steps": ["Stretch", "Refill tea"]},
    )
    assert r.status_code == 200
    routine = r.json()
    step_id = routine["steps"][0]["id"]

    t1 = client.post(f"/api/routine-steps/{step_id}/toggle")
    assert t1.status_code == 200
    assert t1.json()["is_done"] is True

    reset = client.post(f"/api/routines/{routine['id']}/reset-today")
    assert reset.status_code == 200
    assert reset.json()["done_count"] == 0


def test_lists_and_clear_checked(client):
    lr = client.post("/api/lists", json={"name": "Farmer's Market", "accent": "sage"})
    assert lr.status_code == 200
    lid = lr.json()["id"]

    it1 = client.post(f"/api/lists/{lid}/items", json={"title": "Peaches"}).json()
    client.post(f"/api/lists/{lid}/items", json={"title": "Fresh basil"})

    client.patch(f"/api/list-items/{it1['id']}", json={"is_checked": True})
    cleared = client.post(f"/api/lists/{lid}/clear-checked").json()
    assert cleared["cleared"] == 1

    lists = client.get("/api/lists").json()
    target = [l for l in lists if l["id"] == lid][0]
    assert target["open_count"] == 1
    assert target["checked_count"] == 0


def test_pick_one_filtering_and_exclusion(client):
    first = client.get("/api/pick-one?energy=low").json()["item"]
    assert first is not None
    assert first["energy"] == "low"

    second = client.get(f"/api/pick-one?energy=low&exclude={first['key']}").json()["item"]
    assert second is not None
    assert second["energy"] == "low"


def test_settings_focus_and_clear_sample(client):
    s = client.patch("/api/settings", json={"primary_member_name": "Alex", "partner_member_name": "Sam"}).json()
    assert s["primary_member_name"] == "Alex"

    fs = client.post("/api/focus-sessions", json={"label": "Tidy desk", "duration_minutes": 15}).json()
    client.patch(f"/api/focus-sessions/{fs['id']}", json={"completed": True})
    assert client.get("/api/focus-sessions/today").json()["minutes"] == 15

    # Local notify gracefully reports unavailable
    nr = client.post("/api/notify/test", json={"target": "primary"}).json()
    assert nr["sent"] is False

    # Clear sample removes seeded items
    clr = client.post("/api/sample-data/clear").json()
    assert clr["cleared"]["tasks"] >= 1
    assert clr["cleared"]["chores"] >= 1


def test_notification_url_and_payload(monkeypatch):
    import asyncio
    from linen.backend.services import build_notification_url, send_ha_notification

    assert build_notification_url("", "today") is None
    assert build_notification_url("https://tasks.example.com/", "chores") == "https://tasks.example.com?tab=chores"
    assert build_notification_url("/6bd7b11a_linen/", "lists") == "/6bd7b11a_linen"
    assert build_notification_url("invalid-url", "today") is None

    captured = {}

    class DummyResp:
        status_code = 200

    class DummyClient:
        def __init__(self, *a, **kw):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *a):
            return False

        async def post(self, url, headers=None, json=None):
            captured["url"] = url
            captured["json"] = json
            return DummyResp()

    monkeypatch.setenv("SUPERVISOR_TOKEN", "fake-test-token")
    import httpx
    monkeypatch.setattr(httpx, "AsyncClient", DummyClient)

    res = asyncio.run(
        send_ha_notification(
            "notify.mobile_app_phone",
            "Linen",
            "Gentle check-in",
            url="https://tasks.example.com?tab=today",
            tag="linen-morning",
        )
    )
    assert res["sent"] is True
    assert captured["url"].endswith("/notify/mobile_app_phone")
    assert captured["json"]["data"]["url"] == "https://tasks.example.com?tab=today"
    assert captured["json"]["data"]["clickAction"] == "https://tasks.example.com?tab=today"
    assert captured["json"]["data"]["tag"] == "linen-morning"


def test_notification_settings_preview_scheduler_and_handoff(client):
    import asyncio
    from datetime import datetime
    from zoneinfo import ZoneInfo
    from linen.backend.services import maybe_send_handoff, run_scheduled_notifications_tick

    # Save customizable notification preferences
    s = client.patch(
        "/api/settings",
        json={
            "primary_notify_service": "mobile_app_primary",
            "partner_notify_service": "mobile_app_partner",
            "notify_app_url": "https://tasks.example.com/",
            "notify_morning_enabled": True,
            "notify_morning_time": "08:30",
            "notify_morning_target": "both",
            "notify_evening_enabled": True,
            "notify_evening_time": "20:30",
            "notify_evening_target": "primary",
            "notify_handoff_enabled": True,
            "notify_handoff_lists": True,
        },
    ).json()
    assert s["notify_morning_enabled"] == "1"
    assert s["notify_app_url"] == "https://tasks.example.com"
    assert s["notify_morning_target"] == "both"

    # Preview returns composed morning & evening digests without sending
    pm = client.post("/api/notify/preview", json={"kind": "morning", "send": False}).json()
    assert pm["has_pending"] is True
    assert pm["url"] == "https://tasks.example.com?tab=today"
    assert "Anchors:" in pm["message"]

    pe = client.post("/api/notify/preview", json={"kind": "evening", "send": False}).json()
    assert pe["has_pending"] is True
    assert pe["url"] == "https://tasks.example.com?tab=today"

    sent_log = []

    async def fake_dispatch(svc, title, message, url=None, tag=None):
        sent_log.append((svc, title, message, url, tag))
        return {"sent": True, "detail": "mocked"}

    tz = ZoneInfo("America/New_York")

    # Outside window (12:00 PM) -> sends nothing
    asyncio.run(run_scheduled_notifications_tick(datetime(2026, 12, 26, 12, 0, tzinfo=tz), fake_dispatch))
    assert sent_log == []

    # Inside morning window (08:35 AM) -> sends to BOTH primary & partner
    asyncio.run(run_scheduled_notifications_tick(datetime(2026, 12, 26, 8, 35, tzinfo=tz), fake_dispatch))
    assert len(sent_log) == 2
    assert {x[0] for x in sent_log} == {"mobile_app_primary", "mobile_app_partner"}
    assert sent_log[0][3] == "https://tasks.example.com?tab=today"

    # Same morning second tick -> deduplicated
    asyncio.run(run_scheduled_notifications_tick(datetime(2026, 12, 26, 8, 40, tzinfo=tz), fake_dispatch))
    assert len(sent_log) == 2

    # Complete all evening routine steps -> evening reminder skips cleanly!
    routines = client.get("/api/routines").json()
    for r in routines:
        if r["time_of_day"] == "evening":
            for st in r["steps"]:
                client.post(f"/api/routine-steps/{st['id']}/toggle")

    events = asyncio.run(run_scheduled_notifications_tick(datetime(2026, 12, 26, 20, 32, tzinfo=tz), fake_dispatch))
    assert events[0]["kind"] == "evening"
    assert events[0]["skipped"] is True
    assert len(sent_log) == 2

    # Handoff logic: primary creating own task -> silent; assigning to partner -> pings partner
    asyncio.run(maybe_send_handoff(s, "task", "Own task", "primary", None, False, "today", dispatcher=fake_dispatch))
    assert len(sent_log) == 2

    asyncio.run(maybe_send_handoff(s, "task", "Call plumber", "partner", "primary", False, "today", dispatcher=fake_dispatch))
    assert len(sent_log) == 3
    assert sent_log[-1][0] == "mobile_app_partner"

    asyncio.run(maybe_send_handoff(s, "task", "Pick up flowers", "primary", "partner", False, "today", dispatcher=fake_dispatch))
    assert len(sent_log) == 4
    assert sent_log[-1][0] == "mobile_app_primary"

    asyncio.run(maybe_send_handoff(s, "Groceries", "Berries", "shared", None, True, "lists", dispatcher=fake_dispatch))
    assert len(sent_log) == 5
    assert sent_log[-1][3] == "https://tasks.example.com?tab=lists"


def test_vapid_keys_privacy_subscriptions_and_webpush_dispatch(client):
    import asyncio
    import base64
    import json
    from py_vapid import Vapid
    from pywebpush import WebPushException
    from linen.backend.services import dispatch_to_target, send_web_push_to_member

    # 1. Public key is valid 65-byte uncompressed P-256 EC point (starts with 0x04)
    pub_res = client.get("/api/push/public-key")
    assert pub_res.status_code == 200
    pub_b64 = pub_res.json()["public_key"]
    padded = pub_b64 + "=" * (-len(pub_b64) % 4)
    raw = base64.urlsafe_b64decode(padded)
    assert len(raw) == 65 and raw[0] == 0x04

    # 2. Private key loads cleanly in py_vapid (from PEM) and NEVER leaks in client responses
    from linen.backend.db import get_conn
    with get_conn() as conn:
        priv_pem = conn.execute("SELECT value FROM settings WHERE key='vapid_private_key'").fetchone()["value"]
    vapid_obj = Vapid.from_pem(priv_pem.encode("ascii"))
    assert vapid_obj.private_key is not None

    assert "vapid_private_key" not in client.get("/api/settings").json()
    assert "vapid_private_key" not in client.get("/api/bootstrap").json()["settings"]
    assert "vapid_private_key" not in client.get("/api/export").json()["settings"]

    # 3. Subscribe + upsert + list
    sub_payload = {
        "member": "primary",
        "device_label": "iPhone PWA",
        "endpoint": "https://web.push.apple.com/test-endpoint-1",
        "keys": {"p256dh": "BTestP256dhKeyValue12345", "auth": "TestAuthKey123"},
    }
    created = client.post("/api/push/subscribe", json=sub_payload).json()
    assert created["device_label"] == "iPhone PWA"
    assert "p256dh" not in created

    updated = client.post("/api/push/subscribe", json={**sub_payload, "member": "partner"}).json()
    assert updated["id"] == created["id"]
    assert updated["member"] == "partner"
    assert len(client.get("/api/push/subscriptions").json()) == 1

    # 4. Web Push dispatches JSON with tab/url even when HA notify service is blank
    sent_push = []

    def fake_webpush(sub_info, payload_str, priv_key, subject):
        sent_push.append((sub_info["endpoint"], json.loads(payload_str), subject))

    client.patch("/api/settings", json={"notify_app_url": "https://tasks.example.com"})
    results = asyncio.run(
        dispatch_to_target(
            {"notify_app_url": "https://tasks.example.com", "partner_notify_service": ""},
            "partner",
            "Linen · Morning",
            "Top 3 ready",
            tab="chores",
            tag="linen-morning",
            webpush_fn=fake_webpush,
        )
    )
    assert len(sent_push) == 1
    assert sent_push[0][1]["tab"] == "chores"
    assert sent_push[0][1]["url"] == "./?tab=chores"
    assert sent_push[0][2] == "https://tasks.example.com"
    assert any(r["channel"] == "pwa" and r["sent"] is True for r in results)

    # 5. Expired 410 Gone subscription is automatically pruned
    class FakeResp:
        status_code = 410

    def expired_webpush(_sub, _payload, _priv, _subj):
        raise WebPushException("Gone", response=FakeResp())

    exp_res = asyncio.run(
        send_web_push_to_member("partner", "Linen", "Test", webpush_fn=expired_webpush)
    )
    assert exp_res[0]["expired"] is True
    assert client.get("/api/push/subscriptions").json() == []

    # 6. Delete non-existent returns 404
    assert client.delete(f"/api/push/subscriptions/{created['id']}").status_code == 404


def test_cloudflare_identity_resolution_and_anti_self_ping_handoff(client):
    import asyncio
    from linen.backend.services import maybe_send_handoff

    # 1. Save member names and mixed-case login emails (normalized to lowercase)
    s = client.patch(
        "/api/settings",
        json={
            "primary_member_name": "Claire",
            "partner_member_name": "Jordan",
            "primary_member_email": "Claire@Example.com",
            "partner_member_email": "Jordan@Example.com",
            "primary_notify_service": "mobile_app_claire",
            "partner_notify_service": "mobile_app_jordan",
            "notify_handoff_enabled": True,
            "notify_handoff_lists": True,
        },
    ).json()
    assert s["primary_member_email"] == "claire@example.com"
    assert s["partner_member_email"] == "jordan@example.com"

    # 2. Bootstrap resolves current_user from Cf-Access-Authenticated-User-Email
    b_primary = client.get(
        "/api/bootstrap",
        headers={"Cf-Access-Authenticated-User-Email": "CLAIRE@example.com"},
    ).json()
    assert b_primary["current_user"] == {
        "email": "claire@example.com",
        "member": "primary",
        "name": "Claire",
    }

    b_partner = client.get(
        "/api/bootstrap",
        headers={"Cf-Access-Authenticated-User-Email": "jordan@example.com"},
    ).json()
    assert b_partner["current_user"] == {
        "email": "jordan@example.com",
        "member": "partner",
        "name": "Jordan",
    }

    b_unknown = client.get(
        "/api/bootstrap",
        headers={"Cf-Access-Authenticated-User-Email": "guest@example.com"},
    ).json()
    assert b_unknown["current_user"] == {
        "email": "guest@example.com",
        "member": None,
        "name": None,
    }

    b_none = client.get("/api/bootstrap").json()
    assert b_none["current_user"] == {"email": None, "member": None, "name": None}

    # 3. Anti-self-ping & bidirectional handoff routing
    sent_log = []

    async def fake_dispatch(svc, title, message, url=None, tag=None):
        sent_log.append((svc, message))
        return {"sent": True, "detail": "mocked"}

    # Partner creates task for partner -> NO self-ping
    asyncio.run(
        maybe_send_handoff(s, "task", "Own task", "partner", None, False, "today", actor_member="partner", dispatcher=fake_dispatch)
    )
    assert sent_log == []

    # Partner assigns task to primary -> pings Claire
    asyncio.run(
        maybe_send_handoff(s, "task", "Pick up mail", "primary", "partner", False, "today", actor_member="partner", dispatcher=fake_dispatch)
    )
    assert sent_log[-1][0] == "mobile_app_claire"
    assert "Jordan assigned to Claire" in sent_log[-1][1]

    # Primary assigns task to partner -> pings Jordan
    asyncio.run(
        maybe_send_handoff(s, "task", "Take out trash", "partner", "primary", False, "today", actor_member="primary", dispatcher=fake_dispatch)
    )
    assert sent_log[-1][0] == "mobile_app_jordan"
    assert "Claire assigned to Jordan" in sent_log[-1][1]

    # List additions notify the OTHER person
    asyncio.run(
        maybe_send_handoff(s, "Groceries", "Coffee beans", "shared", None, True, "lists", actor_member="primary", dispatcher=fake_dispatch)
    )
    assert sent_log[-1][0] == "mobile_app_jordan"
    assert "Claire added to Groceries" in sent_log[-1][1]

    asyncio.run(
        maybe_send_handoff(s, "Groceries", "Avocados", "shared", None, True, "lists", actor_member="partner", dispatcher=fake_dispatch)
    )
    assert sent_log[-1][0] == "mobile_app_claire"
    assert "Jordan added to Groceries" in sent_log[-1][1]


def test_chore_top3_pin_autoclear_and_migration(client, tmp_path, monkeypatch):
    import sqlite3
    from linen.backend.db import init_db

    # 1. Pin chore to Today's Anchor
    chores = client.get("/api/chores").json()
    ready = next(c for c in chores if c["freshness_state"] == "ready")
    assert ready["is_top3"] is False

    pinned = client.patch(f"/api/chores/{ready['id']}", json={"is_top3": True}).json()
    assert pinned["is_top3"] is True

    # Morning preview picks up pinned chore in Anchors
    pm = client.post("/api/notify/preview", json={"kind": "morning", "send": False}).json()
    assert ready["title"] in pm["message"]

    # Completing chore auto-clears is_top3
    done = client.post(f"/api/chores/{ready['id']}/complete", json={"completed_by": "primary"}).json()
    assert done["is_top3"] is False

    # 2. Forward-compatible migration adds is_top3 to legacy DB lacking column
    legacy_db = tmp_path / "legacy.db"
    conn = sqlite3.connect(str(legacy_db))
    conn.execute(
        """CREATE TABLE chores (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            title TEXT NOT NULL,
            room TEXT NOT NULL DEFAULT 'General',
            notes TEXT DEFAULT '',
            cadence_type TEXT NOT NULL DEFAULT 'after_completion',
            interval_days INTEGER NOT NULL DEFAULT 7,
            weekdays_json TEXT NOT NULL DEFAULT '[]',
            energy TEXT NOT NULL DEFAULT 'low',
            est_minutes INTEGER DEFAULT 10,
            owner TEXT NOT NULL DEFAULT 'shared',
            last_completed_at TEXT,
            last_completed_by TEXT,
            next_due_date TEXT,
            is_active INTEGER NOT NULL DEFAULT 1,
            created_at TEXT NOT NULL,
            is_sample INTEGER NOT NULL DEFAULT 0
        )"""
    )
    conn.execute("CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL)")
    conn.execute("INSERT INTO settings VALUES ('starter_seeded', '1')")
    conn.commit()
    conn.close()

    monkeypatch.setenv("DATABASE_PATH", str(legacy_db))
    init_db()

    conn2 = sqlite3.connect(str(legacy_db))
    cols = {r[1] for r in conn2.execute("PRAGMA table_info(chores)").fetchall()}
    conn2.close()
    assert "is_top3" in cols
    assert "recurrence_json" in cols


def test_robust_recurrence_engine_and_repeating_tasks_and_chores(client, tmp_path, monkeypatch):
    import sqlite3
    from datetime import date
    from linen.backend.db import init_db
    from linen.backend.recurrence import (
        compute_next_occurrence,
        format_recurrence_label,
        legacy_columns_from_recurrence,
    )

    # 1. Pure engine tests across all 6 modes
    # after_completion / fixed_interval with months & years + leap/EOM clamping
    assert compute_next_occurrence({"mode": "after_completion", "interval": 1, "unit": "months"}, date(2026, 1, 31)) == date(2026, 2, 28)
    assert compute_next_occurrence({"mode": "fixed_interval", "interval": 2, "unit": "weeks"}, date(2026, 5, 4)) == date(2026, 5, 18)

    # fixed_weekdays biweekly (Mon May 4 -> Tue May 5 -> Fri May 8 same week -> Tue May 19 two weeks later)
    biw = {"mode": "fixed_weekdays", "interval": 2, "weekdays": [1, 4]}
    assert compute_next_occurrence(biw, date(2026, 5, 4), inclusive=False) == date(2026, 5, 5)
    assert compute_next_occurrence(biw, date(2026, 5, 5), inclusive=False) == date(2026, 5, 8)
    assert compute_next_occurrence(biw, date(2026, 5, 8), inclusive=False) == date(2026, 5, 19)
    assert "Every 2 wks" in format_recurrence_label(biw)

    # monthly_day (including last day = -1 & Feb clamping)
    last_day_q = {"mode": "monthly_day", "interval": 3, "day_of_month": -1}
    assert compute_next_occurrence(last_day_q, date(2026, 1, 15), inclusive=True) == date(2026, 1, 31)
    assert compute_next_occurrence(last_day_q, date(2026, 1, 31), inclusive=False) == date(2026, 4, 30)
    assert format_recurrence_label(last_day_q) == "Last day of every 3 months"

    # monthly_nth_weekday (1st Saturday of every month & Last Sunday quarterly)
    first_sat = {"mode": "monthly_nth_weekday", "interval": 1, "nth": 1, "weekday": 5}
    assert compute_next_occurrence(first_sat, date(2026, 5, 1), inclusive=True) == date(2026, 5, 2)
    assert compute_next_occurrence(first_sat, date(2026, 5, 2), inclusive=False) == date(2026, 6, 6)
    assert format_recurrence_label(first_sat) == "1st Sat of every month"

    last_sun_q = {"mode": "monthly_nth_weekday", "interval": 3, "nth": -1, "weekday": 6}
    assert compute_next_occurrence(last_sun_q, date(2026, 1, 1), inclusive=True) == date(2026, 1, 25)
    assert compute_next_occurrence(last_sun_q, date(2026, 1, 25), inclusive=False) == date(2026, 4, 26)

    # yearly_date with Feb 29 leap year clamping
    leap = {"mode": "yearly_date", "month": 2, "day": 29}
    assert compute_next_occurrence(leap, date(2026, 1, 1), inclusive=True) == date(2026, 2, 28)
    assert compute_next_occurrence(leap, date(2026, 3, 1), inclusive=False) == date(2027, 2, 28)

    # Legacy column mapping ALWAYS satisfies SQLite CHECK ('after_completion' or 'fixed_weekdays')
    for spec in (biw, last_day_q, first_sat, leap):
        cad_type, _days, _wd = legacy_columns_from_recurrence(spec)
        assert cad_type in ("after_completion", "fixed_weekdays")

    # 2. API: Chores with monthly_nth_weekday & yearly_date succeed without CHECK error
    c1 = client.post(
        "/api/chores",
        json={
            "title": "Deep clean oven",
            "room": "Kitchen",
            "recurrence": first_sat,
            "energy": "high",
            "est_minutes": 45,
        },
    )
    assert c1.status_code == 200
    assert c1.json()["cadence_label"] == "1st Sat of every month"
    c1_done = client.post(f"/api/chores/{c1.json()['id']}/complete", json={"completed_by": "primary"})
    assert c1_done.status_code == 200
    assert c1_done.json()["freshness_state"] in ("fresh", "soon")

    c2 = client.post(
        "/api/chores",
        json={
            "title": "Flush water heater",
            "room": "General",
            "recurrence": {"mode": "yearly_date", "month": 10, "day": 1},
            "next_due_date": "2027-10-01",
        },
    )
    assert c2.status_code == 200
    assert c2.json()["cadence_label"] == "Yearly on Oct 1"
    assert c2.json()["next_due_date"] == "2027-10-01"

    # 3. API: Repeating task auto-spawns next occurrence with fresh unchecked subtasks on completion
    t_res = client.post(
        "/api/tasks",
        json={
            "title": "Pay quarterly estimated taxes",
            "status": "today",
            "recurrence": {"mode": "monthly_day", "interval": 3, "day_of_month": 15},
            "subtasks": ["Download summary", "Submit payment"],
        },
    ).json()
    assert t_res["recurrence_label"] == "15th of every 3 months"

    done_res = client.patch(f"/api/tasks/{t_res['id']}", json={"status": "done"}).json()
    assert done_res["status"] == "done"
    assert "next_task_id" in done_res

    all_tasks = client.get("/api/tasks").json()
    spawned = next(t for t in all_tasks if t["id"] == done_res["next_task_id"])
    assert spawned["status"] == "today"
    assert spawned["due_date"] > done_res["completed_at"][:10]
    assert spawned["is_top3"] is False
    assert len(spawned["subtasks"]) == 2
    assert all(not s["is_done"] for s in spawned["subtasks"])

    # 4. Legacy DB migration adds recurrence_json to tasks & chores
    legacy_db = tmp_path / "legacy_rec.db"
    conn = sqlite3.connect(str(legacy_db))
    conn.execute(
        """CREATE TABLE tasks (
            id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT NOT NULL, notes TEXT DEFAULT '',
            status TEXT NOT NULL DEFAULT 'today', is_top3 INTEGER NOT NULL DEFAULT 0,
            energy TEXT NOT NULL DEFAULT 'medium', est_minutes INTEGER DEFAULT 15,
            owner TEXT NOT NULL DEFAULT 'primary', due_date TEXT,
            sort_order INTEGER NOT NULL DEFAULT 0, completed_at TEXT,
            created_at TEXT NOT NULL, updated_at TEXT NOT NULL, is_sample INTEGER NOT NULL DEFAULT 0
        )"""
    )
    conn.execute(
        """CREATE TABLE chores (
            id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT NOT NULL, room TEXT NOT NULL DEFAULT 'General',
            notes TEXT DEFAULT '', cadence_type TEXT NOT NULL DEFAULT 'after_completion',
            interval_days INTEGER NOT NULL DEFAULT 7, weekdays_json TEXT NOT NULL DEFAULT '[]',
            energy TEXT NOT NULL DEFAULT 'low', est_minutes INTEGER DEFAULT 10,
            owner TEXT NOT NULL DEFAULT 'shared', last_completed_at TEXT, last_completed_by TEXT,
            next_due_date TEXT, is_active INTEGER NOT NULL DEFAULT 1,
            created_at TEXT NOT NULL, is_sample INTEGER NOT NULL DEFAULT 0
        )"""
    )
    conn.execute("CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL)")
    conn.execute("INSERT INTO settings VALUES ('starter_seeded', '1')")
    conn.commit()
    conn.close()

    monkeypatch.setenv("DATABASE_PATH", str(legacy_db))
    init_db()

    conn2 = sqlite3.connect(str(legacy_db))
    assert "recurrence_json" in {r[1] for r in conn2.execute("PRAGMA table_info(tasks)").fetchall()}
    assert "recurrence_json" in {r[1] for r in conn2.execute("PRAGMA table_info(chores)").fetchall()}
    assert "is_essential" in {r[1] for r in conn2.execute("PRAGMA table_info(tasks)").fetchall()}
    assert "is_essential" in {r[1] for r in conn2.execute("PRAGMA table_info(chores)").fetchall()}
    conn2.close()


def test_essentials_auto_breakdown_and_fresh_slate_sweep(client):
    from datetime import timedelta
    from linen.backend.services import local_today

    today = local_today("America/New_York")
    yesterday = (today - timedelta(days=1)).isoformat()
    tomorrow = (today + timedelta(days=1)).isoformat()

    # 1. Essentials flag on tasks & chores + repeating propagation
    t = client.post(
        "/api/tasks",
        json={
            "title": "Take evening meds",
            "status": "today",
            "is_essential": True,
            "recurrence": {"mode": "after_completion", "interval": 1, "unit": "days"},
        },
    ).json()
    assert t["is_essential"] is True
    done_t = client.patch(f"/api/tasks/{t['id']}", json={"status": "done"}).json()
    spawned = next(x for x in client.get("/api/tasks").json() if x["id"] == done_t["next_task_id"])
    assert spawned["is_essential"] is True

    ch = client.post(
        "/api/chores",
        json={"title": "Feed cat", "room": "Kitchen", "is_essential": True},
    ).json()
    assert ch["is_essential"] is True

    # 2. Auto-breakdown domain templates + duplicate avoidance
    t_kitchen = client.post("/api/tasks", json={"title": "Clean kitchen counters", "status": "today"}).json()
    b1 = client.post(f"/api/tasks/{t_kitchen['id']}/auto-breakdown").json()
    assert b1["added"] >= 3
    assert len(b1["task"]["subtasks"]) >= 3

    # Second call skips duplicates
    b2 = client.post(f"/api/tasks/{t_kitchen['id']}/auto-breakdown").json()
    assert b2["added"] == 0

    t_call = client.post("/api/tasks", json={"title": "Call dentist office", "status": "inbox"}).json()
    b_call = client.post(f"/api/tasks/{t_call['id']}/auto-breakdown").json()
    assert any("open the app" in s["title"].lower() for s in b_call["task"]["subtasks"])

    # 3. Fresh Slate sweep moves ONLY stale (< today) items to inbox, leaving today & future untouched
    stale = client.post("/api/tasks", json={"title": "Old leftover task", "status": "today", "due_date": yesterday, "is_top3": True}).json()
    future = client.post("/api/tasks", json={"title": "Upcoming task", "status": "today", "due_date": tomorrow}).json()

    swept = client.post("/api/tasks/sweep-stale").json()
    assert stale["id"] in swept["ids"]
    assert future["id"] not in swept["ids"]

    by_id = {x["id"]: x for x in client.get("/api/tasks").json()}
    assert by_id[stale["id"]]["status"] == "inbox"
    assert by_id[stale["id"]]["is_top3"] is False
    assert by_id[stale["id"]]["due_date"] is None
    assert by_id[future["id"]]["status"] == "today"
    assert by_id[future["id"]]["due_date"] == tomorrow


def test_gemini_privacy_parse_voice_text_commit_and_fallback(client, monkeypatch):
    import json
    from linen.backend import gemini_service

    # 1. API key is NEVER leaked in /api/settings, /api/bootstrap, or /api/export
    saved = client.patch(
        "/api/settings",
        json={"gemini_api_key": "AIzaSyTestSecretKey9876", "gemini_model": "gemini-3.1-flash-lite"},
    ).json()
    assert "gemini_api_key" not in saved
    assert saved["gemini_configured"] == "1"
    assert saved["gemini_key_hint"] == "••••9876"
    assert "gemini_api_key" not in client.get("/api/bootstrap").json()["settings"]
    assert "gemini_api_key" not in client.get("/api/export").json()["settings"]

    # 2. Mock Gemini HTTP response for text + voice audio parse-dump
    captured_parts = []

    async def fake_call_gemini(_key, _model, parts, **_kw):
        captured_parts.append(parts)
        return {
            "transcript": "oat milk, litter box every 2 days, and call the vet tomorrow",
            "items": [
                {"kind": "list_item", "title": "Oat milk", "list_name": "Groceries"},
                {
                    "kind": "chore",
                    "title": "Scoop litter box",
                    "room": "Laundry",
                    "energy": "low",
                    "est_minutes": 3,
                    "recurrence": {"mode": "after_completion", "interval": 2, "unit": "days"},
                },
                {
                    "kind": "task",
                    "title": "Call the vet",
                    "status": "today",
                    "energy": "low",
                    "est_minutes": 10,
                    "due_date": "2026-12-27",
                    "subtasks": ["Look up vet number", "Ask about annual visit"],
                },
            ],
        }

    monkeypatch.setattr(gemini_service, "_call_gemini", fake_call_gemini)

    parsed = client.post(
        "/api/ai/parse-dump",
        json={"audio_base64": "AAAA", "audio_mime": "audio/mp4"},
    )
    assert parsed.status_code == 200
    body = parsed.json()
    assert "inline_data" in captured_parts[0][-1]
    assert captured_parts[0][-1]["inline_data"]["mime_type"] == "audio/mp4"
    assert len(body["items"]) == 3
    kinds = {it["kind"] for it in body["items"]}
    assert kinds == {"list_item", "chore", "task"}
    groc_item = next(it for it in body["items"] if it["kind"] == "list_item")
    assert groc_item["list_id"] is not None
    assert groc_item["list_name"] == "Groceries"

    # 3. Atomic commit-dump inserts list item, chore, and task with subtasks
    commit = client.post("/api/ai/commit-dump", json={"items": body["items"]}).json()
    assert commit["created"] == {"tasks": 1, "chores": 1, "list_items": 1}

    vet_task = next(t for t in client.get("/api/tasks").json() if t["title"] == "Call the vet")
    assert len(vet_task["subtasks"]) == 2
    assert any(c["title"] == "Scoop litter box" for c in client.get("/api/chores").json())

    # 4. auto-breakdown uses Gemini when available, falls back cleanly on error
    async def fake_steps(_key, _model, _title, _notes=""):
        return ["Open vet contact", "Tap call button", "Book morning slot"]

    monkeypatch.setattr("linen.backend.main.ai_suggest_micro_steps", fake_steps)
    t2 = client.post("/api/tasks", json={"title": "Book vet", "status": "today"}).json()
    bd_ai = client.post(f"/api/tasks/{t2['id']}/auto-breakdown").json()
    assert bd_ai["source"] == "gemini"
    assert bd_ai["added"] == 3

    async def broken_steps(*_a, **_kw):
        return []

    monkeypatch.setattr("linen.backend.main.ai_suggest_micro_steps", broken_steps)
    t3 = client.post("/api/tasks", json={"title": "Clean kitchen sink", "status": "today"}).json()
    bd_fb = client.post(f"/api/tasks/{t3['id']}/auto-breakdown").json()
    assert bd_fb["source"] == "local"
    assert bd_fb["added"] >= 3

    # 5. Clear key removes it cleanly
    cleared = client.patch("/api/settings", json={"clear_gemini_api_key": True}).json()
    assert cleared["gemini_configured"] == "0"
    assert cleared["gemini_key_hint"] == ""


def test_gemini_models_helium_thinking_migration_and_custom_id(client, tmp_path, monkeypatch):
    import sqlite3
    from linen.backend import gemini_service
    from linen.backend.db import init_db

    # 1. /api/ai/models reflects v1.6.1 lineup
    models_resp = client.get("/api/ai/models")
    assert models_resp.status_code == 200
    models_body = models_resp.json()
    assert models_body["default"] == "gemini-3.1-flash-lite"
    assert [m["id"] for m in models_body["models"]] == [
        "gemini-3.1-flash-lite",
        "gemini-3.5-flash-lite",
        "gemini-helium",
    ]

    # 2. _build_generation_config sets thinkingConfig + safe maxOutputTokens for Helium only
    helium_cfg = gemini_service._build_generation_config("gemini-helium", 0.2, 32)
    assert helium_cfg["thinkingConfig"] == {"thinkingLevel": "low"}
    assert helium_cfg["maxOutputTokens"] == 256

    helium_min = gemini_service._build_generation_config(
        "gemini-helium", 0.0, 32, thinking_level="minimal"
    )
    assert helium_min["thinkingConfig"] == {"thinkingLevel": "minimal"}
    assert helium_min["maxOutputTokens"] == 256

    lite_cfg = gemini_service._build_generation_config("gemini-3.1-flash-lite", 0.2, 32)
    assert "thinkingConfig" not in lite_cfg
    assert lite_cfg["maxOutputTokens"] == 32

    # 3. init_db migrates deprecated gemini-2.5-flash-lite -> gemini-3.1-flash-lite only
    mig_db = tmp_path / "mig_gemini.db"
    conn = sqlite3.connect(str(mig_db))
    conn.execute("CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL)")
    conn.execute("INSERT INTO settings VALUES ('starter_seeded', '1')")
    conn.execute("INSERT INTO settings VALUES ('gemini_model', 'gemini-2.5-flash-lite')")
    conn.commit()
    conn.close()

    monkeypatch.setenv("DATABASE_PATH", str(mig_db))
    init_db()

    conn2 = sqlite3.connect(str(mig_db))
    row = conn2.execute("SELECT value FROM settings WHERE key = 'gemini_model'").fetchone()
    assert row[0] == "gemini-3.1-flash-lite"

    # Non-2.5 choices (helium / custom) are preserved
    conn2.execute("UPDATE settings SET value = 'gemini-helium' WHERE key = 'gemini_model'")
    conn2.commit()
    conn2.close()
    init_db()
    conn3 = sqlite3.connect(str(mig_db))
    assert conn3.execute("SELECT value FROM settings WHERE key = 'gemini_model'").fetchone()[0] == "gemini-helium"
    conn3.execute("UPDATE settings SET value = 'gemini-custom-preview' WHERE key = 'gemini_model'")
    conn3.commit()
    conn3.close()
    init_db()
    conn4 = sqlite3.connect(str(mig_db))
    assert conn4.execute("SELECT value FROM settings WHERE key = 'gemini_model'").fetchone()[0] == "gemini-custom-preview"
    conn4.close()

    # 4. PATCH /api/settings accepts & persists a custom model ID
    updated = client.patch("/api/settings", json={"gemini_model": "gemini-custom-preview"}).json()
    assert updated["gemini_model"] == "gemini-custom-preview"

    # 5. Selected default_owner pill in Brain Dump takes precedence over logged-in Cloudflare user
    client.patch(
        "/api/settings",
        json={
            "gemini_api_key": "AIzaSyOwnerTest12345",
            "primary_member_email": "alice@example.com",
            "partner_member_email": "bob@example.com",
        },
    )
    captured_contexts = []

    async def fake_parse_dump(_key, _model, text=None, audio_base64=None, audio_mime=None, context=None):
        captured_contexts.append(context)
        return {"transcript": "", "items": [], "model": _model}

    monkeypatch.setattr("linen.backend.main.parse_brain_dump", fake_parse_dump)
    r_owner = client.post(
        "/api/ai/parse-dump",
        headers={"Cf-Access-Authenticated-User-Email": "bob@example.com"},
        json={"text": "call mom", "default_owner": "primary"},
    )
    assert r_owner.status_code == 200
    assert captured_contexts[-1]["default_owner"] == "primary"

    client.patch("/api/settings", json={"clear_gemini_api_key": True})


def test_custom_rooms_settings_rename_and_gemini_context(client, monkeypatch):
    # 1. Default rooms are exposed via bootstrap
    b0 = client.get("/api/bootstrap").json()
    assert "Kitchen" in b0["rooms"]
    assert len(b0["rooms"]) >= 5

    # 2. Updating rooms in settings preserves exact order
    client.patch("/api/settings", json={"rooms": ["Kitchen", "Nursery", "Mudroom"]})
    b1 = client.get("/api/bootstrap").json()
    assert b1["rooms"] == ["Kitchen", "Nursery", "Mudroom"]

    # 3. Renaming a room updates both settings and existing chores in that room
    chore = client.post(
        "/api/chores",
        json={"title": "Wipe changing table", "room": "Nursery"},
    ).json()
    assert chore["room"] == "Nursery"

    renamed = client.post(
        "/api/rooms/rename",
        json={"old_name": "Nursery", "new_name": "Kids Room"},
    )
    assert renamed.status_code == 200
    assert renamed.json()["rooms"] == ["Kitchen", "Kids Room", "Mudroom"]
    assert renamed.json()["updated_chores"] >= 1

    b2 = client.get("/api/bootstrap").json()
    assert b2["rooms"] == ["Kitchen", "Kids Room", "Mudroom"]
    updated_chore = next(c for c in b2["chores"] if c["id"] == chore["id"])
    assert updated_chore["room"] == "Kids Room"

    # 4. Gemini Smart Sort context receives configured rooms
    client.patch("/api/settings", json={"gemini_api_key": "AIzaSyRoomTest12345"})
    captured_contexts = []

    async def fake_parse_dump(_key, _model, text=None, audio_base64=None, audio_mime=None, context=None):
        captured_contexts.append(context)
        return {"transcript": "", "items": [], "model": _model}

    monkeypatch.setattr("linen.backend.main.parse_brain_dump", fake_parse_dump)
    r_ai = client.post("/api/ai/parse-dump", json={"text": "sweep mudroom"})
    assert r_ai.status_code == 200
    assert "Kids Room" in captured_contexts[-1]["rooms"]
    assert "Mudroom" in captured_contexts[-1]["rooms"]

    client.patch("/api/settings", json={"clear_gemini_api_key": True})


def test_repeating_task_uncheck_cleans_spawned_duplicate(client):
    rec = {"mode": "after_completion", "interval": 3, "unit": "days"}
    t = client.post(
        "/api/tasks",
        json={"title": "Water fern", "status": "today", "recurrence": rec},
    ).json()

    # 1. Completing spawns exactly 1 future occurrence
    done1 = client.patch(f"/api/tasks/{t['id']}", json={"status": "done"}).json()
    spawn_id = done1["next_task_id"]
    open_after_done = [x for x in client.get("/api/tasks").json() if x["title"] == "Water fern" and x["status"] != "done"]
    assert len(open_after_done) == 1
    assert open_after_done[0]["id"] == spawn_id

    # 2. Unchecking removes the still-open spawned duplicate
    client.patch(f"/api/tasks/{t['id']}", json={"status": "today"})
    open_after_uncheck = [x for x in client.get("/api/tasks").json() if x["title"] == "Water fern" and x["status"] != "done"]
    assert len(open_after_uncheck) == 1
    assert open_after_uncheck[0]["id"] == t["id"]

    # 3. Re-completing spawns cleanly with zero accumulation
    client.patch(f"/api/tasks/{t['id']}", json={"status": "done"})
    open_after_redone = [x for x in client.get("/api/tasks").json() if x["title"] == "Water fern" and x["status"] != "done"]
    assert len(open_after_redone) == 1

    # 4. Completing again while an identical open future copy already exists does not duplicate
    client.patch(f"/api/tasks/{t['id']}", json={"status": "today"})
    client.patch(f"/api/tasks/{t['id']}", json={"status": "done"})
    open_final = [x for x in client.get("/api/tasks").json() if x["title"] == "Water fern" and x["status"] != "done"]
    assert len(open_final) == 1


def test_essential_always_shown_in_pick_one_energy_filters(client):
    # Clear other tasks so pick-one isolates our essential task cleanly
    for task in client.get("/api/tasks").json():
        client.delete(f"/api/tasks/{task['id']}")
    for chore in client.get("/api/chores").json():
        client.delete(f"/api/chores/{chore['id']}")

    ess = client.post(
        "/api/tasks",
        json={"title": "Take meds", "status": "today", "energy": "low", "is_essential": True},
    ).json()
    assert ess["is_essential"] is True

    # Even when filtering pick-one by energy='high', essential items are still included
    pick = client.get("/api/pick-one?energy=high").json()
    assert pick["item"] is not None
    assert pick["item"]["id"] == ess["id"]
    assert pick["item"]["is_essential"] is True


def test_essential_time_and_smart_morning_evening_digests(client):
    from datetime import timedelta
    from linen.backend.db import get_conn
    from linen.backend.services import compose_evening_digest, compose_morning_digest, local_today

    # Clear starter tasks, chores, and routines for isolated digest assertions
    for task in client.get("/api/tasks").json():
        client.delete(f"/api/tasks/{task['id']}")
    for chore in client.get("/api/chores").json():
        client.delete(f"/api/chores/{chore['id']}")
    for rt in client.get("/api/routines").json():
        client.delete(f"/api/routines/{rt['id']}")

    today = local_today("America/New_York")
    tomorrow_str = (today + timedelta(days=1)).isoformat()

    # Repeating morning essential carries essential_time to spawned next task
    m_ess = client.post(
        "/api/tasks",
        json={
            "title": "Morning vitamins",
            "status": "today",
            "owner": "primary",
            "is_essential": True,
            "essential_time": "morning",
            "recurrence": {"mode": "after_completion", "interval": 1, "unit": "days"},
        },
    ).json()
    assert m_ess["essential_time"] == "morning"

    # Evening essential
    client.post(
        "/api/tasks",
        json={
            "title": "Lock back door",
            "status": "today",
            "owner": "primary",
            "is_essential": True,
            "essential_time": "evening",
        },
    )

    # Regular one-off task for primary today
    client.post(
        "/api/tasks",
        json={"title": "Call dentist", "status": "today", "owner": "primary", "due_date": today.isoformat()},
    )

    # Future-dated task (tomorrow) — must NOT show in today's morning digest
    client.post(
        "/api/tasks",
        json={"title": "Pack suitcase", "status": "today", "owner": "primary", "due_date": tomorrow_str},
    )

    # Partner-only task — must NOT show in primary's morning digest
    client.post(
        "/api/tasks",
        json={"title": "Wash car", "status": "today", "owner": "partner", "due_date": today.isoformat()},
    )

    with get_conn() as conn:
        m_title, m_msg = compose_morning_digest(conn, "America/New_York", target="primary")
        e_title, e_msg = compose_evening_digest(conn, "America/New_York", target="primary")

    assert "Good morning" in m_title
    # Leads with specific one-off task, NOT essentials
    assert m_msg.startswith("Today: Call dentist")
    assert "Pack suitcase" not in m_msg
    assert "Wash car" not in m_msg
    assert "Lock back door" not in m_msg
    # Morning essential appears only as quiet tail count (1 essential, NOT evening one)
    assert "1 essential" in m_msg
    assert "Morning vitamins" not in m_msg

    # Evening digest catches unfinished evening essential even with zero routines, excludes morning
    assert "Evening" in e_title
    assert "Lock back door" in e_msg
    assert "Morning vitamins" not in e_msg

    # Verify repeating task spawn preserves essential_time
    done = client.patch(f"/api/tasks/{m_ess['id']}", json={"status": "done"}).json()
    spawned = next(t for t in client.get("/api/tasks").json() if t["id"] == done["next_task_id"])
    assert spawned["is_essential"] is True
    assert spawned["essential_time"] == "morning"

    # Verify /api/notify/preview honors target_override over saved setting
    client.patch("/api/settings", json={"notify_morning_target": "primary"})
    p_override = client.post(
        "/api/notify/preview",
        json={"kind": "morning", "send": False, "target_override": "partner"},
    ).json()
    assert "Wash car" in p_override["message"]
    assert "Call dentist" not in p_override["message"]


def test_per_person_independent_reminder_schedules(client):
    import asyncio
    from datetime import datetime
    from zoneinfo import ZoneInfo
    from linen.backend.services import compose_evening_digest, run_scheduled_notifications_tick
    from linen.backend.db import get_conn

    for task in client.get("/api/tasks").json():
        client.delete(f"/api/tasks/{task['id']}")
    for chore in client.get("/api/chores").json():
        client.delete(f"/api/chores/{chore['id']}")
    for rt in client.get("/api/routines").json():
        client.delete(f"/api/routines/{rt['id']}")

    client.patch(
        "/api/settings",
        json={
            "primary_notify_service": "mobile_app_primary",
            "partner_notify_service": "mobile_app_partner",
            "notify_primary_morning_enabled": True,
            "notify_primary_morning_time": "08:00",
            "notify_partner_morning_enabled": True,
            "notify_partner_morning_time": "09:30",
        },
    )
    client.post("/api/tasks", json={"title": "Primary errand", "status": "today", "owner": "primary"})
    client.post("/api/tasks", json={"title": "Partner errand", "status": "today", "owner": "partner"})
    client.post("/api/tasks", json={"title": "Shared errand", "status": "today", "owner": "shared"})

    sent = []

    async def fake_dispatch(svc, title, message, url=None, tag=None):
        sent.append((svc, message))
        return {"sent": True, "detail": "mocked"}

    # At 08:00 -> ONLY primary fires with primary + shared
    tz = ZoneInfo("America/New_York")
    asyncio.run(run_scheduled_notifications_tick(now_override=datetime(2026, 12, 30, 8, 2, tzinfo=tz), dispatcher=fake_dispatch))
    assert len(sent) == 1
    assert sent[0][0] == "mobile_app_primary"
    assert "Primary errand" in sent[0][1]
    assert "Shared errand" in sent[0][1]
    assert "Partner errand" not in sent[0][1]

    # At 09:30 -> ONLY partner fires with partner + shared
    sent.clear()
    asyncio.run(run_scheduled_notifications_tick(now_override=datetime(2026, 12, 30, 9, 32, tzinfo=tz), dispatcher=fake_dispatch))
    assert len(sent) == 1
    assert sent[0][0] == "mobile_app_partner"
    assert "Partner errand" in sent[0][1]
    assert "Shared errand" in sent[0][1]
    assert "Primary errand" not in sent[0][1]

    # Overflow phrasing uses "(and X more)"
    for i in range(5):
        client.post(
            "/api/tasks",
            json={"title": f"Night ess {i}", "status": "today", "owner": "primary", "is_essential": True, "essential_time": "evening"},
        )
    with get_conn() as conn:
        _title, msg = compose_evening_digest(conn, "America/New_York", target="primary")
    assert "(and 2 more)" in msg

    # Creating a chore with is_top3=True persists the Anchor pin
    pinned_chore = client.post(
        "/api/chores",
        json={"title": "Clean stove", "room": "Kitchen", "is_top3": True},
    ).json()
    assert pinned_chore["is_top3"] is True


def test_chore_pin_tomorrow_skips_evening_and_anchors_tomorrow(client):
    from linen.backend.db import get_conn
    from linen.backend.services import compose_evening_digest, compose_morning_digest, local_today

    for task in client.get("/api/tasks").json():
        client.delete(f"/api/tasks/{task['id']}")
    for chore in client.get("/api/chores").json():
        client.delete(f"/api/chores/{chore['id']}")
    for rt in client.get("/api/routines").json():
        client.delete(f"/api/routines/{rt['id']}")

    today = local_today("America/New_York")
    today_str = today.isoformat()
    tomorrow_str = (today + timedelta(days=1)).isoformat()

    chore = client.post(
        "/api/chores",
        json={
            "title": "Deep clean pantry",
            "room": "Kitchen",
            "owner": "primary",
            "is_essential": True,
            "essential_time": "anytime",
            "next_due_date": today_str,
        },
    ).json()
    assert chore["freshness_state"] == "ready"

    with get_conn() as conn:
        evening_before = compose_evening_digest(conn, "America/New_York", target="primary")
    assert evening_before is not None
    assert "Deep clean pantry" in evening_before[1]

    # Pin for tomorrow: moves off today, skips tonight's wind-down, preserves Anchor pin
    patched = client.patch(
        f"/api/chores/{chore['id']}",
        json={"next_due_date": tomorrow_str, "is_top3": True},
    ).json()
    assert patched["freshness_state"] == "soon"
    assert patched["status_label"] == "Due tomorrow"
    assert patched["is_top3"] is True

    with get_conn() as conn:
        evening_after = compose_evening_digest(conn, "America/New_York", target="primary")
    assert evening_after is None or "Deep clean pantry" not in evening_after[1]

    # Simulate tomorrow morning arriving (due date == today, is_top3 still True)
    client.patch(f"/api/chores/{chore['id']}", json={"next_due_date": today_str})
    with get_conn() as conn:
        morning_tomorrow = compose_morning_digest(conn, "America/New_York", target="primary")
    assert morning_tomorrow is not None
    assert "Anchors:" in morning_tomorrow[1]
    assert "Deep clean pantry" in morning_tomorrow[1]
