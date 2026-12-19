from __future__ import annotations

from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status

from app.auth import get_current_user
from app.dependencies import get_memory_service
from app.models import (
    AuthUser,
    MemoryCreateRequest,
    MemoryRecallRequest,
    MemoryReflectRequest,
    MemoryUpdateRequest,
)
from app.services.memory import HindsightMemoryService

router = APIRouter(prefix="/api/memories", tags=["memories"])


@router.get("")
def list_memories(
    category: Optional[str] = Query(default=None),
    confidence: Optional[str] = Query(default=None),
    source_type: Optional[str] = Query(default=None),
    search: Optional[str] = Query(default=None),
    user: AuthUser = Depends(get_current_user),
    memory: HindsightMemoryService = Depends(get_memory_service),
):
    return memory.list_memories(
        user.uid,
        category=category,
        confidence=confidence,
        source_type=source_type,
        search=search,
    )


@router.post("", status_code=status.HTTP_201_CREATED)
def create_memory(
    payload: MemoryCreateRequest,
    user: AuthUser = Depends(get_current_user),
    memory: HindsightMemoryService = Depends(get_memory_service),
):
    return memory.retain(
        user.uid,
        payload.content,
        category=payload.category,
        confidence=payload.confidence,
        source_type=payload.source_type,
        source_id=payload.source_id,
        source_label=payload.source_label or "Manual memory note",
        participant_ids=payload.participant_ids,
        participant_names=payload.participant_names,
        tags=payload.tags,
    )


@router.post("/recall")
def recall_memories(
    payload: MemoryRecallRequest,
    user: AuthUser = Depends(get_current_user),
    memory: HindsightMemoryService = Depends(get_memory_service),
):
    return memory.recall(
        user.uid,
        payload.query,
        limit=payload.limit,
        participant_names=payload.participant_names,
    )


@router.post("/reflect")
def reflect_memories(
    payload: MemoryReflectRequest,
    user: AuthUser = Depends(get_current_user),
    memory: HindsightMemoryService = Depends(get_memory_service),
):
    return memory.reflect(user.uid, payload.query)


@router.patch("/{memory_id}")
def update_memory(
    memory_id: str,
    payload: MemoryUpdateRequest,
    user: AuthUser = Depends(get_current_user),
    memory: HindsightMemoryService = Depends(get_memory_service),
):
    updates = {k: v for k, v in payload.model_dump().items() if v is not None}
    updated = memory.update_memory(user.uid, memory_id, updates)
    if not updated:
        raise HTTPException(status_code=404, detail="Memory not found.")
    return updated


@router.get("/status")
def memory_status(
    user: AuthUser = Depends(get_current_user),
    memory: HindsightMemoryService = Depends(get_memory_service),
):
    return memory.ping(user.uid)


@router.delete("")
def clear_memories(
    user: AuthUser = Depends(get_current_user),
    memory: HindsightMemoryService = Depends(get_memory_service),
):
    return memory.clear_all_user_memories(user.uid)


@router.delete("/{memory_id}")
def delete_memory(
    memory_id: str,
    user: AuthUser = Depends(get_current_user),
    memory: HindsightMemoryService = Depends(get_memory_service),
):
    res = memory.delete_memory(user.uid, memory_id)
    if not res.get("deleted"):
        raise HTTPException(status_code=404, detail="Memory not found.")
    return res
