"""Pydantic v2 request models for Linen API."""

from __future__ import annotations

from typing import Literal
from pydantic import BaseModel, Field

TaskStatus = Literal["today", "inbox", "someday", "done"]
EnergyLevel = Literal["low", "medium", "high"]
OwnerScope = Literal["primary", "partner", "shared"]
CadenceType = Literal["after_completion", "fixed_weekdays"]
RecurrenceMode = Literal[
    "after_completion",
    "fixed_interval",
    "fixed_weekdays",
    "monthly_day",
    "monthly_nth_weekday",
    "yearly_date",
]
RecurrenceUnit = Literal["days", "weeks", "months", "years"]
RoutineTime = Literal["morning", "afternoon", "evening", "weekly", "anytime"]
EssentialTime = Literal["anytime", "morning", "evening"]
ListAccent = Literal["fig", "sage", "honey", "clay", "chambray"]


class RecurrenceSpec(BaseModel):
    mode: RecurrenceMode = "after_completion"
    interval: int | None = Field(default=1, ge=1, le=365)
    unit: RecurrenceUnit | None = "days"
    weekdays: list[int] | None = None
    day_of_month: int | None = Field(default=1, ge=-1, le=31)
    nth: int | None = Field(default=1, ge=-1, le=4)
    weekday: int | None = Field(default=0, ge=0, le=6)
    month: int | None = Field(default=1, ge=1, le=12)
    day: int | None = Field(default=1, ge=1, le=31)


class TaskCreate(BaseModel):
    title: str = Field(..., min_length=1, max_length=240)
    notes: str = ""
    status: TaskStatus = "today"
    is_top3: bool = False
    is_essential: bool = False
    essential_time: EssentialTime = "anytime"
    energy: EnergyLevel = "medium"
    est_minutes: int | None = Field(default=15, ge=1, le=480)
    owner: OwnerScope = "primary"
    due_date: str | None = None
    recurrence: RecurrenceSpec | None = None
    subtasks: list[str] = Field(default_factory=list)


class TaskPatch(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=240)
    notes: str | None = None
    status: TaskStatus | None = None
    is_top3: bool | None = None
    is_essential: bool | None = None
    essential_time: EssentialTime | None = None
    energy: EnergyLevel | None = None
    est_minutes: int | None = Field(default=None, ge=1, le=480)
    owner: OwnerScope | None = None
    due_date: str | None = None
    recurrence: RecurrenceSpec | None = None
    clear_recurrence: bool = False
    sort_order: int | None = None


class BatchDumpCreate(BaseModel):
    text: str = Field(..., min_length=1)
    owner: OwnerScope = "primary"
    energy: EnergyLevel = "medium"


class PromoteChoreRequest(BaseModel):
    room: str = "General"
    cadence_type: CadenceType = "after_completion"
    interval_days: int = Field(default=7, ge=1, le=365)
    weekdays: list[int] = Field(default_factory=list)
    recurrence: RecurrenceSpec | None = None
    owner: OwnerScope | None = None


class MoveToListRequest(BaseModel):
    list_id: int
    keep_task: bool = False


class SubtaskCreate(BaseModel):
    title: str = Field(..., min_length=1, max_length=200)


class SubtaskPatch(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=200)
    is_done: bool | None = None
    sort_order: int | None = None


class ChoreCreate(BaseModel):
    title: str = Field(..., min_length=1, max_length=200)
    room: str = Field(default="General", min_length=1, max_length=60)
    notes: str = ""
    cadence_type: CadenceType = "after_completion"
    interval_days: int = Field(default=7, ge=1, le=365)
    weekdays: list[int] = Field(default_factory=list)
    recurrence: RecurrenceSpec | None = None
    next_due_date: str | None = None
    energy: EnergyLevel = "low"
    est_minutes: int | None = Field(default=10, ge=1, le=480)
    owner: OwnerScope = "shared"
    is_top3: bool = False
    is_essential: bool = False
    essential_time: EssentialTime = "anytime"


class ChorePatch(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=200)
    room: str | None = Field(default=None, min_length=1, max_length=60)
    notes: str | None = None
    cadence_type: CadenceType | None = None
    interval_days: int | None = Field(default=None, ge=1, le=365)
    weekdays: list[int] | None = None
    recurrence: RecurrenceSpec | None = None
    next_due_date: str | None = None
    energy: EnergyLevel | None = None
    est_minutes: int | None = Field(default=None, ge=1, le=480)
    owner: OwnerScope | None = None
    is_top3: bool | None = None
    is_essential: bool | None = None
    essential_time: EssentialTime | None = None
    is_active: bool | None = None


class ChoreCompleteRequest(BaseModel):
    completed_by: OwnerScope = "primary"


class RoutineCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=120)
    time_of_day: RoutineTime = "morning"
    owner: OwnerScope = "primary"
    steps: list[str] = Field(default_factory=list)


class RoutinePatch(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=120)
    time_of_day: RoutineTime | None = None
    owner: OwnerScope | None = None
    sort_order: int | None = None


