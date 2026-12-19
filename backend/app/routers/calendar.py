from __future__ import annotations

from urllib.parse import urlencode

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import RedirectResponse

from app.auth import get_current_user
from app.config import settings
from app.dependencies import get_calendar_service
from app.models import AuthUser
from app.services.calendar import GoogleCalendarService

router = APIRouter(prefix="/api/calendar", tags=["calendar"])


@router.get("/status")
def calendar_status(
    user: AuthUser = Depends(get_current_user),
    calendar: GoogleCalendarService = Depends(get_calendar_service),
):
    return calendar.get_status(user.uid)


@router.get("/auth-url")
def calendar_auth_url(
    user: AuthUser = Depends(get_current_user),
    calendar: GoogleCalendarService = Depends(get_calendar_service),
):
    url = calendar.build_auth_url(user.uid)
    if not url:
        raise HTTPException(
            status_code=503,
            detail="Google Calendar OAuth is not configured. Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in backend/.env.",
        )
    return {"auth_url": url}


@router.get("/callback")
def calendar_callback(
    code: str = Query(...),
    state: str = Query(...),
    calendar: GoogleCalendarService = Depends(get_calendar_service),
):
    result = calendar.handle_callback(code, state)
    qs = urlencode({"calendar": "connected" if result.get("ok") else "error", "msg": result.get("error", "")})
    return RedirectResponse(url=f"{settings.frontend_url}/calendar?{qs}")


@router.post("/disconnect")
def calendar_disconnect(
    user: AuthUser = Depends(get_current_user),
    calendar: GoogleCalendarService = Depends(get_calendar_service),
):
    calendar.disconnect(user.uid)
    return {"connected": False}


@router.get("/events")
def calendar_events(
    max_results: int = Query(default=20, ge=1, le=50),
    user: AuthUser = Depends(get_current_user),
    calendar: GoogleCalendarService = Depends(get_calendar_service),
):
    return calendar.list_upcoming_events(user.uid, max_results=max_results)
