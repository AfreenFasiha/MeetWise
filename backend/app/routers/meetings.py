from __future__ import annotations

from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile, status

from app.auth import get_current_user
from app.dependencies import get_llm, get_memory_service, get_storage
from app.models import (
    AuthUser,
    MeetingAnalyzeRequest,
    MeetingCreateRequest,
    MeetingUpdateRequest,
    utc_now_iso,
)
from app.services.llm import LLMService
from app.services.memory import HindsightMemoryService
from app.services.repository import DataRepository, get_repository, new_id
from app.services.storage import MAX_UPLOAD_BYTES, StorageService
from app.services.transcription import transcribe_audio_bytes

router = APIRouter(prefix="/api/meetings", tags=["meetings"])


def _resolve_participant_names(repo: DataRepository, user_id: str, p_ids: List[str], p_names: List[str]) -> List[str]:
    names = list(p_names or [])
    for pid in p_ids or []:
        doc = repo.get_doc("participants", pid, user_id=user_id)
        if doc and doc.get("name") and doc["name"] not in names:
            names.append(doc["name"])
    return names


@router.get("")
def list_meetings(
    scope: Optional[str] = Query(default=None, description="all | upcoming | past"),
    user: AuthUser = Depends(get_current_user),
    repo: DataRepository = Depends(get_repository),
):
    meetings = repo.list_docs("meetings", user.uid, order_by="scheduled_at", descending=True)
    summaries = {
        s.get("meeting_id"): s
        for s in repo.list_docs("meeting_summaries", user.uid)
        if s.get("meeting_id")
    }
    now_iso = utc_now_iso()
    enriched = []
    for m in meetings:
        m["summary"] = summaries.get(m["id"])
        sched = str(m.get("scheduled_at") or "")
        is_upcoming = sched >= now_iso and m.get("status") not in ("completed", "cancelled")
        m["is_upcoming"] = is_upcoming
        if scope == "upcoming" and not is_upcoming:
            continue
        if scope == "past" and is_upcoming:
            continue
        enriched.append(m)
    if scope == "upcoming":
        enriched.sort(key=lambda m: str(m.get("scheduled_at") or ""))
    return {"meetings": enriched}


@router.post("", status_code=status.HTTP_201_CREATED)
def create_meeting(
    payload: MeetingCreateRequest,
    user: AuthUser = Depends(get_current_user),
    repo: DataRepository = Depends(get_repository),
):
    meeting_id = new_id("mtg")
    participant_names = _resolve_participant_names(repo, user.uid, payload.participant_ids, payload.participant_names)

    # Auto-create participant profile records if new names were passed without IDs
    participant_ids = list(payload.participant_ids or [])
    existing_participants = repo.list_docs("participants", user.uid)
    by_name = {(p.get("name") or "").lower(): p for p in existing_participants}
    for name in participant_names:
        low = name.strip().lower()
        if not low:
            continue
        if low in by_name:
            if by_name[low]["id"] not in participant_ids:
                participant_ids.append(by_name[low]["id"])
        else:
            pid = new_id("par")
            created_p = repo.set_doc(
                "participants",
                pid,
                {
                    "user_id": user.uid,
                    "name": name.strip(),
                    "email": "",
                    "role": "",
                    "organization": "",
                    "concerns": [],
                    "preferences": [],
                    "notes": "",
                },
            )
            by_name[low] = created_p
            participant_ids.append(pid)

    doc = repo.set_doc(
        "meetings",
        meeting_id,
        {
            "user_id": user.uid,
            "title": payload.title.strip(),
            "description": (payload.description or "").strip(),
            "scheduled_at": payload.scheduled_at,
            "duration_minutes": payload.duration_minutes,
            "location": (payload.location or "").strip(),
            "meeting_link": (payload.meeting_link or "").strip(),
            "participant_ids": participant_ids,
            "participant_names": participant_names,
            "notes": payload.notes or "",
            "tags": payload.tags,
            "status": payload.status,
            "talking_points": [],
            "agenda": [],
        },
    )
    return doc


