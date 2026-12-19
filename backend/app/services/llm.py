from __future__ import annotations

import json
import logging
import re
from typing import Any, AsyncIterator, Dict, List, Optional

from app.config import settings
from app.models import utc_now_iso

logger = logging.getLogger(__name__)


def _extract_json_block(text: str) -> Optional[Dict[str, Any]]:
    raw = (text or "").strip()
    if not raw:
        return None
    # Strip markdown code fences if present
    raw = re.sub(r"^```(?:json)?\s*", "", raw, flags=re.IGNORECASE)
    raw = re.sub(r"\s*```$", "", raw)
    try:
        parsed = json.loads(raw)
        return parsed if isinstance(parsed, dict) else None
    except Exception:
        match = re.search(r"\{.*\}", raw, flags=re.DOTALL)
        if not match:
            return None
        try:
            parsed = json.loads(match.group(0))
            return parsed if isinstance(parsed, dict) else None
        except Exception:
            return None


def _format_memories_block(memories: List[Dict[str, Any]]) -> str:
    if not memories:
        return "No relevant long-term memories were retrieved for this context."
    lines = []
    for idx, mem in enumerate(memories, 1):
        conf = mem.get("confidence", "confirmed")
        cat = mem.get("category", "fact")
        src = mem.get("source_label", "Saved memory")
        lines.append(f"{idx}. [{cat.upper()} | {conf} | source: {src}] {mem.get('content', '')}")
    return "\n".join(lines)


def _format_meetings_block(meetings: List[Dict[str, Any]]) -> str:
    if not meetings:
        return "No related previous meetings recorded."
    lines = []
    for m in meetings[:6]:
        summary = m.get("summary_text") or m.get("description") or (m.get("notes") or "")[:240]
        lines.append(f"- {m.get('title', 'Untitled')} ({m.get('scheduled_at', '')[:10]}): {summary}")
    return "\n".join(lines)


def _format_tasks_block(tasks: List[Dict[str, Any]]) -> str:
    if not tasks:
        return "No pending tasks or commitments."
    lines = []
    for t in tasks[:10]:
        due = f", due {t['due_date'][:10]}" if t.get("due_date") else ""
        owner = f", owner: {t['owner']}" if t.get("owner") else ""
        lines.append(f"- [{t.get('status', 'pending')}] {t.get('title', '')}{owner}{due}")
    return "\n".join(lines)


def _deterministic_extract_meeting(notes: str, participant_names: List[str]) -> Dict[str, Any]:
    """
    Transparent rule-based extraction fallback used ONLY when GROQ_API_KEY is not configured.
    Extracts actual statements from the user's text without fabricating facts.
    """
    text = (notes or "").strip()
    sentences = [s.strip() for s in re.split(r"(?<=[.!?])\s+|\n+", text) if len(s.strip()) > 6]
    concerns: List[str] = []
    decisions: List[str] = []
    action_items: List[Dict[str, Any]] = []
    questions: List[str] = []
    memories: List[Dict[str, Any]] = []
    timelines: List[str] = []

    concern_kw = re.compile(r"\b(concern|worried|risk|security|compliance|privacy|budget|cost|delay|blocker|issue|problem|challenge|audit|encrypt)\b", re.I)
    decision_kw = re.compile(r"\b(decided|agreed|approved|confirmed|will use|selected|chose|commit(?:ted)? to)\b", re.I)
    action_kw = re.compile(r"\b(need(?:s)? to|require(?:s)?|requested|must|should|send|deliver|share|prepare|follow up|breakdown|proposal|provide|within \d+ days?|deadline|by (?:monday|tuesday|wednesday|thursday|friday|next week|end of))\b", re.I)
    timeline_kw = re.compile(r"\b(within \d+\s+(?:day|week|month)s?|in \d+\s+(?:day|week|month)s?|by \d{4}-\d{2}-\d{2}|timeline|deadline|launch date|quarter|q[1-4])\b", re.I)

    for s in sentences:
        clean = s.lstrip("-•* ").strip()
        if not clean:
            continue
        if clean.endswith("?"):
            questions.append(clean)
            continue
        if concern_kw.search(clean):
            concerns.append(clean)
            memories.append({"content": clean, "category": "concern", "confidence": "confirmed"})
        if timeline_kw.search(clean):
            timelines.append(clean)
            memories.append({"content": clean, "category": "requirement", "confidence": "confirmed"})
        if decision_kw.search(clean):
            decisions.append(clean)
            memories.append({"content": clean, "category": "decision", "confidence": "confirmed"})
        if action_kw.search(clean):
            action_items.append(
                {
                    "title": clean[:180],
                    "owner": participant_names[0] if participant_names and "client" in clean.lower() else "",
                    "priority": "high" if concern_kw.search(clean) or timeline_kw.search(clean) else "medium",
                    "due_date": None,
                }
            )
            memories.append({"content": clean, "category": "commitment", "confidence": "confirmed"})

    # Deduplicate memory texts preserving order
    seen = set()
    unique_memories = []
    for m in memories:
        key = m["content"].lower()
        if key not in seen:
            seen.add(key)
            unique_memories.append(m)

    if not unique_memories and sentences:
        for s in sentences[:4]:
            unique_memories.append({"content": s.lstrip("-•* ").strip(), "category": "context", "confidence": "confirmed"})

    key_points = [s.lstrip("-•* ").strip() for s in sentences[:6]]
    summary = " ".join(key_points[:3]) if key_points else "No meeting notes provided yet."

    follow_ups = []
    if action_items:
        follow_ups.append(f"Follow up on {len(action_items)} pending commitment(s) identified in this session.")
    if concerns:
        follow_ups.append("Address the raised concern(s) with concrete evidence or documentation before the next meeting.")
    if timelines:
        follow_ups.append("Confirm milestones against the discussed timeline.")

    return {
        "summary": summary,
        "key_points": key_points,
        "decisions": decisions,
        "concerns": concerns,
        "timelines": timelines,
        "action_items": action_items,
        "questions": questions or (["What open risks or dependencies could affect the agreed next steps?"] if sentences else []),
        "follow_up_suggestions": follow_ups,
        "memories": unique_memories[:12],
        "provider": "deterministic_fallback",
        "used_llm": False,
        "note": "Extracted using rule-based fallback because GROQ_API_KEY is not configured.",
    }


