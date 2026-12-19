from __future__ import annotations

import os
import sys
import tempfile
from pathlib import Path

# Point dev storage to an isolated temp directory before importing app
_TMP = tempfile.mkdtemp(prefix="meetmind_test_")
os.environ["DEV_DATA_DIR"] = _TMP
os.environ["ALLOW_DEV_AUTH"] = "true"
os.environ["ENVIRONMENT"] = "test"
os.environ["GROQ_API_KEY"] = ""
os.environ["HINDSIGHT_BASE_URL"] = ""

BACKEND_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BACKEND_DIR))

from fastapi.testclient import TestClient  # noqa: E402
from app.main import app  # noqa: E402

client = TestClient(app)


def _register(name: str, email: str, password: str = "secret123"):
    resp = client.post("/api/auth/dev/register", json={"name": name, "email": email, "password": password})
    assert resp.status_code == 201, resp.text
    data = resp.json()
    return data["token"], data["user"]


def test_health_and_auth_required():
    r = client.get("/api/health")
    assert r.status_code == 200
    assert r.json()["status"] == "ok"

    unauth = client.get("/api/dashboard")
    assert unauth.status_code == 401


def test_user_isolation_and_critical_memory_workflow():
    tok_a, user_a = _register("Alice Mercer", "alice@example.com")
    tok_b, _ = _register("Bob Sterling", "bob@example.com")
    hdr_a = {"Authorization": f"Bearer {tok_a}"}
    hdr_b = {"Authorization": f"Bearer {tok_b}"}

    # 1. Create First Meeting with client concerns, timeline, and pending deliverable
    m1 = client.post(
        "/api/meetings",
        headers=hdr_a,
        json={
            "title": "Acme Discovery Call",
            "scheduled_at": "2026-12-10T10:00:00+00:00",
            "duration_minutes": 45,
            "participant_names": ["Maya Lin"],
            "notes": (
                "Maya stated that security is their primary concern and they require SOC 2 documentation. "
                "Implementation is expected within 30 days. "
                "We need to send a detailed cost breakdown before the next review."
            ),
            "status": "completed",
        },
    )
    assert m1.status_code == 201, m1.text
    m1_id = m1.json()["id"]

    # 2. Analyze first meeting -> saves summary, extracts concerns/timeline/cost breakdown to memory & tasks
    analysis = client.post(
        f"/api/meetings/{m1_id}/analyze",
        headers=hdr_a,
        json={"save_to_memory": True, "create_tasks": True},
    )
    assert analysis.status_code == 200, analysis.text
    a_data = analysis.json()
    assert len(a_data["memories_saved"]) >= 2
    assert len(a_data["tasks_created"]) >= 1
    assert a_data["memory_status"]["live_hindsight"] is False
    assert a_data["memory_status"]["provider"] == "local_dev_fallback"

    # 3. Ensure User B CANNOT see User A's meeting or memories
    assert client.get(f"/api/meetings/{m1_id}", headers=hdr_b).status_code == 404
    b_mems = client.get("/api/memories", headers=hdr_b).json()["memories"]
    assert len(b_mems) == 0

    # 4. Schedule Second Meeting with same participant (Maya Lin)
    m2 = client.post(
        "/api/meetings",
        headers=hdr_a,
        json={
            "title": "Acme Follow-Up Review",
            "scheduled_at": "2026-12-22T14:00:00+00:00",
            "duration_minutes": 30,
            "participant_names": ["Maya Lin"],
            "description": "Review security answers, timeline, and pricing.",
        },
    )
    assert m2.status_code == 201
    m2_id = m2.json()["id"]

    # 5. Prepare Brief for Second Meeting -> MUST retrieve historical context automatically
    prep = client.post(
        "/api/ai/prep",
        headers=hdr_a,
        json={"meeting_id": m2_id, "duration_minutes": 30},
    )
    assert prep.status_code == 200, prep.text
    p_data = prep.json()
    combined_mem = " ".join(m["content"] for m in p_data["retrieved_memories"]).lower()
    assert "security" in combined_mem
    assert "30 days" in combined_mem or "cost breakdown" in combined_mem
    assert len(p_data["previous_meetings"]) >= 1
    assert sum(item["duration_minutes"] for item in p_data["brief"]["agenda"]) <= 30

    # 6. Chat persistence, auto-memory, and explicit deletion semantics
    ses = client.post("/api/sessions", headers=hdr_a, json={"title": "Prep chat"})
    assert ses.status_code == 201
    ses_id = ses.json()["id"]

    msg_res = client.post(
        f"/api/sessions/{ses_id}/messages",
        headers=hdr_a,
        json={"content": "What security concerns did Maya raise?", "stream": False},
    )
    assert msg_res.status_code == 200
    assert "security" in " ".join(m["content"] for m in msg_res.json()["retrieved_memories"]).lower()

    # Ensure delete conversation preserves memories by default
    mems_before = len(client.get("/api/memories", headers=hdr_a).json()["memories"])
    del_ses = client.delete(f"/api/sessions/{ses_id}?delete_memories=false", headers=hdr_a)
    assert del_ses.status_code == 200
    assert del_ses.json()["memories_preserved"] is True
    mems_after = len(client.get("/api/memories", headers=hdr_a).json()["memories"])
    assert mems_after == mems_before

    # 7. Dashboard, analytics, insights, search, and honest calendar/transcription status
    dash = client.get("/api/dashboard", headers=hdr_a).json()
    assert dash["stats"]["total_meetings"] == 2
    assert dash["stats"]["total_memories"] >= 2

    analytics = client.get("/api/analytics", headers=hdr_a).json()
    assert analytics["totals"]["total_meetings"] == 2

    insights = client.get("/api/ai/insights", headers=hdr_a).json()
    assert len(insights["insights"]) >= 1

    search = client.get("/api/search?q=security", headers=hdr_a).json()
    assert len(search["memories"]) >= 1

    status = client.get("/api/status", headers=hdr_a).json()
    assert status["transcription"]["configured"] is False
    assert status["llm"]["configured"] is False
    assert "calendar" not in status

    pub = client.get("/api/public-config").json()
    assert "google_calendar_configured" not in pub

    # 8. Audio upload without Groq API key must NOT fake transcription
    upload = client.post(
        f"/api/meetings/{m1_id}/upload",
        headers=hdr_a,
        files={"file": ("clip.mp3", b"fake-bytes", "audio/mpeg")},
        data={"kind": "audio", "transcribe": "true"},
    )
    assert upload.status_code == 200
    assert upload.json()["transcription"]["transcribed"] is False
    assert upload.json()["transcription"]["available"] is False

    # 9. Export Markdown brief
    exp = client.get(f"/api/meetings/{m1_id}/export", headers=hdr_a)
    assert exp.status_code == 200
    assert "Acme Discovery Call" in exp.json()["markdown"]


