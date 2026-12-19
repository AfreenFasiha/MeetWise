from __future__ import annotations

import logging

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config import settings
from app.routers import (
    ai_tools,
    auth_profile,
    calendar,
    meetings,
    memories,
    participants,
    search_analytics,
    sessions,
    system,
    tasks,
)

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s | %(levelname)s | %(name)s | %(message)s",
)

app = FastAPI(
    title="MeetMind AI API",
    description="Intelligent meeting assistant with persistent Hindsight AI memory.",
    version="1.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(system.router)
app.include_router(auth_profile.router)
app.include_router(sessions.router)
app.include_router(meetings.router)
app.include_router(memories.router)
app.include_router(participants.router)
app.include_router(tasks.router)
app.include_router(ai_tools.router)
app.include_router(calendar.router)
app.include_router(search_analytics.router)


@app.get("/")
def root():
    return {
        "product": "MeetMind AI",
        "tagline": "Your meetings remember. Your AI prepares.",
        "docs": "/docs",
    }