@router.get("/{meeting_id}")
def get_meeting(
    meeting_id: str,
    user: AuthUser = Depends(get_current_user),
    repo: DataRepository = Depends(get_repository),
    memory: HindsightMemoryService = Depends(get_memory_service),
):
    meeting = repo.get_doc("meetings", meeting_id, user_id=user.uid)
    if not meeting:
        raise HTTPException(status_code=404, detail="Meeting not found.")
    summaries = repo.list_docs("meeting_summaries", user.uid, filters={"meeting_id": meeting_id}, order_by="created_at", descending=True)
    tasks = repo.list_docs("action_items", user.uid, filters={"meeting_id": meeting_id}, order_by="created_at", descending=True)
    files = repo.list_docs("uploaded_files", user.uid, filters={"meeting_id": meeting_id}, order_by="created_at", descending=True)
    participants = [
        repo.get_doc("participants", pid, user_id=user.uid)
        for pid in (meeting.get("participant_ids") or [])
    ]
    participants = [p for p in participants if p]
    memories = repo.list_docs(
        "memory_records",
        user.uid,
        filters={"source_type": "meeting", "source_id": meeting_id},
        order_by="created_at",
        descending=True,
    )
    return {
        "meeting": meeting,
        "summary": summaries[0] if summaries else None,
        "action_items": tasks,
        "files": files,
        "participants": participants,
        "memories": memories,
        "memory_status": memory.status(user.uid),
    }


@router.patch("/{meeting_id}")
def update_meeting(
    meeting_id: str,
    payload: MeetingUpdateRequest,
    user: AuthUser = Depends(get_current_user),
    repo: DataRepository = Depends(get_repository),
):
    raw_updates = payload.model_dump(exclude_unset=True)
    if "talking_points" in raw_updates and raw_updates["talking_points"] is not None:
        raw_updates["talking_points"] = [tp.model_dump() if hasattr(tp, "model_dump") else tp for tp in raw_updates["talking_points"]]
    if "agenda" in raw_updates and raw_updates["agenda"] is not None:
        raw_updates["agenda"] = [ag.model_dump() if hasattr(ag, "model_dump") else ag for ag in raw_updates["agenda"]]
    updated = repo.update_doc("meetings", meeting_id, raw_updates, user_id=user.uid)
    if not updated:
        raise HTTPException(status_code=404, detail="Meeting not found.")
    return updated


@router.delete("/{meeting_id}")
def delete_meeting(
    meeting_id: str,
    delete_memories: bool = Query(default=False),
    user: AuthUser = Depends(get_current_user),
    repo: DataRepository = Depends(get_repository),
    memory: HindsightMemoryService = Depends(get_memory_service),
    storage: StorageService = Depends(get_storage),
):
    meeting = repo.get_doc("meetings", meeting_id, user_id=user.uid)
    if not meeting:
        raise HTTPException(status_code=404, detail="Meeting not found.")
    for fdoc in repo.list_docs("uploaded_files", user.uid, filters={"meeting_id": meeting_id}):
        storage.delete(fdoc["storage_path"], fdoc.get("storage_mode", "local_dev_disk"), user.uid)
    repo.delete_where("uploaded_files", user.uid, {"meeting_id": meeting_id})
    repo.delete_where("meeting_summaries", user.uid, {"meeting_id": meeting_id})
    deleted_memories = memory.delete_by_source(user.uid, "meeting", meeting_id) if delete_memories else 0
    repo.delete_doc("meetings", meeting_id, user_id=user.uid)
    return {
        "deleted": True,
        "id": meeting_id,
        "deleted_memories": deleted_memories,
        "memories_preserved": not delete_memories,
    }


