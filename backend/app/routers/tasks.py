from __future__ import annotations

from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status

from app.auth import get_current_user
from app.models import AuthUser, TaskCreateRequest, TaskUpdateRequest, utc_now_iso
from app.services.repository import DataRepository, get_repository, new_id

router = APIRouter(prefix="/api/tasks", tags=["tasks"])


def _annotate_overdue(task: dict, today: str) -> dict:
    copy = dict(task)
    due = str(copy.get("due_date") or "")[:10]
    copy["is_overdue"] = bool(due and copy.get("status") == "pending" and due < today)
    return copy


@router.get("")
def list_tasks(
    status_filter: Optional[str] = Query(default=None, alias="status"),
    meeting_id: Optional[str] = Query(default=None),
    user: AuthUser = Depends(get_current_user),
    repo: DataRepository = Depends(get_repository),
):
    filters = {}
    if status_filter and status_filter in ("pending", "completed", "missed"):
        filters["status"] = status_filter
    if meeting_id:
        filters["meeting_id"] = meeting_id
    tasks = repo.list_docs("action_items", user.uid, filters=filters or None, order_by="created_at", descending=True)
    today = utc_now_iso()[:10]
    annotated = [_annotate_overdue(t, today) for t in tasks]
    if status_filter == "overdue":
        annotated = [t for t in annotated if t["is_overdue"]]
    return {
        "tasks": annotated,
        "counts": {
            "total": len(tasks),
            "pending": sum(1 for t in annotated if t.get("status") == "pending"),
            "completed": sum(1 for t in annotated if t.get("status") == "completed"),
            "missed": sum(1 for t in annotated if t.get("status") == "missed"),
            "overdue": sum(1 for t in annotated if t.get("is_overdue")),
        },
    }


@router.post("", status_code=status.HTTP_201_CREATED)
def create_task(
    payload: TaskCreateRequest,
    user: AuthUser = Depends(get_current_user),
    repo: DataRepository = Depends(get_repository),
):
    task_id = new_id("tsk")
    doc = repo.set_doc(
        "action_items",
        task_id,
        {
            "user_id": user.uid,
            "title": payload.title.strip(),
            "description": (payload.description or "").strip(),
            "owner": (payload.owner or "").strip(),
            "meeting_id": payload.meeting_id,
            "session_id": payload.session_id,
            "participant_id": payload.participant_id,
            "due_date": payload.due_date,
            "priority": payload.priority,
            "status": payload.status,
            "source_type": payload.source_type,
        },
    )
    return _annotate_overdue(doc, utc_now_iso()[:10])


@router.patch("/{task_id}")
def update_task(
    task_id: str,
    payload: TaskUpdateRequest,
    user: AuthUser = Depends(get_current_user),
    repo: DataRepository = Depends(get_repository),
):
    updates = {k: v for k, v in payload.model_dump(exclude_unset=True).items()}
    if updates.get("status") == "completed":
        updates["completed_at"] = utc_now_iso()
    updated = repo.update_doc("action_items", task_id, updates, user_id=user.uid)
    if not updated:
        raise HTTPException(status_code=404, detail="Task not found.")
    return _annotate_overdue(updated, utc_now_iso()[:10])


@router.delete("/{task_id}")
def delete_task(
    task_id: str,
    user: AuthUser = Depends(get_current_user),
    repo: DataRepository = Depends(get_repository),
):
    deleted = repo.delete_doc("action_items", task_id, user_id=user.uid)
    if not deleted:
        raise HTTPException(status_code=404, detail="Task not found.")
    return {"deleted": True, "id": task_id}
