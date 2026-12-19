from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, status

from app.auth import get_current_user
from app.dependencies import get_memory_service
from app.models import AuthUser, ParticipantCreateRequest, ParticipantUpdateRequest
from app.services.memory import HindsightMemoryService
from app.services.repository import DataRepository, get_repository, new_id

router = APIRouter(prefix="/api/participants", tags=["participants"])


@router.get("")
def list_participants(
    user: AuthUser = Depends(get_current_user),
    repo: DataRepository = Depends(get_repository),
):
    participants = repo.list_docs("participants", user.uid, order_by="updated_at", descending=True)
    meetings = repo.list_docs("meetings", user.uid)
    tasks = repo.list_docs("action_items", user.uid)
    for p in participants:
        pid = p["id"]
        pname = (p.get("name") or "").lower()
        p["meeting_count"] = sum(
            1 for m in meetings
            if pid in (m.get("participant_ids") or [])
            or (pname and pname in [n.lower() for n in (m.get("participant_names") or [])])
        )
        p["open_commitments"] = sum(
            1 for t in tasks
            if t.get("status") != "completed"
            and (t.get("participant_id") == pid or (pname and pname in (t.get("owner") or "").lower()))
        )
    return {"participants": participants}


@router.post("", status_code=status.HTTP_201_CREATED)
def create_participant(
    payload: ParticipantCreateRequest,
    user: AuthUser = Depends(get_current_user),
    repo: DataRepository = Depends(get_repository),
    memory: HindsightMemoryService = Depends(get_memory_service),
):
    pid = new_id("par")
    doc = repo.set_doc(
        "participants",
        pid,
        {
            "user_id": user.uid,
            "name": payload.name.strip(),
            "email": (payload.email or "").strip(),
            "role": (payload.role or "").strip(),
            "organization": (payload.organization or "").strip(),
            "concerns": payload.concerns,
            "preferences": payload.preferences,
            "notes": (payload.notes or "").strip(),
        },
    )
    if payload.concerns or payload.preferences:
        parts = [f"Participant {doc['name']}"]
        if doc["role"]:
            parts.append(f"({doc['role']}{' at ' + doc['organization'] if doc['organization'] else ''})")
        if payload.concerns:
            parts.append(f"has key concerns: {', '.join(payload.concerns)}.")
        if payload.preferences:
            parts.append(f"Preferences: {', '.join(payload.preferences)}.")
        memory.retain(
            user.uid,
            " ".join(parts),
            category="participant",
            confidence="confirmed",
            source_type="manual",
            source_id=pid,
            source_label=f"Profile: {doc['name']}",
            participant_ids=[pid],
            participant_names=[doc["name"]],
        )
    return doc


@router.get("/{participant_id}")
def get_participant_detail(
    participant_id: str,
    user: AuthUser = Depends(get_current_user),
    repo: DataRepository = Depends(get_repository),
    memory: HindsightMemoryService = Depends(get_memory_service),
):
    participant = repo.get_doc("participants", participant_id, user_id=user.uid)
    if not participant:
        raise HTTPException(status_code=404, detail="Participant not found.")
    pname = (participant.get("name") or "").lower()
    meetings = [
        m for m in repo.list_docs("meetings", user.uid, order_by="scheduled_at", descending=True)
        if participant_id in (m.get("participant_ids") or [])
        or (pname and pname in [n.lower() for n in (m.get("participant_names") or [])])
    ]
    tasks = [
        t for t in repo.list_docs("action_items", user.uid, order_by="created_at", descending=True)
        if t.get("participant_id") == participant_id
        or (pname and pname in (t.get("owner") or "").lower())
        or any(t.get("meeting_id") == m["id"] for m in meetings)
    ]
    recalled = memory.recall(
        user.uid,
        participant["name"],
        limit=15,
        participant_names=[participant["name"]],
    )
    return {
        "participant": participant,
        "meetings": meetings,
        "tasks": tasks,
        "memories": recalled.get("results", []),
        "memory_provider": recalled.get("provider"),
    }


@router.patch("/{participant_id}")
def update_participant(
    participant_id: str,
    payload: ParticipantUpdateRequest,
    user: AuthUser = Depends(get_current_user),
    repo: DataRepository = Depends(get_repository),
):
    updates = {k: v for k, v in payload.model_dump().items() if v is not None}
    updated = repo.update_doc("participants", participant_id, updates, user_id=user.uid)
    if not updated:
        raise HTTPException(status_code=404, detail="Participant not found.")
    return updated


@router.delete("/{participant_id}")
def delete_participant(
    participant_id: str,
    user: AuthUser = Depends(get_current_user),
    repo: DataRepository = Depends(get_repository),
):
    deleted = repo.delete_doc("participants", participant_id, user_id=user.uid)
    if not deleted:
        raise HTTPException(status_code=404, detail="Participant not found.")
    return {"deleted": True, "id": participant_id}
