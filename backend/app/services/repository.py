from __future__ import annotations

import json
import logging
import os
import threading
import uuid
from pathlib import Path
from typing import Any, Dict, List, Optional

from app.config import settings
from app.models import utc_now_iso

logger = logging.getLogger(__name__)

_COLLECTIONS = (
    "users",
    "user_preferences",
    "sessions",
    "messages",
    "meetings",
    "meeting_summaries",
    "participants",
    "action_items",
    "uploaded_files",
    "notifications",
    "memory_records",
    "auth_accounts",
)


def new_id(prefix: str = "") -> str:
    uid = uuid.uuid4().hex[:16]
    return f"{prefix}_{uid}" if prefix else uid


class DataRepository:
    """Repository interface with strict per-user ownership isolation."""

    mode: str = "local_dev"

    def get_doc(self, collection: str, doc_id: str, user_id: Optional[str] = None) -> Optional[Dict[str, Any]]:
        raise NotImplementedError

    def set_doc(self, collection: str, doc_id: str, data: Dict[str, Any]) -> Dict[str, Any]:
        raise NotImplementedError

    def update_doc(
        self,
        collection: str,
        doc_id: str,
        updates: Dict[str, Any],
        user_id: Optional[str] = None,
    ) -> Optional[Dict[str, Any]]:
        raise NotImplementedError

    def delete_doc(self, collection: str, doc_id: str, user_id: Optional[str] = None) -> bool:
        raise NotImplementedError

    def list_docs(
        self,
        collection: str,
        user_id: str,
        filters: Optional[Dict[str, Any]] = None,
        order_by: Optional[str] = None,
        descending: bool = True,
        limit: Optional[int] = None,
    ) -> List[Dict[str, Any]]:
        raise NotImplementedError

    def delete_where(self, collection: str, user_id: str, filters: Dict[str, Any]) -> int:
        raise NotImplementedError

    def find_global_by_field(self, collection: str, field: str, value: Any) -> Optional[Dict[str, Any]]:
        """Internal use only (e.g. dev auth login lookup)."""
        raise NotImplementedError


