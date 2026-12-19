from __future__ import annotations

import json
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from fastapi.responses import StreamingResponse

from app.auth import get_current_user
from app.dependencies import get_llm, get_memory_service
from app.models import (
    AuthUser,
    ChatMessageRequest,
    SessionCreateRequest,
    SessionUpdateRequest,
    utc_now_iso,
)
from app.services.llm import LLMService
from app.services.memory import HindsightMemoryService
from app.services.repository import DataRepository, get_repository, new_id

router = APIRouter(prefix="/api/sessions", tags=["sessions"])


def _auto_title(content: str) -> str:
    clean = " ".join((content or "").strip().split())
    if not clean:
        return "New conversation"
    return clean[:58] + ("…" if len(clean) > 58 else "")


def _gather_context(
    repo: DataRepository,
    memory: HindsightMemoryService,
    user_id: str,
    query: str,
    participant_ids: List[str],
    meeting_id: Optional[str],
    use_memory: bool = True,
) -> Dict[str, Any]:
    participants = []
    for pid in participant_ids:
        p = repo.get_doc("participants", pid, user_id=user_id)
        if p:
            participants.append(p)
    participant_names = [p["name"] for p in participants if p.get("name")]

    recalled = (
        memory.recall(user_id, query, limit=8, participant_names=participant_names)
        if use_memory
        else {"results": [], "provider": "disabled", "live_hindsight": False}
    )

    meetings = repo.list_docs("meetings", user_id, order_by="scheduled_at", descending=True, limit=12)
    if meeting_id:
        meetings = sorted(meetings, key=lambda m: 0 if m["id"] == meeting_id else 1)
    summaries = {
        s.get("meeting_id"): s.get("summary")
        for s in repo.list_docs("meeting_summaries", user_id)
        if s.get("meeting_id")
    }
    for m in meetings:
        m["summary_text"] = summaries.get(m["id"], "")

    tasks = [
        t for t in repo.list_docs("action_items", user_id, order_by="created_at", descending=True)
        if t.get("status") != "completed"
    ]
    return {
        "memories": recalled.get("results", []),
        "memory_provider": recalled.get("provider"),
        "live_hindsight": recalled.get("live_hindsight", False),
        "meetings": meetings[:5],
        "tasks": tasks[:8],
        "participants": participants,
        "participant_names": participant_names,
    }


@router.get("")
def list_sessions(
    search: Optional[str] = Query(default=None),
    user: AuthUser = Depends(get_current_user),
    repo: DataRepository = Depends(get_repository),
):
    sessions = repo.list_docs("sessions", user.uid, order_by="updated_at", descending=True)
    if search:
        q = search.strip().lower()
        sessions = [
            s for s in sessions
            if q in (s.get("title") or "").lower() or q in (s.get("last_message_preview") or "").lower()
        ]
    return {"sessions": sessions}


@router.post("", status_code=status.HTTP_201_CREATED)
def create_session(
    payload: SessionCreateRequest,
    user: AuthUser = Depends(get_current_user),
    repo: DataRepository = Depends(get_repository),
):
    session_id = new_id("ses")
    now = utc_now_iso()
    doc = repo.set_doc(
        "sessions",
        session_id,
        {
            "user_id": user.uid,
            "title": (payload.title or "New conversation").strip(),
            "meeting_id": payload.meeting_id,
            "participant_ids": payload.participant_ids,
            "pinned": False,
            "message_count": 0,
            "last_message_preview": "",
            "created_at": now,
            "updated_at": now,
        },
    )
    return doc


@router.get("/{session_id}")
def get_session(
    session_id: str,
    user: AuthUser = Depends(get_current_user),
    repo: DataRepository = Depends(get_repository),
):
    session = repo.get_doc("sessions", session_id, user_id=user.uid)
    if not session:
        raise HTTPException(status_code=404, detail="Conversation not found.")
    messages = repo.list_docs(
        "messages",
        user.uid,
        filters={"session_id": session_id},
        order_by="created_at",
        descending=False,
    )
    return {"session": session, "messages": messages}


@router.patch("/{session_id}")
def update_session(
    session_id: str,
    payload: SessionUpdateRequest,
    user: AuthUser = Depends(get_current_user),
    repo: DataRepository = Depends(get_repository),
):
    updates = {k: v for k, v in payload.model_dump().items() if v is not None}
    updated = repo.update_doc("sessions", session_id, updates, user_id=user.uid)
    if not updated:
        raise HTTPException(status_code=404, detail="Conversation not found.")
    return updated


