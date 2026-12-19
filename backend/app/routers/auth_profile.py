from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Response, status

from app.auth import ensure_user_records, get_current_user, login_dev_account, register_dev_account
from app.dependencies import get_memory_service, get_storage
from app.models import (
    AuthUser,
    DevAuthLoginRequest,
    DevAuthRegisterRequest,
    NotificationUpdateRequest,
    PreferencesUpdateRequest,
    ProfileUpdateRequest,
)
from app.services.memory import HindsightMemoryService
from app.services.repository import DataRepository, get_repository
from app.services.storage import StorageService

router = APIRouter(prefix="/api", tags=["auth-profile"])


@router.post("/auth/dev/register", status_code=status.HTTP_201_CREATED)
def dev_register(payload: DevAuthRegisterRequest, repo: DataRepository = Depends(get_repository)):
    return register_dev_account(repo, payload.name, payload.email, payload.password)


@router.post("/auth/dev/login")
def dev_login(payload: DevAuthLoginRequest, repo: DataRepository = Depends(get_repository)):
    return login_dev_account(repo, payload.email, payload.password)


@router.get("/profile")
def get_profile(
    user: AuthUser = Depends(get_current_user),
    repo: DataRepository = Depends(get_repository),
):
    profile = ensure_user_records(repo, user)
    prefs = repo.get_doc("user_preferences", user.uid, user_id=user.uid) or {}
    return {"user": user.model_dump(), "profile": profile, "preferences": prefs}


@router.patch("/profile")
def update_profile(
    payload: ProfileUpdateRequest,
    user: AuthUser = Depends(get_current_user),
    repo: DataRepository = Depends(get_repository),
):
    updates = {k: v for k, v in payload.model_dump().items() if v is not None}
    updated = repo.update_doc("users", user.uid, updates, user_id=user.uid)
    if not updated:
        raise HTTPException(status_code=404, detail="Profile not found.")
    return {"profile": updated}


@router.get("/preferences")
def get_preferences(
    user: AuthUser = Depends(get_current_user),
    repo: DataRepository = Depends(get_repository),
):
    ensure_user_records(repo, user)
    return repo.get_doc("user_preferences", user.uid, user_id=user.uid) or {}


@router.patch("/preferences")
def update_preferences(
    payload: PreferencesUpdateRequest,
    user: AuthUser = Depends(get_current_user),
    repo: DataRepository = Depends(get_repository),
):
    updates = {k: v for k, v in payload.model_dump().items() if v is not None}
    updated = repo.update_doc("user_preferences", user.uid, updates, user_id=user.uid)
    return updated or {}


@router.get("/notifications")
def list_notifications(
    user: AuthUser = Depends(get_current_user),
    repo: DataRepository = Depends(get_repository),
):
    from datetime import datetime, timedelta, timezone
    from app.models import utc_now_iso
    from app.services.repository import new_id

    prefs = repo.get_doc("user_preferences", user.uid, user_id=user.uid) or {}
    existing = repo.list_docs("notifications", user.uid, order_by="created_at", descending=True, limit=100)
    existing_keys = {item.get("dedupe_key") for item in existing if item.get("dedupe_key")}
    today_iso = utc_now_iso()[:10]
    tomorrow_iso = (datetime.now(timezone.utc) + timedelta(days=1)).isoformat()[:16]
    now_iso = utc_now_iso()[:16]

    # Idempotently generate overdue task deadline reminders when enabled
    if prefs.get("task_reminders", True):
        for t in repo.list_docs("action_items", user.uid):
            due = str(t.get("due_date") or "")[:10]
            if t.get("status") == "pending" and due and due < today_iso:
                dk = f"overdue:{t['id']}:{today_iso}"
                if dk not in existing_keys:
                    repo.set_doc(
                        "notifications",
                        new_id("ntf"),
                        {
                            "user_id": user.uid,
                            "title": "Overdue commitment",
                            "body": f"{t.get('title', 'Task')} (due {due})",
                            "type": "task_reminder",
                            "read": False,
                            "link": "/tasks",
                            "dedupe_key": dk,
                        },
                    )
                    existing_keys.add(dk)

    # Idempotently generate upcoming meeting reminders (within 24h) when enabled
    if prefs.get("meeting_reminders", True):
        for m in repo.list_docs("meetings", user.uid):
            sched = str(m.get("scheduled_at") or "")[:16]
            if m.get("status") == "scheduled" and now_iso <= sched <= tomorrow_iso:
                dk = f"upcoming:{m['id']}:{sched[:10]}"
                if dk not in existing_keys:
                    repo.set_doc(
                        "notifications",
                        new_id("ntf"),
                        {
                            "user_id": user.uid,
                            "title": f"Upcoming meeting: {m.get('title', 'Meeting')}",
                            "body": f"Scheduled for {sched.replace('T', ' ')}",
                            "type": "meeting_reminder",
                            "read": False,
                            "link": f"/prep?meeting={m['id']}",
                            "dedupe_key": dk,
                        },
                    )
                    existing_keys.add(dk)

    items = repo.list_docs("notifications", user.uid, order_by="created_at", descending=True, limit=50)
    unread = sum(1 for item in items if not item.get("read"))
    return {"notifications": items, "unread_count": unread}