class LocalDevRepository(DataRepository):
    """Atomic JSON-backed repository for local development when Firebase Admin is not configured."""

    mode = "local_dev"

    def __init__(self, data_dir: Path) -> None:
        self._dir = data_dir
        self._dir.mkdir(parents=True, exist_ok=True)
        self._lock = threading.RLock()
        self._file = self._dir / "meetmind_store.json"
        self._data: Dict[str, Dict[str, Dict[str, Any]]] = {col: {} for col in _COLLECTIONS}
        self._load()

    def _load(self) -> None:
        if not self._file.exists():
            return
        try:
            raw = json.loads(self._file.read_text(encoding="utf-8"))
            if isinstance(raw, dict):
                for col in _COLLECTIONS:
                    if isinstance(raw.get(col), dict):
                        self._data[col] = raw[col]
        except Exception as exc:
            logger.warning("Failed to read local store %s: %s", self._file, exc)

    def _persist(self) -> None:
        tmp = self._file.with_suffix(".json.tmp")
        tmp.write_text(json.dumps(self._data, indent=2, ensure_ascii=False), encoding="utf-8")
        os.replace(tmp, self._file)

    def get_doc(self, collection: str, doc_id: str, user_id: Optional[str] = None) -> Optional[Dict[str, Any]]:
        with self._lock:
            doc = self._data.setdefault(collection, {}).get(doc_id)
            if not doc:
                return None
            if user_id is not None and collection not in ("users", "user_preferences"):
                if doc.get("user_id") != user_id:
                    return None
            elif user_id is not None and collection in ("users", "user_preferences"):
                if doc_id != user_id and doc.get("user_id") != user_id:
                    return None
            return dict(doc)

    def set_doc(self, collection: str, doc_id: str, data: Dict[str, Any]) -> Dict[str, Any]:
        with self._lock:
            record = dict(data)
            record["id"] = doc_id
            record.setdefault("created_at", utc_now_iso())
            record["updated_at"] = utc_now_iso()
            self._data.setdefault(collection, {})[doc_id] = record
            self._persist()
            return dict(record)

    def update_doc(
        self,
        collection: str,
        doc_id: str,
        updates: Dict[str, Any],
        user_id: Optional[str] = None,
    ) -> Optional[Dict[str, Any]]:
        with self._lock:
            existing = self.get_doc(collection, doc_id, user_id=user_id)
            if not existing:
                return None
            merged = dict(existing)
            for k, v in updates.items():
                if k not in ("id", "user_id", "created_at"):
                    merged[k] = v
            merged["updated_at"] = utc_now_iso()
            self._data.setdefault(collection, {})[doc_id] = merged
            self._persist()
            return dict(merged)

    def delete_doc(self, collection: str, doc_id: str, user_id: Optional[str] = None) -> bool:
        with self._lock:
            existing = self.get_doc(collection, doc_id, user_id=user_id)
            if not existing:
                return False
            del self._data[collection][doc_id]
            self._persist()
            return True

    def list_docs(
        self,
        collection: str,
        user_id: str,
        filters: Optional[Dict[str, Any]] = None,
        order_by: Optional[str] = None,
        descending: bool = True,
        limit: Optional[int] = None,
    ) -> List[Dict[str, Any]]:
        with self._lock:
            items = []
            for doc in self._data.setdefault(collection, {}).values():
                if doc.get("user_id") != user_id:
                    continue
                if filters:
                    matched = True
                    for fk, fv in filters.items():
                        if doc.get(fk) != fv:
                            matched = False
                            break
                    if not matched:
                        continue
                items.append(dict(doc))
            if order_by:
                items.sort(key=lambda d: str(d.get(order_by) or ""), reverse=descending)
            if limit is not None:
                items = items[:limit]
            return items

    def delete_where(self, collection: str, user_id: str, filters: Dict[str, Any]) -> int:
        with self._lock:
            col = self._data.setdefault(collection, {})
            to_delete = []
            for doc_id, doc in col.items():
                if doc.get("user_id") != user_id:
                    continue
                if all(doc.get(fk) == fv for fk, fv in filters.items()):
                    to_delete.append(doc_id)
            for doc_id in to_delete:
                del col[doc_id]
            if to_delete:
                self._persist()
            return len(to_delete)

    def find_global_by_field(self, collection: str, field: str, value: Any) -> Optional[Dict[str, Any]]:
        with self._lock:
            for doc in self._data.setdefault(collection, {}).values():
                if doc.get(field) == value:
                    return dict(doc)
            return None