class RoutineStepCreate(BaseModel):
    title: str = Field(..., min_length=1, max_length=200)
    est_minutes: int | None = Field(default=3, ge=1, le=120)


class RoutineStepPatch(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=200)
    est_minutes: int | None = Field(default=None, ge=1, le=120)
    sort_order: int | None = None


class ListCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=80)
    accent: ListAccent = "fig"
    icon: str = "shopping-bag"


class ListPatch(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=80)
    accent: ListAccent | None = None
    icon: str | None = None
    sort_order: int | None = None


class ListItemCreate(BaseModel):
    title: str = Field(..., min_length=1, max_length=200)
    note: str = ""
    owner: OwnerScope = "shared"
    is_essential: bool = False
    essential_time: EssentialTime = "anytime"


class ListItemPatch(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=200)
    note: str | None = None
    owner: OwnerScope | None = None
    is_checked: bool | None = None
    sort_order: int | None = None


class FocusSessionCreate(BaseModel):
    task_id: int | None = None
    chore_id: int | None = None
    label: str = Field(..., min_length=1, max_length=200)
    duration_minutes: int = Field(default=15, ge=1, le=180)


class FocusSessionPatch(BaseModel):
    completed: bool | None = None
    duration_minutes: int | None = Field(default=None, ge=1, le=180)
    ended: bool | None = None


NotifyTarget = Literal["primary", "partner", "both"]
AppTab = Literal["today", "tasks", "chores", "dump", "lists"]


class SettingsPatch(BaseModel):
    primary_member_name: str | None = Field(default=None, min_length=1, max_length=40)
    partner_member_name: str | None = Field(default=None, min_length=1, max_length=40)
    primary_member_email: str | None = Field(default=None, max_length=160)
    partner_member_email: str | None = Field(default=None, max_length=160)
    timezone: str | None = None
    primary_notify_service: str | None = None
    partner_notify_service: str | None = None
    notify_app_url: str | None = None
    notify_morning_enabled: bool | None = None
    notify_morning_time: str | None = None
    notify_morning_target: NotifyTarget | None = None
    notify_evening_enabled: bool | None = None
    notify_evening_time: str | None = None
    notify_evening_target: NotifyTarget | None = None
    notify_primary_morning_enabled: bool | None = None
    notify_primary_morning_time: str | None = None
    notify_primary_evening_enabled: bool | None = None
    notify_primary_evening_time: str | None = None
    notify_partner_morning_enabled: bool | None = None
    notify_partner_morning_time: str | None = None
    notify_partner_evening_enabled: bool | None = None
    notify_partner_evening_time: str | None = None
    notify_handoff_enabled: bool | None = None
    notify_handoff_lists: bool | None = None
    gemini_api_key: str | None = None
    clear_gemini_api_key: bool = False
    gemini_model: str | None = None
    rooms: list[str] | None = None
    theme: Literal["light", "dark", "auto"] | None = None


class RoomRenameRequest(BaseModel):
    old_name: str = Field(..., min_length=1, max_length=40)
    new_name: str = Field(..., min_length=1, max_length=40)


class NotifyNudgeRequest(BaseModel):
    target: Literal["primary", "partner"] = "partner"
    title: str = Field(default="Linen", max_length=120)
    message: str = Field(..., min_length=1, max_length=500)
    tab: AppTab | None = "today"


class NotifyTestRequest(BaseModel):
    target: Literal["primary", "partner"] = "primary"
    service_override: str | None = None
    app_url_override: str | None = None


class NotifyPreviewRequest(BaseModel):
    kind: Literal["morning", "evening"]
    send: bool = True
    target_override: NotifyTarget | None = None


class PushKeys(BaseModel):
    p256dh: str = Field(..., min_length=10, max_length=256)
    auth: str = Field(..., min_length=8, max_length=128)


class PushSubscribeRequest(BaseModel):
    member: Literal["primary", "partner"] = "primary"
    device_label: str = Field(default="", max_length=80)
    endpoint: str = Field(..., min_length=10, max_length=1024)
    keys: PushKeys


class PushTestRequest(BaseModel):
    subscription_id: int | None = None
    member: Literal["primary", "partner"] | None = None


class AiTestRequest(BaseModel):
    api_key_override: str | None = None
    model_override: str | None = None


class AiParseDumpRequest(BaseModel):
    text: str | None = None
    audio_base64: str | None = None
    audio_mime: str | None = None
    default_owner: OwnerScope = "primary"


class AiCommitItem(BaseModel):
    kind: Literal["task", "chore", "list_item"] = "task"
    title: str = Field(..., min_length=1, max_length=240)
    notes: str = ""
    status: Literal["today", "inbox", "someday"] = "today"
    owner: OwnerScope = "primary"
    energy: EnergyLevel = "medium"
    est_minutes: int | None = Field(default=15, ge=1, le=240)
    due_date: str | None = None
    is_essential: bool = False
    room: str = "General"
    list_id: int | None = None
    recurrence: RecurrenceSpec | None = None
    subtasks: list[str] = Field(default_factory=list)


class AiCommitDumpRequest(BaseModel):
    items: list[AiCommitItem] = Field(default_factory=list)
