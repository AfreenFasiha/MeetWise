from __future__ import annotations

import io
import logging
from typing import Any, Dict

from app.config import settings

logger = logging.getLogger(__name__)


def transcribe_audio_bytes(filename: str, data: bytes, content_type: str) -> Dict[str, Any]:
    """
    Transcribes audio strictly via Groq Whisper API when GROQ_API_KEY is configured.
    Never simulates a completed transcription.
    """
    if not settings.groq_configured:
        return {
            "available": False,
            "transcribed": False,
            "text": None,
            "provider": "unconfigured",
            "error": (
                "Audio transcription provider is not configured. Set GROQ_API_KEY in backend/.env "
                "to enable real Whisper transcription."
            ),
        }

    try:
        from groq import Groq

        client = Groq(api_key=settings.groq_api_key)
        audio_file = io.BytesIO(data)
        audio_file.name = filename or "audio.mp3"
        result = client.audio.transcriptions.create(
            file=audio_file,
            model=settings.groq_whisper_model,
            response_format="verbose_json",
        )
        text = getattr(result, "text", None) or (result.get("text") if isinstance(result, dict) else "")
        return {
            "available": True,
            "transcribed": True,
            "text": (text or "").strip(),
            "provider": "groq_whisper",
            "model": settings.groq_whisper_model,
            "error": None,
        }
    except Exception as exc:
        logger.error("Groq Whisper transcription failed: %s", exc)
        return {
            "available": True,
            "transcribed": False,
            "text": None,
            "provider": "groq_whisper",
            "error": f"Transcription failed: {exc}",
        }
