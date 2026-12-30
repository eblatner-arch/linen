"""FastAPI entrypoint for Linen — Daily Rhythm & Home."""

from __future__ import annotations

import asyncio
import json
import logging
import mimetypes
from contextlib import asynccontextmanager
from datetime import timedelta
from pathlib import Path
from typing import Any

from fastapi import FastAPI, HTTPException, Query, Request
from fastapi.responses import FileResponse, JSONResponse, StreamingResponse

from .config import validate_timezone
from .db import get_conn, init_db
from .models import (
    AiCommitDumpRequest,
    AiParseDumpRequest,
    AiTestRequest,
    BatchDumpCreate,
    ChoreCompleteRequest,
    ChoreCreate,
    ChorePatch,
    FocusSessionCreate,
    FocusSessionPatch,
    ListCreate,
    ListItemCreate,
    ListItemPatch,
    ListPatch,
    MoveToListRequest,
    NotifyNudgeRequest,
    NotifyPreviewRequest,
    NotifyTestRequest,
    PromoteChoreRequest,
    PushSubscribeRequest,
    PushTestRequest,
    RoomRenameRequest,
    RoutineCreate,
    RoutinePatch,
    RoutineStepCreate,
    RoutineStepPatch,
    SettingsPatch,
    SubtaskCreate,
    SubtaskPatch,
    TaskCreate,
    TaskPatch,
)
from .gemini_service import (
    ALLOWED_MODELS,
    DEFAULT_GEMINI_MODEL,
    ai_suggest_micro_steps,
    parse_brain_dump,
    test_gemini_connection,
)
from .recurrence import (
    compute_next_occurrence,
    legacy_columns_from_recurrence,
    normalize_recurrence,
)
from .services import (
    EventBroker,
    build_bootstrap,
    build_notification_url,
    compose_evening_digest,
    compose_morning_digest,
    compute_next_due_date,
    day_key_for_routine,
    dispatch_to_target,
    enrich_chore,
    ensure_vapid_keys,
    fetch_chores,
    fetch_lists,
    fetch_push_subscriptions,
    fetch_routines,
    fetch_tasks,
    fetch_today_focus_minutes,
    get_configured_rooms,
    get_settings_dict,
    get_vapid_subject,
    local_now,
    local_today,
    maybe_send_handoff,
    parse_hhmm,
    parse_rooms_list,
    pick_one_suggestion,
    resolve_actor,
    run_scheduled_notifications_tick,
    sanitize_settings_for_client,
    send_ha_notification,
    send_web_push_subscription,
    send_web_push_to_member,
    suggest_micro_steps,
)

broker = EventBroker()
logger = logging.getLogger("linen")
FRONTEND_DIST = Path(__file__).resolve().parent.parent / "frontend" / "dist"


async def _notification_loop() -> None:
    while True:
        try:
            await run_scheduled_notifications_tick()
        except Exception as exc:
            logger.warning("Scheduled notification tick failed: %s", exc)
        await asyncio.sleep(30)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    init_db()
    with get_conn() as conn:
        ensure_vapid_keys(conn)
    task = asyncio.create_task(_notification_loop())
    try:
        yield
    finally:
        task.cancel()
        try:
            await task
        except asyncio.CancelledError:
            pass


app = FastAPI(title="Linen — Daily Rhythm & Home", version="1.9.5", lifespan=lifespan)


def _current_user(request: Request, settings: dict[str, str]) -> dict[str, Any]:
    return resolve_actor(request.headers.get("cf-access-authenticated-user-email"), settings)


def _tz(conn) -> str:
    return get_settings_dict(conn).get("timezone") or "America/New_York"


async def _emit(entity: str) -> None:
    await broker.publish("change", {"entity": entity})


# ---------- Health, Bootstrap & Live Events ----------


@app.get("/api/health")
def health() -> dict[str, Any]:
    with get_conn() as conn:
        tz_name = _tz(conn)
        return {
            "status": "ok",
            "version": app.version,
            "timezone": tz_name,
            "server_time": local_now(tz_name).isoformat(timespec="seconds"),
        }


@app.get("/api/bootstrap")
def bootstrap(request: Request) -> dict[str, Any]:
    with get_conn() as conn:
        settings = get_settings_dict(conn)
        return build_bootstrap(conn, current_user=_current_user(request, settings))


