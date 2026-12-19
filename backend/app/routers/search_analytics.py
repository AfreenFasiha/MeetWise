from __future__ import annotations

from collections import Counter
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, Query

from app.auth import get_current_user
from app.dependencies import get_calendar_service, get_memory_service
from app.models import AuthUser, utc_now_iso
from app.services.calendar import GoogleCalendarService
from app.services.memory import HindsightMemoryService
from app.services.repository import DataRepository, get_repository

router = APIRouter(prefix="/api", tags=["search-analytics"])


def _in_date_range(ts: str, date_from: Optional[str], date_to: Optional[str]) -> bool:
    day = (ts or "")[:10]
    if date_from and day and day < date_from:
        return False
    if date_to and day and day > date_to:
        return False
    return True


@router.get("/dashboard")
def get_dashboard(
    user: AuthUser = Depends(get_current_user),
    repo: DataRepository = Depends(get_repository),
    memory: HindsightMemoryService = Depends(get_memory_service),
    calendar: GoogleCalendarService = Depends(get_calendar_service),
):
    now_iso = utc_now_iso()
    today = now_iso[:10]

    meetings = repo.list_docs("meetings", user.uid, order_by="scheduled_at", descending=True)
    sessions = repo.list_docs("sessions", user.uid, order_by="updated_at", descending=True)
    tasks = repo.list_docs("action_items", user.uid, order_by="created_at", descending=True)
    participants = repo.list_docs("participants", user.uid)
    notifications = repo.list_docs("notifications", user.uid, order_by="created_at", descending=True, limit=8)
    memories_res = memory.list_memories(user.uid)
    memories = memories_res["memories"]

    upcoming = sorted(
        [m for m in meetings if str(m.get("scheduled_at") or "") >= now_iso and m.get("status") not in ("completed", "cancelled")],
        key=lambda m: str(m.get("scheduled_at") or ""),
    )
    recent_meetings = [m for m in meetings if m not in upcoming][:5]

    pending_tasks = [t for t in tasks if t.get("status") == "pending"]
    completed_tasks = [t for t in tasks if t.get("status") == "completed"]
    overdue_tasks = [t for t in pending_tasks if t.get("due_date") and str(t["due_date"])[:10] < today]
    missed_tasks = [t for t in tasks if t.get("status") == "missed"]

    return {
        "stats": {
            "total_meetings": len(meetings),
            "upcoming_meetings": len(upcoming),
            "pending_commitments": len(pending_tasks),
            "completed_tasks": len(completed_tasks),
            "overdue_tasks": len(overdue_tasks),
            "missed_commitments": len(missed_tasks),
            "total_memories": len(memories),
            "total_participants": len(participants),
            "total_conversations": len(sessions),
        },
        "upcoming_meetings": upcoming[:5],
        "recent_meetings": recent_meetings,
        "pending_commitments": pending_tasks[:6],
        "completed_tasks": completed_tasks[:5],
        "recent_conversations": sessions[:5],
        "reminders": notifications[:5],
        "recent_memories": memories[:5],
        "memory_status": memories_res["memory_status"],
        "calendar_status": calendar.get_status(user.uid),
    }


