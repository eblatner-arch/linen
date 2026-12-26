"""Shared recurrence engine for both Linen chores and tasks."""

from __future__ import annotations

import calendar
from datetime import date, timedelta
from typing import Any

WEEKDAY_NAMES = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]
MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
ORDINAL_LABELS = {1: "1st", 2: "2nd", 3: "3rd", 4: "4th", -1: "Last"}

VALID_MODES = {
    "after_completion",
    "fixed_interval",
    "fixed_weekdays",
    "monthly_day",
    "monthly_nth_weekday",
    "yearly_date",
}
VALID_UNITS = {"days", "weeks", "months", "years"}


def _clamp_int(val: Any, default: int, lo: int, hi: int) -> int:
    try:
        n = int(val)
    except (TypeError, ValueError):
        return default
    return max(lo, min(hi, n))


def add_months(base: date, months: int, day_override: int | None = None) -> date:
    total = (base.year * 12 + (base.month - 1)) + months
    year = total // 12
    month = (total % 12) + 1
    last_day = calendar.monthrange(year, month)[1]
    if day_override == -1:
        day = last_day
    elif day_override is not None:
        day = max(1, min(day_override, last_day))
    else:
        day = min(base.day, last_day)
    return date(year, month, day)


def nth_weekday_of_month(year: int, month: int, nth: int, weekday: int) -> date:
    """Return the nth (1..4 or -1 for last) occurrence of weekday (0=Mon..6=Sun) in (year, month)."""
    last_day = calendar.monthrange(year, month)[1]
    wday = weekday % 7
    if nth == -1:
        for d in range(last_day, 0, -1):
            cand = date(year, month, d)
            if cand.weekday() == wday:
                return cand
    target_n = max(1, min(4, nth))
    count = 0
    for d in range(1, last_day + 1):
        cand = date(year, month, d)
        if cand.weekday() == wday:
            count += 1
            if count == target_n:
                return cand
    # Fallback to last occurrence if 4th somehow unavailable
    return nth_weekday_of_month(year, month, -1, wday)


