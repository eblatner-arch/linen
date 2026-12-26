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
    assert pe["url"] == "https://tasks.example.com?tab=chores"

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
    asyncio.run(maybe_send_handoff(s, "task", "Own task", "primary", None, False, "today", fake_dispatch))
    assert len(sent_log) == 2

    asyncio.run(maybe_send_handoff(s, "task", "Call plumber", "partner", "primary", False, "today", fake_dispatch))
    assert len(sent_log) == 3
    assert sent_log[-1][0] == "mobile_app_partner"

    asyncio.run(maybe_send_handoff(s, "task", "Pick up flowers", "primary", "partner", False, "today", fake_dispatch))
    assert len(sent_log) == 4
    assert sent_log[-1][0] == "mobile_app_primary"

    asyncio.run(maybe_send_handoff(s, "Groceries", "Berries", "shared", None, True, "lists", fake_dispatch))
    assert len(sent_log) == 5
    assert sent_log[-1][3] == "https://tasks.example.com?tab=lists"
