"""Runtime configuration loader for Linen (supports HAOS /data/options.json & local dev)."""

from __future__ import annotations

import json
import os
from pathlib import Path
from typing import Any
from zoneinfo import ZoneInfo

OPTIONS_PATH = Path("/data/options.json")
DEFAULT_TZ = "America/New_York"


def _load_ha_options() -> dict[str, Any]:
    if OPTIONS_PATH.is_file():
        try:
            data = json.loads(OPTIONS_PATH.read_text(encoding="utf-8"))
            if isinstance(data, dict):
                return data
        except (OSError, ValueError):
            pass
    return {}


def get_runtime_options() -> dict[str, Any]:
    opts = _load_ha_options()
    tz = str(opts.get("timezone") or os.environ.get("TZ") or DEFAULT_TZ).strip() or DEFAULT_TZ
    return {
        "timezone": validate_timezone(tz),
        "primary_member_name": str(opts.get("primary_member_name") or "Me").strip() or "Me",
        "partner_member_name": str(opts.get("partner_member_name") or "Partner").strip() or "Partner",
        "primary_notify_service": _clean_notify_service(str(opts.get("primary_notify_service") or "")),
        "partner_notify_service": _clean_notify_service(str(opts.get("partner_notify_service") or "")),
        "app_url": str(opts.get("app_url") or "").strip().rstrip("/"),
    }


def _clean_notify_service(raw: str) -> str:
    val = raw.strip()
    if val.startswith("notify."):
        val = val[len("notify.") :]
    return val


def validate_timezone(tz_name: str) -> str:
    try:
        ZoneInfo(tz_name)
        return tz_name
    except Exception:
        return DEFAULT_TZ


def get_database_path() -> Path:
    env_path = os.environ.get("DATABASE_PATH", "").strip()
    if env_path:
        path = Path(env_path)
        path.parent.mkdir(parents=True, exist_ok=True)
        return path

    data_dir = Path("/data")
    try:
        if data_dir.exists() and os.access(data_dir, os.W_OK):
            return data_dir / "linen.db"
    except OSError:
        pass

    fallback = Path.cwd() / "linen.db"
    fallback.parent.mkdir(parents=True, exist_ok=True)
    return fallback


def get_supervisor_token() -> str:
    return os.environ.get("SUPERVISOR_TOKEN", "").strip()


def get_tz(tz_name: str | None = None) -> ZoneInfo:
    name = validate_timezone(tz_name or get_runtime_options()["timezone"])
    return ZoneInfo(name)
