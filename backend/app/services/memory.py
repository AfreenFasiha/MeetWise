from __future__ import annotations

import hashlib
import logging
import re
from typing import Any, Dict, List, Optional, Tuple

import httpx

from app.config import settings
from app.models import utc_now_iso
from app.services.repository import DataRepository, new_id

logger = logging.getLogger(__name__)

_TOKEN_RE = re.compile(r"[a-zA-Z0-9]{2,}")
_STOP_WORDS = {
    "the", "and", "for", "with", "that", "this", "from", "are", "was", "were",
    "have", "has", "had", "will", "would", "could", "should", "about", "into",
    "your", "our", "their", "they", "them", "been", "being", "also", "what",
    "when", "where", "which", "while", "need", "needs", "want", "wants", "said",
    "mentioned", "discussed", "meeting", "client", "next", "more", "very",
}


def _bank_id_for_user(user_id: str) -> str:
    digest = hashlib.sha256(user_id.encode("utf-8")).hexdigest()[:16]
    return f"{settings.hindsight_bank_prefix}-{digest}"


def _tokenize(text: str) -> set[str]:
    return {t.lower() for t in _TOKEN_RE.findall(text or "") if t.lower() not in _STOP_WORDS}


def _score_relevance(query: str, text: str, participant_names: List[str], tags: List[str]) -> float:
    q_tokens = _tokenize(query)
    if not q_tokens:
        return 0.5
    haystack = f"{text} {' '.join(participant_names)} {' '.join(tags)}"
    h_tokens = _tokenize(haystack)
    if not h_tokens:
        return 0.0
    overlap = len(q_tokens & h_tokens)
    base = overlap / max(1, len(q_tokens))
    # Bonus for exact phrase or participant name match
    q_low = query.lower()
    if any(p.lower() in q_low for p in participant_names if p):
        base += 0.45
    if q_low in haystack.lower():
        base += 0.35
    return round(min(base, 1.0), 3)