def test_full_crud_curation_notifications_and_privacy_controls():
    tok_a, _ = _register("Clara Diaz", "clara@example.com")
    tok_b, _ = _register("Dan Park", "dan@example.com")
    hdr_a = {"Authorization": f"Bearer {tok_a}"}
    hdr_b = {"Authorization": f"Bearer {tok_b}"}

    # Participant CRUD + cross-user isolation
    p = client.post(
        "/api/participants",
        headers=hdr_a,
        json={"name": "Elena Rostova", "role": "CTO", "organization": "Northstar", "concerns": ["SOC 2"]},
    )
    assert p.status_code == 201
    pid = p.json()["id"]
    assert client.get(f"/api/participants/{pid}", headers=hdr_b).status_code == 404
    upd_p = client.patch(f"/api/participants/{pid}", headers=hdr_a, json={"role": "VP Engineering", "preferences": ["Concise briefs"]})
    assert upd_p.status_code == 200
    assert upd_p.json()["role"] == "VP Engineering"

    # Memory create + edit/curate + confidence flip + delete
    mem = client.post(
        "/api/memories",
        headers=hdr_a,
        json={"content": "Prefers quarterly security audits.", "category": "preference", "confidence": "inferred", "participant_names": ["Elena Rostova"]},
    )
    assert mem.status_code == 201
    mem_id = mem.json()["id"]
    upd_mem = client.patch(f"/api/memories/{mem_id}", headers=hdr_a, json={"confidence": "confirmed", "content": "Confirmed quarterly SOC 2 audit requirement."})
    assert upd_mem.status_code == 200
    assert upd_mem.json()["confidence"] == "confirmed"
    assert client.patch(f"/api/memories/{mem_id}", headers=hdr_b, json={"content": "hacked"}).status_code == 404

    # Task create + overdue reminder generation + edit + mark read
    t = client.post(
        "/api/tasks",
        headers=hdr_a,
        json={"title": "Send SOC 2 package", "owner": "Clara", "due_date": "2020-01-01", "priority": "high"},
    )
    assert t.status_code == 201
    tid = t.json()["id"]
    assert t.json()["is_overdue"] is True
    assert client.patch(f"/api/tasks/{tid}", headers=hdr_b, json={"status": "completed"}).status_code == 404

    notifs = client.get("/api/notifications", headers=hdr_a).json()
    assert notifs["unread_count"] >= 1
    assert any("Overdue" in n["title"] for n in notifs["notifications"])
    assert client.post("/api/notifications/mark-all-read", headers=hdr_a).status_code == 200
    assert client.get("/api/notifications", headers=hdr_a).json()["unread_count"] == 0

    # Meeting talking points & agenda persistence
    mtg = client.post(
        "/api/meetings",
        headers=hdr_a,
        json={"title": "Northstar Sync", "scheduled_at": "2026-12-25T15:00:00+00:00", "duration_minutes": 30, "participant_names": ["Elena Rostova"]},
    ).json()
    patch_m = client.patch(
        f"/api/meetings/{mtg['id']}",
        headers=hdr_a,
        json={
            "talking_points": [{"id": "tp1", "text": "Walk through SOC 2 controls", "completed": False, "priority": 1}],
            "agenda": [{"topic": "Security overview", "duration_minutes": 15, "talking_points": ["Encryption"]}],
            "location": "Zoom",
        },
    )
    assert patch_m.status_code == 200
    assert len(patch_m.json()["talking_points"]) == 1
    assert len(patch_m.json()["agenda"]) == 1
    assert patch_m.json()["location"] == "Zoom"

    # Full GDPR export
    export = client.get("/api/account/export", headers=hdr_a)
    assert export.status_code == 200
    exp_json = export.json()
    assert len(exp_json["meetings"]) >= 1
    assert len(exp_json["memories"]) >= 1
    assert len(exp_json["participants"]) >= 1

    # Clear memories independently preserves meetings
    cleared = client.delete("/api/memories", headers=hdr_a)
    assert cleared.status_code == 200
    assert cleared.json()["deleted_count"] >= 1
    assert len(client.get("/api/memories", headers=hdr_a).json()["memories"]) == 0
    assert len(client.get("/api/meetings", headers=hdr_a).json()["meetings"]) >= 1

    # Memory ping endpoint works honestly without Hindsight configured
    ping = client.get("/api/memories/status", headers=hdr_a)
    assert ping.status_code == 200
    assert ping.json()["provider"] == "local_dev_fallback"

