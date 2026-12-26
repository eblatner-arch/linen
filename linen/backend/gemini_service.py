"""Google Gemini REST client for Smart Brain Dump (text + voice) and ADHD micro-step breakdown."""

from __future__ import annotations

import json
import re
from typing import Any

import httpx

from .recurrence import format_recurrence_label, normalize_recurrence

GEMINI_API_BASE = "https://generativelanguage.googleapis.com/v1beta/models"
DEFAULT_GEMINI_MODEL = "gemini-3.1-flash-lite"

ALLOWED_MODELS = [
    {"id": "gemini-3.1-flash-lite", "label": "Gemini 3.1 Flash-Lite (~$0.35/mo · recommended)"},
    {"id": "gemini-3.5-flash-lite", "label": "Gemini 3.5 Flash-Lite (~$0.55/mo)"},
    {"id": "gemini-helium", "label": "Gemini Helium (smartest & token-efficient)"},
]

_JSON_FENCE_RE = re.compile(r"^```(?:json)?\s*|\s*```$", re.IGNORECASE)


def _clean_model(model: str | None) -> str:
    val = (model or "").strip()
    if val and re.match(r"^[a-zA-Z0-9._-]+$", val):
        return val
    return DEFAULT_GEMINI_MODEL


def _extract_json(raw_text: str) -> dict[str, Any]:
    cleaned = _JSON_FENCE_RE.sub("", (raw_text or "").strip()).strip()
    try:
        parsed = json.loads(cleaned)
        return parsed if isinstance(parsed, dict) else {}
    except ValueError:
        start = cleaned.find("{")
        end = cleaned.rfind("}")
        if start != -1 and end > start:
            try:
                parsed = json.loads(cleaned[start : end + 1])
                return parsed if isinstance(parsed, dict) else {}
            except ValueError:
                return {}
    return {}


def _build_generation_config(
    model_id: str,
    temperature: float,
    max_tokens: int,
    thinking_level: str | None = None,
) -> dict[str, Any]:
    cfg: dict[str, Any] = {
        "responseMimeType": "application/json",
        "temperature": temperature,
        "maxOutputTokens": max_tokens,
    }
    if model_id.lower().startswith("gemini-helium"):
        cfg["thinkingConfig"] = {"thinkingLevel": thinking_level or "low"}
        cfg["maxOutputTokens"] = max(max_tokens, 256)
    return cfg


async def _call_gemini(
    api_key: str,
    model: str,
    parts: list[dict[str, Any]],
    temperature: float = 0.2,
    max_tokens: int = 2048,
    thinking_level: str | None = None,
) -> dict[str, Any]:
    key = (api_key or "").strip()
    if not key:
        raise ValueError("No Gemini API key configured.")
    model_id = _clean_model(model)
    url = f"{GEMINI_API_BASE}/{model_id}:generateContent"
    payload = {
        "contents": [{"role": "user", "parts": parts}],
        "generationConfig": _build_generation_config(
            model_id,
            temperature,
            max_tokens,
            thinking_level=thinking_level,
        ),
    }
    headers = {
        "Content-Type": "application/json",
        "x-goog-api-key": key,
    }
    async with httpx.AsyncClient(timeout=28.0) as client:
        resp = await client.post(url, headers=headers, json=payload)

    if resp.status_code >= 400:
        detail = f"Gemini returned HTTP {resp.status_code}"
        try:
            err = resp.json().get("error", {})
            if err.get("message"):
                detail = str(err["message"])[:200]
        except ValueError:
            pass
        raise RuntimeError(detail)

    body = resp.json()
    candidates = body.get("candidates") or []
    if not candidates:
        raise RuntimeError("Gemini returned no candidates.")
    text_chunks = [
        p.get("text", "")
        for p in (candidates[0].get("content", {}).get("parts") or [])
        if isinstance(p, dict) and p.get("text")
    ]
    return _extract_json("\n".join(text_chunks))


async def test_gemini_connection(api_key: str, model: str | None = None) -> dict[str, Any]:
    model_id = _clean_model(model)
    try:
        parsed = await _call_gemini(
            api_key,
            model_id,
            [{"text": 'Reply with JSON: {"ok": true}'}],
            temperature=0.0,
            max_tokens=32,
            thinking_level="minimal",
        )
        if parsed.get("ok") is True or parsed:
            return {"ok": True, "model": model_id, "detail": f"Connected to {model_id}"}
        return {"ok": False, "model": model_id, "detail": "Received empty response from Gemini."}
    except Exception as exc:
        return {"ok": False, "model": model_id, "detail": str(exc)}


