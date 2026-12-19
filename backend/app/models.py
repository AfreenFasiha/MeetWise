from __future__ import annotations

from datetime import datetime, timezone
from typing import Any, Dict, List, Literal, Optional

from pydantic import BaseModel, Field, field_validator


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


# ── Auth & Profile ───────────────────────────────────────────────────────────

class AuthUser(BaseModel):
    uid: str
    email: str
    name: str
    picture: Optional[str] = None
    auth_mode: Literal["firebase", "local_dev"] = "local_dev"


class ProfileUpdateRequest(BaseModel):
    name: Optional[str] = Field(default=None, min_length=1, max_length=120)
    role: Optional[str] = Field(default=None, max_length=120)
    organization: Optional[str] = Field(default=None, max_length=160)
    timezone: Optional[str] = Field(default=None, max_length=80)
    onboarding_completed: Optional[bool] = None
    picture: Optional[str] = Field(default=None, max_length=500)


class PreferencesUpdateRequest(BaseModel):
    meeting_reminders: Optional[bool] = None
    task_reminders: Optional[bool] = None
    email_digests: Optional[bool] = None
    auto_extract_memory: Optional[bool] = None
    default_meeting_duration: Optional[int] = Field(default=None, ge=5, le=240)
    default_tone: Optional[str] = Field(default=None, max_length=60)
    theme: Optional[Literal["light", "warm"]] = None


class DevAuthRegisterRequest(BaseModel):
    name: str = Field(..., min_length=1, max_length=120)
    email: str = Field(..., min_length=3, max_length=200)
    password: str = Field(..., min_length=6, max_length=128)

    @field_validator("email")
    @classmethod
    def validate_email(cls, v: str) -> str:
        clean = v.strip().lower()
        if "@" not in clean or "." not in clean.split("@")[-1]:
            raise ValueError("Please provide a valid email address.")
        return clean


class DevAuthLoginRequest(BaseModel):
    email: str = Field(..., min_length=3, max_length=200)
    password: str = Field(..., min_length=1, max_length=128)

    @field_validator("email")
    @classmethod
    def normalize_email(cls, v: str) -> str:
        return v.strip().lower()


# ── Chat Sessions & Messages ─────────────────────────────────────────────────

class SessionCreateRequest(BaseModel):
    title: Optional[str] = Field(default="New conversation", max_length=180)
    meeting_id: Optional[str] = None
    participant_ids: List[str] = Field(default_factory=list)


class SessionUpdateRequest(BaseModel):
    title: Optional[str] = Field(default=None, min_length=1, max_length=180)
    meeting_id: Optional[str] = None
    participant_ids: Optional[List[str]] = None
    pinned: Optional[bool] = None


class ChatMessageRequest(BaseModel):
    content: str = Field(..., min_length=1, max_length=16000)
    stream: bool = False
    meeting_id: Optional[str] = None
    participant_ids: List[str] = Field(default_factory=list)
    use_memory: bool = True


# ── Meetings ─────────────────────────────────────────────────────────────────

class TalkingPointItem(BaseModel):
    id: str
    text: str
    completed: bool = False
    priority: int = 1


class AgendaItem(BaseModel):
    topic: str
    duration_minutes: int = Field(..., ge=1, le=240)
    talking_points: List[str] = Field(default_factory=list)
    owner: Optional[str] = None


class MeetingCreateRequest(BaseModel):
    title: str = Field(..., min_length=1, max_length=200)
    description: Optional[str] = Field(default="", max_length=4000)
    scheduled_at: str = Field(..., description="ISO-8601 timestamp")
    duration_minutes: int = Field(default=30, ge=5, le=480)
    location: Optional[str] = Field(default="", max_length=300)
    meeting_link: Optional[str] = Field(default="", max_length=500)
    participant_ids: List[str] = Field(default_factory=list)
    participant_names: List[str] = Field(default_factory=list)
    notes: Optional[str] = Field(default="", max_length=50000)
    tags: List[str] = Field(default_factory=list)
    status: Literal["scheduled", "in_progress", "completed", "cancelled"] = "scheduled"


class MeetingUpdateRequest(BaseModel):
    title: Optional[str] = Field(default=None, min_length=1, max_length=200)
    description: Optional[str] = Field(default=None, max_length=4000)
    scheduled_at: Optional[str] = None
    duration_minutes: Optional[int] = Field(default=None, ge=5, le=480)
    location: Optional[str] = Field(default=None, max_length=300)
    meeting_link: Optional[str] = Field(default=None, max_length=500)
    participant_ids: Optional[List[str]] = None
    participant_names: Optional[List[str]] = None
    notes: Optional[str] = Field(default=None, max_length=50000)
    tags: Optional[List[str]] = None
    status: Optional[Literal["scheduled", "in_progress", "completed", "cancelled"]] = None
    talking_points: Optional[List[TalkingPointItem]] = None
    agenda: Optional[List[AgendaItem]] = None


class MeetingAnalyzeRequest(BaseModel):
    notes: Optional[str] = None
    save_to_memory: bool = True
    create_tasks: bool = True


# ── Participants ─────────────────────────────────────────────────────────────