@app.get("/api/events")
async def sse_events(request: Request):
    queue = broker.subscribe()

    async def stream():
        try:
            yield "retry: 3000\n\n"
            while True:
                if await request.is_disconnected():
                    break
                try:
                    msg = await asyncio.wait_for(queue.get(), timeout=25.0)
                    yield f"event: update\ndata: {msg}\n\n"
                except asyncio.TimeoutError:
                    yield ": keepalive\n\n"
        finally:
            broker.unsubscribe(queue)

    return StreamingResponse(
        stream(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )


# ---------- Tasks & Brain Dump ----------


@app.get("/api/tasks")
def list_tasks(status: str | None = None, owner: str | None = None) -> list[dict[str, Any]]:
    with get_conn() as conn:
        return fetch_tasks(conn, status=status, owner=owner)


@app.post("/api/tasks")
async def create_task(body: TaskCreate, request: Request) -> dict[str, Any]:
    with get_conn() as conn:
        tz_name = _tz(conn)
        now_iso = local_now(tz_name).isoformat(timespec="seconds")
        due_date = body.due_date or (local_today(tz_name).isoformat() if body.status == "today" else None)
        max_sort = conn.execute(
            "SELECT COALESCE(MAX(sort_order), 0) AS m FROM tasks WHERE status = ?",
            (body.status,),
        ).fetchone()["m"]
        completed_at = now_iso if body.status == "done" else None
        rec = normalize_recurrence(body.recurrence.model_dump()) if body.recurrence else None
        rec_json = json.dumps(rec) if rec else None
        cur = conn.execute(
            """INSERT INTO tasks
               (title, notes, status, is_top3, is_essential, essential_time, energy, est_minutes, owner, due_date, recurrence_json, sort_order, completed_at, created_at, updated_at, is_sample)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)""",
            (
                body.title.strip(),
                body.notes.strip(),
                body.status,
                1 if body.is_top3 and body.status == "today" else 0,
                1 if body.is_essential else 0,
                body.essential_time if body.is_essential else "anytime",
                body.energy,
                body.est_minutes,
                body.owner,
                due_date,
                rec_json,
                int(max_sort) + 1,
                completed_at,
                now_iso,
                now_iso,
            ),
        )
        tid = cur.lastrowid
        for idx, sub_title in enumerate(body.subtasks):
            clean_sub = sub_title.strip()
            if clean_sub:
                conn.execute(
                    "INSERT INTO subtasks(task_id, title, is_done, sort_order) VALUES (?, ?, 0, ?)",
                    (tid, clean_sub, idx + 1),
                )
        created = [t for t in fetch_tasks(conn) if t["id"] == tid][0]
        settings = get_settings_dict(conn)
    await _emit("tasks")
    try:
        await maybe_send_handoff(
            settings,
            "task",
            created["title"],
            created["owner"],
            None,
            False,
            "today",
            actor_member=_current_user(request, settings)["member"],
        )
    except Exception as exc:
        logger.warning("Handoff notification failed: %s", exc)
    return created


@app.post("/api/tasks/batch-dump")
async def batch_dump(body: BatchDumpCreate) -> dict[str, Any]:
    lines = []
    for raw in body.text.splitlines():
        cleaned = raw.strip().lstrip("-*•·").strip()
        if cleaned:
            lines.append(cleaned[:240])
    if not lines:
        raise HTTPException(status_code=400, detail="Nothing to capture yet.")

    created_ids: list[int] = []
    with get_conn() as conn:
        tz_name = _tz(conn)
        now_iso = local_now(tz_name).isoformat(timespec="seconds")
        max_sort = conn.execute(
            "SELECT COALESCE(MAX(sort_order), 0) AS m FROM tasks WHERE status = 'inbox'"
        ).fetchone()["m"]
        for idx, line in enumerate(lines):
            cur = conn.execute(
                """INSERT INTO tasks
                   (title, notes, status, is_top3, energy, est_minutes, owner, sort_order, created_at, updated_at, is_sample)
                   VALUES (?, '', 'inbox', 0, ?, 15, ?, ?, ?, ?, 0)""",
                (line, body.energy, body.owner, int(max_sort) + idx + 1, now_iso, now_iso),
            )
            created_ids.append(cur.lastrowid)
        all_tasks = fetch_tasks(conn, status="inbox")
        created = [t for t in all_tasks if t["id"] in set(created_ids)]
    await _emit("tasks")
    return {"count": len(created), "tasks": created}


@app.patch("/api/tasks/{task_id}")
async def update_task(task_id: int, body: TaskPatch, request: Request) -> dict[str, Any]:
    with get_conn() as conn:
        existing = conn.execute("SELECT * FROM tasks WHERE id = ?", (task_id,)).fetchone()
        if not existing:
            raise HTTPException(status_code=404, detail="Task not found")
        tz_name = _tz(conn)
        now_iso = local_now(tz_name).isoformat(timespec="seconds")
        data = body.model_dump(exclude_unset=True)

        title = data.get("title", existing["title"]).strip() if "title" in data else existing["title"]
        notes = data.get("notes", existing["notes"]).strip() if "notes" in data else existing["notes"]
        status = data.get("status", existing["status"])
        is_top3 = int(bool(data["is_top3"])) if "is_top3" in data else int(existing["is_top3"])
        is_essential = int(bool(data["is_essential"])) if "is_essential" in data else int(existing["is_essential"])
        essential_time = (
            data.get("essential_time") or existing["essential_time"] or "anytime"
            if is_essential
            else "anytime"
        )
        energy = data.get("energy", existing["energy"])
        est_minutes = data.get("est_minutes", existing["est_minutes"])
        owner = data.get("owner", existing["owner"])
        due_date = data.get("due_date", existing["due_date"])
        sort_order = data.get("sort_order", existing["sort_order"])
        if data.get("clear_recurrence"):
            rec_json = None
        elif "recurrence" in data and body.recurrence is not None:
            rec_norm = normalize_recurrence(body.recurrence.model_dump())
            rec_json = json.dumps(rec_norm) if rec_norm else None
        else:
            rec_json = existing["recurrence_json"]

        if status != "today":
            is_top3 = 0
        if status == "done":
            completed_at = existing["completed_at"] or now_iso
        else:
            completed_at = None

        conn.execute(
            """UPDATE tasks
               SET title=?, notes=?, status=?, is_top3=?, is_essential=?, essential_time=?, energy=?, est_minutes=?,
                   owner=?, due_date=?, recurrence_json=?, sort_order=?, completed_at=?, updated_at=?
               WHERE id=?""",
            (title, notes, status, is_top3, is_essential, essential_time, energy, est_minutes, owner, due_date, rec_json, sort_order, completed_at, now_iso, task_id),
        )

        # When unchecking a completed task, remove its still-open spawned duplicate
        prev_spawned_id = existing["spawned_task_id"]
        if existing["status"] == "done" and status != "done" and prev_spawned_id:
            conn.execute(
                "DELETE FROM tasks WHERE id = ? AND status != 'done'",
                (prev_spawned_id,),
            )
            conn.execute(
                "UPDATE tasks SET spawned_task_id = NULL WHERE id = ?",
                (task_id,),
            )
            prev_spawned_id = None

        # Auto-spawn next occurrence when a repeating task transitions to done
        spawned_id = None
        if status == "done" and existing["status"] != "done" and rec_json:
            try:
                rec_parsed = normalize_recurrence(json.loads(rec_json))
            except (ValueError, TypeError):
                rec_parsed = None
            if rec_parsed:
                next_due = compute_next_occurrence(rec_parsed, local_today(tz_name), inclusive=False)
                next_due_str = next_due.isoformat()
                # Guard against duplicates (existing open spawn or identical open task)
                existing_open = None
                if prev_spawned_id:
                    existing_open = conn.execute(
                        "SELECT id FROM tasks WHERE id = ? AND status != 'done'",
                        (prev_spawned_id,),
                    ).fetchone()
                if not existing_open:
                    existing_open = conn.execute(
                        """SELECT id FROM tasks
                           WHERE status != 'done' AND lower(title) = lower(?) AND due_date = ? AND recurrence_json = ?
                           LIMIT 1""",
                        (title, next_due_str, rec_json),
                    ).fetchone()
                if not existing_open:
                    max_sort = conn.execute(
                        "SELECT COALESCE(MAX(sort_order), 0) AS m FROM tasks WHERE status = 'today'"
                    ).fetchone()["m"]
                    cur_next = conn.execute(
                        """INSERT INTO tasks
                           (title, notes, status, is_top3, is_essential, essential_time, energy, est_minutes, owner, due_date, recurrence_json, sort_order, created_at, updated_at, is_sample)
                           VALUES (?, ?, 'today', 0, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)""",
                        (title, notes, is_essential, essential_time, energy, est_minutes, owner, next_due_str, rec_json, int(max_sort) + 1, now_iso, now_iso),
                    )
                    spawned_id = cur_next.lastrowid
                    conn.execute(
                        "UPDATE tasks SET spawned_task_id = ? WHERE id = ?",
                        (spawned_id, task_id),
                    )
                    orig_subs = conn.execute(
                        "SELECT title, sort_order FROM subtasks WHERE task_id = ? ORDER BY sort_order ASC, id ASC",
                        (task_id,),
                    ).fetchall()
                    for s in orig_subs:
                        conn.execute(
                            "INSERT INTO subtasks(task_id, title, is_done, sort_order) VALUES (?, ?, 0, ?)",
                            (spawned_id, s["title"], s["sort_order"]),
                        )

        updated = [t for t in fetch_tasks(conn) if t["id"] == task_id][0]
        if spawned_id is not None:
            updated["next_task_id"] = spawned_id
        prev_owner = existing["owner"]
        settings = get_settings_dict(conn)
    await _emit("tasks")
    try:
        await maybe_send_handoff(
            settings,
            "task",
            updated["title"],
            updated["owner"],
            prev_owner,
            False,
            "today",
            actor_member=_current_user(request, settings)["member"],
        )
    except Exception as exc:
        logger.warning("Handoff notification failed: %s", exc)
    return updated


@app.delete("/api/tasks/{task_id}")
async def delete_task(task_id: int) -> dict[str, Any]:
    with get_conn() as conn:
        cur = conn.execute("DELETE FROM tasks WHERE id = ?", (task_id,))
        if cur.rowcount == 0:
            raise HTTPException(status_code=404, detail="Task not found")
    await _emit("tasks")
    return {"deleted": True, "id": task_id}


@app.post("/api/tasks/sweep-stale")
async def sweep_stale_tasks() -> dict[str, Any]:
    with get_conn() as conn:
        tz_name = _tz(conn)
        today_str = local_today(tz_name).isoformat()
        now_iso = local_now(tz_name).isoformat(timespec="seconds")
        rows = conn.execute(
            """SELECT id FROM tasks
               WHERE status = 'today' AND due_date IS NOT NULL AND due_date < ?""",
            (today_str,),
        ).fetchall()
        ids = [r["id"] for r in rows]
        if ids:
            placeholders = ",".join("?" for _ in ids)
            conn.execute(
                f"""UPDATE tasks
                    SET status = 'inbox', is_top3 = 0, due_date = NULL, updated_at = ?
                    WHERE id IN ({placeholders})""",
                [now_iso, *ids],
            )
    if ids:
        await _emit("tasks")
    return {"swept": len(ids), "ids": ids}


@app.post("/api/tasks/{task_id}/auto-breakdown")
async def auto_breakdown_task(task_id: int) -> dict[str, Any]:
    with get_conn() as conn:
        task = conn.execute("SELECT id, title, notes FROM tasks WHERE id = ?", (task_id,)).fetchone()
        if not task:
            raise HTTPException(status_code=404, detail="Task not found")
        settings = get_settings_dict(conn)
        existing = {
            r["title"].strip().lower()
            for r in conn.execute("SELECT title FROM subtasks WHERE task_id = ?", (task_id,)).fetchall()
        }
        max_sort = conn.execute(
            "SELECT COALESCE(MAX(sort_order), 0) AS m FROM subtasks WHERE task_id = ?",
            (task_id,),
        ).fetchone()["m"]
        task_title = task["title"]
        task_notes = task["notes"] or ""

    gemini_key = (settings.get("gemini_api_key") or "").strip()
    gemini_model = settings.get("gemini_model") or DEFAULT_GEMINI_MODEL
    steps: list[str] = []
    source = "local"
    if gemini_key:
        ai_steps = await ai_suggest_micro_steps(gemini_key, gemini_model, task_title, task_notes)
        if ai_steps:
            steps = ai_steps
            source = "gemini"
    if not steps:
        steps = suggest_micro_steps(task_title)

    with get_conn() as conn:
        added = 0
        for step in steps:
            if step.strip().lower() in existing:
                continue
            added += 1
            conn.execute(
                "INSERT INTO subtasks(task_id, title, is_done, sort_order) VALUES (?, ?, 0, ?)",
                (task_id, step, int(max_sort) + added),
            )
        updated = [t for t in fetch_tasks(conn) if t["id"] == task_id][0]
    await _emit("tasks")
    return {"added": added, "source": source, "task": updated}


@app.post("/api/tasks/{task_id}/push-tomorrow")
async def push_tomorrow(task_id: int) -> dict[str, Any]:
    with get_conn() as conn:
        existing = conn.execute("SELECT * FROM tasks WHERE id = ?", (task_id,)).fetchone()
        if not existing:
            raise HTTPException(status_code=404, detail="Task not found")
        tz_name = _tz(conn)
        now_iso = local_now(tz_name).isoformat(timespec="seconds")
        tomorrow = (local_today(tz_name) + timedelta(days=1)).isoformat()
        conn.execute(
            """UPDATE tasks
               SET status='inbox', is_top3=0, due_date=?, completed_at=NULL, updated_at=?
               WHERE id=?""",
            (tomorrow, now_iso, task_id),
        )
        updated = [t for t in fetch_tasks(conn) if t["id"] == task_id][0]
    await _emit("tasks")
    return updated


@app.post("/api/tasks/{task_id}/promote-chore")
async def promote_task_to_chore(task_id: int, body: PromoteChoreRequest) -> dict[str, Any]:
    with get_conn() as conn:
        existing = conn.execute("SELECT * FROM tasks WHERE id = ?", (task_id,)).fetchone()
        if not existing:
            raise HTTPException(status_code=404, detail="Task not found")
        tz_name = _tz(conn)
        now_iso = local_now(tz_name).isoformat(timespec="seconds")
        today = local_today(tz_name)
        rec = normalize_recurrence(
            body.recurrence.model_dump() if body.recurrence else None,
            fallback_cadence_type=body.cadence_type,
            fallback_interval_days=body.interval_days,
            fallback_weekdays=body.weekdays,
        )
        cad_type, interval_days, wdays = legacy_columns_from_recurrence(rec)
        next_due = (
            compute_next_occurrence(rec, today, inclusive=True)
            if rec["mode"] != "after_completion"
            else today
        )
        cur = conn.execute(
            """INSERT INTO chores
               (title, room, notes, cadence_type, interval_days, weekdays_json, energy, est_minutes, owner, next_due_date, recurrence_json, is_active, created_at, is_sample)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, 0)""",
            (
                existing["title"],
                body.room.strip() or "General",
                existing["notes"] or "",
                cad_type,
                interval_days,
                json.dumps(wdays),
                existing["energy"],
                existing["est_minutes"] or 10,
                body.owner or existing["owner"],
                next_due.isoformat(),
                json.dumps(rec),
                now_iso,
            ),
        )
        chore_row = conn.execute("SELECT * FROM chores WHERE id = ?", (cur.lastrowid,)).fetchone()
        conn.execute("DELETE FROM tasks WHERE id = ?", (task_id,))
        chore = enrich_chore(chore_row, tz_name)
    await _emit("chores")
    return {"chore": chore, "removed_task_id": task_id}


@app.post("/api/tasks/{task_id}/move-to-list")
async def move_task_to_list(task_id: int, body: MoveToListRequest) -> dict[str, Any]:
    with get_conn() as conn:
        task = conn.execute("SELECT * FROM tasks WHERE id = ?", (task_id,)).fetchone()
        if not task:
            raise HTTPException(status_code=404, detail="Task not found")
        lst = conn.execute("SELECT * FROM lists WHERE id = ?", (body.list_id,)).fetchone()
        if not lst:
            raise HTTPException(status_code=404, detail="List not found")
        tz_name = _tz(conn)
        now_iso = local_now(tz_name).isoformat(timespec="seconds")
        max_sort = conn.execute(
            "SELECT COALESCE(MAX(sort_order), 0) AS m FROM list_items WHERE list_id = ?",
            (body.list_id,),
        ).fetchone()["m"]
        cur = conn.execute(
            """INSERT INTO list_items(list_id, title, note, owner, is_checked, sort_order, created_at)
               VALUES (?, ?, ?, ?, 0, ?, ?)""",
            (body.list_id, task["title"], task["notes"] or "", task["owner"], int(max_sort) + 1, now_iso),
        )
        if not body.keep_task:
            conn.execute("DELETE FROM tasks WHERE id = ?", (task_id,))
        item = dict(conn.execute("SELECT * FROM list_items WHERE id = ?", (cur.lastrowid,)).fetchone())
        item["is_checked"] = bool(item["is_checked"])
    await _emit("lists")
    return {"item": item, "removed_task_id": None if body.keep_task else task_id}


# ---------- Subtasks ----------


@app.post("/api/tasks/{task_id}/subtasks")
async def add_subtask(task_id: int, body: SubtaskCreate) -> dict[str, Any]:
    with get_conn() as conn:
        task = conn.execute("SELECT id FROM tasks WHERE id = ?", (task_id,)).fetchone()
        if not task:
            raise HTTPException(status_code=404, detail="Task not found")
        max_sort = conn.execute(
            "SELECT COALESCE(MAX(sort_order), 0) AS m FROM subtasks WHERE task_id = ?",
            (task_id,),
        ).fetchone()["m"]
        cur = conn.execute(
            "INSERT INTO subtasks(task_id, title, is_done, sort_order) VALUES (?, ?, 0, ?)",
            (task_id, body.title.strip(), int(max_sort) + 1),
        )
        row = dict(conn.execute("SELECT * FROM subtasks WHERE id = ?", (cur.lastrowid,)).fetchone())
        row["is_done"] = bool(row["is_done"])
    await _emit("tasks")
    return row


@app.patch("/api/subtasks/{subtask_id}")
async def update_subtask(subtask_id: int, body: SubtaskPatch) -> dict[str, Any]:
    with get_conn() as conn:
        existing = conn.execute("SELECT * FROM subtasks WHERE id = ?", (subtask_id,)).fetchone()
        if not existing:
            raise HTTPException(status_code=404, detail="Subtask not found")
        data = body.model_dump(exclude_unset=True)
        title = data["title"].strip() if "title" in data else existing["title"]
        is_done = int(bool(data["is_done"])) if "is_done" in data else int(existing["is_done"])
        sort_order = data.get("sort_order", existing["sort_order"])
        conn.execute(
            "UPDATE subtasks SET title=?, is_done=?, sort_order=? WHERE id=?",
            (title, is_done, sort_order, subtask_id),
        )
        row = dict(conn.execute("SELECT * FROM subtasks WHERE id = ?", (subtask_id,)).fetchone())
        row["is_done"] = bool(row["is_done"])
    await _emit("tasks")
    return row


@app.delete("/api/subtasks/{subtask_id}")
async def delete_subtask(subtask_id: int) -> dict[str, Any]:
    with get_conn() as conn:
        cur = conn.execute("DELETE FROM subtasks WHERE id = ?", (subtask_id,))
        if cur.rowcount == 0:
            raise HTTPException(status_code=404, detail="Subtask not found")
    await _emit("tasks")
    return {"deleted": True, "id": subtask_id}


# ---------- Decision Helper ----------


@app.get("/api/pick-one")
def pick_one(
    energy: str | None = None,
    owner: str | None = None,
    exclude: str | None = Query(default=None, description="Comma-separated keys like task:1,chore:2"),
) -> dict[str, Any]:
    exclude_keys = {k.strip() for k in (exclude or "").split(",") if k.strip()}
    with get_conn() as conn:
        tz_name = _tz(conn)
        item = pick_one_suggestion(conn, tz_name, energy=energy, owner=owner, exclude_keys=exclude_keys)
        return {"item": item}


# ---------- Chores ----------


@app.get("/api/chores")
def list_chores(include_inactive: bool = False) -> list[dict[str, Any]]:
    with get_conn() as conn:
        return fetch_chores(conn, _tz(conn), include_inactive=include_inactive)


@app.post("/api/chores")
async def create_chore(body: ChoreCreate, request: Request) -> dict[str, Any]:
    with get_conn() as conn:
        tz_name = _tz(conn)
        now_iso = local_now(tz_name).isoformat(timespec="seconds")
        today = local_today(tz_name)
        rec = normalize_recurrence(
            body.recurrence.model_dump() if body.recurrence else None,
            fallback_cadence_type=body.cadence_type,
            fallback_interval_days=body.interval_days,
            fallback_weekdays=body.weekdays,
        )
        cad_type, interval_days, wdays = legacy_columns_from_recurrence(rec)
        if body.next_due_date:
            next_due = _safe_date(body.next_due_date, tz_name) or today
        elif rec["mode"] == "after_completion":
            next_due = today
        else:
            next_due = compute_next_occurrence(rec, today, inclusive=True)
        cur = conn.execute(
            """INSERT INTO chores
               (title, room, notes, cadence_type, interval_days, weekdays_json, energy, est_minutes, owner, next_due_date, recurrence_json, is_top3, is_essential, essential_time, is_active, created_at, is_sample)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, 0)""",
            (
                body.title.strip(),
                body.room.strip() or "General",
                body.notes.strip(),
                cad_type,
                interval_days,
                json.dumps(wdays),
                body.energy,
                body.est_minutes,
                body.owner,
                next_due.isoformat(),
                json.dumps(rec),
                1 if body.is_top3 else 0,
                1 if body.is_essential else 0,
                body.essential_time if body.is_essential else "anytime",
                now_iso,
            ),
        )
        row = conn.execute("SELECT * FROM chores WHERE id = ?", (cur.lastrowid,)).fetchone()
        chore = enrich_chore(row, tz_name)
        settings = get_settings_dict(conn)
    await _emit("chores")
    try:
        await maybe_send_handoff(
            settings,
            "chore",
            chore["title"],
            chore["owner"],
            None,
            False,
            "chores",
            actor_member=_current_user(request, settings)["member"],
        )
    except Exception as exc:
        logger.warning("Handoff notification failed: %s", exc)
    return chore


@app.patch("/api/chores/{chore_id}")
async def update_chore(chore_id: int, body: ChorePatch, request: Request) -> dict[str, Any]:
    with get_conn() as conn:
        existing = conn.execute("SELECT * FROM chores WHERE id = ?", (chore_id,)).fetchone()
        if not existing:
            raise HTTPException(status_code=404, detail="Chore not found")
        tz_name = _tz(conn)
        data = body.model_dump(exclude_unset=True)
        title = data["title"].strip() if "title" in data else existing["title"]
        room = data["room"].strip() if "room" in data else existing["room"]
        notes = data["notes"].strip() if "notes" in data else existing["notes"]
        if "recurrence" in data and body.recurrence is not None:
            rec = normalize_recurrence(body.recurrence.model_dump())
            cadence_type, interval_days, wdays = legacy_columns_from_recurrence(rec)
            weekdays_json = json.dumps(wdays)
            rec_json = json.dumps(rec)
            rec_changed = True
        else:
            cadence_type = data.get("cadence_type", existing["cadence_type"])
            interval_days = data.get("interval_days", existing["interval_days"])
            if "weekdays" in data and data["weekdays"] is not None:
                wdays = sorted({int(d) % 7 for d in data["weekdays"]})
                weekdays_json = json.dumps(wdays)
            else:
                weekdays_json = existing["weekdays_json"]
                wdays = json.loads(weekdays_json or "[]")
            rec_changed = any(k in data for k in ("cadence_type", "interval_days", "weekdays"))
            existing_rec_raw = json.loads(existing["recurrence_json"]) if existing["recurrence_json"] else None
            rec = normalize_recurrence(
                None if rec_changed else existing_rec_raw,
                fallback_cadence_type=cadence_type,
                fallback_interval_days=interval_days,
                fallback_weekdays=wdays,
            )
            rec_json = json.dumps(rec)

        energy = data.get("energy", existing["energy"])
        est_minutes = data.get("est_minutes", existing["est_minutes"])
        owner = data.get("owner", existing["owner"])
        is_top3 = int(bool(data["is_top3"])) if "is_top3" in data else int(existing["is_top3"])
        is_essential = int(bool(data["is_essential"])) if "is_essential" in data else int(existing["is_essential"])
        essential_time = (
            data.get("essential_time") or existing["essential_time"] or "anytime"
            if is_essential
            else "anytime"
        )
        is_active = int(bool(data["is_active"])) if "is_active" in data else int(existing["is_active"])

        # Recalculate next_due_date if explicitly supplied or cadence changed
        next_due = existing["next_due_date"]
        if "next_due_date" in data and data["next_due_date"]:
            parsed = _safe_date(data["next_due_date"], tz_name)
            if parsed:
                next_due = parsed.isoformat()
        elif rec_changed:
            ref = local_today(tz_name)
            if existing["last_completed_at"]:
                ref = _safe_date(existing["last_completed_at"], tz_name) or ref
                next_due = compute_next_occurrence(rec, ref, inclusive=False).isoformat()
            else:
                next_due = (
                    compute_next_occurrence(rec, ref, inclusive=True).isoformat()
                    if rec["mode"] != "after_completion"
                    else ref.isoformat()
                )

        conn.execute(
            """UPDATE chores
               SET title=?, room=?, notes=?, cadence_type=?, interval_days=?, weekdays_json=?,
                   energy=?, est_minutes=?, owner=?, next_due_date=?, recurrence_json=?, is_top3=?, is_essential=?, essential_time=?, is_active=?
               WHERE id=?""",
            (title, room, notes, cadence_type, interval_days, weekdays_json, energy, est_minutes, owner, next_due, rec_json, is_top3, is_essential, essential_time, is_active, chore_id),
        )
        row = conn.execute("SELECT * FROM chores WHERE id = ?", (chore_id,)).fetchone()
        chore = enrich_chore(row, tz_name)
        prev_owner = existing["owner"]
        settings = get_settings_dict(conn)
    await _emit("chores")
    try:
        await maybe_send_handoff(
            settings,
            "chore",
            chore["title"],
            chore["owner"],
            prev_owner,
            False,
            "chores",
            actor_member=_current_user(request, settings)["member"],
        )
    except Exception as exc:
        logger.warning("Handoff notification failed: %s", exc)
    return chore


def _safe_date(iso_str: str, tz_name: str):
    from .services import _parse_iso_date
    return _parse_iso_date(iso_str, tz_name)


@app.delete("/api/chores/{chore_id}")
async def delete_chore(chore_id: int) -> dict[str, Any]:
    with get_conn() as conn:
        cur = conn.execute("DELETE FROM chores WHERE id = ?", (chore_id,))
        if cur.rowcount == 0:
            raise HTTPException(status_code=404, detail="Chore not found")
    await _emit("chores")
    return {"deleted": True, "id": chore_id}


@app.post("/api/chores/{chore_id}/complete")
async def complete_chore(chore_id: int, body: ChoreCompleteRequest | None = None) -> dict[str, Any]:
    req = body or ChoreCompleteRequest()
    with get_conn() as conn:
        existing = conn.execute("SELECT * FROM chores WHERE id = ?", (chore_id,)).fetchone()
        if not existing:
            raise HTTPException(status_code=404, detail="Chore not found")
        tz_name = _tz(conn)
        now = local_now(tz_name)
        now_iso = now.isoformat(timespec="seconds")
        wdays = json.loads(existing["weekdays_json"] or "[]")
        raw_rec = json.loads(existing["recurrence_json"]) if existing["recurrence_json"] else None
        rec = normalize_recurrence(raw_rec, existing["cadence_type"], existing["interval_days"], wdays)
        next_due = compute_next_occurrence(rec, now.date(), inclusive=False)
        conn.execute(
            "INSERT INTO chore_logs(chore_id, completed_at, completed_by) VALUES (?, ?, ?)",
            (chore_id, now_iso, req.completed_by),
        )
        conn.execute(
            """UPDATE chores
               SET last_completed_at=?, last_completed_by=?, next_due_date=?, is_top3=0
               WHERE id=?""",
            (now_iso, req.completed_by, next_due.isoformat(), chore_id),
        )
        row = conn.execute("SELECT * FROM chores WHERE id = ?", (chore_id,)).fetchone()
        chore = enrich_chore(row, tz_name)
    await _emit("chores")
    return chore


@app.post("/api/chores/{chore_id}/undo")
async def undo_chore(chore_id: int) -> dict[str, Any]:
    with get_conn() as conn:
        existing = conn.execute("SELECT * FROM chores WHERE id = ?", (chore_id,)).fetchone()
        if not existing:
            raise HTTPException(status_code=404, detail="Chore not found")
        tz_name = _tz(conn)
        latest = conn.execute(
            "SELECT * FROM chore_logs WHERE chore_id = ? ORDER BY id DESC LIMIT 1",
            (chore_id,),
        ).fetchone()
        if latest:
            conn.execute("DELETE FROM chore_logs WHERE id = ?", (latest["id"],))
        prev = conn.execute(
            "SELECT * FROM chore_logs WHERE chore_id = ? ORDER BY id DESC LIMIT 1",
            (chore_id,),
        ).fetchone()
        wdays = json.loads(existing["weekdays_json"] or "[]")
        raw_rec = json.loads(existing["recurrence_json"]) if existing["recurrence_json"] else None
        rec = normalize_recurrence(raw_rec, existing["cadence_type"], existing["interval_days"], wdays)
        if prev:
            prev_date = _safe_date(prev["completed_at"], tz_name) or local_today(tz_name)
            next_due = compute_next_occurrence(rec, prev_date, inclusive=False)
            conn.execute(
                "UPDATE chores SET last_completed_at=?, last_completed_by=?, next_due_date=? WHERE id=?",
                (prev["completed_at"], prev["completed_by"], next_due.isoformat(), chore_id),
            )
        else:
            today = local_today(tz_name)
            conn.execute(
                "UPDATE chores SET last_completed_at=NULL, last_completed_by=NULL, next_due_date=? WHERE id=?",
                (today.isoformat(), chore_id),
            )
        row = conn.execute("SELECT * FROM chores WHERE id = ?", (chore_id,)).fetchone()
        chore = enrich_chore(row, tz_name)
    await _emit("chores")
    return chore


# ---------- Routines ----------


@app.get("/api/routines")
def list_routines() -> list[dict[str, Any]]:
    with get_conn() as conn:
        return fetch_routines(conn, _tz(conn))


@app.post("/api/routines")
async def create_routine(body: RoutineCreate) -> dict[str, Any]:
    with get_conn() as conn:
        tz_name = _tz(conn)
        max_sort = conn.execute("SELECT COALESCE(MAX(sort_order), 0) AS m FROM routines").fetchone()["m"]
        cur = conn.execute(
            "INSERT INTO routines(name, time_of_day, owner, sort_order, is_sample) VALUES (?, ?, ?, ?, 0)",
            (body.name.strip(), body.time_of_day, body.owner, int(max_sort) + 1),
        )
        rid = cur.lastrowid
        for idx, st in enumerate(body.steps):
            clean = st.strip()
            if clean:
                conn.execute(
                    "INSERT INTO routine_steps(routine_id, title, est_minutes, sort_order) VALUES (?, ?, 3, ?)",
                    (rid, clean, idx + 1),
                )
        created = [r for r in fetch_routines(conn, tz_name) if r["id"] == rid][0]
    await _emit("routines")
    return created


@app.patch("/api/routines/{routine_id}")
async def update_routine(routine_id: int, body: RoutinePatch) -> dict[str, Any]:
    with get_conn() as conn:
        existing = conn.execute("SELECT * FROM routines WHERE id = ?", (routine_id,)).fetchone()
        if not existing:
            raise HTTPException(status_code=404, detail="Routine not found")
        tz_name = _tz(conn)
        data = body.model_dump(exclude_unset=True)
        conn.execute(
            "UPDATE routines SET name=?, time_of_day=?, owner=?, sort_order=? WHERE id=?",
            (
                data["name"].strip() if "name" in data else existing["name"],
                data.get("time_of_day", existing["time_of_day"]),
                data.get("owner", existing["owner"]),
                data.get("sort_order", existing["sort_order"]),
                routine_id,
            ),
        )
        updated = [r for r in fetch_routines(conn, tz_name) if r["id"] == routine_id][0]
    await _emit("routines")
    return updated


@app.delete("/api/routines/{routine_id}")
async def delete_routine(routine_id: int) -> dict[str, Any]:
    with get_conn() as conn:
        cur = conn.execute("DELETE FROM routines WHERE id = ?", (routine_id,))
        if cur.rowcount == 0:
            raise HTTPException(status_code=404, detail="Routine not found")
    await _emit("routines")
    return {"deleted": True, "id": routine_id}


@app.post("/api/routines/{routine_id}/steps")
async def add_routine_step(routine_id: int, body: RoutineStepCreate) -> dict[str, Any]:
    with get_conn() as conn:
        if not conn.execute("SELECT id FROM routines WHERE id = ?", (routine_id,)).fetchone():
            raise HTTPException(status_code=404, detail="Routine not found")
        max_sort = conn.execute(
            "SELECT COALESCE(MAX(sort_order), 0) AS m FROM routine_steps WHERE routine_id = ?",
            (routine_id,),
        ).fetchone()["m"]
        cur = conn.execute(
            "INSERT INTO routine_steps(routine_id, title, est_minutes, sort_order) VALUES (?, ?, ?, ?)",
            (routine_id, body.title.strip(), body.est_minutes, int(max_sort) + 1),
        )
        row = dict(conn.execute("SELECT * FROM routine_steps WHERE id = ?", (cur.lastrowid,)).fetchone())
        row["is_done"] = False
    await _emit("routines")
    return row


@app.patch("/api/routine-steps/{step_id}")
async def update_routine_step(step_id: int, body: RoutineStepPatch) -> dict[str, Any]:
    with get_conn() as conn:
        existing = conn.execute("SELECT * FROM routine_steps WHERE id = ?", (step_id,)).fetchone()
        if not existing:
            raise HTTPException(status_code=404, detail="Routine step not found")
        data = body.model_dump(exclude_unset=True)
        conn.execute(
            "UPDATE routine_steps SET title=?, est_minutes=?, sort_order=? WHERE id=?",
            (
                data["title"].strip() if "title" in data else existing["title"],
                data.get("est_minutes", existing["est_minutes"]),
                data.get("sort_order", existing["sort_order"]),
                step_id,
            ),
        )
        row = dict(conn.execute("SELECT * FROM routine_steps WHERE id = ?", (step_id,)).fetchone())
    await _emit("routines")
    return row


@app.delete("/api/routine-steps/{step_id}")
async def delete_routine_step(step_id: int) -> dict[str, Any]:
    with get_conn() as conn:
        cur = conn.execute("DELETE FROM routine_steps WHERE id = ?", (step_id,))
        if cur.rowcount == 0:
            raise HTTPException(status_code=404, detail="Routine step not found")
    await _emit("routines")
    return {"deleted": True, "id": step_id}


@app.post("/api/routine-steps/{step_id}/toggle")
async def toggle_routine_step(step_id: int) -> dict[str, Any]:
    with get_conn() as conn:
        step = conn.execute(
            """SELECT rs.id, rs.routine_id, r.time_of_day
               FROM routine_steps rs JOIN routines r ON r.id = rs.routine_id
               WHERE rs.id = ?""",
            (step_id,),
        ).fetchone()
        if not step:
            raise HTTPException(status_code=404, detail="Routine step not found")
        tz_name = _tz(conn)
        dk = day_key_for_routine(step["time_of_day"], tz_name)
        existing = conn.execute(
            "SELECT step_id FROM routine_completions WHERE step_id = ? AND day_key = ?",
            (step_id, dk),
        ).fetchone()
        if existing:
            conn.execute(
                "DELETE FROM routine_completions WHERE step_id = ? AND day_key = ?",
                (step_id, dk),
            )
            is_done = False
        else:
            now_iso = local_now(tz_name).isoformat(timespec="seconds")
            conn.execute(
                "INSERT INTO routine_completions(step_id, routine_id, day_key, completed_at) VALUES (?, ?, ?, ?)",
                (step_id, step["routine_id"], dk, now_iso),
            )
            is_done = True
    await _emit("routines")
    return {"step_id": step_id, "routine_id": step["routine_id"], "day_key": dk, "is_done": is_done}


@app.post("/api/routines/{routine_id}/reset-today")
async def reset_routine_today(routine_id: int) -> dict[str, Any]:
    with get_conn() as conn:
        r = conn.execute("SELECT * FROM routines WHERE id = ?", (routine_id,)).fetchone()
        if not r:
            raise HTTPException(status_code=404, detail="Routine not found")
        tz_name = _tz(conn)
        dk = day_key_for_routine(r["time_of_day"], tz_name)
        conn.execute(
            "DELETE FROM routine_completions WHERE routine_id = ? AND day_key = ?",
            (routine_id, dk),
        )
        updated = [item for item in fetch_routines(conn, tz_name) if item["id"] == routine_id][0]
    await _emit("routines")
    return updated


# ---------- Lists ----------


@app.get("/api/lists")
def get_lists() -> list[dict[str, Any]]:
    with get_conn() as conn:
        return fetch_lists(conn)


@app.post("/api/lists")
async def create_list(body: ListCreate) -> dict[str, Any]:
    with get_conn() as conn:
        max_sort = conn.execute("SELECT COALESCE(MAX(sort_order), 0) AS m FROM lists").fetchone()["m"]
        cur = conn.execute(
            "INSERT INTO lists(name, accent, icon, sort_order, is_sample) VALUES (?, ?, ?, ?, 0)",
            (body.name.strip(), body.accent, body.icon, int(max_sort) + 1),
        )
        created = [l for l in fetch_lists(conn) if l["id"] == cur.lastrowid][0]
    await _emit("lists")
    return created


@app.patch("/api/lists/{list_id}")
async def update_list(list_id: int, body: ListPatch) -> dict[str, Any]:
    with get_conn() as conn:
        existing = conn.execute("SELECT * FROM lists WHERE id = ?", (list_id,)).fetchone()
        if not existing:
            raise HTTPException(status_code=404, detail="List not found")
        data = body.model_dump(exclude_unset=True)
        conn.execute(
            "UPDATE lists SET name=?, accent=?, icon=?, sort_order=? WHERE id=?",
            (
                data["name"].strip() if "name" in data else existing["name"],
                data.get("accent", existing["accent"]),
                data.get("icon", existing["icon"]),
                data.get("sort_order", existing["sort_order"]),
                list_id,
            ),
        )
        updated = [l for l in fetch_lists(conn) if l["id"] == list_id][0]
    await _emit("lists")
    return updated


@app.delete("/api/lists/{list_id}")
async def delete_list(list_id: int) -> dict[str, Any]:
    with get_conn() as conn:
        cur = conn.execute("DELETE FROM lists WHERE id = ?", (list_id,))
        if cur.rowcount == 0:
            raise HTTPException(status_code=404, detail="List not found")
    await _emit("lists")
    return {"deleted": True, "id": list_id}


@app.post("/api/lists/{list_id}/items")
async def add_list_item(list_id: int, body: ListItemCreate, request: Request) -> dict[str, Any]:
    with get_conn() as conn:
        list_row = conn.execute("SELECT id, name FROM lists WHERE id = ?", (list_id,)).fetchone()
        if not list_row:
            raise HTTPException(status_code=404, detail="List not found")
        tz_name = _tz(conn)
        now_iso = local_now(tz_name).isoformat(timespec="seconds")
        max_sort = conn.execute(
            "SELECT COALESCE(MAX(sort_order), 0) AS m FROM list_items WHERE list_id = ?",
            (list_id,),
        ).fetchone()["m"]
        cur = conn.execute(
            """INSERT INTO list_items(list_id, title, note, owner, is_checked, sort_order, created_at)
               VALUES (?, ?, ?, ?, 0, ?, ?)""",
            (list_id, body.title.strip(), body.note.strip(), body.owner, int(max_sort) + 1, now_iso),
        )
        row = dict(conn.execute("SELECT * FROM list_items WHERE id = ?", (cur.lastrowid,)).fetchone())
        row["is_checked"] = bool(row["is_checked"])
        settings = get_settings_dict(conn)
    await _emit("lists")
    try:
        await maybe_send_handoff(
            settings,
            list_row["name"],
            row["title"],
            row["owner"],
            None,
            True,
            "lists",
            actor_member=_current_user(request, settings)["member"],
        )
    except Exception as exc:
        logger.warning("Handoff notification failed: %s", exc)
    return row


@app.patch("/api/list-items/{item_id}")
async def update_list_item(item_id: int, body: ListItemPatch) -> dict[str, Any]:
    with get_conn() as conn:
        existing = conn.execute("SELECT * FROM list_items WHERE id = ?", (item_id,)).fetchone()
        if not existing:
            raise HTTPException(status_code=404, detail="List item not found")
        tz_name = _tz(conn)
        data = body.model_dump(exclude_unset=True)
        is_checked = int(bool(data["is_checked"])) if "is_checked" in data else int(existing["is_checked"])
        checked_at = (
            (existing["checked_at"] or local_now(tz_name).isoformat(timespec="seconds"))
            if is_checked
            else None
        )
        conn.execute(
            """UPDATE list_items SET title=?, note=?, owner=?, is_checked=?, sort_order=?, checked_at=?
               WHERE id=?""",
            (
                data["title"].strip() if "title" in data else existing["title"],
                data["note"].strip() if "note" in data else existing["note"],
                data.get("owner", existing["owner"]),
                is_checked,
                data.get("sort_order", existing["sort_order"]),
                checked_at,
                item_id,
            ),
        )
        row = dict(conn.execute("SELECT * FROM list_items WHERE id = ?", (item_id,)).fetchone())
        row["is_checked"] = bool(row["is_checked"])
    await _emit("lists")
    return row


@app.delete("/api/list-items/{item_id}")
async def delete_list_item(item_id: int) -> dict[str, Any]:
    with get_conn() as conn:
        cur = conn.execute("DELETE FROM list_items WHERE id = ?", (item_id,))
        if cur.rowcount == 0:
            raise HTTPException(status_code=404, detail="List item not found")
    await _emit("lists")
    return {"deleted": True, "id": item_id}


@app.post("/api/lists/{list_id}/clear-checked")
async def clear_checked_items(list_id: int) -> dict[str, Any]:
    with get_conn() as conn:
        cur = conn.execute(
            "DELETE FROM list_items WHERE list_id = ? AND is_checked = 1",
            (list_id,),
        )
    await _emit("lists")
    return {"cleared": cur.rowcount}


# ---------- Focus Sessions ----------


@app.post("/api/focus-sessions")
async def start_focus_session(body: FocusSessionCreate) -> dict[str, Any]:
    with get_conn() as conn:
        now_iso = local_now(_tz(conn)).isoformat(timespec="seconds")
        cur = conn.execute(
            """INSERT INTO focus_sessions(task_id, chore_id, label, duration_minutes, completed, started_at)
               VALUES (?, ?, ?, ?, 0, ?)""",
            (body.task_id, body.chore_id, body.label.strip(), body.duration_minutes, now_iso),
        )
        row = dict(conn.execute("SELECT * FROM focus_sessions WHERE id = ?", (cur.lastrowid,)).fetchone())
        row["completed"] = bool(row["completed"])
        return row


@app.patch("/api/focus-sessions/{session_id}")
async def finish_focus_session(session_id: int, body: FocusSessionPatch) -> dict[str, Any]:
    with get_conn() as conn:
        existing = conn.execute("SELECT * FROM focus_sessions WHERE id = ?", (session_id,)).fetchone()
        if not existing:
            raise HTTPException(status_code=404, detail="Focus session not found")
        now_iso = local_now(_tz(conn)).isoformat(timespec="seconds")
        data = body.model_dump(exclude_unset=True)
        completed = int(bool(data["completed"])) if "completed" in data else int(existing["completed"])
        duration = data.get("duration_minutes", existing["duration_minutes"])
        ended_at = now_iso if data.get("ended") or completed else existing["ended_at"]
        conn.execute(
            "UPDATE focus_sessions SET completed=?, duration_minutes=?, ended_at=? WHERE id=?",
            (completed, duration, ended_at, session_id),
        )
        row = dict(conn.execute("SELECT * FROM focus_sessions WHERE id = ?", (session_id,)).fetchone())
        row["completed"] = bool(row["completed"])
    await _emit("focus")
    return row


@app.get("/api/focus-sessions/today")
def focus_today() -> dict[str, Any]:
    with get_conn() as conn:
        return {"minutes": fetch_today_focus_minutes(conn, _tz(conn))}


# ---------- Settings, Notifications, Export & Sample Cleanup ----------


@app.get("/api/settings")
def get_settings() -> dict[str, str]:
    with get_conn() as conn:
        return sanitize_settings_for_client(get_settings_dict(conn))


@app.patch("/api/settings")
async def patch_settings(body: SettingsPatch) -> dict[str, str]:
    data = body.model_dump(exclude_unset=True)
    with get_conn() as conn:
        if data.get("clear_gemini_api_key"):
            conn.execute(
                "INSERT INTO settings(key, value) VALUES ('gemini_api_key', '') ON CONFLICT(key) DO UPDATE SET value = ''"
            )
        for k, v in data.items():
            if k == "clear_gemini_api_key" or v is None:
                continue
            if k == "rooms":
                conn.execute(
                    "INSERT INTO settings(key, value) VALUES ('rooms_json', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
                    (json.dumps(parse_rooms_list(v)),),
                )
                continue
            if k == "gemini_api_key":
                val = str(v).strip()
                if not val:
                    continue
            elif isinstance(v, bool):
                val = "1" if v else "0"
            else:
                val = str(v).strip()
            if k == "timezone":
                val = validate_timezone(val)
            elif k in ("primary_member_email", "partner_member_email"):
                val = val.lower()
            elif k.endswith("_notify_service") and val.startswith("notify."):
                val = val[len("notify.") :]
            elif k == "notify_app_url":
                val = val.rstrip("/")
            elif k.endswith("_morning_time") or k.endswith("_evening_time"):
                h, m = parse_hhmm(val, (8, 30) if "morning" in k else (20, 30))
                val = f"{h:02d}:{m:02d}"
            conn.execute(
                "INSERT INTO settings(key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
                (k, val),
            )
        # Keep legacy notify_morning_* / notify_evening_* callers mirrored into per-person keys
        latest = get_settings_dict(conn)
        for kind in ("morning", "evening"):
            legacy_keys = (f"notify_{kind}_enabled", f"notify_{kind}_time", f"notify_{kind}_target")
            if any(lk in data for lk in legacy_keys):
                tgt = latest.get(f"notify_{kind}_target", "primary")
                en = latest.get(f"notify_{kind}_enabled", "0")
                tm = latest.get(f"notify_{kind}_time", "08:30" if kind == "morning" else "20:30")
                for who in ("primary", "partner"):
                    if f"notify_{who}_{kind}_enabled" not in data:
                        conn.execute(
                            "INSERT INTO settings(key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
                            (f"notify_{who}_{kind}_enabled", en if tgt in (who, "both") else "0"),
                        )
                    if f"notify_{who}_{kind}_time" not in data and tgt in (who, "both"):
                        conn.execute(
                            "INSERT INTO settings(key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
                            (f"notify_{who}_{kind}_time", tm),
                        )
        updated = sanitize_settings_for_client(get_settings_dict(conn))
    await _emit("settings")
    return updated


@app.post("/api/rooms/rename")
async def rename_room(body: RoomRenameRequest) -> dict[str, Any]:
    old_name = body.old_name.strip()
    new_name = body.new_name.strip()[:40]
    if not old_name or not new_name:
        raise HTTPException(status_code=400, detail="Room name cannot be empty.")

    with get_conn() as conn:
        current = get_configured_rooms(get_settings_dict(conn))
        replaced = False
        next_rooms: list[str] = []
        for r in current:
            if r.lower() == old_name.lower():
                if not replaced:
                    next_rooms.append(new_name)
                    replaced = True
            else:
                next_rooms.append(r)
        if not replaced:
            next_rooms.append(new_name)
        cleaned = parse_rooms_list(next_rooms)
        conn.execute(
            "INSERT INTO settings(key, value) VALUES ('rooms_json', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
            (json.dumps(cleaned),),
        )
        cur = conn.execute(
            "UPDATE chores SET room = ? WHERE lower(room) = lower(?)",
            (new_name, old_name),
        )
        updated_chores = cur.rowcount

    await _emit("settings")
    await _emit("chores")
    return {"rooms": cleaned, "updated_chores": updated_chores}


# ---------- Google Gemini Smart Brain Dump (Voice + Text) ----------


@app.get("/api/ai/models")
def ai_models() -> dict[str, Any]:
    return {"default": DEFAULT_GEMINI_MODEL, "models": ALLOWED_MODELS}


@app.post("/api/ai/test")
async def ai_test(body: AiTestRequest) -> dict[str, Any]:
    with get_conn() as conn:
        s = get_settings_dict(conn)
    key = (body.api_key_override or "").strip() or (s.get("gemini_api_key") or "").strip()
    model = (body.model_override or "").strip() or s.get("gemini_model") or DEFAULT_GEMINI_MODEL
    if not key:
        return {"ok": False, "model": model, "detail": "Enter a Gemini API key first."}
    return await test_gemini_connection(key, model)


@app.post("/api/ai/parse-dump")
async def ai_parse_dump(body: AiParseDumpRequest, request: Request) -> dict[str, Any]:
    has_text = bool(body.text and body.text.strip())
    has_audio = bool(body.audio_base64 and body.audio_mime)
    if not has_text and not has_audio:
        raise HTTPException(status_code=400, detail="Provide text or voice audio to sort.")
    if has_audio and len(body.audio_base64 or "") > 12_000_000:
        raise HTTPException(status_code=413, detail="Voice clip is too large (keep under ~1 min).")

    with get_conn() as conn:
        s = get_settings_dict(conn)
        tz_name = s.get("timezone") or "America/New_York"
        now = local_now(tz_name)
        lists = fetch_lists(conn)
        chores = fetch_chores(conn, tz_name)
        configured_rooms = get_configured_rooms(s)
        seen_rooms = {r.lower() for r in configured_rooms}
        rooms = list(configured_rooms)
        for c in chores:
            cr = (c.get("room") or "").strip()
            if cr and cr.lower() not in seen_rooms:
                seen_rooms.add(cr.lower())
                rooms.append(cr)
        actor = _current_user(request, s)

    key = (s.get("gemini_api_key") or "").strip()
    if not key:
        raise HTTPException(status_code=400, detail="Add your Gemini API key in Settings first.")

    model = s.get("gemini_model") or DEFAULT_GEMINI_MODEL
    context = {
        "today": now.date().isoformat(),
        "weekday": now.strftime("%A"),
        "primary_name": s.get("primary_member_name") or "Me",
        "partner_name": s.get("partner_member_name") or "Partner",
        "default_owner": body.default_owner or actor.get("member") or "primary",
        "lists": [{"id": l["id"], "name": l["name"]} for l in lists],
        "rooms": rooms,
    }
    try:
        return await parse_brain_dump(
            key,
            model,
            text=body.text,
            audio_base64=body.audio_base64,
            audio_mime=body.audio_mime,
            context=context,
        )
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Gemini could not parse that: {exc}")


@app.post("/api/ai/commit-dump")
async def ai_commit_dump(body: AiCommitDumpRequest) -> dict[str, Any]:
    if not body.items:
        return {"created": {"tasks": 0, "chores": 0, "list_items": 0}}

    created_counts = {"tasks": 0, "chores": 0, "list_items": 0}
    with get_conn() as conn:
        tz_name = _tz(conn)
        today = local_today(tz_name)
        now_iso = local_now(tz_name).isoformat(timespec="seconds")
        valid_lists = {r["id"] for r in conn.execute("SELECT id FROM lists").fetchall()}
        fallback_list_id = next(iter(valid_lists), None)

        for it in body.items:
            title = it.title.strip()
            if not title:
                continue

            if it.kind == "list_item" and (it.list_id in valid_lists or fallback_list_id is not None):
                lid = it.list_id if it.list_id in valid_lists else fallback_list_id
                max_sort = conn.execute(
                    "SELECT COALESCE(MAX(sort_order), 0) AS m FROM list_items WHERE list_id = ?",
                    (lid,),
                ).fetchone()["m"]
                conn.execute(
                    """INSERT INTO list_items(list_id, title, note, owner, is_checked, sort_order, created_at)
                       VALUES (?, ?, ?, ?, 0, ?, ?)""",
                    (lid, title, it.notes.strip(), it.owner, int(max_sort) + 1, now_iso),
                )
                created_counts["list_items"] += 1
            elif it.kind == "chore":
                rec = normalize_recurrence(
                    it.recurrence.model_dump() if it.recurrence else {"mode": "after_completion", "interval": 7, "unit": "days"}
                )
                cad_type, interval_days, wdays = legacy_columns_from_recurrence(rec)
                next_due = (
                    _safe_date(it.due_date, tz_name)
                    if it.due_date
                    else (today if rec["mode"] == "after_completion" else compute_next_occurrence(rec, today, inclusive=True))
                ) or today
                conn.execute(
                    """INSERT INTO chores
                       (title, room, notes, cadence_type, interval_days, weekdays_json, energy, est_minutes, owner, next_due_date, recurrence_json, is_essential, is_active, created_at, is_sample)
                       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, 0)""",
                    (
                        title,
                        it.room.strip() or "General",
                        it.notes.strip(),
                        cad_type,
                        interval_days,
                        json.dumps(wdays),
                        it.energy,
                        it.est_minutes or 10,
                        it.owner,
                        next_due.isoformat(),
                        json.dumps(rec),
                        1 if it.is_essential else 0,
                        now_iso,
                    ),
                )
                created_counts["chores"] += 1
            else:
                rec = normalize_recurrence(it.recurrence.model_dump()) if it.recurrence else None
                rec_json = json.dumps(rec) if rec else None
                due = it.due_date or (today.isoformat() if it.status == "today" else None)
                max_sort = conn.execute(
                    "SELECT COALESCE(MAX(sort_order), 0) AS m FROM tasks WHERE status = ?",
                    (it.status,),
                ).fetchone()["m"]
                cur = conn.execute(
                    """INSERT INTO tasks
                       (title, notes, status, is_top3, is_essential, energy, est_minutes, owner, due_date, recurrence_json, sort_order, created_at, updated_at, is_sample)
                       VALUES (?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)""",
                    (
                        title,
                        it.notes.strip(),
                        it.status,
                        1 if it.is_essential else 0,
                        it.energy,
                        it.est_minutes or 15,
                        it.owner,
                        due,
                        rec_json,
                        int(max_sort) + 1,
                        now_iso,
                        now_iso,
                    ),
                )
                tid = cur.lastrowid
                for idx, sub in enumerate(it.subtasks):
                    clean_sub = sub.strip()
                    if clean_sub:
                        conn.execute(
                            "INSERT INTO subtasks(task_id, title, is_done, sort_order) VALUES (?, ?, 0, ?)",
                            (tid, clean_sub, idx + 1),
                        )
                created_counts["tasks"] += 1

    await _emit("all")
    return {"created": created_counts}


@app.get("/api/push/public-key")
def push_public_key() -> dict[str, str]:
    with get_conn() as conn:
        _priv, pub = ensure_vapid_keys(conn)
        return {"public_key": pub}


@app.get("/api/push/subscriptions")
def push_list_subscriptions() -> list[dict[str, Any]]:
    with get_conn() as conn:
        return fetch_push_subscriptions(conn)


@app.post("/api/push/subscribe")
async def push_subscribe(body: PushSubscribeRequest) -> dict[str, Any]:
    with get_conn() as conn:
        tz_name = _tz(conn)
        now_iso = local_now(tz_name).isoformat(timespec="seconds")
        label = body.device_label.strip() or "Device"
        conn.execute(
            """INSERT INTO push_subscriptions(member, device_label, endpoint, p256dh, auth, created_at, last_used_at)
               VALUES (?, ?, ?, ?, ?, ?, ?)
               ON CONFLICT(endpoint) DO UPDATE SET
                   member = excluded.member,
                   device_label = excluded.device_label,
                   p256dh = excluded.p256dh,
                   auth = excluded.auth,
                   last_used_at = excluded.last_used_at""",
            (body.member, label, body.endpoint.strip(), body.keys.p256dh, body.keys.auth, now_iso, now_iso),
        )
        row = dict(
            conn.execute(
                """SELECT id, member, device_label, endpoint, created_at, last_used_at
                   FROM push_subscriptions WHERE endpoint = ?""",
                (body.endpoint.strip(),),
            ).fetchone()
        )
    await _emit("settings")
    return row


@app.delete("/api/push/subscriptions/{sub_id}")
async def push_delete_subscription(sub_id: int) -> dict[str, Any]:
    with get_conn() as conn:
        cur = conn.execute("DELETE FROM push_subscriptions WHERE id = ?", (sub_id,))
        if cur.rowcount == 0:
            raise HTTPException(status_code=404, detail="Subscription not found")
    await _emit("settings")
    return {"deleted": True, "id": sub_id}


@app.post("/api/push/test")
async def push_test(body: PushTestRequest) -> dict[str, Any]:
    title = "Linen"
    message = "Direct PWA notifications are active — tap to open Today."
    if body.subscription_id is not None:
        with get_conn() as conn:
            row = conn.execute("SELECT * FROM push_subscriptions WHERE id = ?", (body.subscription_id,)).fetchone()
            if not row:
                raise HTTPException(status_code=404, detail="Subscription not found")
            priv_pem, _pub = ensure_vapid_keys(conn)
            subject = get_vapid_subject(get_settings_dict(conn))
            sub = dict(row)
        res = await send_web_push_subscription(
            sub, title, message, tab="today", tag="linen-push-test", vapid_private_key=priv_pem, vapid_subject=subject
        )
        if res.get("expired"):
            with get_conn() as conn:
                conn.execute("DELETE FROM push_subscriptions WHERE id = ?", (body.subscription_id,))
        return {"results": [{"channel": "pwa", "target": sub["member"], "subscription_id": sub["id"], **res}]}

    member = body.member or "primary"
    results = await send_web_push_to_member(member, title, message, tab="today", tag="linen-push-test")
    if not results:
        return {"results": [{"channel": "pwa", "target": member, "sent": False, "detail": "No subscribed PWA devices for this person."}]}
    return {"results": results}


@app.post("/api/notify/nudge")
async def notify_nudge(body: NotifyNudgeRequest) -> dict[str, Any]:
    with get_conn() as conn:
        s = get_settings_dict(conn)
    results = await dispatch_to_target(
        s, body.target, body.title, body.message, tab=body.tab or "today", tag="linen-nudge"
    )
    sent = any(r.get("sent") for r in results)
    detail = next((r.get("detail") for r in results if r.get("sent")), None) or (
        results[0].get("detail") if results else "No delivery channel configured."
    )
    return {"sent": sent, "detail": detail, "results": results}


@app.post("/api/notify/test")
async def notify_test(body: NotifyTestRequest) -> dict[str, Any]:
    with get_conn() as conn:
        s = get_settings_dict(conn)
    key = "partner_notify_service" if body.target == "partner" else "primary_notify_service"
    svc = body.service_override if body.service_override is not None else s.get(key, "")
    raw_url = body.app_url_override if body.app_url_override is not None else s.get("notify_app_url", "")
    url = build_notification_url(raw_url, "today")
    name = s.get("partner_member_name", "Partner") if body.target == "partner" else s.get("primary_member_name", "Me")
    return await send_ha_notification(
        svc,
        "Linen",
        f"Hi {name} — notifications from Linen are connected.",
        url=url,
        tag="linen-test",
    )


@app.post("/api/notify/preview")
async def notify_preview(body: NotifyPreviewRequest) -> dict[str, Any]:
    with get_conn() as conn:
        s = get_settings_dict(conn)
        tz_name = s.get("timezone") or "America/New_York"
        if body.kind == "morning":
            target = body.target_override or s.get("notify_morning_target", "primary")
            digest = compose_morning_digest(conn, tz_name, target=target)
            fallback_title = "Linen · Good morning"
            fallback_msg = "Your plate looks clear today — enjoy the breathing room."
            tab = "today"
            tag = "linen-morning"
        else:
            target = body.target_override or s.get("notify_evening_target", "primary")
            digest = compose_evening_digest(conn, tz_name, target=target)
            fallback_title = "Linen · Evening wind-down"
            fallback_msg = "Everything for tonight is already checked off."
            tab = "today"
            tag = "linen-evening"

    title, message = digest if digest else (fallback_title, fallback_msg)
    url = build_notification_url(s.get("notify_app_url", ""), tab)
    results = (
        await dispatch_to_target(s, target, title, message, tab=tab, tag=tag)
        if body.send
        else []
    )
    return {
        "kind": body.kind,
        "has_pending": digest is not None,
        "title": title,
        "message": message,
        "url": url,
        "results": results,
    }


@app.post("/api/sample-data/clear")
async def clear_sample_data() -> dict[str, Any]:
    with get_conn() as conn:
        t = conn.execute("DELETE FROM tasks WHERE is_sample = 1").rowcount
        c = conn.execute("DELETE FROM chores WHERE is_active = 1 AND is_sample = 1").rowcount
        r = conn.execute("DELETE FROM routines WHERE is_sample = 1").rowcount
        l = conn.execute("DELETE FROM lists WHERE is_sample = 1").rowcount
    await _emit("all")
    return {"cleared": {"tasks": t, "chores": c, "routines": r, "lists": l}}


@app.get("/api/export")
def export_data() -> JSONResponse:
    with get_conn() as conn:
        payload = build_bootstrap(conn)
        payload["focus_sessions"] = [
            dict(r)
            for r in conn.execute("SELECT * FROM focus_sessions ORDER BY id DESC LIMIT 200").fetchall()
        ]
        payload["chore_logs"] = [
            dict(r)
            for r in conn.execute("SELECT * FROM chore_logs ORDER BY id DESC LIMIT 500").fetchall()
        ]
    return JSONResponse(
        content=payload,
        headers={"Content-Disposition": 'attachment; filename="linen-backup.json"'},
    )


# ---------- Static React PWA Serving (Ingress & Tunnel safe) ----------


@app.api_route("/assets/{asset_path:path}", methods=["GET", "HEAD"], include_in_schema=False)
def serve_asset(asset_path: str):
    if not FRONTEND_DIST.exists():
        raise HTTPException(status_code=404, detail="Frontend not built")
    candidate = (FRONTEND_DIST / "assets" / asset_path).resolve()
    assets_root = (FRONTEND_DIST / "assets").resolve()
    if not candidate.is_relative_to(assets_root) or not candidate.is_file():
        raise HTTPException(status_code=404, detail="Asset not found")
    media_type, _ = mimetypes.guess_type(str(candidate))
    return FileResponse(
        candidate,
        media_type=media_type,
        headers={"Cache-Control": "public, max-age=31536000, immutable"},
    )


@app.api_route("/{full_path:path}", methods=["GET", "HEAD"], include_in_schema=False)
def serve_spa(full_path: str):
    if full_path.startswith("api/"):
        raise HTTPException(status_code=404, detail="API endpoint not found")
    if not FRONTEND_DIST.exists():
        return JSONResponse(
            {"status": "ok", "detail": "Frontend dist not built yet. Run npm run build in linen/frontend."}
        )
    if full_path:
        candidate = (FRONTEND_DIST / full_path).resolve()
        dist_root = FRONTEND_DIST.resolve()
        if candidate.is_relative_to(dist_root) and candidate.is_file():
            cache_ctrl = (
                "no-cache"
                if candidate.name in {"index.html", "sw.js", "manifest.json"}
                else "public, max-age=86400"
            )
            media_type, _ = mimetypes.guess_type(str(candidate))
            return FileResponse(
                candidate,
                media_type=media_type,
                headers={"Cache-Control": cache_ctrl},
            )
    index_file = FRONTEND_DIST / "index.html"
    if not index_file.is_file():
        raise HTTPException(status_code=404, detail="index.html not found")
    return FileResponse(
        index_file,
        media_type="text/html",
        headers={"Cache-Control": "no-cache"},
    )
