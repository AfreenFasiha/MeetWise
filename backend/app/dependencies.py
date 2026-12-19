from __future__ import annotations

from fastapi import Depends

from app.services.calendar import GoogleCalendarService
from app.services.llm import LLMService, get_llm_service
from app.services.memory import HindsightMemoryService
from app.services.repository import DataRepository, get_repository
from app.services.storage import StorageService, get_storage_service


def get_memory_service(repo: DataRepository = Depends(get_repository)) -> HindsightMemoryService:
    return HindsightMemoryService(repo)


def get_calendar_service(repo: DataRepository = Depends(get_repository)) -> GoogleCalendarService:
    return GoogleCalendarService(repo)


def get_llm() -> LLMService:
    return get_llm_service()


def get_storage() -> StorageService:
    return get_storage_service()
