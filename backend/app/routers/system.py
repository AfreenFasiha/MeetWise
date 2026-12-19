from __future__ import annotations

from fastapi import APIRouter, Depends

from app.auth import get_current_user
from app.config import settings
from app.dependencies import get_calendar_service, get_llm, get_memory_service, get_storage
from app.models import AuthUser, utc_now_iso
from app.services.calendar import GoogleCalendarService
from app.services.llm import LLMService
from app.services.memory import HindsightMemoryService
from app.services.repository import DataRepository, get_firebase_init_error, get_repository
from app.services.storage import StorageService

router = APIRouter(prefix="/api", tags=["system"])


@router.get("/health")
def health():
    return {"status": "ok", "service": "meetmind-ai-backend", "timestamp": utc_now_iso()}


@router.get("/status")
def integration_status(
    user: AuthUser = Depends(get_current_user),
    repo: DataRepository = Depends(get_repository),
    memory: HindsightMemoryService = Depends(get_memory_service),
    llm: LLMService = Depends(get_llm),
    storage: StorageService = Depends(get_storage),
    calendar: GoogleCalendarService = Depends(get_calendar_service),
):
    return {
        "environment": settings.environment,
        "auth_mode": user.auth_mode,
        "database": {
            "mode": repo.mode,
            "firebase_configured": settings.firebase_configured,
            "error": get_firebase_init_error(),
            "label": "Cloud Firestore" if repo.mode == "firebase" else "Local dev JSON store (Firebase unconfigured)",
        },
        "storage": {
            "mode": storage.mode,
            "label": "Firebase Storage" if storage.mode == "firebase_storage" else "Local dev disk storage",
        },
        "llm": llm.status(),
        "transcription": {
            "configured": settings.groq_configured,
            "provider": "groq_whisper" if settings.groq_configured else "unconfigured",
            "label": "Groq Whisper" if settings.groq_configured else "Unavailable (set GROQ_API_KEY)",
        },
        "memory": memory.ping(user.uid),
        "calendar": calendar.get_status(user.uid),
    }


@router.get("/public-config")
def public_config():
    return {
        "environment": settings.environment,
        "allow_dev_auth": settings.allow_dev_auth,
        "firebase_configured": settings.firebase_configured,
        "groq_configured": settings.groq_configured,
        "hindsight_configured": settings.hindsight_configured,
        "google_calendar_configured": settings.google_calendar_configured,
    }