@router.post("/{meeting_id}/analyze")
def analyze_meeting(
    meeting_id: str,
    payload: MeetingAnalyzeRequest,
    user: AuthUser = Depends(get_current_user),
    repo: DataRepository = Depends(get_repository),
    memory: HindsightMemoryService = Depends(get_memory_service),
    llm: LLMService = Depends(get_llm),
):
    meeting = repo.get_doc("meetings", meeting_id, user_id=user.uid)
    if not meeting:
        raise HTTPException(status_code=404, detail="Meeting not found.")

    notes = payload.notes if payload.notes is not None else (meeting.get("notes") or "")
    if payload.notes is not None:
        repo.update_doc("meetings", meeting_id, {"notes": notes}, user_id=user.uid)

    p_names = meeting.get("participant_names") or []
    p_ids = meeting.get("participant_ids") or []
    existing_mem = memory.recall(user.uid, meeting.get("title", ""), limit=8, participant_names=p_names).get("results", [])

    analysis = llm.analyze_meeting(meeting.get("title", "Meeting"), notes, p_names, existing_mem)
    summary_id = new_id("sum")
    summary_doc = repo.set_doc(
        "meeting_summaries",
        summary_id,
        {
            "user_id": user.uid,
            "meeting_id": meeting_id,
            "summary": analysis.get("summary", ""),
            "key_points": analysis.get("key_points", []),
            "decisions": analysis.get("decisions", []),
            "concerns": analysis.get("concerns", []),
            "timelines": analysis.get("timelines", []),
            "questions": analysis.get("questions", []),
            "follow_up_suggestions": analysis.get("follow_up_suggestions", []),
            "provider": analysis.get("provider", "none"),
            "used_llm": analysis.get("used_llm", False),
            "note": analysis.get("note", ""),
        },
    )

    saved_memories: List[Dict[str, Any]] = []
    if payload.save_to_memory:
        for item in analysis.get("memories", []):
            if not item.get("content"):
                continue
            mem = memory.retain(
                user.uid,
                item["content"],
                category=item.get("category", "fact"),
                confidence=item.get("confidence", "confirmed"),
                source_type="meeting",
                source_id=meeting_id,
                source_label=f"Meeting: {meeting.get('title', 'Meeting')}",
                participant_ids=p_ids,
                participant_names=p_names,
                tags=meeting.get("tags", []),
            )
            saved_memories.append(mem)

    created_tasks: List[Dict[str, Any]] = []
    if payload.create_tasks:
        existing_titles = {
            (t.get("title") or "").strip().lower()
            for t in repo.list_docs("action_items", user.uid, filters={"meeting_id": meeting_id})
        }
        for item in analysis.get("action_items", []):
            title = (item.get("title") or "").strip()
            if not title or title.lower() in existing_titles:
                continue
            existing_titles.add(title.lower())
            task_doc = repo.set_doc(
                "action_items",
                new_id("tsk"),
                {
                    "user_id": user.uid,
                    "title": title,
                    "description": f"Extracted from meeting: {meeting.get('title', '')}",
                    "owner": item.get("owner") or "",
                    "meeting_id": meeting_id,
                    "participant_id": p_ids[0] if p_ids else None,
                    "due_date": item.get("due_date"),
                    "priority": item.get("priority") if item.get("priority") in ("low", "medium", "high") else "medium",
                    "status": "pending",
                    "source_type": "meeting",
                },
            )
            created_tasks.append(task_doc)

    # Update participant concerns list from extracted concerns
    if analysis.get("concerns"):
        for pid in p_ids:
            p = repo.get_doc("participants", pid, user_id=user.uid)
            if p:
                merged_concerns = list(dict.fromkeys((p.get("concerns") or []) + analysis["concerns"][:4]))[:12]
                repo.update_doc("participants", pid, {"concerns": merged_concerns}, user_id=user.uid)

    # Create notification reminder if action items were extracted
    if created_tasks:
        repo.set_doc(
            "notifications",
            new_id("ntf"),
            {
                "user_id": user.uid,
                "title": f"{len(created_tasks)} commitment(s) extracted from {meeting.get('title', 'meeting')}",
                "body": created_tasks[0]["title"],
                "type": "task_reminder",
                "read": False,
                "link": f"/meetings/{meeting_id}",
            },
        )

    return {
        "summary": summary_doc,
        "memories_saved": saved_memories,
        "tasks_created": created_tasks,
        "memory_status": memory.status(user.uid),
        "provider": analysis.get("provider"),
        "used_llm": analysis.get("used_llm", False),
        "note": analysis.get("note", ""),
    }