class LLMService:
    """Groq + LangChain AI service with transparent unconfigured/fallback handling."""

    def __init__(self) -> None:
        self._client = None

    def status(self) -> Dict[str, Any]:
        return {
            "provider": "groq" if settings.groq_configured else "unconfigured",
            "configured": settings.groq_configured,
            "model": settings.groq_model if settings.groq_configured else None,
            "whisper_model": settings.groq_whisper_model if settings.groq_configured else None,
            "label": (
                f"Groq ({settings.groq_model})"
                if settings.groq_configured
                else "Groq not configured (set GROQ_API_KEY)"
            ),
        }

    def _get_chat_model(self, temperature: float = 0.3, streaming: bool = False):
        if not settings.groq_configured:
            return None
        from langchain_groq import ChatGroq

        return ChatGroq(
            api_key=settings.groq_api_key,
            model=settings.groq_model,
            temperature=temperature,
            streaming=streaming,
        )

    def _invoke_text(self, system_prompt: str, user_prompt: str, temperature: float = 0.3) -> Optional[str]:
        llm = self._get_chat_model(temperature=temperature, streaming=False)
        if llm is None:
            return None
        from langchain_core.messages import HumanMessage, SystemMessage

        resp = llm.invoke([SystemMessage(content=system_prompt), HumanMessage(content=user_prompt)])
        return str(resp.content)

    def build_chat_system_prompt(
        self,
        user_name: str,
        memories: List[Dict[str, Any]],
        meetings: List[Dict[str, Any]],
        tasks: List[Dict[str, Any]],
    ) -> str:
        return (
            f"You are MeetMind AI, an intelligent meeting assistant with persistent long-term memory assisting {user_name}. "
            "Ground your answers strictly in the retrieved historical memories, meetings, and pending commitments below. "
            "Distinguish clearly between confirmed facts and AI inferences. Never invent past meetings, dates, or commitments "
            "that are not in the provided context.\n\n"
            f"### Retrieved Long-Term Memories\n{_format_memories_block(memories)}\n\n"
            f"### Relevant Meetings\n{_format_meetings_block(meetings)}\n\n"
            f"### Pending Tasks & Commitments\n{_format_tasks_block(tasks)}\n"
        )

    def chat(
        self,
        user_name: str,
        history: List[Dict[str, Any]],
        user_message: str,
        memories: List[Dict[str, Any]],
        meetings: List[Dict[str, Any]],
        tasks: List[Dict[str, Any]],
    ) -> Dict[str, Any]:
        if not settings.groq_configured:
            mem_note = ""
            if memories:
                lines = "\n".join(
                    f"- [{m.get('category', 'fact')}] {m.get('content', '')} *(source: {m.get('source_label', 'saved memory')})*"
                    for m in memories[:5]
                )
                mem_note = f"\n\nI did retrieve these relevant stored memories for your query:\n{lines}"
            return {
                "content": (
                    "**Groq LLM is not configured in this environment yet.** Add `GROQ_API_KEY` to `backend/.env` "
                    "to enable live AI responses and streaming."
                    f"{mem_note}\n\n"
                    "Your message has been saved persistently to your conversation history."
                ),
                "provider": "unconfigured",
                "used_llm": False,
            }

        try:
            from langchain_core.messages import AIMessage, HumanMessage, SystemMessage

            llm = self._get_chat_model(temperature=0.35, streaming=False)
            messages: List[Any] = [
                SystemMessage(content=self.build_chat_system_prompt(user_name, memories, meetings, tasks))
            ]
            for msg in history[-14:]:
                if msg.get("role") == "user":
                    messages.append(HumanMessage(content=msg.get("content", "")))
                elif msg.get("role") == "assistant":
                    messages.append(AIMessage(content=msg.get("content", "")))
            messages.append(HumanMessage(content=user_message))
            resp = llm.invoke(messages)
            return {
                "content": str(resp.content),
                "provider": "groq",
                "used_llm": True,
                "model": settings.groq_model,
            }
        except Exception as exc:
            logger.error("Groq chat failed: %s", exc)
            return {
                "content": f"I could not reach Groq right now ({exc}). Your message has been saved safely.",
                "provider": "groq_error",
                "used_llm": False,
                "error": str(exc),
            }

    async def stream_chat(
        self,
        user_name: str,
        history: List[Dict[str, Any]],
        user_message: str,
        memories: List[Dict[str, Any]],
        meetings: List[Dict[str, Any]],
        tasks: List[Dict[str, Any]],
    ) -> AsyncIterator[Dict[str, Any]]:
        if not settings.groq_configured:
            result = self.chat(user_name, history, user_message, memories, meetings, tasks)
            yield {"event": "delta", "text": result["content"]}
            yield {"event": "meta", "provider": result["provider"], "used_llm": False}
            return

        try:
            from langchain_core.messages import AIMessage, HumanMessage, SystemMessage

            llm = self._get_chat_model(temperature=0.35, streaming=True)
            messages: List[Any] = [
                SystemMessage(content=self.build_chat_system_prompt(user_name, memories, meetings, tasks))
            ]
            for msg in history[-14:]:
                if msg.get("role") == "user":
                    messages.append(HumanMessage(content=msg.get("content", "")))
                elif msg.get("role") == "assistant":
                    messages.append(AIMessage(content=msg.get("content", "")))
            messages.append(HumanMessage(content=user_message))
            async for chunk in llm.astream(messages):
                text = str(chunk.content or "")
                if text:
                    yield {"event": "delta", "text": text}
            yield {"event": "meta", "provider": "groq", "used_llm": True, "model": settings.groq_model}
        except Exception as exc:
            logger.error("Groq streaming failed: %s", exc)
            yield {"event": "delta", "text": f"\n\n[Groq streaming error: {exc}]"}
            yield {"event": "meta", "provider": "groq_error", "used_llm": False, "error": str(exc)}

    def analyze_meeting(
        self,
        title: str,
        notes: str,
        participant_names: List[str],
        existing_memories: List[Dict[str, Any]],
    ) -> Dict[str, Any]:
        if not (notes or "").strip():
            return {
                "summary": "No meeting notes provided yet.",
                "key_points": [],
                "decisions": [],
                "concerns": [],
                "timelines": [],
                "action_items": [],
                "questions": [],
                "follow_up_suggestions": [],
                "memories": [],
                "provider": "none",
                "used_llm": False,
            }

        if not settings.groq_configured:
            return _deterministic_extract_meeting(notes, participant_names)

        sys_prompt = (
            "You are a precise meeting intelligence analyst. Extract structured data strictly from the meeting notes. "
            "Respond with ONLY valid JSON matching this schema:\n"
            "{\n"
            '  "summary": "concise 2-4 sentence summary",\n'
            '  "key_points": ["string"],\n'
            '  "decisions": ["string"],\n'
            '  "concerns": ["string"],\n'
            '  "timelines": ["string"],\n'
            '  "action_items": [{"title": "string", "owner": "string", "priority": "high|medium|low", "due_date": "YYYY-MM-DD or null"}],\n'
            '  "questions": ["string"],\n'
            '  "follow_up_suggestions": ["string"],\n'
            '  "memories": [{"content": "standalone factual memory sentence", "category": "fact|decision|commitment|concern|requirement|preference|participant|unresolved|topic|context", "confidence": "confirmed|inferred"}]\n'
            "}\n"
            "Mark explicitly stated items as 'confirmed' and interpretations as 'inferred'."
        )
        usr_prompt = (
            f"Meeting Title: {title}\n"
            f"Participants: {', '.join(participant_names) or 'Unspecified'}\n"
            f"Prior Context:\n{_format_memories_block(existing_memories[:8])}\n\n"
            f"Meeting Notes / Transcript:\n{notes}"
        )
        groq_error: Optional[str] = None
        if settings.groq_configured:
            try:
                raw = self._invoke_text(sys_prompt, usr_prompt, temperature=0.15)
                parsed = _extract_json_block(raw or "")
                if parsed:
                    parsed["provider"] = "groq"
                    parsed["used_llm"] = True
                    parsed["model"] = settings.groq_model
                    return parsed
                groq_error = "Groq returned a non-JSON response."
            except Exception as exc:
                groq_error = str(exc)
                logger.error("Groq analyze_meeting failed: %s", exc)

        fallback = _deterministic_extract_meeting(notes, participant_names)
        if groq_error:
            fallback["note"] = f"Groq LLM failed ({groq_error}); extracted using rule-based fallback."
            fallback["error"] = groq_error
        return fallback

    def extract_memories_from_message(self, text: str, participant_names: List[str]) -> List[Dict[str, Any]]:
        if not settings.groq_configured:
            extracted = _deterministic_extract_meeting(text, participant_names)
            return extracted.get("memories", [])[:6]
        sys_prompt = (
            "Extract only durable, meaningful long-term memories (concerns, timelines, requirements, decisions, commitments, "
            "participant preferences, unresolved issues) worth recalling before future meetings. "
            'Return ONLY JSON: {"memories": [{"content": "standalone sentence", "category": "fact|decision|commitment|concern|requirement|preference|participant|unresolved|topic|context", "confidence": "confirmed|inferred"}]}. '
            "Return an empty list if nothing durable is present."
        )
        try:
            raw = self._invoke_text(sys_prompt, f"Participants: {', '.join(participant_names)}\n\nMessage:\n{text}", temperature=0.1)
            parsed = _extract_json_block(raw or "")
            if parsed and isinstance(parsed.get("memories"), list):
                return [m for m in parsed["memories"] if isinstance(m, dict) and m.get("content")]
        except Exception as exc:
            logger.warning("Groq extract_memories_from_message failed: %s", exc)
        return _deterministic_extract_meeting(text, participant_names).get("memories", [])[:5]

    def generate_meeting_brief(
        self,
        *,
        title: str,
        objective: str,
        duration_minutes: int,
        participant_profiles: List[Dict[str, Any]],
        memories: List[Dict[str, Any]],
        previous_meetings: List[Dict[str, Any]],
        pending_tasks: List[Dict[str, Any]],
        context_notes: str = "",
    ) -> Dict[str, Any]:
        groq_error: Optional[str] = None
        if settings.groq_configured:
            sys_prompt = (
                "You are MeetMind AI's Personalized Meeting Preparation Engine. "
                "Using the retrieved historical memories, prior meetings, participant profiles, and pending commitments, "
                "generate a rich, specific, memory-grounded pre-meeting brief. "
                "Return ONLY valid JSON matching:\n"
                "{\n"
                '  "executive_brief": "string",\n'
                '  "previous_recap": "string",\n'
                '  "participant_context": [{"name": "string", "role": "string", "context": "string", "key_concerns": ["string"]}],\n'
                '  "pending_commitments": ["string"],\n'
                '  "important_concerns": ["string"],\n'
                '  "meeting_objectives": ["string"],\n'
                '  "suggested_questions": ["string"],\n'
                '  "talking_points": ["string"],\n'
                '  "preparation_recommendations": ["string"],\n'
                '  "objections": [{"objection": "string", "why_raised": "string", "suggested_response": "string", "historical_context": "string"}],\n'
                '  "agenda": [{"topic": "string", "duration_minutes": 5, "talking_points": ["string"]}]\n'
                "}\n"
                f"Ensure the sum of agenda duration_minutes is <= {duration_minutes}. "
                "Never invent historical facts not present in the context."
            )
            profiles_text = "\n".join(
                f"- {p.get('name')} ({p.get('role') or 'Role unspecified'} @ {p.get('organization') or 'Org unspecified'}): "
                f"concerns={p.get('concerns', [])}, preferences={p.get('preferences', [])}, notes={p.get('notes', '')}"
                for p in participant_profiles
            ) or "No participant profiles saved yet."
            user_prompt = (
                f"Upcoming Meeting: {title}\n"
                f"Duration: {duration_minutes} minutes\n"
                f"Objective: {objective or 'Prepare effectively using historical context'}\n"
                f"Additional Notes: {context_notes}\n\n"
                f"### Participant Profiles\n{profiles_text}\n\n"
                f"### Retrieved Long-Term Memories\n{_format_memories_block(memories)}\n\n"
                f"### Previous Meetings\n{_format_meetings_block(previous_meetings)}\n\n"
                f"### Pending Commitments & Tasks\n{_format_tasks_block(pending_tasks)}"
            )
            try:
                raw = self._invoke_text(sys_prompt, user_prompt, temperature=0.25)
                parsed = _extract_json_block(raw or "")
                if parsed:
                    parsed["agenda"] = self._clamp_agenda(parsed.get("agenda", []), duration_minutes)
                    parsed["provider"] = "groq"
                    parsed["used_llm"] = True
                    parsed["model"] = settings.groq_model
                    return parsed
                groq_error = f"Groq model '{settings.groq_model}' returned a non-JSON response."
                logger.warning("Groq generate_meeting_brief returned non-JSON: %s", (raw or "")[:200])
            except Exception as exc:
                groq_error = str(exc)
                logger.error("Groq generate_meeting_brief failed: %s", exc)

        # Transparent structured fallback built strictly from real stored context
        concerns = [m["content"] for m in memories if m.get("category") in ("concern", "unresolved", "requirement")]
        decisions = [m["content"] for m in memories if m.get("category") == "decision"]
        commitments = [t["title"] for t in pending_tasks] + [
            m["content"] for m in memories if m.get("category") == "commitment"
        ]
        # Deduplicate commitments
        dedup_commitments = list(dict.fromkeys(commitments))

        participant_ctx = [
            {
                "name": p.get("name", "Participant"),
                "role": p.get("role") or "Role unspecified",
                "context": p.get("notes") or (f"Organization: {p.get('organization')}" if p.get("organization") else "Saved participant profile."),
                "key_concerns": p.get("concerns") or concerns[:3],
            }
            for p in participant_profiles
        ]

        recap_parts = []
        if previous_meetings:
            latest = previous_meetings[0]
            recap_parts.append(
                f"Most recent meeting: {latest.get('title')} ({(latest.get('scheduled_at') or '')[:10]}). "
                f"{latest.get('summary_text') or latest.get('notes', '')[:220]}"
            )
        if decisions:
            recap_parts.append("Prior decisions: " + "; ".join(decisions[:3]))
        if not recap_parts:
            recap_parts.append("No previous meeting summary was found for these participants yet.")

        talking_points = []
        for c in concerns[:3]:
            talking_points.append(f"Address remembered priority/concern: {c}")
        for cm in dedup_commitments[:3]:
            talking_points.append(f"Review status of commitment: {cm}")
        if objective:
            talking_points.append(f"Align on objective: {objective}")
        if not talking_points:
            talking_points = [
                "Confirm meeting goals and desired outcomes",
                "Review open items and ownership",
                "Agree on next steps and timeline",
            ]

        questions = [
            f"Have any requirements changed regarding: {c[:110]}?" for c in concerns[:3]
        ]
        if dedup_commitments:
            questions.append(f"Does the current status on '{dedup_commitments[0][:90]}' meet your expectations?")
        if not questions:
            questions = [
                "What is the highest-priority outcome for this meeting?",
                "Are there any blockers or dependencies we should resolve today?",
            ]

        objections = [
            {
                "objection": f"Unresolved concern: {c[:140]}",
                "why_raised": "This topic appeared in prior saved context or meetings.",
                "suggested_response": "Share concrete status updates, documentation, or owners to close the gap.",
                "historical_context": c,
            }
            for c in concerns[:3]
        ]

        agenda = self.build_agenda_fallback(title, duration_minutes, talking_points)
        exec_summary_parts = [f"Prepared for '{title}' ({duration_minutes} min) using {len(memories)} retrieved memory item(s), {len(previous_meetings)} prior meeting(s), and {len(pending_tasks)} pending commitment(s)."]
        if concerns:
            exec_summary_parts.append(f"Key remembered focus: {concerns[0]}")
        if dedup_commitments:
            exec_summary_parts.append(f"Top open commitment: {dedup_commitments[0]}")

        return {
            "executive_brief": " ".join(exec_summary_parts),
            "previous_recap": " ".join(recap_parts),
            "participant_context": participant_ctx,
            "pending_commitments": dedup_commitments[:8],
            "important_concerns": concerns[:8],
            "meeting_objectives": [objective] if objective else [
                "Resolve pending commitments from prior conversations",
                "Address stakeholder concerns directly",
                "Confirm next milestones and owners",
            ],
            "suggested_questions": questions[:6],
            "talking_points": talking_points[:8],
            "preparation_recommendations": [
                "Review all pending commitments before joining." if dedup_commitments else "Confirm current priorities with attendees.",
                "Prepare clear answers for each flagged historical concern." if concerns else "Capture decisions and deadlines during the meeting.",
                "Configure GROQ_API_KEY for richer LLM-synthesized narrative briefs." if not settings.groq_configured else "",
            ],
            "objections": objections,
            "agenda": agenda,
            "provider": "groq_error_fallback" if groq_error else "context_fallback",
            "used_llm": False,
            "error": groq_error,
            "note": (
                f"Groq LLM call failed ({groq_error}); assembled from stored context instead."
                if groq_error
                else "Assembled directly from stored memories, meetings, and tasks because GROQ_API_KEY is not configured."
            ),
        }

    def _clamp_agenda(self, items: List[Dict[str, Any]], duration_minutes: int) -> List[Dict[str, Any]]:
        if not items:
            return self.build_agenda_fallback("Meeting", duration_minutes, [])
        clamped: List[Dict[str, Any]] = []
        used = 0
        for item in items:
            remaining = duration_minutes - used
            if remaining <= 0:
                break
            dur = max(1, int(item.get("duration_minutes") or 5))
            if dur > remaining:
                dur = remaining
            clamped.append(
                {
                    "topic": str(item.get("topic") or "Discussion item"),
                    "duration_minutes": dur,
                    "talking_points": [str(tp) for tp in (item.get("talking_points") or [])][:4],
                    "owner": item.get("owner"),
                }
            )
            used += dur
        return clamped

    def build_agenda_fallback(self, title: str, duration_minutes: int, objectives: List[str]) -> List[Dict[str, Any]]:
        if duration_minutes <= 15:
            splits = [
                ("Context & alignment", max(2, round(duration_minutes * 0.2))),
                ("Core priority review", max(3, round(duration_minutes * 0.53))),
                ("Decisions & next steps", 0),
            ]
        else:
            splits = [
                ("Check-in & recap of prior session", max(3, round(duration_minutes * 0.15))),
                ("Key concerns & open commitments", max(5, round(duration_minutes * 0.35))),
                ("Deep dive & proposals", max(5, round(duration_minutes * 0.3))),
                ("Action items, owners & wrap-up", 0),
            ]
        agenda: List[Dict[str, Any]] = []
        used = 0
        for idx, (topic, dur) in enumerate(splits):
            if idx == len(splits) - 1:
                actual = max(1, duration_minutes - used)
            else:
                actual = max(1, min(dur, duration_minutes - used - (len(splits) - idx - 1)))
            used += actual
            pts = objectives[idx : idx + 2] if idx < len(objectives) else []
            agenda.append({"topic": topic, "duration_minutes": actual, "talking_points": pts or [f"Cover {topic.lower()} for {title}"]})
        return agenda

    def build_agenda(
        self,
        title: str,
        duration_minutes: int,
        objectives: List[str],
        memories: List[Dict[str, Any]],
    ) -> Dict[str, Any]:
        if settings.groq_configured:
            sys_prompt = (
                f"Create a realistic time-boxed agenda totaling at most {duration_minutes} minutes. "
                'Return ONLY JSON: {"agenda": [{"topic": "string", "duration_minutes": int, "talking_points": ["string"]}]}.'
            )
            usr_prompt = (
                f"Meeting: {title}\nDuration: {duration_minutes} min\n"
                f"Objectives: {', '.join(objectives)}\n"
                f"Relevant Memories:\n{_format_memories_block(memories[:6])}"
            )
            try:
                raw = self._invoke_text(sys_prompt, usr_prompt, temperature=0.2)
                parsed = _extract_json_block(raw or "")
                if parsed and isinstance(parsed.get("agenda"), list):
                    agenda = self._clamp_agenda(parsed["agenda"], duration_minutes)
                    total = sum(a["duration_minutes"] for a in agenda)
                    return {
                        "agenda": agenda,
                        "total_minutes": total,
                        "remaining_minutes": max(0, duration_minutes - total),
                        "duration_minutes": duration_minutes,
                        "provider": "groq",
                        "used_llm": True,
                    }
            except Exception as exc:
                logger.warning("Groq build_agenda failed: %s", exc)

        agenda = self.build_agenda_fallback(title, duration_minutes, objectives)
        total = sum(a["duration_minutes"] for a in agenda)
        return {
            "agenda": agenda,
            "total_minutes": total,
            "remaining_minutes": max(0, duration_minutes - total),
            "duration_minutes": duration_minutes,
            "provider": "context_fallback",
            "used_llm": False,
        }

    def roleplay_turn(
        self,
        persona: str,
        scenario: str,
        history: List[Dict[str, str]],
        user_message: str,
        memories: List[Dict[str, Any]],
        request_feedback: bool = True,
    ) -> Dict[str, Any]:
        if not settings.groq_configured:
            return {
                "reply": (
                    f"[{persona} roleplay requires GROQ_API_KEY to generate dynamic responses.] "
                    "Once configured, I will stay in character using your retrieved meeting memories and critique your answer."
                ),
                "feedback": "Set GROQ_API_KEY in backend/.env to enable live stakeholder roleplay simulation and coaching feedback.",
                "provider": "unconfigured",
                "used_llm": False,
            }
        sys_prompt = (
            f"You are roleplaying as a '{persona}' in a realistic business meeting practice session. "
            f"Scenario: {scenario or 'Follow-up meeting grounded in previous commitments and concerns.'}\n"
            f"Historical context to weave into your questions naturally:\n{_format_memories_block(memories[:8])}\n\n"
            "Stay realistic, concise, and challenging. Return ONLY JSON:\n"
            '{"reply": "in-character response and follow-up question", "feedback": "1-2 constructive coaching points on the user\'s message"}'
            if request_feedback
            else 'Return ONLY JSON: {"reply": "in-character response", "feedback": ""}'
        )
        convo = "\n".join(f"{m['role'].upper()}: {m['content']}" for m in history[-8:])
        usr_prompt = f"{convo}\nUSER: {user_message}" if convo else f"USER: {user_message}"
        try:
            raw = self._invoke_text(sys_prompt, usr_prompt, temperature=0.55)
            parsed = _extract_json_block(raw or "")
            if parsed and parsed.get("reply"):
                return {
                    "reply": str(parsed["reply"]),
                    "feedback": str(parsed.get("feedback", "")),
                    "provider": "groq",
                    "used_llm": True,
                }
            return {"reply": raw or "No response returned.", "feedback": "", "provider": "groq", "used_llm": True}
        except Exception as exc:
            logger.error("Groq roleplay failed: %s", exc)
            return {"reply": f"Roleplay error: {exc}", "feedback": "", "provider": "groq_error", "used_llm": False}

    def generate_followup(
        self,
        *,
        fmt: str,
        meeting: Optional[Dict[str, Any]],
        recipient_name: str,
        tone: str,
        custom_notes: str,
        memories: List[Dict[str, Any]],
        tasks: List[Dict[str, Any]],
    ) -> Dict[str, Any]:
        meeting_title = meeting.get("title", "Our recent meeting") if meeting else "Our meeting"
        summary = (meeting or {}).get("summary_text") or (meeting or {}).get("notes", "")[:600]
        task_lines = _format_tasks_block(tasks)

        if settings.groq_configured:
            format_instructions = {
                "follow_up_email": "Write a ready-to-send follow-up email including a clear Subject line, recap, commitments, and next step.",
                "recap_message": "Write a concise meeting recap message suitable for Slack or chat.",
                "next_steps": "Write a structured next-steps checklist with owners and timing.",
                "participant_message": f"Write a personalized check-in message for {recipient_name or 'the participant'} referencing prior context.",
                "future_agenda": "Write a concise agenda for the next follow-up meeting addressing open items.",
            }
            sys_prompt = (
                f"You are MeetMind AI's Follow-up Assistant. Tone: {tone}. "
                f"{format_instructions.get(fmt, 'Write a clear follow-up.')} "
                "Ground everything strictly in the provided meeting, task, and memory data."
            )
            usr_prompt = (
                f"Meeting: {meeting_title}\nRecipient: {recipient_name or 'Participant'}\n"
                f"Summary / Notes: {summary}\n"
                f"Additional Notes: {custom_notes}\n\n"
                f"Tasks & Commitments:\n{task_lines}\n\n"
                f"Relevant Memories:\n{_format_memories_block(memories[:6])}"
            )
            try:
                text = self._invoke_text(sys_prompt, usr_prompt, temperature=0.3)
                if text:
                    return {"content": text, "provider": "groq", "used_llm": True}
            except Exception as exc:
                logger.error("Groq generate_followup failed: %s", exc)

        greeting = f"Hi {recipient_name}," if recipient_name else "Hi,"
        body = (
            f"Subject: Follow-up — {meeting_title}\n\n"
            f"{greeting}\n\n"
            f"Thank you for taking the time to connect on {meeting_title}.\n\n"
            f"Recap:\n{summary or 'No meeting summary recorded yet.'}\n\n"
            f"Next steps & open commitments:\n{task_lines}\n"
            + (f"\nAdditional notes:\n{custom_notes}\n" if custom_notes else "")
            + "\nBest regards,"
        )
        return {
            "content": body,
            "provider": "template_fallback",
            "used_llm": False,
            "note": "Generated using structured template from stored data because GROQ_API_KEY is not configured.",
        }

    def adjust_tone(self, content: str, tone: str) -> Dict[str, Any]:
        labels = {
            "executive": "executive, strategic, and decision-oriented",
            "concise": "sharp, concise, and scannable",
            "persuasive": "persuasive and outcome-focused",
            "technical": "precise and technically detailed",
            "five_minute_sync": "ultra-brief, structured specifically for a 5-minute sync",
            "warm": "warm, collaborative, and human",
        }
        if settings.groq_configured:
            sys_prompt = (
                f"Rewrite the user's text to be {labels.get(tone, tone)}. "
                "Preserve all factual details, dates, numbers, and commitments. Do not add unsupported claims."
            )
            try:
                text = self._invoke_text(sys_prompt, content, temperature=0.25)
                if text:
                    return {"content": text, "tone": tone, "provider": "groq", "used_llm": True}
            except Exception as exc:
                logger.error("Groq adjust_tone failed: %s", exc)

        # Honest deterministic shortening/structuring fallback when Groq isn't configured
        lines = [ln.strip() for ln in content.splitlines() if ln.strip()]
        if tone in ("concise", "five_minute_sync"):
            limit = 4 if tone == "five_minute_sync" else 7
            shortened = "\n".join(f"- {ln.lstrip('-•* ')}" for ln in lines[:limit])
            return {
                "content": f"[Condensed locally — configure GROQ_API_KEY for full tone rewriting]\n{shortened}",
                "tone": tone,
                "provider": "local_fallback",
                "used_llm": False,
            }
        return {
            "content": f"[Tone rewrite to '{tone}' requires GROQ_API_KEY]\n\n{content}",
            "tone": tone,
            "provider": "unconfigured",
            "used_llm": False,
        }

    def generate_insights(
        self,
        meetings: List[Dict[str, Any]],
        memories: List[Dict[str, Any]],
        tasks: List[Dict[str, Any]],
    ) -> Dict[str, Any]:
        """Identify repeated topics, unresolved issues, missed follow-ups, and recurring commitments from real records."""
        insights: List[Dict[str, Any]] = []
        now_iso = utc_now_iso()

        # 1. Repeated topics / keywords across multiple meetings or memories
        topic_sources: Dict[str, List[Dict[str, str]]] = {}
        tracked_terms = [
            "security", "compliance", "timeline", "budget", "cost", "pricing",
            "integration", "deployment", "privacy", "audit", "performance",
            "onboarding", "deadline", "contract", "api", "migration",
        ]
        for mem in memories:
            text_low = (mem.get("content") or "").lower()
            for term in tracked_terms:
                if term in text_low:
                    topic_sources.setdefault(term, []).append(
                        {
                            "label": mem.get("source_label") or "Saved memory",
                            "date": (mem.get("created_at") or "")[:10],
                            "source_type": mem.get("source_type") or "memory",
                            "source_id": mem.get("source_id") or "",
                        }
                    )
        for term, refs in topic_sources.items():
            unique_refs = {f"{r['label']}|{r['date']}": r for r in refs}
            if len(unique_refs) >= 2:
                insights.append(
                    {
                        "id": f"ins_topic_{term}",
                        "type": "repeated_topic",
                        "title": f"Recurring focus: {term.capitalize()}",
                        "description": f"'{term.capitalize()}' appeared across {len(unique_refs)} separate memory records or meetings.",
                        "severity": "info",
                        "evidence": list(unique_refs.values())[:5],
                    }
                )

        # 2. Unresolved concerns / issues
        unresolved = [m for m in memories if m.get("category") in ("unresolved", "concern")]
        if unresolved:
            insights.append(
                {
                    "id": "ins_unresolved",
                    "type": "unresolved_issues",
                    "title": f"{len(unresolved)} active concern(s) or unresolved issue(s)",
                    "description": unresolved[0].get("content", "")[:200],
                    "severity": "warning",
                    "evidence": [
                        {
                            "label": m.get("source_label") or "Saved memory",
                            "date": (m.get("created_at") or "")[:10],
                            "source_type": m.get("source_type") or "memory",
                            "source_id": m.get("source_id") or "",
                        }
                        for m in unresolved[:5]
                    ],
                }
            )

        # 3. Overdue / missed follow-ups
        overdue_tasks = [
            t for t in tasks
            if t.get("status") == "missed"
            or (t.get("status") == "pending" and t.get("due_date") and str(t["due_date"]) < now_iso[:10])
        ]
        if overdue_tasks:
            insights.append(
                {
                    "id": "ins_overdue",
                    "type": "missed_followups",
                    "title": f"{len(overdue_tasks)} overdue or missed commitment(s)",
                    "description": f"Most urgent: {overdue_tasks[0].get('title', '')}",
                    "severity": "alert",
                    "evidence": [
                        {
                            "label": t.get("title", "Task"),
                            "date": (t.get("due_date") or t.get("created_at") or "")[:10],
                            "source_type": "task",
                            "source_id": t.get("id") or "",
                        }
                        for t in overdue_tasks[:5]
                    ],
                }
            )

        # 4. Pending commitments count
        pending = [t for t in tasks if t.get("status") == "pending"]
        if len(pending) >= 2:
            insights.append(
                {
                    "id": "ins_commitments",
                    "type": "recurring_commitments",
                    "title": f"{len(pending)} open commitments awaiting completion",
                    "description": "Review open commitments before your next stakeholder meeting to maintain trust.",
                    "severity": "info",
                    "evidence": [
                        {
                            "label": t.get("title", "Commitment"),
                            "date": (t.get("created_at") or "")[:10],
                            "source_type": "task",
                            "source_id": t.get("id") or "",
                        }
                        for t in pending[:5]
                    ],
                }
            )

        # Optional Groq cross-meeting conflict/priority synthesis
        llm_synthesis = None
        if settings.groq_configured and (meetings or memories):
            sys_prompt = (
                "Analyze these actual meeting memories and commitments to spot changing priorities or potential conflicts. "
                "Be concise (max 3 bullet points). Only cite facts actually present."
            )
            usr_prompt = (
                f"Meetings:\n{_format_meetings_block(meetings[:8])}\n\n"
                f"Memories:\n{_format_memories_block(memories[:15])}\n\n"
                f"Tasks:\n{_format_tasks_block(tasks[:10])}"
            )
            try:
                llm_synthesis = self._invoke_text(sys_prompt, usr_prompt, temperature=0.2)
            except Exception as exc:
                logger.warning("Groq insights synthesis failed: %s", exc)

        return {
            "insights": insights,
            "llm_synthesis": llm_synthesis,
            "provider": "groq" if llm_synthesis else "deterministic_analysis",
            "used_llm": bool(llm_synthesis),
            "generated_at": now_iso,
        }


_llm_service: LLMService | None = None


def get_llm_service() -> LLMService:
    global _llm_service
    if _llm_service is None:
        _llm_service = LLMService()
    return _llm_service
