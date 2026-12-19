from __future__ import annotations

from typing import List

from fastapi import APIRouter, Depends

from app.auth import get_current_user
from app.dependencies import get_llm, get_memory_service
from app.models import (
    AgendaBuildRequest,
    AuthUser,
    FollowUpRequest,
    MeetingPrepRequest,
    RoleplayRequest,
    ToneAdjustRequest,
)
from app.services.llm import LLMService
from app.services.memory import HindsightMemoryService
from app.services.repository import DataRepository, get_repository

router = APIRouter(prefix="/api/ai", tags=["ai-tools"])


@router.post("/prep")
def generate_meeting_prep(
    payload: MeetingPrepRequest,
    user: AuthUser = Depends(get_current_user),
    repo: DataRepository = Depends(get_repository),
    memory: HindsightMemoryService = Depends(get_memory_service),
    llm: LLMService = Depends(get_llm),
):
    meeting = repo.get_doc("meetings", payload.meeting_id, user_id=user.uid) if payload.meeting_id else None
    title = payload.title or (meeting or {}).get("title") or "Upcoming Meeting"
    objective = payload.objective or (meeting or {}).get("description") or ""
    duration = payload.duration_minutes or (meeting or {}).get("duration_minutes") or 30

    p_ids = list(dict.fromkeys((payload.participant_ids or []) + ((meeting or {}).get("participant_ids") or [])))
    p_names = list(dict.fromkeys((payload.participant_names or []) + ((meeting or {}).get("participant_names") or [])))

    profiles = []
    for pid in p_ids:
        p = repo.get_doc("participants", pid, user_id=user.uid)
        if p:
            profiles.append(p)
            if p.get("name") and p["name"] not in p_names:
                p_names.append(p["name"])

    # Match saved participant profiles by name, or detect participant names mentioned in title/objective
    all_participants = repo.list_docs("participants", user.uid)
    if p_names and not profiles:
        low_names = {n.lower() for n in p_names}
        profiles = [p for p in all_participants if (p.get("name") or "").lower() in low_names]
        p_ids = [p["id"] for p in profiles]
    elif not p_names and not profiles:
        haystack = f"{title} {objective} {payload.context_notes or ''}".lower()
        for p in all_participants:
            pname = (p.get("name") or "").strip()
            if pname and pname.lower() in haystack:
                profiles.append(p)
                p_ids.append(p["id"])
                p_names.append(pname)

    # Retrieve relevant historical memories BEFORE generating brief
    query = f"{title} {objective} {' '.join(p_names)}".strip()
    if not query or query == "Upcoming Meeting":
        query = "concerns timeline commitments decisions requirements"
    recalled = memory.recall(user.uid, query, limit=15, participant_names=p_names)
    memories = recalled.get("results", [])

    # Retrieve prior meetings involving the same participants
    all_meetings = repo.list_docs("meetings", user.uid, order_by="scheduled_at", descending=True)
    summaries = {
        s.get("meeting_id"): s.get("summary")
        for s in repo.list_docs("meeting_summaries", user.uid)
        if s.get("meeting_id")
    }
    low_names = {n.lower() for n in p_names}
    previous_meetings = []
    for m in all_meetings:
        if payload.meeting_id and m["id"] == payload.meeting_id:
            continue
        m_names = {n.lower() for n in (m.get("participant_names") or [])}
        m_ids = set(m.get("participant_ids") or [])
        if (low_names and (low_names & m_names)) or (p_ids and (set(p_ids) & m_ids)) or (not p_names and not p_ids):
            copy = dict(m)
            copy["summary_text"] = summaries.get(m["id"], "")
            previous_meetings.append(copy)

    # Pending commitments linked to those meetings or participants
    prev_meeting_ids = {m["id"] for m in previous_meetings}
    if payload.meeting_id:
        prev_meeting_ids.add(payload.meeting_id)
    all_tasks = repo.list_docs("action_items", user.uid, order_by="created_at", descending=True)
    pending_tasks = [
        t for t in all_tasks
        if t.get("status") != "completed"
        and (
            t.get("meeting_id") in prev_meeting_ids
            or t.get("participant_id") in p_ids
            or (low_names and any(n in (t.get("owner") or "").lower() for n in low_names))
            or (not p_names and not p_ids)
        )
    ]

    brief = llm.generate_meeting_brief(
        title=title,
        objective=objective,
        duration_minutes=duration,
        participant_profiles=profiles,
        memories=memories,
        previous_meetings=previous_meetings[:6],
        pending_tasks=pending_tasks[:12],
        context_notes=payload.context_notes or "",
    )

    return {
        "title": title,
        "duration_minutes": duration,
        "brief": brief,
        "retrieved_memories": memories,
        "previous_meetings": previous_meetings[:5],
        "pending_tasks": pending_tasks[:10],
        "participants": profiles,
        "memory_status": memory.status(user.uid),
    }