@router.post("/{meeting_id}/upload")
async def upload_meeting_file(
    meeting_id: str,
    file: UploadFile = File(...),
    kind: str = Form("document"),
    transcribe: bool = Form(False),
    user: AuthUser = Depends(get_current_user),
    repo: DataRepository = Depends(get_repository),
    storage: StorageService = Depends(get_storage),
):
    meeting = repo.get_doc("meetings", meeting_id, user_id=user.uid)
    if not meeting:
        raise HTTPException(status_code=404, detail="Meeting not found.")

    data = await file.read()
    if len(data) > MAX_UPLOAD_BYTES:
        raise HTTPException(status_code=413, detail="File exceeds 50 MB upload limit.")
    if not data:
        raise HTTPException(status_code=400, detail="Uploaded file is empty.")

    folder = "audio" if kind == "audio" else "documents"
    stored = storage.upload(
        user.uid,
        file.filename or "upload",
        file.content_type or "application/octet-stream",
        data,
        folder=folder,
    )

    transcription_result: Optional[Dict[str, Any]] = None
    extracted_text: Optional[str] = None

    if (file.content_type or "").startswith("text/") or (file.filename or "").lower().endswith((".txt", ".md")):
        try:
            extracted_text = data.decode("utf-8", errors="ignore").strip()
            if extracted_text:
                current_notes = (meeting.get("notes") or "").strip()
                combined = f"{current_notes}\n\n--- Imported from {stored['filename']} ---\n{extracted_text}".strip()
                repo.update_doc("meetings", meeting_id, {"notes": combined}, user_id=user.uid)
        except Exception:
            pass

    if kind == "audio" and transcribe:
        transcription_result = transcribe_audio_bytes(stored["filename"], data, stored["content_type"])
        if transcription_result.get("transcribed") and transcription_result.get("text"):
            current_notes = (meeting.get("notes") or "").strip()
            combined = f"{current_notes}\n\n--- Transcript ({stored['filename']}) ---\n{transcription_result['text']}".strip()
            repo.update_doc("meetings", meeting_id, {"notes": combined}, user_id=user.uid)

    file_doc = repo.set_doc(
        "uploaded_files",
        stored["id"],
        {
            "user_id": user.uid,
            "meeting_id": meeting_id,
            "kind": kind,
            "filename": stored["filename"],
            "content_type": stored["content_type"],
            "size_bytes": stored["size_bytes"],
            "storage_path": stored["storage_path"],
            "storage_mode": stored["storage_mode"],
            "transcribed": bool(transcription_result and transcription_result.get("transcribed")),
            "transcription_error": transcription_result.get("error") if transcription_result else None,
            "extracted_text_preview": (extracted_text or "")[:300],
        },
    )
    return {
        "file": file_doc,
        "transcription": transcription_result,
        "notes_updated": bool(extracted_text or (transcription_result and transcription_result.get("transcribed"))),
    }


@router.get("/{meeting_id}/export")
def export_meeting_brief(
    meeting_id: str,
    user: AuthUser = Depends(get_current_user),
    repo: DataRepository = Depends(get_repository),
):
    meeting = repo.get_doc("meetings", meeting_id, user_id=user.uid)
    if not meeting:
        raise HTTPException(status_code=404, detail="Meeting not found.")
    summaries = repo.list_docs("meeting_summaries", user.uid, filters={"meeting_id": meeting_id}, order_by="created_at", descending=True)
    summary = summaries[0] if summaries else {}
    tasks = repo.list_docs("action_items", user.uid, filters={"meeting_id": meeting_id})

    lines = [
        f"# {meeting.get('title', 'Meeting Brief')}",
        f"**Date:** {meeting.get('scheduled_at', '')[:16].replace('T', ' ')}  ",
        f"**Duration:** {meeting.get('duration_minutes', 30)} minutes  ",
        f"**Participants:** {', '.join(meeting.get('participant_names') or []) or 'None listed'}",
        "",
    ]
    if summary.get("summary"):
        lines += ["## Summary", summary["summary"], ""]
    if meeting.get("agenda"):
        lines.append("## Agenda")
        for item in meeting["agenda"]:
            lines.append(f"- **{item.get('topic')}** ({item.get('duration_minutes')} min)")
            for tp in item.get("talking_points") or []:
                lines.append(f"  - {tp}")
        lines.append("")
    if meeting.get("talking_points"):
        lines.append("## Talking Points")
        for tp in meeting["talking_points"]:
            box = "[x]" if tp.get("completed") else "[ ]"
            lines.append(f"- {box} {tp.get('text')}")
        lines.append("")
    if tasks:
        lines.append("## Pending Commitments & Action Items")
        for t in tasks:
            box = "[x]" if t.get("status") == "completed" else "[ ]"
            owner = f" ({t['owner']})" if t.get("owner") else ""
            due = f" — due {t['due_date'][:10]}" if t.get("due_date") else ""
            lines.append(f"- {box} {t.get('title')}{owner}{due}")
        lines.append("")
    if summary.get("decisions"):
        lines.append("## Decisions")
        for d in summary["decisions"]:
            lines.append(f"- {d}")
        lines.append("")

    return {"markdown": "\n".join(lines).strip(), "filename": f"{meeting.get('title', 'meeting').lower().replace(' ', '-')}-brief.md"}