class FirestoreRepository(DataRepository):
    """Production Cloud Firestore repository using Firebase Admin SDK."""

    mode = "firebase"

    def __init__(self, db_client: Any) -> None:
        self._db = db_client

    def get_doc(self, collection: str, doc_id: str, user_id: Optional[str] = None) -> Optional[Dict[str, Any]]:
        snap = self._db.collection(collection).document(doc_id).get()
        if not snap.exists:
            return None
        doc = snap.to_dict() or {}
        doc["id"] = snap.id
        if user_id is not None and collection not in ("users", "user_preferences"):
            if doc.get("user_id") != user_id:
                return None
        elif user_id is not None and collection in ("users", "user_preferences"):
            if doc_id != user_id and doc.get("user_id") != user_id:
                return None
        return doc

    def set_doc(self, collection: str, doc_id: str, data: Dict[str, Any]) -> Dict[str, Any]:
        record = dict(data)
        record["id"] = doc_id
        record.setdefault("created_at", utc_now_iso())
        record["updated_at"] = utc_now_iso()
        self._db.collection(collection).document(doc_id).set(record)
        return record

    def update_doc(
        self,
        collection: str,
        doc_id: str,
        updates: Dict[str, Any],
        user_id: Optional[str] = None,
    ) -> Optional[Dict[str, Any]]:
        existing = self.get_doc(collection, doc_id, user_id=user_id)
        if not existing:
            return None
        clean = {k: v for k, v in updates.items() if k not in ("id", "user_id", "created_at")}
        clean["updated_at"] = utc_now_iso()
        self._db.collection(collection).document(doc_id).update(clean)
        existing.update(clean)
        return existing

    def delete_doc(self, collection: str, doc_id: str, user_id: Optional[str] = None) -> bool:
        existing = self.get_doc(collection, doc_id, user_id=user_id)
        if not existing:
            return False
        self._db.collection(collection).document(doc_id).delete()
        return True

    def list_docs(
        self,
        collection: str,
        user_id: str,
        filters: Optional[Dict[str, Any]] = None,
        order_by: Optional[str] = None,
        descending: bool = True,
        limit: Optional[int] = None,
    ) -> List[Dict[str, Any]]:
        query = self._db.collection(collection).where("user_id", "==", user_id)
        if filters:
            for fk, fv in filters.items():
                query = query.where(fk, "==", fv)
        docs: List[Dict[str, Any]] = []
        for snap in query.stream():
            item = snap.to_dict() or {}
            item["id"] = snap.id
            docs.append(item)
        if order_by:
            docs.sort(key=lambda d: str(d.get(order_by) or ""), reverse=descending)
        if limit is not None:
            docs = docs[:limit]
        return docs

    def delete_where(self, collection: str, user_id: str, filters: Dict[str, Any]) -> int:
        docs = self.list_docs(collection, user_id, filters=filters)
        for doc in docs:
            self._db.collection(collection).document(doc["id"]).delete()
        return len(docs)

    def find_global_by_field(self, collection: str, field: str, value: Any) -> Optional[Dict[str, Any]]:
        query = self._db.collection(collection).where(field, "==", value).limit(1)
        for snap in query.stream():
            data = snap.to_dict() or {}
            data["id"] = snap.id
            return data
        return None


_firebase_app = None
_firebase_init_error: Optional[str] = None
_repository_instance: Optional[DataRepository] = None


def init_firebase_app() -> Optional[Any]:
    global _firebase_app, _firebase_init_error
    if _firebase_app is not None:
        return _firebase_app
    if not settings.firebase_configured:
        return None
    try:
        import firebase_admin
        from firebase_admin import credentials

        if firebase_admin._apps:
            _firebase_app = firebase_admin.get_app()
            return _firebase_app

        if settings.firebase_service_account_json:
            cred_dict = json.loads(settings.firebase_service_account_json)
            cred = credentials.Certificate(cred_dict)
        else:
            from app.config import BASE_DIR

            sa_path = Path(settings.firebase_service_account_path)
            if not sa_path.is_absolute() and not sa_path.exists():
                candidate = (BASE_DIR / sa_path).resolve()
                if candidate.exists():
                    sa_path = candidate
            cred = credentials.Certificate(str(sa_path))

        opts: Dict[str, Any] = {}
        if settings.firebase_project_id:
            opts["projectId"] = settings.firebase_project_id
        if settings.firebase_storage_bucket:
            opts["storageBucket"] = settings.firebase_storage_bucket

        _firebase_app = firebase_admin.initialize_app(cred, opts or None)
        _firebase_init_error = None
        logger.info("Firebase Admin SDK initialized successfully.")
        return _firebase_app
    except Exception as exc:
        _firebase_init_error = str(exc)
        logger.error("Firebase Admin initialization failed: %s", exc)
        return None


def get_firebase_init_error() -> Optional[str]:
    return _firebase_init_error


def get_repository() -> DataRepository:
    global _repository_instance
    if _repository_instance is not None:
        return _repository_instance
    app = init_firebase_app()
    if app is not None:
        try:
            from firebase_admin import firestore

            _repository_instance = FirestoreRepository(firestore.client(app=app))
            return _repository_instance
        except Exception as exc:
            logger.error("Firestore client unavailable, falling back to local dev store: %s", exc)
    _repository_instance = LocalDevRepository(settings.dev_data_dir)
    return _repository_instance
