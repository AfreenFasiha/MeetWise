from __future__ import annotations

import logging
import secrets
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional
from urllib.parse import urlencode

import httpx

from app.config import settings
from app.models import utc_now_iso
from app.services.repository import DataRepository

logger = logging.getLogger(__name__)

_GOOGLE_AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth"
_GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token"
_GOOGLE_CAL_EVENTS_URL = "https://www.googleapis.com/calendar/v3/calendars/primary/events"
_SCOPES = "https://www.googleapis.com/auth/calendar.readonly openid email profile"

# In-memory short-lived CSRF state mapping (state -> user_id)
_PENDING_STATES: Dict[str, str] = {}


class GoogleCalendarService:
    """Honest Google OAuth 2.0 + Calendar API v3 integration."""

    def __init__(self, repo: DataRepository) -> None:
        self._repo = repo

    def get_status(self, user_id: str) -> Dict[str, Any]:
        token_doc = self._repo.get_doc("calendar_tokens", user_id, user_id=user_id)
        connected = bool(token_doc and token_doc.get("access_token"))
        return {
            "configured": settings.google_calendar_configured,
            "connected": connected,
            "synced_email": token_doc.get("email") if token_doc else None,
            "last_synced_at": token_doc.get("last_synced_at") if token_doc else None,
            "last_error": token_doc.get("last_error") if token_doc else None,
            "label": (
                "Connected to Google Calendar"
                if connected
                else (
                    "Ready to connect (Google OAuth configured)"
                    if settings.google_calendar_configured
                    else "Not configured (set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET)"
                )
            ),
        }

    def build_auth_url(self, user_id: str) -> Optional[str]:
        if not settings.google_calendar_configured:
            return None
        state = secrets.token_urlsafe(24)
        _PENDING_STATES[state] = user_id
        params = {
            "client_id": settings.google_client_id,
            "redirect_uri": settings.google_redirect_uri,
            "response_type": "code",
            "scope": _SCOPES,
            "access_type": "offline",
            "prompt": "consent",
            "state": state,
        }
        return f"{_GOOGLE_AUTH_URL}?{urlencode(params)}"

    def handle_callback(self, code: str, state: str) -> Dict[str, Any]:
        user_id = _PENDING_STATES.pop(state, None)
        if not user_id:
            return {"ok": False, "error": "Invalid or expired OAuth state parameter."}
        if not settings.google_calendar_configured:
            return {"ok": False, "error": "Google OAuth is not configured on this server."}
        try:
            with httpx.Client(timeout=15.0) as client:
                resp = client.post(
                    _GOOGLE_TOKEN_URL,
                    data={
                        "code": code,
                        "client_id": settings.google_client_id,
                        "client_secret": settings.google_client_secret,
                        "redirect_uri": settings.google_redirect_uri,
                        "grant_type": "authorization_code",
                    },
                )
                resp.raise_for_status()
                tokens = resp.json()

                email = None
                userinfo_resp = client.get(
                    "https://www.googleapis.com/oauth2/v3/userinfo",
                    headers={"Authorization": f"Bearer {tokens['access_token']}"},
                )
                if userinfo_resp.status_code == 200:
                    email = userinfo_resp.json().get("email")

            self._repo.set_doc(
                "calendar_tokens",
                user_id,
                {
                    "user_id": user_id,
                    "access_token": tokens["access_token"],
                    "refresh_token": tokens.get("refresh_token", ""),
                    "expires_in": tokens.get("expires_in", 3600),
                    "email": email,
                    "connected_at": utc_now_iso(),
                    "last_synced_at": None,
                    "last_error": None,
                },
            )
            return {"ok": True, "user_id": user_id, "email": email}
        except Exception as exc:
            logger.error("Google Calendar OAuth exchange failed: %s", exc)
            return {"ok": False, "error": str(exc)}

    def disconnect(self, user_id: str) -> bool:
        return self._repo.delete_doc("calendar_tokens", user_id, user_id=user_id)

    def _refresh_access_token(self, user_id: str, token_doc: Dict[str, Any]) -> Optional[str]:
        refresh_token = token_doc.get("refresh_token")
        if not refresh_token or not settings.google_calendar_configured:
            return None
        try:
            with httpx.Client(timeout=12.0) as client:
                resp = client.post(
                    _GOOGLE_TOKEN_URL,
                    data={
                        "client_id": settings.google_client_id,
                        "client_secret": settings.google_client_secret,
                        "refresh_token": refresh_token,
                        "grant_type": "refresh_token",
                    },
                )
                resp.raise_for_status()
                new_token = resp.json().get("access_token")
                if new_token:
                    self._repo.update_doc(
                        "calendar_tokens",
                        user_id,
                        {"access_token": new_token, "last_error": None},
                        user_id=user_id,
                    )
                    return new_token
        except Exception as exc:
            logger.warning("Failed refreshing Google token: %s", exc)
            self._repo.update_doc(
                "calendar_tokens",
                user_id,
                {"last_error": str(exc)},
                user_id=user_id,
            )
        return None

    def list_upcoming_events(self, user_id: str, max_results: int = 20) -> Dict[str, Any]:
        token_doc = self._repo.get_doc("calendar_tokens", user_id, user_id=user_id)
        if not token_doc or not token_doc.get("access_token"):
            return {
                "connected": False,
                "events": [],
                "synced": False,
                "message": "Google Calendar is not connected.",
            }

        now = datetime.now(timezone.utc)
        time_min = now.isoformat()
        time_max = (now + timedelta(days=30)).isoformat()
        access_token = token_doc["access_token"]

        try:
            with httpx.Client(timeout=15.0) as client:
                resp = client.get(
                    _GOOGLE_CAL_EVENTS_URL,
                    params={
                        "timeMin": time_min,
                        "timeMax": time_max,
                        "singleEvents": "true",
                        "orderBy": "startTime",
                        "maxResults": max_results,
                    },
                    headers={"Authorization": f"Bearer {access_token}"},
                )
                if resp.status_code == 401:
                    refreshed = self._refresh_access_token(user_id, token_doc)
                    if not refreshed:
                        raise ValueError("Google Calendar token expired. Please reconnect.")
                    resp = client.get(
                        _GOOGLE_CAL_EVENTS_URL,
                        params={
                            "timeMin": time_min,
                            "timeMax": time_max,
                            "singleEvents": "true",
                            "orderBy": "startTime",
                            "maxResults": max_results,
                        },
                        headers={"Authorization": f"Bearer {refreshed}"},
                    )
                resp.raise_for_status()
                items = resp.json().get("items", [])

            events: List[Dict[str, Any]] = []
            for ev in items:
                start = ev.get("start", {}).get("dateTime") or ev.get("start", {}).get("date") or ""
                end = ev.get("end", {}).get("dateTime") or ev.get("end", {}).get("date") or ""
                events.append(
                    {
                        "id": ev.get("id", ""),
                        "title": ev.get("summary") or "Untitled event",
                        "description": ev.get("description") or "",
                        "start": start,
                        "end": end,
                        "location": ev.get("location") or "",
                        "meeting_link": ev.get("hangoutLink") or "",
                        "attendees": [
                            {"email": a.get("email", ""), "name": a.get("displayName") or a.get("email", "")}
                            for a in ev.get("attendees", [])
                        ],
                        "source": "google_calendar",
                    }
                )
            synced_at = utc_now_iso()
            self._repo.update_doc(
                "calendar_tokens",
                user_id,
                {"last_synced_at": synced_at, "last_error": None},
                user_id=user_id,
            )
            return {"connected": True, "synced": True, "last_synced_at": synced_at, "events": events}
        except Exception as exc:
            logger.error("Google Calendar sync failed: %s", exc)
            self._repo.update_doc(
                "calendar_tokens",
                user_id,
                {"last_error": str(exc)},
                user_id=user_id,
            )
            return {
                "connected": True,
                "synced": False,
                "events": [],
                "message": f"Calendar sync failed: {exc}",
            }