def normalize_recurrence(
    raw: dict[str, Any] | None,
    fallback_cadence_type: str | None = None,
    fallback_interval_days: int = 7,
    fallback_weekdays: list[int] | None = None,
) -> dict[str, Any] | None:
    if raw is None:
        if fallback_cadence_type is None:
            return None
        if fallback_cadence_type == "fixed_weekdays":
            wdays = sorted({int(d) % 7 for d in (fallback_weekdays or [])}) or [0]
            return {"mode": "fixed_weekdays", "interval": 1, "weekdays": wdays}
        days = max(1, int(fallback_interval_days or 7))
        if days % 365 == 0 and days >= 365:
            return {"mode": "after_completion", "interval": days // 365, "unit": "years"}
        if days % 30 == 0 and days >= 30:
            return {"mode": "after_completion", "interval": days // 30, "unit": "months"}
        if days % 7 == 0 and days >= 7:
            return {"mode": "after_completion", "interval": days // 7, "unit": "weeks"}
        return {"mode": "after_completion", "interval": days, "unit": "days"}

    mode = str(raw.get("mode") or "after_completion").strip()
    if mode not in VALID_MODES:
        mode = "after_completion"

    if mode in ("after_completion", "fixed_interval"):
        unit = str(raw.get("unit") or "days").strip().lower()
        if unit not in VALID_UNITS:
            unit = "days"
        interval = _clamp_int(raw.get("interval"), 1, 1, 365)
        return {"mode": mode, "interval": interval, "unit": unit}

    if mode == "fixed_weekdays":
        interval = _clamp_int(raw.get("interval"), 1, 1, 12)
        raw_days = raw.get("weekdays") or []
        wdays = sorted({int(d) % 7 for d in raw_days if str(d).lstrip("-").isdigit()})
        if not wdays:
            wdays = [0]
        return {"mode": "fixed_weekdays", "interval": interval, "weekdays": wdays}

    if mode == "monthly_day":
        interval = _clamp_int(raw.get("interval"), 1, 1, 12)
        raw_dom = raw.get("day_of_month", 1)
        try:
            dom = int(raw_dom)
        except (TypeError, ValueError):
            dom = 1
        if dom != -1:
            dom = max(1, min(31, dom))
        return {"mode": "monthly_day", "interval": interval, "day_of_month": dom}

    if mode == "monthly_nth_weekday":
        interval = _clamp_int(raw.get("interval"), 1, 1, 12)
        raw_nth = raw.get("nth", 1)
        try:
            nth = int(raw_nth)
        except (TypeError, ValueError):
            nth = 1
        if nth not in (1, 2, 3, 4, -1):
            nth = 1
        wday = _clamp_int(raw.get("weekday"), 0, 0, 6)
        return {"mode": "monthly_nth_weekday", "interval": interval, "nth": nth, "weekday": wday}

    # yearly_date
    month = _clamp_int(raw.get("month"), 1, 1, 12)
    day = _clamp_int(raw.get("day"), 1, 1, 31)
    return {"mode": "yearly_date", "month": month, "day": day}


def compute_next_occurrence(rec: dict[str, Any], ref_date: date, inclusive: bool = False) -> date:
    norm = normalize_recurrence(rec)
    if norm is None:
        return ref_date + timedelta(days=7)

    mode = norm["mode"]

    if mode in ("after_completion", "fixed_interval"):
        interval = norm["interval"]
        unit = norm["unit"]
        if unit == "days":
            return ref_date + timedelta(days=interval)
        if unit == "weeks":
            return ref_date + timedelta(weeks=interval)
        if unit == "months":
            return add_months(ref_date, interval)
        return add_months(ref_date, interval * 12)

    if mode == "fixed_weekdays":
        interval = norm["interval"]
        wdays = norm["weekdays"]
        if interval == 1:
            start = 0 if inclusive else 1
            for offset in range(start, 8):
                cand = ref_date + timedelta(days=offset)
                if cand.weekday() in wdays:
                    return cand
            return ref_date + timedelta(days=7)

        # Multi-week cadence (e.g., every 2 weeks on Tue & Fri)
        week_monday = ref_date - timedelta(days=ref_date.weekday())
        for d in wdays:
            cand = week_monday + timedelta(days=d)
            if (inclusive and cand >= ref_date) or (not inclusive and cand > ref_date):
                return cand
        return week_monday + timedelta(weeks=interval, days=wdays[0])

    if mode == "monthly_day":
        interval = norm["interval"]
        dom = norm["day_of_month"]
        this_month = add_months(date(ref_date.year, ref_date.month, 1), 0, day_override=dom)
        if inclusive and this_month >= ref_date:
            return this_month
        if not inclusive and interval == 1 and this_month > ref_date:
            return this_month
        return add_months(date(ref_date.year, ref_date.month, 1), interval, day_override=dom)

    if mode == "monthly_nth_weekday":
        interval = norm["interval"]
        nth = norm["nth"]
        wday = norm["weekday"]
        this_month = nth_weekday_of_month(ref_date.year, ref_date.month, nth, wday)
        if inclusive and this_month >= ref_date:
            return this_month
        if not inclusive and interval == 1 and this_month > ref_date:
            return this_month
        nxt = add_months(date(ref_date.year, ref_date.month, 1), interval, day_override=1)
        return nth_weekday_of_month(nxt.year, nxt.month, nth, wday)

    # yearly_date
    month = norm["month"]
    day = norm["day"]
    last_this = calendar.monthrange(ref_date.year, month)[1]
    cand_this = date(ref_date.year, month, min(day, last_this))
    if (inclusive and cand_this >= ref_date) or (not inclusive and cand_this > ref_date):
        return cand_this
    last_next = calendar.monthrange(ref_date.year + 1, month)[1]
    return date(ref_date.year + 1, month, min(day, last_next))


def estimate_cycle_days(rec: dict[str, Any] | None) -> int:
    norm = normalize_recurrence(rec)
    if norm is None:
        return 7
    mode = norm["mode"]
    if mode in ("after_completion", "fixed_interval"):
        mult = {"days": 1, "weeks": 7, "months": 30, "years": 365}[norm["unit"]]
        return max(1, norm["interval"] * mult)
    if mode == "fixed_weekdays":
        wdays = norm["weekdays"]
        interval = norm["interval"]
        if len(wdays) <= 1:
            return 7 * interval
        if interval == 1:
            gaps = [wdays[i + 1] - wdays[i] for i in range(len(wdays) - 1)]
            gaps.append(7 - wdays[-1] + wdays[0])
            return max(1, round(sum(gaps) / len(gaps)))
        return max(1, round((7 * interval) / len(wdays)))
    if mode in ("monthly_day", "monthly_nth_weekday"):
        return max(1, norm["interval"] * 30)
    return 365


def _ordinal(n: int) -> str:
    if n == -1:
        return "Last day"
    if 10 <= (n % 100) <= 20:
        return f"{n}th"
    suffix = {1: "st", 2: "nd", 3: "rd"}.get(n % 10, "th")
    return f"{n}{suffix}"


def _format_interval_unit(interval: int, unit: str) -> str:
    if interval == 1:
        return {"days": "Daily", "weeks": "Weekly", "months": "Monthly", "years": "Yearly"}[unit]
    return f"Every {interval} {unit}"


def format_recurrence_label(rec: dict[str, Any] | None) -> str:
    norm = normalize_recurrence(rec)
    if norm is None:
        return ""
    mode = norm["mode"]

    if mode == "after_completion":
        base = _format_interval_unit(norm["interval"], norm["unit"])
        return f"{base} · resets when done"

    if mode == "fixed_interval":
        return _format_interval_unit(norm["interval"], norm["unit"])

    if mode == "fixed_weekdays":
        wdays = norm["weekdays"]
        interval = norm["interval"]
        if wdays == [0, 1, 2, 3, 4] and interval == 1:
            days_str = "Weekdays"
            return days_str
        if wdays == [5, 6] and interval == 1:
            return "Weekends"
        days_str = ", ".join(WEEKDAY_NAMES[d] for d in wdays)
        if interval == 1:
            return f"Every {days_str}"
        return f"Every {interval} wks · {days_str}"

    if mode == "monthly_day":
        interval = norm["interval"]
        dom = norm["day_of_month"]
        span = "every month" if interval == 1 else f"every {interval} months"
        return f"{_ordinal(dom)} of {span}"

    if mode == "monthly_nth_weekday":
        interval = norm["interval"]
        nth_str = ORDINAL_LABELS.get(norm["nth"], "1st")
        wday_str = WEEKDAY_NAMES[norm["weekday"]]
        span = "every month" if interval == 1 else f"every {interval} months"
        return f"{nth_str} {wday_str} of {span}"

    # yearly_date
    return f"Yearly on {MONTH_NAMES[norm['month'] - 1]} {norm['day']}"


def legacy_columns_from_recurrence(rec: dict[str, Any]) -> tuple[str, int, list[int]]:
    """Map any recurrence mode back to valid legacy columns satisfying SQLite CHECK constraints."""
    norm = normalize_recurrence(rec) or {"mode": "after_completion", "interval": 7, "unit": "days"}
    if norm["mode"] == "fixed_weekdays":
        return "fixed_weekdays", max(1, estimate_cycle_days(norm)), norm["weekdays"]
    return "after_completion", max(1, estimate_cycle_days(norm)), []