class ParticipantCreateRequest(BaseModel):
    name: str = Field(..., min_length=1, max_length=160)
    email: Optional[str] = Field(default="", max_length=200)
    role: Optional[str] = Field(default="", max_length=160)
    organization: Optional[str] = Field(default="", max_length=160)
    concerns: List[str] = Field(default_factory=list)
    preferences: List[str] = Field(default_factory=list)
    notes: Optional[str] = Field(default="", max_length=4000)


class ParticipantUpdateRequest(BaseModel):
    name: Optional[str] = Field(default=None, min_length=1, max_length=160)
    email: Optional[str] = Field(default=None, max_length=200)
    role: Optional[str] = Field(default=None, max_length=160)
    organization: Optional[str] = Field(default=None, max_length=160)
    concerns: Optional[List[str]] = None
    preferences: Optional[List[str]] = None
    notes: Optional[str] = Field(default=None, max_length=4000)


# ── Tasks & Commitments ──────────────────────────────────────────────────────

class TaskCreateRequest(BaseModel):
    title: str = Field(..., min_length=1, max_length=240)
    description: Optional[str] = Field(default="", max_length=2000)
    owner: Optional[str] = Field(default="", max_length=120)
    meeting_id: Optional[str] = None
    session_id: Optional[str] = None
    participant_id: Optional[str] = None
    due_date: Optional[str] = None
    priority: Literal["low", "medium", "high"] = "medium"
    status: Literal["pending", "completed", "missed"] = "pending"
    source_type: Literal["manual", "meeting", "chat"] = "manual"


class TaskUpdateRequest(BaseModel):
    title: Optional[str] = Field(default=None, min_length=1, max_length=240)
    description: Optional[str] = Field(default=None, max_length=2000)
    owner: Optional[str] = Field(default=None, max_length=120)
    meeting_id: Optional[str] = None
    participant_id: Optional[str] = None
    due_date: Optional[str] = None
    priority: Optional[Literal["low", "medium", "high"]] = None
    status: Optional[Literal["pending", "completed", "missed"]] = None


# ── Memory ───────────────────────────────────────────────────────────────────

class MemoryCreateRequest(BaseModel):
    content: str = Field(..., min_length=2, max_length=4000)
    category: Literal[
        "fact",
        "decision",
        "commitment",
        "concern",
        "requirement",
        "preference",
        "participant",
        "unresolved",
        "topic",
        "context",
    ] = "fact"
    confidence: Literal["confirmed", "inferred"] = "confirmed"
    source_type: Literal["manual", "meeting", "session", "document"] = "manual"
    source_id: Optional[str] = None
    source_label: Optional[str] = None
    participant_ids: List[str] = Field(default_factory=list)
    participant_names: List[str] = Field(default_factory=list)
    tags: List[str] = Field(default_factory=list)


class MemoryUpdateRequest(BaseModel):
    content: Optional[str] = Field(default=None, min_length=2, max_length=4000)
    category: Optional[str] = None
    confidence: Optional[Literal["confirmed", "inferred"]] = None
    tags: Optional[List[str]] = None


class MemoryRecallRequest(BaseModel):
    query: str = Field(..., min_length=1, max_length=1000)
    limit: int = Field(default=10, ge=1, le=50)
    participant_names: List[str] = Field(default_factory=list)


class MemoryReflectRequest(BaseModel):
    query: str = Field(..., min_length=1, max_length=2000)


# ── AI Tools ─────────────────────────────────────────────────────────────────

class MeetingPrepRequest(BaseModel):
    meeting_id: Optional[str] = None
    title: Optional[str] = Field(default=None, max_length=200)
    objective: Optional[str] = Field(default=None, max_length=2000)
    participant_ids: List[str] = Field(default_factory=list)
    participant_names: List[str] = Field(default_factory=list)
    duration_minutes: int = Field(default=30, ge=5, le=240)
    context_notes: Optional[str] = Field(default="", max_length=10000)


class AgendaBuildRequest(BaseModel):
    meeting_id: Optional[str] = None
    title: Optional[str] = Field(default="Meeting", max_length=200)
    duration_minutes: int = Field(default=30, ge=5, le=240)
    objectives: List[str] = Field(default_factory=list)
    participant_names: List[str] = Field(default_factory=list)


class RoleplayMessage(BaseModel):
    role: Literal["user", "assistant"]
    content: str


class RoleplayRequest(BaseModel):
    persona: str = Field(..., min_length=2, max_length=120)
    scenario: Optional[str] = Field(default="", max_length=2000)
    meeting_id: Optional[str] = None
    participant_ids: List[str] = Field(default_factory=list)
    history: List[RoleplayMessage] = Field(default_factory=list)
    user_message: str = Field(..., min_length=1, max_length=4000)
    request_feedback: bool = True


class FollowUpRequest(BaseModel):
    meeting_id: Optional[str] = None
    format: Literal[
        "follow_up_email",
        "recap_message",
        "next_steps",
        "participant_message",
        "future_agenda",
    ] = "follow_up_email"
    recipient_name: Optional[str] = Field(default="", max_length=160)
    tone: Optional[str] = Field(default="professional", max_length=80)
    custom_notes: Optional[str] = Field(default="", max_length=4000)


class ToneAdjustRequest(BaseModel):
    content: str = Field(..., min_length=1, max_length=16000)
    tone: Literal[
        "executive",
        "concise",
        "persuasive",
        "technical",
        "five_minute_sync",
        "warm",
    ]


class NotificationUpdateRequest(BaseModel):
    read: bool = True