class HindsightMemoryService:
    """
    Persistent long-term AI memory layer backed by Hindsight REST API / SDK.

    When HINDSIGHT_BASE_URL is configured and reachable, memories are retained,
    recalled, reflected, listed, and deleted through Hindsight's real endpoints:
      - POST   /v1/default/banks/{bank_id}/memories
      - POST   /v1/default/banks/{bank_id}/memories/recall
      - POST   /v1/default/banks/{bank_id}/reflect
      - GET    /v1/default/banks/{bank_id}/memories/list
      - PATCH  /v1/default/banks/{bank_id}/memories/{id}
      - DELETE /v1/default/banks/{bank_id}/memories

    If Hindsight is NOT configured or unreachable, a clearly labelled local
    development fallback persists memory records in the app repository so the
    end-to-end UX stays functional without ever pretending to be live Hindsight.
    """

    def __init__(self, repo: DataRepository) -> None:
        self._repo = repo
        self._last_error: Optional[str] = None
        self._sdk_available: bool = self._check_sdk()

    def _check_sdk(self) -> bool:
        try:
            import hindsight_client  # noqa: F401
            return True
        except Exception:
            return False

    def _headers(self) -> Dict[str, str]:
        headers = {"Content-Type": "application/json"}
        if settings.hindsight_api_key:
            headers["Authorization"] = f"Bearer {settings.hindsight_api_key}"
        return headers

    def status(self, user_id: str) -> Dict[str, Any]:
        configured = settings.hindsight_configured
        return {
            "provider": "hindsight" if configured else "local_dev_fallback",
            "live_hindsight": configured and self._last_error is None,
            "configured": configured,
            "sdk_installed": self._sdk_available,
            "base_url": settings.hindsight_base_url or None,
            "bank_id": _bank_id_for_user(user_id) if configured else None,
            "last_error": self._last_error,
            "label": (
                "Hindsight Cloud / Server"
                if configured and self._last_error is None
                else (
                    "Hindsight unreachable (using local dev fallback)"
                    if configured and self._last_error
                    else "Local dev fallback (Hindsight not configured)"
                )
            ),
        }

    def ping(self, user_id: str) -> Dict[str, Any]:
        if not settings.hindsight_configured:
            return self.status(user_id)
        bank_id = _bank_id_for_user(user_id)
        url = f"{settings.hindsight_base_url}/v1/default/banks/{bank_id}/memories/list"
        try:
            with httpx.Client(timeout=3.5) as client:
                resp = client.get(url, params={"limit": 1}, headers=self._headers())
                if resp.status_code in (200, 404):
                    self._last_error = None
                else:
                    self._last_error = f"HTTP {resp.status_code}"
        except Exception as exc:
            self._last_error = str(exc)
        return self.status(user_id)

    def retain(
        self,
        user_id: str,
        content: str,
        *,
        category: str = "fact",
        confidence: str = "confirmed",
        source_type: str = "manual",
        source_id: Optional[str] = None,
        source_label: Optional[str] = None,
        participant_ids: Optional[List[str]] = None,
        participant_names: Optional[List[str]] = None,
        tags: Optional[List[str]] = None,
    ) -> Dict[str, Any]:
        participant_ids = list(participant_ids or [])
        participant_names = list(participant_names or [])
        tags = sorted(set((tags or []) + [f"category:{category}", f"source:{source_type}"]))
        now = utc_now_iso()
        memory_id = new_id("mem")
        hindsight_memory_id: Optional[str] = None
        stored_in = "local_dev_fallback"
        sync_error: Optional[str] = None

        if settings.hindsight_configured:
            bank_id = _bank_id_for_user(user_id)
            url = f"{settings.hindsight_base_url}/v1/default/banks/{bank_id}/memories"
            context_parts = [f"Category: {category}", f"Confidence: {confidence}"]
            if source_label:
                context_parts.append(f"Source: {source_label}")
            if participant_names:
                context_parts.append(f"Participants: {', '.join(participant_names)}")
            payload = {
                "items": [
                    {
                        "content": content.strip(),
                        "context": " | ".join(context_parts),
                        "timestamp": now,
                        "document_id": memory_id,
                        "tags": tags,
                        "metadata": {
                            "app_memory_id": memory_id,
                            "category": category,
                            "confidence": confidence,
                            "source_type": source_type,
                            "source_id": source_id or "",
                            "source_label": source_label or "",
                            "participant_names": ",".join(participant_names),
                        },
                    }
                ]
            }
            try:
                with httpx.Client(timeout=12.0) as client:
                    resp = client.post(url, json=payload, headers=self._headers())
                    resp.raise_for_status()
                    body = resp.json() if resp.content else {}
                    if isinstance(body, dict):
                        ids = body.get("memory_ids") or body.get("ids") or []
                        if ids:
                            hindsight_memory_id = str(ids[0])
                        elif body.get("id"):
                            hindsight_memory_id = str(body["id"])
                    stored_in = "hindsight"
                    self._last_error = None
            except Exception as exc:
                self._last_error = str(exc)
                sync_error = str(exc)
                logger.warning("Hindsight retain failed, storing in local dev fallback index: %s", exc)

        # Store structured index record in repository so origin links, curation,
        # confirmed vs inferred flags, and source deletions stay consistent.
        record = self._repo.set_doc(
            "memory_records",
            memory_id,
            {
                "user_id": user_id,
                "content": content.strip(),
                "category": category,
                "confidence": confidence,
                "source_type": source_type,
                "source_id": source_id,
                "source_label": source_label or source_type.capitalize(),
                "participant_ids": participant_ids,
                "participant_names": participant_names,
                "tags": tags,
                "provider": stored_in,
                "live_hindsight": stored_in == "hindsight",
                "hindsight_memory_id": hindsight_memory_id,
                "sync_error": sync_error,
                "created_at": now,
            },
        )
        return record

    def list_memories(
        self,
        user_id: str,
        *,
        category: Optional[str] = None,
        confidence: Optional[str] = None,
        source_type: Optional[str] = None,
        search: Optional[str] = None,
    ) -> Dict[str, Any]:
        records = self._repo.list_docs("memory_records", user_id, order_by="created_at", descending=True)
        filtered = []
        q_low = (search or "").strip().lower()
        for rec in records:
            if category and rec.get("category") != category:
                continue
            if confidence and rec.get("confidence") != confidence:
                continue
            if source_type and rec.get("source_type") != source_type:
                continue
            if q_low:
                blob = f"{rec.get('content', '')} {rec.get('source_label', '')} {' '.join(rec.get('participant_names', []))} {' '.join(rec.get('tags', []))}".lower()
                if q_low not in blob:
                    continue
            filtered.append(rec)
        return {
            "memories": filtered,
            "total": len(filtered),
            "memory_status": self.status(user_id),
        }

    def recall(
        self,
        user_id: str,
        query: str,
        *,
        limit: int = 10,
        participant_names: Optional[List[str]] = None,
    ) -> Dict[str, Any]:
        participant_names = [p for p in (participant_names or []) if p]
        enriched_query = (query or "").strip()
        if participant_names:
            enriched_query = f"{enriched_query} {' '.join(participant_names)}".strip()
        if not enriched_query:
            enriched_query = "meeting context concerns decisions commitments requirements"

        results: List[Dict[str, Any]] = []
        used_provider = "local_dev_fallback"
        hindsight_error: Optional[str] = None

        # 1. Try real Hindsight recall when configured
        if settings.hindsight_configured:
            bank_id = _bank_id_for_user(user_id)
            url = f"{settings.hindsight_base_url}/v1/default/banks/{bank_id}/memories/recall"
            payload = {
                "query": enriched_query,
                "budget": "mid",
                "prefer_observations": False,
                "limit": limit,
            }
            try:
                with httpx.Client(timeout=15.0) as client:
                    resp = client.post(url, json=payload, headers=self._headers())
                    if resp.status_code == 404:
                        # Brand-new user bank with no retained memories yet
                        used_provider = "hindsight"
                        self._last_error = None
                    else:
                        resp.raise_for_status()
                        body = resp.json() if resp.content else {}
                        raw_items = body.get("results", []) if isinstance(body, dict) else []
                        all_local = self._repo.list_docs("memory_records", user_id)
                        by_id = {r["id"]: r for r in all_local if r.get("id")}
                        by_hindsight_id = {
                            r.get("hindsight_memory_id"): r
                            for r in all_local
                            if r.get("hindsight_memory_id")
                        }
                        for item in raw_items:
                            mem_text = item.get("text") or item.get("content") or ""
                            mid = str(item.get("id") or "")
                            doc_id = str(item.get("document_id") or "")
                            linked = by_id.get(doc_id) or by_hindsight_id.get(mid)
                            results.append(
                                {
                                    "id": linked["id"] if linked else (mid or new_id("hmem")),
                                    "content": mem_text,
                                    "category": linked.get("category", item.get("type", "fact")) if linked else item.get("type", "fact"),
                                    "confidence": linked.get("confidence", "confirmed") if linked else "confirmed",
                                    "source_type": linked.get("source_type", "hindsight") if linked else "hindsight",
                                    "source_id": linked.get("source_id") if linked else None,
                                    "source_label": linked.get("source_label", "Hindsight memory bank") if linked else "Hindsight memory bank",
                                    "participant_names": linked.get("participant_names", []) if linked else list(item.get("entities") or []),
                                    "provider": "hindsight",
                                    "live_hindsight": True,
                                    "score": float(item.get("score", 0.8)),
                                    "created_at": linked.get("created_at", item.get("mentioned_at") or utc_now_iso()) if linked else (item.get("mentioned_at") or utc_now_iso()),
                                }
                            )
                        used_provider = "hindsight"
                        self._last_error = None
            except Exception as exc:
                hindsight_error = str(exc)
                self._last_error = hindsight_error
                logger.warning("Hindsight recall failed, using local fallback index: %s", exc)

        # 2. Local fallback retrieval ONLY when Hindsight is unconfigured or errored
        if used_provider != "hindsight":
            records = self._repo.list_docs("memory_records", user_id, order_by="created_at", descending=True)
            scored: List[Tuple[float, Dict[str, Any]]] = []
            for rec in records:
                score = _score_relevance(
                    enriched_query,
                    rec.get("content", ""),
                    rec.get("participant_names", []),
                    rec.get("tags", []),
                )
                if participant_names and any(
                    pn.lower() in " ".join(rec.get("participant_names", [])).lower()
                    or pn.lower() in rec.get("content", "").lower()
                    for pn in participant_names
                ):
                    score = max(score, 0.72)
                if score > 0.0:
                    copy = dict(rec)
                    copy["score"] = score
                    scored.append((score, copy))
            scored.sort(key=lambda pair: (pair[0], pair[1].get("created_at", "")), reverse=True)
            results = [pair[1] for pair in scored[:limit]]

        return {
            "query": query,
            "provider": used_provider,
            "live_hindsight": used_provider == "hindsight",
            "hindsight_error": hindsight_error,
            "results": results,
            "memory_status": self.status(user_id),
        }

    def reflect(self, user_id: str, query: str) -> Dict[str, Any]:
        if settings.hindsight_configured:
            bank_id = _bank_id_for_user(user_id)
            url = f"{settings.hindsight_base_url}/v1/default/banks/{bank_id}/reflect"
            payload = {"query": query, "budget": "low", "max_tokens": 1024}
            try:
                with httpx.Client(timeout=18.0) as client:
                    resp = client.post(url, json=payload, headers=self._headers())
                    resp.raise_for_status()
                    body = resp.json() if resp.content else {}
                    text = body.get("text") or body.get("answer") or body.get("result") or ""
                    self._last_error = None
                    if text:
                        return {
                            "answer": text,
                            "provider": "hindsight",
                            "live_hindsight": True,
                            "supporting_memories": [],
                        }
            except Exception as exc:
                self._last_error = str(exc)
                logger.warning("Hindsight reflect failed: %s", exc)

        recalled = self.recall(user_id, query, limit=8)
        items = recalled["results"]
        if not items:
            return {
                "answer": "No relevant memories were found yet. Save meeting notes, chat takeaways, or manual memories to build persistent context.",
                "provider": recalled["provider"],
                "live_hindsight": recalled["live_hindsight"],
                "supporting_memories": [],
            }
        bullet_lines = [
            f"- [{m.get('category', 'fact').capitalize()} · {m.get('confidence', 'confirmed')}] {m.get('content', '')} (Source: {m.get('source_label', 'Saved memory')})"
            for m in items
        ]
        return {
            "answer": "Synthesized from retrieved memories (local fallback):\n\n" + "\n".join(bullet_lines),
            "provider": recalled["provider"],
            "live_hindsight": recalled["live_hindsight"],
            "supporting_memories": items,
        }

    def update_memory(self, user_id: str, memory_id: str, updates: Dict[str, Any]) -> Optional[Dict[str, Any]]:
        existing = self._repo.get_doc("memory_records", memory_id, user_id=user_id)
        if not existing:
            return None
        if settings.hindsight_configured and existing.get("hindsight_memory_id") and updates.get("content"):
            bank_id = _bank_id_for_user(user_id)
            mid = existing["hindsight_memory_id"]
            url = f"{settings.hindsight_base_url}/v1/default/banks/{bank_id}/memories/{mid}"
            try:
                with httpx.Client(timeout=10.0) as client:
                    client.patch(url, json={"content": updates["content"]}, headers=self._headers())
            except Exception as exc:
                logger.warning("Hindsight curate PATCH failed for %s: %s", mid, exc)
        return self._repo.update_doc("memory_records", memory_id, updates, user_id=user_id)

    def delete_memory(self, user_id: str, memory_id: str) -> Dict[str, Any]:
        existing = self._repo.get_doc("memory_records", memory_id, user_id=user_id)
        if not existing:
            return {"deleted": False, "hindsight_invalidated": False}

        hindsight_invalidated = False
        if settings.hindsight_configured and existing.get("hindsight_memory_id"):
            bank_id = _bank_id_for_user(user_id)
            mid = existing["hindsight_memory_id"]
            url = f"{settings.hindsight_base_url}/v1/default/banks/{bank_id}/memories/{mid}"
            try:
                with httpx.Client(timeout=10.0) as client:
                    # Hindsight supports curating/invalidating single memory units via PATCH
                    resp = client.patch(url, json={"invalidated": True}, headers=self._headers())
                    hindsight_invalidated = resp.status_code < 300
            except Exception as exc:
                logger.warning("Hindsight invalidation failed for %s: %s", mid, exc)

        deleted = self._repo.delete_doc("memory_records", memory_id, user_id=user_id)
        return {
            "deleted": deleted,
            "hindsight_invalidated": hindsight_invalidated,
            "provider": existing.get("provider", "local_dev_fallback"),
        }

    def delete_by_source(self, user_id: str, source_type: str, source_id: str) -> int:
        records = self._repo.list_docs(
            "memory_records",
            user_id,
            filters={"source_type": source_type, "source_id": source_id},
        )
        count = 0
        for rec in records:
            res = self.delete_memory(user_id, rec["id"])
            if res.get("deleted"):
                count += 1
        return count

    def clear_all_user_memories(self, user_id: str) -> Dict[str, Any]:
        hindsight_cleared = False
        if settings.hindsight_configured:
            bank_id = _bank_id_for_user(user_id)
            url = f"{settings.hindsight_base_url}/v1/default/banks/{bank_id}/memories"
            try:
                with httpx.Client(timeout=15.0) as client:
                    resp = client.delete(url, headers=self._headers())
                    hindsight_cleared = resp.status_code < 300
            except Exception as exc:
                logger.warning("Hindsight bank clear failed: %s", exc)
        deleted_count = self._repo.delete_where("memory_records", user_id, {})
        return {"deleted_count": deleted_count, "hindsight_cleared": hindsight_cleared}
