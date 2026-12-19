# MeetMind AI

**Your meetings remember. Your AI prepares.**

MeetMind AI is a full-stack meeting intelligence platform centered on persistent cross-session AI memory. Every conversation, meeting, decision, concern, timeline, and commitment is retained so future preparation briefings automatically build on real historical context.

## Architecture

- **Frontend (`frontend/`)**: React 18, Vite, TypeScript, Tailwind CSS, Lucide React, Firebase Client SDK (Auth).
- **Backend (`backend/`)**: Python, FastAPI, Uvicorn, Firebase Admin SDK (Auth verification, Cloud Firestore, Firebase Storage), LangChain + Groq API, Google OAuth 2.0 + Google Calendar API.
- **Persistent Memory (`backend/app/services/memory.py`)**: Integrated with **Hindsight** REST API (`/v1/default/banks/{bank_id}/memories`, `/memories/recall`, `/reflect`, `/memories/{id}`) using user-isolated memory banks.
- **Storage Separation**:
  1. Full chat histories & transcripts in Firestore (`sessions`, `messages`).
  2. Structured application data in Firestore (`users`, `meetings`, `meeting_summaries`, `participants`, `action_items`, `uploaded_files`, `notifications`, `user_preferences`).
  3. Long-term contextual memories in Hindsight (with a clearly labelled local fallback index when Hindsight is unconfigured).

## Key Features

- Authentication (Sign up, Login, Google Sign-In via Firebase, protected routes, persistence).
- Personalized **Dashboard** driven strictly by real stored records.
- ChatGPT-inspired **AI Chat** with date-grouped history, search, rename/delete, SSE streaming, Last Session Recap, and explicit Extract to Memory.
- **Meetings** CRUD, document & audio uploads, AI summarization, decision/action-item extraction, and Markdown brief export.
- **Prep Studio**: Memory-grounded personalized meeting briefs, interactive talking points checklist, objection handling cards, time-boxed agenda builder (15/30/60 min), stakeholder roleplay simulator, follow-up assistant, and tone adjuster.
- **AI Memory Explorer**: Confirmed vs. inferred badges, origin links, recall & reflect queries, manual curation, and independent deletion controls.
- **People**, **Tasks & Commitments** (pending, overdue, missed, completed), **Smart Insights**, **Global Search** (with date filters), **Analytics**, **Google Calendar** OAuth sync, and **Settings & Privacy**.

## Local Setup

### 1. Backend

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
# Add GROQ_API_KEY, HINDSIGHT_BASE_URL/API_KEY, FIREBASE_*, GOOGLE_* as available
uvicorn app.main:app --reload --port 8000
```

### 2. Frontend

```bash
cd frontend
npm install
cp .env.example .env
npm run dev
```

Open `http://localhost:5173`.

## Environment Modes & Honest Fallbacks

MeetMind AI never simulates cloud sync, LLM responses, or audio transcription when credentials are missing:

- **Groq (`GROQ_API_KEY`)**: Required for live chat responses, SSE streaming, roleplay simulation, tone rewriting, and Whisper audio transcription. Without it, chat shows an explicit configuration notice while structured meeting extraction and briefs use transparent rule-based/context fallbacks.
- **Hindsight (`HINDSIGHT_BASE_URL`, `HINDSIGHT_API_KEY`)**: When unconfigured or unreachable, memories are persisted in a clearly labelled **Local dev fallback** store so the end-to-end cross-session workflow stays testable.
- **Firebase (`FIREBASE_*`, `VITE_FIREBASE_*`)**: Enables Firebase Auth (including Google Sign-In), Cloud Firestore, and Firebase Storage. Security rules live in `firestore.rules` and `storage.rules`, and composite indexes in `firestore.indexes.json`.
- **Google Calendar (`GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`)**: Required for live Google Calendar OAuth sync.

## Testing

```bash
cd backend
pytest -v
```

## Deployment

- **Frontend (Vercel)**: configured via `vercel.json`.
- **Backend (Render)**: configured via `render.yaml` (`ALLOW_DEV_AUTH=false` in production).