@router.post("/agenda")
def build_agenda(
    payload: AgendaBuildRequest,
    user: AuthUser = Depends(get_current_user),
    memory: HindsightMemoryService = Depends(get_memory_service),
    llm: LLMService = Depends(get_llm),
):
    recalled = memory.recall(
        user.uid,
        f"{payload.title} {' '.join(payload.objectives)} {' '.join(payload.participant_names)}",
        limit=8,
        participant_names=payload.participant_names,
    )
    return llm.build_agenda(
        payload.title or "Meeting",
        payload.duration_minutes,
        payload.objectives,
        recalled.get("results", []),
    )


@router.post("/roleplay")
def roleplay(
    payload: RoleplayRequest,
    user: AuthUser = Depends(get_current_user),
    repo: DataRepository = Depends(get_repository),
    memory: HindsightMemoryService = Depends(get_memory_service),
    llm: LLMService = Depends(get_llm),
):
    p_names: List[str] = []
    for pid in payload.participant_ids:
        p = repo.get_doc("participants", pid, user_id=user.uid)
        if p and p.get("name"):
            p_names.append(p["name"])
    recalled = memory.recall(
        user.uid,
        f"{payload.persona} {payload.scenario} {payload.user_message}",
        limit=8,
        participant_names=p_names,
    )
    res = llm.roleplay_turn(
        persona=payload.persona,
        scenario=payload.scenario or "",
        history=[m.model_dump() for m in payload.history],
        user_message=payload.user_message,
        memories=recalled.get("results", []),
        request_feedback=payload.request_feedback,
    )
    res["retrieved_memories"] = recalled.get("results", [])[:5]
    return res


@router.post("/followup")
def generate_followup(
    payload: FollowUpRequest,
    user: AuthUser = Depends(get_current_user),
    repo: DataRepository = Depends(get_repository),
    memory: HindsightMemoryService = Depends(get_memory_service),
    llm: LLMService = Depends(get_llm),
):
    meeting = repo.get_doc("meetings", payload.meeting_id, user_id=user.uid) if payload.meeting_id else None
    if meeting:
        sums = repo.list_docs("meeting_summaries", user.uid, filters={"meeting_id": meeting["id"]}, order_by="created_at", descending=True)
        meeting["summary_text"] = sums[0].get("summary", "") if sums else ""
        tasks = repo.list_docs("action_items", user.uid, filters={"meeting_id": meeting["id"]})
        p_names = meeting.get("participant_names") or []
    else:
        tasks = [t for t in repo.list_docs("action_items", user.uid) if t.get("status") != "completed"][:8]
        p_names = [payload.recipient_name] if payload.recipient_name else []

    recalled = memory.recall(
        user.uid,
        f"{(meeting or {}).get('title', '')} {payload.recipient_name or ''} {payload.custom_notes or ''}",
        limit=6,
        participant_names=p_names,
    )
    return llm.generate_followup(
        fmt=payload.format,
        meeting=meeting,
        recipient_name=payload.recipient_name or (p_names[0] if p_names else ""),
        tone=payload.tone or "professional",
        custom_notes=payload.custom_notes or "",
        memories=recalled.get("results", []),
        tasks=tasks,
    )


@router.post("/tone")
def adjust_tone(
    payload: ToneAdjustRequest,
    user: AuthUser = Depends(get_current_user),
    llm: LLMService = Depends(get_llm),
):
    return llm.adjust_tone(payload.content, payload.tone)


@router.get("/insights")
def get_insights(
    user: AuthUser = Depends(get_current_user),
    repo: DataRepository = Depends(get_repository),
    memory: HindsightMemoryService = Depends(get_memory_service),
    llm: LLMService = Depends(get_llm),
):
    meetings = repo.list_docs("meetings", user.uid, order_by="scheduled_at", descending=True)
    summaries = {
        s.get("meeting_id"): s.get("summary")
        for s in repo.list_docs("meeting_summaries", user.uid)
        if s.get("meeting_id")
    }
    for m in meetings:
        m["summary_text"] = summaries.get(m["id"], "")
    memories = memory.list_memories(user.uid)["memories"]
    tasks = repo.list_docs("action_items", user.uid)
    return llm.generate_insights(meetings, memories, tasks)