@router.get("/search")
def global_search(
    q: str = Query(default="", max_length=300),
    date_from: Optional[str] = Query(default=None),
    date_to: Optional[str] = Query(default=None),
    user: AuthUser = Depends(get_current_user),
    repo: DataRepository = Depends(get_repository),
    memory: HindsightMemoryService = Depends(get_memory_service),
):
    query = q.strip().lower()

    def matches(text: str) -> bool:
        return not query or query in (text or "").lower()

    sessions = [
        s for s in repo.list_docs("sessions", user.uid, order_by="updated_at", descending=True)
        if _in_date_range(s.get("updated_at", ""), date_from, date_to)
        and (matches(s.get("title", "")) or matches(s.get("last_message_preview", "")))
    ]
    meetings = [
        m for m in repo.list_docs("meetings", user.uid, order_by="scheduled_at", descending=True)
        if _in_date_range(m.get("scheduled_at", ""), date_from, date_to)
        and (
            matches(m.get("title", ""))
            or matches(m.get("description", ""))
            or matches(m.get("notes", ""))
            or matches(" ".join(m.get("participant_names") or []))
        )
    ]
    participants = [
        p for p in repo.list_docs("participants", user.uid)
        if _in_date_range(p.get("updated_at", ""), date_from, date_to)
        and (
            matches(p.get("name", ""))
            or matches(p.get("role", ""))
            or matches(p.get("organization", ""))
            or matches(" ".join(p.get("concerns") or []))
        )
    ]
    tasks = [
        t for t in repo.list_docs("action_items", user.uid, order_by="created_at", descending=True)
        if _in_date_range(t.get("created_at", ""), date_from, date_to)
        and (matches(t.get("title", "")) or matches(t.get("description", "")) or matches(t.get("owner", "")))
    ]
    summaries = [
        s for s in repo.list_docs("meeting_summaries", user.uid, order_by="created_at", descending=True)
        if _in_date_range(s.get("created_at", ""), date_from, date_to)
        and (
            matches(s.get("summary", ""))
            or matches(" ".join(s.get("decisions") or []))
            or matches(" ".join(s.get("key_points") or []))
        )
    ]
    memories = [
        mem for mem in memory.list_memories(user.uid)["memories"]
        if _in_date_range(mem.get("created_at", ""), date_from, date_to)
        and (matches(mem.get("content", "")) or matches(mem.get("source_label", "")) or matches(" ".join(mem.get("participant_names") or [])))
    ]

    return {
        "query": q,
        "sessions": sessions[:20],
        "meetings": meetings[:20],
        "participants": participants[:20],
        "tasks": tasks[:20],
        "decisions_and_points": summaries[:20],
        "memories": memories[:25],
    }


@router.get("/analytics")
def get_analytics(
    user: AuthUser = Depends(get_current_user),
    repo: DataRepository = Depends(get_repository),
    memory: HindsightMemoryService = Depends(get_memory_service),
):
    meetings = repo.list_docs("meetings", user.uid)
    tasks = repo.list_docs("action_items", user.uid)
    sessions = repo.list_docs("sessions", user.uid)
    participants = repo.list_docs("participants", user.uid)
    memories = memory.list_memories(user.uid)["memories"]

    today = datetime.now(timezone.utc).date()
    # Weekly meeting activity across last 6 weeks (real stored data)
    weekly_activity: List[Dict[str, Any]] = []
    for weeks_ago in range(5, -1, -1):
        start = today - timedelta(days=today.weekday() + weeks_ago * 7)
        end = start + timedelta(days=6)
        count = 0
        for m in meetings:
            day_str = str(m.get("scheduled_at") or "")[:10]
            try:
                d = datetime.fromisoformat(day_str).date()
                if start <= d <= end:
                    count += 1
            except Exception:
                continue
        weekly_activity.append({"label": start.strftime("%b %d"), "meetings": count})

    # Participant interaction counts
    p_counter: Counter = Counter()
    for m in meetings:
        for name in m.get("participant_names") or []:
            if name:
                p_counter[name] += 1
    participant_history = [
        {"name": name, "meetings": count}
        for name, count in p_counter.most_common(8)
    ]

    # Memory breakdown by category
    mem_counter: Counter = Counter(m.get("category", "fact") for m in memories)
    memory_categories = [
        {"category": cat, "count": cnt}
        for cat, cnt in mem_counter.most_common()
    ]

    today_iso = today.isoformat()
    completed = sum(1 for t in tasks if t.get("status") == "completed")
    pending = sum(1 for t in tasks if t.get("status") == "pending")
    missed = sum(1 for t in tasks if t.get("status") == "missed")
    overdue = sum(1 for t in tasks if t.get("status") == "pending" and t.get("due_date") and str(t["due_date"])[:10] < today_iso)

    return {
        "totals": {
            "total_meetings": len(meetings),
            "completed_tasks": completed,
            "pending_tasks": pending,
            "missed_commitments": missed,
            "overdue_tasks": overdue,
            "total_conversations": len(sessions),
            "total_participants": len(participants),
            "total_memories": len(memories),
        },
        "weekly_activity": weekly_activity,
        "participant_history": participant_history,
        "memory_categories": memory_categories,
    }