def _sanitize_parsed_item(
    raw: dict[str, Any],
    lists: list[dict[str, Any]],
    default_owner: str,
) -> dict[str, Any] | None:
    title = str(raw.get("title") or "").strip()[:200]
    if not title:
        return None

    kind = str(raw.get("kind") or "task").strip().lower()
    if kind not in ("task", "chore", "list_item"):
        kind = "task"

    owner = str(raw.get("owner") or default_owner).strip().lower()
    if owner not in ("primary", "partner", "shared"):
        owner = default_owner if default_owner in ("primary", "partner", "shared") else "primary"

    energy = str(raw.get("energy") or ("low" if kind == "chore" else "medium")).strip().lower()
    if energy not in ("low", "medium", "high"):
        energy = "medium"

    try:
        est_minutes = max(1, min(240, int(raw.get("est_minutes") or (10 if kind == "chore" else 15))))
    except (TypeError, ValueError):
        est_minutes = 15

    status = str(raw.get("status") or "today").strip().lower()
    if status not in ("today", "inbox", "someday"):
        status = "today"

    due_date = str(raw.get("due_date") or "").strip() or None
    if due_date and not re.match(r"^\d{4}-\d{2}-\d{2}$", due_date):
        due_date = None

    notes = str(raw.get("notes") or "").strip()[:500]
    room = str(raw.get("room") or "General").strip()[:60] or "General"
    is_essential = bool(raw.get("is_essential"))

    rec_raw = raw.get("recurrence")
    recurrence = normalize_recurrence(rec_raw) if isinstance(rec_raw, dict) and rec_raw.get("mode") else None
    recurrence_label = format_recurrence_label(recurrence) if recurrence else ""

    subtasks = [
        str(s).strip()[:160]
        for s in (raw.get("subtasks") or [])
        if str(s).strip()
    ][:5]

    list_id = None
    list_name = str(raw.get("list_name") or "").strip()
    if kind == "list_item":
        if lists:
            requested_id = raw.get("list_id")
            match = None
            if requested_id is not None:
                match = next((l for l in lists if l["id"] == requested_id), None)
            if not match and list_name:
                ln_low = list_name.lower()
                match = next((l for l in lists if l["name"].lower() == ln_low), None)
                if not match:
                    match = next((l for l in lists if ln_low in l["name"].lower() or l["name"].lower() in ln_low), None)
            if not match:
                match = lists[0]
            list_id = match["id"]
            list_name = match["name"]
        else:
            # No lists exist yet -> keep safely as a task
            kind = "task"

    return {
        "kind": kind,
        "title": title,
        "notes": notes,
        "status": status,
        "owner": owner,
        "energy": energy,
        "est_minutes": est_minutes,
        "due_date": due_date,
        "is_essential": is_essential,
        "room": room,
        "recurrence": recurrence,
        "recurrence_label": recurrence_label,
        "list_id": list_id,
        "list_name": list_name,
        "subtasks": subtasks,
    }