@router.get("/account/export")
def export_user_data(
    user: AuthUser = Depends(get_current_user),
    repo: DataRepository = Depends(get_repository),
    memory: HindsightMemoryService = Depends(get_memory_service),
):
    from app.models import utc_now_iso

    return {
        "exported_at": utc_now_iso(),
        "user": user.model_dump(),
        "profile": repo.get_doc("users", user.uid, user_id=user.uid),
        "preferences": repo.get_doc("user_preferences", user.uid, user_id=user.uid),
        "meetings": repo.list_docs("meetings", user.uid),
        "meeting_summaries": repo.list_docs("meeting_summaries", user.uid),
        "participants": repo.list_docs("participants", user.uid),
        "action_items": repo.list_docs("action_items", user.uid),
        "sessions": repo.list_docs("sessions", user.uid),
        "messages": repo.list_docs("messages", user.uid),
        "uploaded_files": repo.list_docs("uploaded_files", user.uid),
        "memories": memory.list_memories(user.uid)["memories"],
    }


@router.patch("/notifications/{notification_id}")
def update_notification(
    notification_id: str,
    payload: NotificationUpdateRequest,
    user: AuthUser = Depends(get_current_user),
    repo: DataRepository = Depends(get_repository),
):
    updated = repo.update_doc("notifications", notification_id, {"read": payload.read}, user_id=user.uid)
    if not updated:
        raise HTTPException(status_code=404, detail="Notification not found.")
    return updated


@router.post("/notifications/mark-all-read")
def mark_all_read(
    user: AuthUser = Depends(get_current_user),
    repo: DataRepository = Depends(get_repository),
):
    items = repo.list_docs("notifications", user.uid, filters={"read": False})
    for item in items:
        repo.update_doc("notifications", item["id"], {"read": True}, user_id=user.uid)
    return {"updated": len(items)}


@router.get("/files")
def list_files(
    user: AuthUser = Depends(get_current_user),
    repo: DataRepository = Depends(get_repository),
):
    files = repo.list_docs("uploaded_files", user.uid, order_by="created_at", descending=True)
    return {"files": files}


@router.get("/files/{file_id}/download")
def download_file(
    file_id: str,
    user: AuthUser = Depends(get_current_user),
    repo: DataRepository = Depends(get_repository),
    storage: StorageService = Depends(get_storage),
):
    doc = repo.get_doc("uploaded_files", file_id, user_id=user.uid)
    if not doc:
        raise HTTPException(status_code=404, detail="File not found.")
    data, ok = storage.read_bytes(doc["storage_path"], doc.get("storage_mode", "local_dev_disk"), user.uid)
    if not ok:
        raise HTTPException(status_code=404, detail="Stored file content is missing.")
    return Response(
        content=data,
        media_type=doc.get("content_type") or "application/octet-stream",
        headers={"Content-Disposition": f'attachment; filename="{doc.get("filename", "file")}"'},
    )


@router.delete("/files/{file_id}")
def delete_file(
    file_id: str,
    user: AuthUser = Depends(get_current_user),
    repo: DataRepository = Depends(get_repository),
    storage: StorageService = Depends(get_storage),
):
    doc = repo.get_doc("uploaded_files", file_id, user_id=user.uid)
    if not doc:
        raise HTTPException(status_code=404, detail="File not found.")
    storage.delete(doc["storage_path"], doc.get("storage_mode", "local_dev_disk"), user.uid)
    repo.delete_doc("uploaded_files", file_id, user_id=user.uid)
    return {"deleted": True, "id": file_id}


@router.delete("/account/data")
def delete_all_user_data(
    delete_memories: bool = True,
    user: AuthUser = Depends(get_current_user),
    repo: DataRepository = Depends(get_repository),
    memory: HindsightMemoryService = Depends(get_memory_service),
    storage: StorageService = Depends(get_storage),
):
    for fdoc in repo.list_docs("uploaded_files", user.uid):
        storage.delete(fdoc["storage_path"], fdoc.get("storage_mode", "local_dev_disk"), user.uid)
    counts = {}
    for col in (
        "sessions",
        "messages",
        "meetings",
        "meeting_summaries",
        "participants",
        "action_items",
        "uploaded_files",
        "notifications",
        "calendar_tokens",
    ):
        counts[col] = repo.delete_where(col, user.uid, {})
    memory_res = {"deleted_count": 0, "hindsight_cleared": False}
    if delete_memories:
        memory_res = memory.clear_all_user_memories(user.uid)
    return {"deleted_collections": counts, "memories": memory_res}