@router.delete("/{session_id}")
def delete_session(
    session_id: str,
    delete_memories: bool = Query(default=False, description="Also delete long-term memories extracted from this conversation"),
    user: AuthUser = Depends(get_current_user),
    repo: DataRepository = Depends(get_repository),
    memory: HindsightMemoryService = Depends(get_memory_service),
):
    session = repo.get_doc("sessions", session_id, user_id=user.uid)
    if not session:
        raise HTTPException(status_code=404, detail="Conversation not found.")
    deleted_messages = repo.delete_where("messages", user.uid, {"session_id": session_id})
    deleted_memories = 0
    if delete_memories:
        deleted_memories = memory.delete_by_source(user.uid, "session", session_id)
    repo.delete_doc("sessions", session_id, user_id=user.uid)
    return {
        "deleted": True,
        "id": session_id,
        "deleted_messages": deleted_messages,
        "deleted_memories": deleted_memories,
        "memories_preserved": not delete_memories,
    }


@router.get("/{session_id}/recap")
def get_last_session_recap(
    session_id: str,
    user: AuthUser = Depends(get_current_user),
    repo: DataRepository = Depends(get_repository),
    memory: HindsightMemoryService = Depends(get_memory_service),
):
    session = repo.get_doc("sessions", session_id, user_id=user.uid)
    if not session:
        raise HTTPException(status_code=404, detail="Conversation not found.")
    all_sessions = repo.list_docs("sessions", user.uid, order_by="updated_at", descending=True)
    prev_session = next((s for s in all_sessions if s["id"] != session_id and s.get("message_count", 0) > 0), None)
    recent_meetings = repo.list_docs("meetings", user.uid, order_by="scheduled_at", descending=True, limit=3)
    summaries = {
        s.get("meeting_id"): s
        for s in repo.list_docs("meeting_summaries", user.uid)
        if s.get("meeting_id")
    }
    latest_meeting = recent_meetings[0] if recent_meetings else None
    latest_summary = summaries.get(latest_meeting["id"]) if latest_meeting else None
    pending_tasks = [
        t for t in repo.list_docs("action_items", user.uid, order_by="created_at", descending=True)
        if t.get("status") == "pending"
    ][:5]
    recalled = memory.list_memories(user.uid)["memories"][:5]

    return {
        "previous_session": prev_session,
        "latest_meeting": latest_meeting,
        "summary": (latest_summary or {}).get("summary") or (prev_session or {}).get("last_message_preview") or "",
        "key_points": (latest_summary or {}).get("key_points", [])[:4],
        "decisions": (latest_summary or {}).get("decisions", [])[:4],
        "pending_items": pending_tasks,
        "relevant_memories": recalled,
    }