async def parse_brain_dump(
    api_key: str,
    model: str | None,
    text: str | None = None,
    audio_base64: str | None = None,
    audio_mime: str | None = None,
    context: dict[str, Any] | None = None,
) -> dict[str, Any]:
    ctx = context or {}
    lists = ctx.get("lists") or []
    rooms = ctx.get("rooms") or ["Kitchen", "Living", "Bedroom", "Bath", "Laundry", "General"]
    primary_name = ctx.get("primary_name") or "Me"
    partner_name = ctx.get("partner_name") or "Partner"
    today_iso = ctx.get("today") or ""
    weekday_name = ctx.get("weekday") or ""
    default_owner = ctx.get("default_owner") or "primary"

    list_summary = ", ".join(f'"{l["name"]}" (id={l["id"]})' for l in lists) or "none"
    room_summary = ", ".join(rooms)

    prompt = (
        f"You are a calm, practical household assistant parsing an ADHD brain dump into clean items.\n"
        f"Today is {weekday_name} {today_iso}.\n"
        f"Household members: primary=\"{primary_name}\", partner=\"{partner_name}\", shared=\"shared\". "
        f"Default owner when unspecified: \"{default_owner}\".\n"
        f"Existing rooms: {room_summary}.\n"
        f"Existing lists: {list_summary}.\n\n"
        "Return strict JSON with this exact shape:\n"
        "{\n"
        '  "transcript": "verbatim transcript if audio was provided, else empty string",\n'
        '  "items": [\n'
        "    {\n"
        '      "kind": "task" | "chore" | "list_item",\n'
        '      "title": "concise action-oriented title",\n'
        '      "notes": "optional short detail or empty string",\n'
        '      "status": "today" | "inbox" | "someday",\n'
        '      "owner": "primary" | "partner" | "shared",\n'
        '      "energy": "low" | "medium" | "high",\n'
        '      "est_minutes": 10,\n'
        '      "due_date": "YYYY-MM-DD or null",\n'
        '      "is_essential": false,\n'
        '      "room": "Kitchen (for chores)",\n'
        '      "list_id": null,\n'
        '      "list_name": "Groceries (for list_item)",\n'
        '      "recurrence": null or {"mode":"after_completion","interval":2,"unit":"days"} or {"mode":"fixed_weekdays","interval":1,"weekdays":[1,4]} (0=Mon..6=Sun) or {"mode":"monthly_day","interval":1,"day_of_month":1} or {"mode":"monthly_nth_weekday","interval":1,"nth":1,"weekday":5} or {"mode":"yearly_date","month":10,"day":1},\n'
        '      "subtasks": ["tiny first physical step if task feels big, max 3, else []"]\n'
        "    }\n"
        "  ]\n"
        "}\n"
        "Rules:\n"
        "- If no audio was provided, return \"transcript\": \"\".\n"
        "- Shopping/grocery items go to kind=\"list_item\" matched to the best existing list.\n"
        "- Repeating home upkeep (e.g. 'litter box every 2 days', 'sheets weekly') goes to kind=\"chore\" with room + recurrence.\n"
        "- One-off actions, calls, errands, appointments go to kind=\"task\". Resolve relative dates like 'tomorrow' or 'in 2 days' using today's date, and for dated one-off tasks (today, tomorrow, or a future date) set status=\"today\" with due_date=\"YYYY-MM-DD\".\n"
        "- Keep \"subtasks\": [] for quick/simple actions (e.g. 'Call mom', 'Call doctor', anything under ~20 min). Only suggest 2-3 tiny physical micro-steps when a task feels genuinely big or multi-part.\n"
        "- Keep titles short and warm. Do not invent items that were not mentioned.\n"
    )

    parts: list[dict[str, Any]] = [{"text": prompt}]
    if text and text.strip():
        parts.append({"text": f"Brain dump text:\n{text.strip()}"})
    if audio_base64 and audio_mime:
        parts.append(
            {
                "inline_data": {
                    "mime_type": audio_mime.split(";")[0].strip(),
                    "data": audio_base64,
                }
            }
        )

    model_id = _clean_model(model)
    parsed = await _call_gemini(api_key, model_id, parts, temperature=0.2, max_tokens=2048)
    raw_items = parsed.get("items") or []
    sanitized = [
        item
        for raw in raw_items
        if isinstance(raw, dict)
        and (item := _sanitize_parsed_item(raw, lists, default_owner)) is not None
    ]
    return {
        "transcript": str(parsed.get("transcript") or "").strip(),
        "items": sanitized,
        "model": model_id,
    }


async def ai_suggest_micro_steps(
    api_key: str,
    model: str | None,
    title: str,
    notes: str = "",
) -> list[str]:
    prompt = (
        "Break this household or life task into 3 to 5 tiny, concrete, physical first steps "
        "that lower task-initiation paralysis for an adult with ADHD. Keep each step under 10 words, "
        "warm and matter-of-fact (no hype or emojis).\n"
        f"Task: {title}\n"
        f"Notes: {notes or '(none)'}\n"
        'Return strict JSON: {"steps": ["step 1", "step 2", "step 3"]}'
    )
    try:
        parsed = await _call_gemini(
            api_key,
            _clean_model(model),
            [{"text": prompt}],
            temperature=0.3,
            max_tokens=300,
        )
        steps = [str(s).strip()[:160] for s in (parsed.get("steps") or []) if str(s).strip()]
        return steps[:5]
    except Exception:
        return []
