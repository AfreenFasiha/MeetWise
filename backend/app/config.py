from __future__ import annotations

import os
from dataclasses import dataclass, field
from pathlib import Path
from typing import List

from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent.parent
load_dotenv(BASE_DIR / ".env")


def _parse_bool(val: str, default: bool = False) -> bool:
    if not val:
        return default
    return val.strip().lower() in {"1", "true", "yes", "on"}


def _parse_list(val: str, default: List[str]) -> List[str]:
    if not val:
        return default
    return [item.strip() for item in val.split(",") if item.strip()]


@dataclass(frozen=True)
class Settings:
    environment: str = field(default_factory=lambda: os.getenv("ENVIRONMENT", "development"))
    allow_dev_auth: bool = field(
        default_factory=lambda: _parse_bool(os.getenv("ALLOW_DEV_AUTH", "true"), True)
    )
    dev_data_dir: Path = field(
        default_factory=lambda: (BASE_DIR / os.getenv("DEV_DATA_DIR", ".dev_data")).resolve()
    )
    cors_origins: List[str] = field(
        default_factory=lambda: _parse_list(
            os.getenv("CORS_ORIGINS", ""),
            ["http://localhost:5173", "http://127.0.0.1:5173", "http://localhost:4173"],
        )
    )

    # Groq LLM & Whisper
    groq_api_key: str = field(default_factory=lambda: os.getenv("GROQ_API_KEY", "").strip())
    groq_model: str = field(
        default_factory=lambda: os.getenv("GROQ_MODEL", "llama-3.3-70b-versatile").strip()
    )
    groq_whisper_model: str = field(
        default_factory=lambda: os.getenv("GROQ_WHISPER_MODEL", "whisper-large-v3-turbo").strip()
    )

    # Hindsight Memory
    hindsight_base_url: str = field(
        default_factory=lambda: os.getenv("HINDSIGHT_BASE_URL", "").strip().rstrip("/")
    )
    hindsight_api_key: str = field(default_factory=lambda: os.getenv("HINDSIGHT_API_KEY", "").strip())
    hindsight_bank_prefix: str = field(
        default_factory=lambda: os.getenv("HINDSIGHT_BANK_PREFIX", "meetmind").strip() or "meetmind"
    )

    # Firebase Admin
    firebase_project_id: str = field(default_factory=lambda: os.getenv("FIREBASE_PROJECT_ID", "").strip())
    firebase_service_account_path: str = field(
        default_factory=lambda: os.getenv("FIREBASE_SERVICE_ACCOUNT_PATH", "").strip()
    )
    firebase_service_account_json: str = field(
        default_factory=lambda: os.getenv("FIREBASE_SERVICE_ACCOUNT_JSON", "").strip()
    )
    firebase_storage_bucket: str = field(
        default_factory=lambda: os.getenv("FIREBASE_STORAGE_BUCKET", "").strip()
    )

    # Google OAuth & Calendar
    google_client_id: str = field(default_factory=lambda: os.getenv("GOOGLE_CLIENT_ID", "").strip())
    google_client_secret: str = field(default_factory=lambda: os.getenv("GOOGLE_CLIENT_SECRET", "").strip())
    google_redirect_uri: str = field(
        default_factory=lambda: os.getenv(
            "GOOGLE_REDIRECT_URI", "http://localhost:8000/api/calendar/callback"
        ).strip()
    )
    frontend_url: str = field(
        default_factory=lambda: os.getenv("FRONTEND_URL", "http://localhost:5173").strip().rstrip("/")
    )

    @property
    def groq_configured(self) -> bool:
        return bool(self.groq_api_key)

    @property
    def hindsight_configured(self) -> bool:
        return bool(self.hindsight_base_url)

    @property
    def firebase_configured(self) -> bool:
        return bool(self.firebase_service_account_path or self.firebase_service_account_json)

    @property
    def google_calendar_configured(self) -> bool:
        return bool(self.google_client_id and self.google_client_secret)


settings = Settings()
settings.dev_data_dir.mkdir(parents=True, exist_ok=True)