@router.post("/{session_id}/messages")
def send_message(
    session_id: str,
    payload: ChatMessageRequest,
    user: AuthUser = Depends(get_current_user),
    repo: DataRepository = Depends(get_repository),
    memory: HindsightMemoryService = Depends(get_memory_service),
    llm: LLMService = Depends(get_llm),
):
    session = repo.get_doc("sessions", session_id, user_id=user.uid)
    if not session:
        raise HTTPException(status_code=404, detail="Conversation not found.")

    history = repo.list_docs(
        "messages",
        user.uid,
        filters={"session_id": session_id},
        order_by="created_at",
        descending=False,
    )
    user_msg = repo.set_doc(
        "messages",
        new_id("msg"),
        {
            "user_id": user.uid,
            "session_id": session_id,
            "role": "user",
            "content": payload.content.strip(),
            "created_at": utc_now_iso(),
        },
    )

    prefs = repo.get_doc("user_preferences", user.uid, user_id=user.uid) or {}
    participant_ids = payload.participant_ids or session.get("participant_ids") or []
    meeting_id = payload.meeting_id or session.get("meeting_id")
    ctx = _gather_context(
        repo,
        memory,
        user.uid,
        payload.content,
        participant_ids,
        meeting_id,
        use_memory=payload.use_memory,
    )

    # Optionally auto-extract durable memories from user's message
    extracted_memories: List[Dict[str, Any]] = []
    if prefs.get("auto_extract_memory", True):
        candidates = llm.extract_memories_from_message(payload.content, ctx["participant_names"])
        for cand in candidates:
            if not cand.get("content"):
                continue
            saved = memory.retain(
                user.uid,
                cand["content"],
                category=cand.get("category", "context"),
                confidence=cand.get("confidence", "confirmed"),
                source_type="session",
                source_id=session_id,
                source_label=f"Chat: {session.get('title', 'Conversation')}",
                participant_ids=participant_ids,
                participant_names=ctx["participant_names"],
            )
            extracted_memories.append(saved)

    if payload.stream:
        async def event_stream():
            chunks: List[str] = []
            meta: Dict[str, Any] = {}
            yield f"data: {json.dumps({'type': 'user_message', 'message': user_msg, 'retrieved_memories': ctx['memories'], 'extracted_memories': extracted_memories, 'memory_provider': ctx['memory_provider']})}\n\n"
            async for evt in llm.stream_chat(
                user.name,
                history,
                payload.content,
                ctx["memories"],
                ctx["meetings"],
                ctx["tasks"],
            ):
                if evt.get("event") == "delta":
                    text = evt.get("text", "")
                    chunks.append(text)
                    yield f"data: {json.dumps({'type': 'delta', 'text': text})}\n\n"
                elif evt.get("event") == "meta":
                    meta = evt
            full_text = "".join(chunks).strip() or "No response generated."
            retrieved_refs = [
                {
                    "id": m.get("id"),
                    "content": (m.get("content") or "")[:240],
                    "category": m.get("category", "fact"),
                    "confidence": m.get("confidence", "confirmed"),
                    "source_type": m.get("source_type", "memory"),
                    "source_id": m.get("source_id"),
                    "source_label": m.get("source_label", "Saved memory"),
                }
                for m in ctx["memories"][:6]
            ]
            assistant_msg = repo.set_doc(
                "messages",
                new_id("msg"),
                {
                    "user_id": user.uid,
                    "session_id": session_id,
                    "role": "assistant",
                    "content": full_text,
                    "provider": meta.get("provider", "unconfigured"),
                    "used_llm": meta.get("used_llm", False),
                    "retrieved_memory_ids": [m.get("id") for m in ctx["memories"]],
                    "retrieved_memories": retrieved_refs,
                    "created_at": utc_now_iso(),
                },
            )
            new_title = session.get("title")
            if session.get("message_count", 0) == 0 and (not new_title or new_title == "New conversation"):
                new_title = _auto_title(payload.content)
            repo.update_doc(
                "sessions",
                session_id,
                {
                    "title": new_title,
                    "message_count": len(history) + 2,
                    "last_message_preview": full_text[:140],
                },
                user_id=user.uid,
            )
            yield f"data: {json.dumps({'type': 'done', 'assistant_message': assistant_msg, 'session_title': new_title})}\n\n"

        return StreamingResponse(event_stream(), media_type="text/event-stream")

    ai_res = llm.chat(
        user.name,
        history,
        payload.content,
        ctx["memories"],
        ctx["meetings"],
        ctx["tasks"],
    )
    retrieved_refs = [
        {
            "id": m.get("id"),
            "content": (m.get("content") or "")[:240],
            "category": m.get("category", "fact"),
            "confidence": m.get("confidence", "confirmed"),
            "source_type": m.get("source_type", "memory"),
            "source_id": m.get("source_id"),
            "source_label": m.get("source_label", "Saved memory"),
        }
        for m in ctx["memories"][:6]
    ]
    assistant_msg = repo.set_doc(
        "messages",
        new_id("msg"),
        {
            "user_id": user.uid,
            "session_id": session_id,
            "role": "assistant",
            "content": ai_res["content"],
            "provider": ai_res.get("provider", "unconfigured"),
            "used_llm": ai_res.get("used_llm", False),
            "retrieved_memory_ids": [m.get("id") for m in ctx["memories"]],
            "retrieved_memories": retrieved_refs,
            "created_at": utc_now_iso(),
        },
    )
    new_title = session.get("title")
    if session.get("message_count", 0) == 0 and (not new_title or new_title == "New conversation"):
        new_title = _auto_title(payload.content)
    updated_session = repo.update_doc(
        "sessions",
        session_id,
        {
            "title": new_title,
            "message_count": len(history) + 2,
            "last_message_preview": ai_res["content"][:140],
        },
        user_id=user.uid,
    )
    return {
        "session": updated_session,
        "user_message": user_msg,
        "assistant_message": assistant_msg,
        "retrieved_memories": ctx["memories"],
        "extracted_memories": extracted_memories,
        "memory_provider": ctx["memory_provider"],
        "live_hindsight": ctx["live_hindsight"],
    }


@router.post("/{session_id}/save-memory")
def save_session_as_memory(
    session_id: str,
    user: AuthUser = Depends(get_current_user),
    repo: DataRepository = Depends(get_repository),
    memory: HindsightMemoryService = Depends(get_memory_service),
    llm: LLMService = Depends(get_llm),
):
    session = repo.get_doc("sessions", session_id, user_id=user.uid)
    if not session:
        raise HTTPException(status_code=404, detail="Conversation not found.")
    messages = repo.list_docs("messages", user.uid, filters={"session_id": session_id}, order_by="created_at", descending=False)
    transcript = "\n".join(f"{m.get('role', 'user').upper()}: {m.get('content', '')}" for m in messages)
    participant_ids = session.get("participant_ids") or []
    p_names = [
        (repo.get_doc("participants", pid, user_id=user.uid) or {}).get("name", "")
        for pid in participant_ids
    ]
    p_names = [n for n in p_names if n]
    candidates = llm.extract_memories_from_message(transcript, p_names)
    saved = [
        memory.retain(
            user.uid,
            c["content"],
            category=c.get("category", "context"),
            confidence=c.get("confidence", "confirmed"),
            source_type="session",
            source_id=session_id,
            source_label=f"Chat: {session.get('title', 'Conversation')}",
            participant_ids=participant_ids,
            participant_names=p_names,
        )
        for c in candidates if c.get("content")
    ]
    return {"saved_count": len(saved), "memories": saved, "memory_status": memory.status(user.uid)}
