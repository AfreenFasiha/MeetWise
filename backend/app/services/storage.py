from __future__ import annotations

import logging
import re
from pathlib import Path
from typing import Any, Dict, Tuple

from app.config import settings
from app.services.repository import init_firebase_app, new_id

logger = logging.getLogger(__name__)

_SAFE_NAME_RE = re.compile(r"[^a-zA-Z0-9._-]+")
MAX_UPLOAD_BYTES = 50 * 1024 * 1024  # 50 MB


def _safe_filename(name: str) -> str:
    cleaned = _SAFE_NAME_RE.sub("_", Path(name or "file").name).strip("._")
    return cleaned[:120] or "upload.bin"


class StorageService:
    """Stores user-scoped documents & audio in Firebase Storage or local dev disk."""

    def __init__(self) -> None:
        self._local_root = settings.dev_data_dir / "uploads"
        self._local_root.mkdir(parents=True, exist_ok=True)

    @property
    def mode(self) -> str:
        if settings.firebase_storage_bucket and init_firebase_app() is not None:
            return "firebase_storage"
        return "local_dev_disk"

    def upload(
        self,
        user_id: str,
        filename: str,
        content_type: str,
        data: bytes,
        folder: str = "documents",
    ) -> Dict[str, Any]:
        safe_name = _safe_filename(filename)
        file_id = new_id("file")
        object_path = f"users/{user_id}/{folder}/{file_id}_{safe_name}"

        if self.mode == "firebase_storage":
            try:
                from firebase_admin import storage

                bucket = storage.bucket(settings.firebase_storage_bucket)
                blob = bucket.blob(object_path)
                blob.upload_from_string(data, content_type=content_type or "application/octet-stream")
                return {
                    "id": file_id,
                    "storage_path": object_path,
                    "storage_mode": "firebase_storage",
                    "filename": safe_name,
                    "content_type": content_type or "application/octet-stream",
                    "size_bytes": len(data),
                }
            except Exception as exc:
                logger.error("Firebase Storage upload failed, falling back to local dev disk: %s", exc)

        target_dir = (self._local_root / user_id / folder).resolve()
        # Prevent path escape
        if not str(target_dir).startswith(str(self._local_root.resolve())):
            raise ValueError("Invalid storage path.")
        target_dir.mkdir(parents=True, exist_ok=True)
        local_path = target_dir / f"{file_id}_{safe_name}"
        local_path.write_bytes(data)
        return {
            "id": file_id,
            "storage_path": str(local_path.relative_to(self._local_root)),
            "storage_mode": "local_dev_disk",
            "filename": safe_name,
            "content_type": content_type or "application/octet-stream",
            "size_bytes": len(data),
        }

    def read_bytes(self, storage_path: str, storage_mode: str, user_id: str) -> Tuple[bytes, bool]:
        if storage_mode == "firebase_storage":
            if not storage_path.startswith(f"users/{user_id}/"):
                return b"", False
            try:
                from firebase_admin import storage

                bucket = storage.bucket(settings.firebase_storage_bucket)
                blob = bucket.blob(storage_path)
                if not blob.exists():
                    return b"", False
                return blob.download_as_bytes(), True
            except Exception as exc:
                logger.error("Firebase Storage download failed: %s", exc)
                return b"", False

        target = (self._local_root / storage_path).resolve()
        user_root = (self._local_root / user_id).resolve()
        if not str(target).startswith(str(user_root)) or not target.exists():
            return b"", False
        return target.read_bytes(), True

    def delete(self, storage_path: str, storage_mode: str, user_id: str) -> bool:
        if storage_mode == "firebase_storage":
            if not storage_path.startswith(f"users/{user_id}/"):
                return False
            try:
                from firebase_admin import storage

                bucket = storage.bucket(settings.firebase_storage_bucket)
                blob = bucket.blob(storage_path)
                if blob.exists():
                    blob.delete()
                return True
            except Exception as exc:
                logger.error("Firebase Storage delete failed: %s", exc)
                return False

        target = (self._local_root / storage_path).resolve()
        user_root = (self._local_root / user_id).resolve()
        if not str(target).startswith(str(user_root)):
            return False
        if target.exists():
            target.unlink()
            return True
        return False


_storage_service: StorageService | None = None


def get_storage_service() -> StorageService:
    global _storage_service
    if _storage_service is None:
        _storage_service = StorageService()
    return _storage_service
