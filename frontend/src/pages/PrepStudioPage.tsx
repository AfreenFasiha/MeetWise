import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Wand2,
  BrainCircuit,
  Clock,
  CheckSquare,
  Plus,
  Trash2,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  Mail,
  Theater,
  ArrowUp,
  ArrowDown,
  Loader2,
  Send,
  Save,
  RotateCcw,
} from 'lucide-react';
import { api } from '../lib/api';
import { useToast } from '../components/ui/Toast';
import { Button } from '../components/ui/Button';
import { Badge, Card, Input, Select, Textarea } from '../components/ui/Card';
import { ToneAdjuster } from '../components/shared/ToneAdjuster';
import { LastSessionRecap } from '../components/chat/LastSessionRecap';
import type {
  AgendaItem,
  Meeting,
  MeetingBrief,
  MemoryRecord,
  MemoryStatus,
  Participant,
  TalkingPointItem,
  TaskItem,
} from '../types';

type Tab = 'brief' | 'agenda' | 'roleplay' | 'followup';

export function PrepStudioPage() {
  const [params] = useSearchParams();
  const { toast } = useToast();

  const [tab, setTab] = useState<Tab>('brief');
  const [meetings, setMeetings] = useState<Meeting[]>([]);
  const [participants, setParticipants] = useState<Participant[]>([]);
  const [selectedMeetingId, setSelectedMeetingId] = useState(params.get('meeting') || '');
  const [selectedParticipantId, setSelectedParticipantId] = useState(params.get('participant') || '');
  const [title, setTitle] = useState(params.get('title') || '');
  const [objective, setObjective] = useState('');
  const [duration, setDuration] = useState(30);
  const [contextNotes, setContextNotes] = useState('');

  const [generating, setGenerating] = useState(false);
  const [savingToMeeting, setSavingToMeeting] = useState(false);
  const [brief, setBrief] = useState<MeetingBrief | null>(null);
  const [retrievedMemories, setRetrievedMemories] = useState<MemoryRecord[]>([]);
  const [previousMeetings, setPreviousMeetings] = useState<Meeting[]>([]);
  const [pendingTasks, setPendingTasks] = useState<TaskItem[]>([]);
  const [memoryStatus, setMemoryStatus] = useState<MemoryStatus | null>(null);

  // Interactive Talking Points Checklist
  const [talkingPoints, setTalkingPoints] = useState<TalkingPointItem[]>([]);
  const [newPointText, setNewPointText] = useState('');
  const [openObjectionIdx, setOpenObjectionIdx] = useState<number | null>(0);

  // Time-Boxed Agenda Builder
  const [agenda, setAgenda] = useState<AgendaItem[]>([]);
  const [buildingAgenda, setBuildingAgenda] = useState(false);
  const [newAgendaTopic, setNewAgendaTopic] = useState('');
  const [newAgendaMins, setNewAgendaMins] = useState(5);

  // Stakeholder Roleplay
  const [persona, setPersona] = useState('Skeptical CFO');
  const [scenario, setScenario] = useState('');
  const [rpHistory, setRpHistory] = useState<
    { role: 'user' | 'assistant'; content: string; feedback?: string; memoriesUsed?: number }[]
  >([]);
  const [rpInput, setRpInput] = useState('');
  const [rpLoading, setRpLoading] = useState(false);

  // Follow-up Assistant
  const [followupFormat, setFollowupFormat] = useState('follow_up_email');
  const [recipientName, setRecipientName] = useState('');
  const [followupNotes, setFollowupNotes] = useState('');
  const [followupDraft, setFollowupDraft] = useState('');
  const [generatingFollowup, setGeneratingFollowup] = useState(false);

  useEffect(() => {
    Promise.all([
      api.get<{ meetings: Meeting[] }>('/api/meetings'),
      api.get<{ participants: Participant[] }>('/api/participants'),
    ])
      .then(([mRes, pRes]) => {
        setMeetings(mRes.meetings);
        setParticipants(pRes.participants);
        const preMeeting = params.get('meeting');
        const preParticipant = params.get('participant');
        if (preMeeting) {
          const found = mRes.meetings.find((m) => m.id === preMeeting);
          if (found) {
            setTitle(found.title);
            setDuration(found.duration_minutes || 30);
            setObjective(found.description || '');
            if (found.participant_ids?.length) setSelectedParticipantId(found.participant_ids[0]);
            if (found.participant_names?.length) setRecipientName(found.participant_names[0]);
            if (found.talking_points?.length) setTalkingPoints(found.talking_points);
            if (found.agenda?.length) setAgenda(found.agenda);
          }
        } else if (preParticipant) {
          const p = pRes.participants.find((x) => x.id === preParticipant);
          if (p) {
            setRecipientName(p.name);
            setTitle(`Follow-up with ${p.name}`);
          }
        }
      })
      .catch((err) => {
        toast(err instanceof Error ? err.message : 'Failed to load workspace data', 'error');
      });
  }, [params, toast]);

  const onSelectMeeting = (id: string) => {
    setSelectedMeetingId(id);
    const found = meetings.find((m) => m.id === id);
    if (found) {
      setTitle(found.title);
      setDuration(found.duration_minutes || 30);
      setObjective(found.description || '');
      setSelectedParticipantId(found.participant_ids?.[0] || '');
      setRecipientName(found.participant_names?.[0] || '');
      setTalkingPoints(found.talking_points || []);
      setAgenda(found.agenda || []);
    }
  };

  const persistPrepToMeeting = async (
    nextTalkingPoints: TalkingPointItem[] = talkingPoints,
    nextAgenda: AgendaItem[] = agenda
  ) => {
    if (!selectedMeetingId) {
      toast('Select a saved meeting above to persist your agenda and talking points.', 'info');
      return;
    }
    setSavingToMeeting(true);
    try {
      await api.patch(`/api/meetings/${selectedMeetingId}`, {
        talking_points: nextTalkingPoints,
        agenda: nextAgenda,
        duration_minutes: duration,
      });
      toast('Saved talking points and agenda to meeting.', 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not save to meeting', 'error');
    } finally {
      setSavingToMeeting(false);
    }
  };

  const handleGenerateBrief = async () => {
    setGenerating(true);
    try {
      const res = await api.post<{
        brief: MeetingBrief;
        retrieved_memories: MemoryRecord[];
        previous_meetings: Meeting[];
        pending_tasks: TaskItem[];
        memory_status: MemoryStatus;
      }>('/api/ai/prep', {
        meeting_id: selectedMeetingId || null,
        title: title.trim() || undefined,
        objective: objective.trim() || undefined,
        participant_ids: selectedParticipantId ? [selectedParticipantId] : [],
        duration_minutes: duration,
        context_notes: contextNotes.trim(),
      });
      setBrief(res.brief);
      setRetrievedMemories(res.retrieved_memories);
      setPreviousMeetings(res.previous_meetings);
      setPendingTasks(res.pending_tasks);
      setMemoryStatus(res.memory_status);
      const nextPoints = (res.brief.talking_points || []).map((text, idx) => ({
        id: `tp_${idx}_${Date.now()}`,
        text,
        completed: false,
        priority: idx + 1,
      }));
      const nextAgenda = res.brief.agenda || [];
      setTalkingPoints(nextPoints);
      setAgenda(nextAgenda);

      if (selectedMeetingId) {
        api
          .patch(`/api/meetings/${selectedMeetingId}`, {
            talking_points: nextPoints,
            agenda: nextAgenda,
          })
          .catch(() => {});
      }

      toast(
        `Brief generated using ${res.retrieved_memories.length} retrieved memory item(s).`,
        'success'
      );
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to generate brief', 'error');
    } finally {
      setGenerating(false);
    }
  };

  const addTalkingPoint = () => {
    if (!newPointText.trim()) return;
    setTalkingPoints((prev) => [
      ...prev,
      { id: `tp_${Date.now()}`, text: newPointText.trim(), completed: false, priority: prev.length + 1 },
    ]);
    setNewPointText('');
  };

  const moveTalkingPoint = (idx: number, dir: -1 | 1) => {
    const next = [...talkingPoints];
    const target = idx + dir;
    if (target < 0 || target >= next.length) return;
    [next[idx], next[target]] = [next[target], next[idx]];
    setTalkingPoints(next.map((item, i) => ({ ...item, priority: i + 1 })));
  };

  const buildTimeBoxedAgenda = async (minutes: number) => {
    setDuration(minutes);
    setBuildingAgenda(true);
    try {
      const pName = participants.find((p) => p.id === selectedParticipantId)?.name;
      const res = await api.post<{ agenda: AgendaItem[] }>('/api/ai/agenda', {
        title: title || 'Meeting',
        duration_minutes: minutes,
        objectives: objective ? [objective] : talkingPoints.map((t) => t.text).slice(0, 4),
        participant_names: pName ? [pName] : [],
      });
      setAgenda(res.agenda);
      toast(`Built ${minutes}-minute time-boxed agenda.`, 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Agenda build failed', 'error');
    } finally {
      setBuildingAgenda(false);
    }
  };

  const totalAgendaMinutes = agenda.reduce((acc, item) => acc + (Number(item.duration_minutes) || 0), 0);
  const remainingMinutes = Math.max(0, duration - totalAgendaMinutes);

  const addManualAgendaItem = () => {
    if (!newAgendaTopic.trim()) return;
    const mins = Math.max(1, Number(newAgendaMins) || 5);
    if (totalAgendaMinutes + mins > duration) {
      toast(
        `Cannot exceed ${duration} minutes (${remainingMinutes} min remaining).`,
        'error'
      );
      return;
    }
    setAgenda((prev) => [
      ...prev,
      { topic: newAgendaTopic.trim(), duration_minutes: mins, talking_points: [] },
    ]);
    setNewAgendaTopic('');
  };

  const buildBriefMarkdown = () => {
    const pName = participants.find((p) => p.id === selectedParticipantId)?.name || 'Participant';
    return [
      `# Pre-Meeting Brief: ${title || 'Upcoming Meeting'}`,
      `**Duration:** ${duration} minutes  `,
      `**Participant Focus:** ${pName}`,
      '',
      brief?.executive_brief ? `## Executive Brief\n${brief.executive_brief}\n` : '',
      brief?.previous_recap ? `## Previous Meeting Recap\n${brief.previous_recap}\n` : '',
      brief?.participant_context?.length
        ? `## Participant Context\n${brief.participant_context
            .map((pc) => `- **${pc.name}** (${pc.role}): ${pc.context}`)
            .join('\n')}\n`
        : '',
      brief?.important_concerns?.length
        ? `## Important Concerns\n${brief.important_concerns.map((c) => `- ${c}`).join('\n')}\n`
        : '',
      brief?.pending_commitments?.length
        ? `## Pending Commitments\n${brief.pending_commitments.map((c) => `- [ ] ${c}`).join('\n')}\n`
        : '',
      brief?.suggested_questions?.length
        ? `## Suggested Questions\n${brief.suggested_questions.map((q) => `- ${q}`).join('\n')}\n`
        : '',
      talkingPoints.length
        ? `## Talking Points\n${talkingPoints.map((t) => `- [${t.completed ? 'x' : ' '}] ${t.text}`).join('\n')}\n`
        : '',
      agenda.length
        ? `## Time-Boxed Agenda (${totalAgendaMinutes}/${duration} min)\n${agenda
            .map((a) => `- **${a.topic}** (${a.duration_minutes} min)`)
            .join('\n')}\n`
        : '',
      brief?.preparation_recommendations?.filter(Boolean).length
        ? `## Preparation Recommendations\n${brief.preparation_recommendations
            .filter(Boolean)
            .map((r) => `- ${r}`)
            .join('\n')}\n`
        : '',
    ]
      .filter(Boolean)
      .join('\n');
  };

  const copyBriefMarkdown = async () => {
    try {
      await navigator.clipboard.writeText(buildBriefMarkdown());
      toast('Brief copied to clipboard as Markdown.', 'success');
    } catch {
      toast('Could not access clipboard.', 'error');
    }
  };

  const downloadBriefMarkdown = () => {
    const md = buildBriefMarkdown();
    const blob = new Blob([md], { type: 'text/markdown' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(title || 'meeting').toLowerCase().replace(/\s+/g, '-')}-prep-brief.md`;
    a.click();
    URL.revokeObjectURL(url);
    toast('Markdown brief downloaded.', 'success');
  };

  const handleRoleplaySend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rpInput.trim() || rpLoading) return;
    const msg = rpInput.trim();
    setRpInput('');
    const nextHist = [...rpHistory, { role: 'user' as const, content: msg }];
    setRpHistory(nextHist);
    setRpLoading(true);
    try {
      const res = await api.post<{
        reply: string;
        feedback: string;
        used_llm: boolean;
        retrieved_memories?: MemoryRecord[];
      }>('/api/ai/roleplay', {
        persona,
        scenario: scenario || objective || `Follow-up meeting for ${title || 'client review'}`,
        participant_ids: selectedParticipantId ? [selectedParticipantId] : [],
        history: nextHist.map((h) => ({ role: h.role, content: h.content })),
        user_message: msg,
        request_feedback: true,
      });
      setRpHistory((prev) => [
        ...prev,
        {
          role: 'assistant',
          content: res.reply,
          feedback: res.feedback,
          memoriesUsed: res.retrieved_memories?.length || 0,
        },
      ]);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Roleplay error', 'error');
    } finally {
      setRpLoading(false);
    }
  };

  const handleGenerateFollowup = async () => {
    setGeneratingFollowup(true);
    try {
      const res = await api.post<{ content: string; used_llm: boolean }>('/api/ai/followup', {
        meeting_id: selectedMeetingId || null,
        format: followupFormat,
        recipient_name: recipientName.trim(),
        custom_notes: followupNotes.trim(),
      });
      setFollowupDraft(res.content);
      toast(
        res.used_llm
          ? 'Follow-up generated.'
          : 'Template follow-up generated (GROQ_API_KEY not configured).',
        res.used_llm ? 'success' : 'info'
      );
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Follow-up generation failed', 'error');
    } finally {
      setGeneratingFollowup(false);
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-6 md:p-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium uppercase tracking-wider text-sage">Memory-Grounded Preparation</p>
          <h1 className="font-editorial mt-1 text-4xl text-ink">Prep Studio</h1>
          <p className="mt-1 text-sm text-ink-muted">
            Pulls relevant memories, previous meeting recaps, and pending commitments before every brief.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {selectedMeetingId && (talkingPoints.length > 0 || agenda.length > 0) && (
            <Button variant="secondary" size="sm" onClick={() => persistPrepToMeeting()} disabled={savingToMeeting}>
              <Save className="h-3.5 w-3.5" /> {savingToMeeting ? 'Saving…' : 'Save to Meeting'}
            </Button>
          )}
          {(brief || agenda.length > 0 || talkingPoints.length > 0) && (
            <>
              <Button variant="secondary" size="sm" onClick={copyBriefMarkdown}>
                <Copy className="h-3.5 w-3.5" /> Copy
              </Button>
              <Button variant="secondary" size="sm" onClick={downloadBriefMarkdown}>
                <Download className="h-3.5 w-3.5" /> Export MD
              </Button>
            </>
          )}
        </div>
      </div>

      {/* Setup Card */}
      <Card className="space-y-4">
        <div className="grid gap-3 md:grid-cols-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-ink">Select meeting (optional)</label>
            <Select value={selectedMeetingId} onChange={(e) => onSelectMeeting(e.target.value)}>
              <option value="">Custom preparation session</option>
              {meetings.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.title}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-ink">Participant focus</label>
            <Select
              value={selectedParticipantId}
              onChange={(e) => {
                setSelectedParticipantId(e.target.value);
                const p = participants.find((x) => x.id === e.target.value);
                if (p) setRecipientName(p.name);
              }}
            >
              <option value="">All participants / general</option>
              {participants.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                  {p.organization ? ` (${p.organization})` : ''}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-ink">Duration</label>
            <Select value={duration} onChange={(e) => setDuration(Number(e.target.value))}>
              <option value={15}>15 minutes</option>
              <option value={30}>30 minutes</option>
              <option value={45}>45 minutes</option>
              <option value={60}>60 minutes</option>
            </Select>
          </div>
        </div>

        <div className="grid gap-3 md:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-medium text-ink">Session title</label>
            <Input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Second meeting — Security & Pricing Review"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-ink">Primary objective</label>
            <Input
              value={objective}
              onChange={(e) => setObjective(e.target.value)}
              placeholder="Address security concerns and confirm implementation timeline"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex-1">
            <Input
              value={contextNotes}
              onChange={(e) => setContextNotes(e.target.value)}
              placeholder="Optional extra context for this session…"
            />
          </div>
          <Button onClick={handleGenerateBrief} disabled={generating}>
            {generating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Wand2 className="h-4 w-4" />}
            Generate Personalized Brief
          </Button>
        </div>
      </Card>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-line pb-2">
        {[
          { id: 'brief', label: 'Brief & Talking Points', icon: BrainCircuit },
          { id: 'agenda', label: 'Time-Boxed Agenda', icon: Clock },
          { id: 'roleplay', label: 'Stakeholder Roleplay', icon: Theater },
          { id: 'followup', label: 'Follow-Up Assistant', icon: Mail },
        ].map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              onClick={() => setTab(t.id as Tab)}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-medium transition-colors ${
                tab === t.id
                  ? 'bg-roasted text-cream-100 ring-1 ring-burnt/40'
                  : 'text-mocha hover:bg-cream-200/70 hover:text-espresso'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {t.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: Brief, Talking Points, Objections */}
      {tab === 'brief' && (
        <div className="space-y-6">
          {(previousMeetings.length > 0 || retrievedMemories.length > 0) && (
            <LastSessionRecap
              title="Retrieved Prior Session Recap"
              summary={brief?.previous_recap}
              pendingItems={pendingTasks}
              memories={retrievedMemories}
            />
          )}

          {brief ? (
            <div className="grid gap-6 lg:grid-cols-3">
              <div className="space-y-6 lg:col-span-2">
                <Card className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-sm font-semibold text-ink">Executive Brief</h2>
                    <div className="flex items-center gap-1.5">
                      <Badge variant={brief.used_llm ? 'confirmed' : 'warning'}>
                        {brief.used_llm ? 'Groq LLM' : 'Context Fallback'}
                      </Badge>
                      {memoryStatus && (
                        <Badge variant={memoryStatus.live_hindsight ? 'confirmed' : 'cream'}>
                          {memoryStatus.live_hindsight ? 'Hindsight' : 'Local Memory'}
                        </Badge>
                      )}
                    </div>
                  </div>
                  <p className="whitespace-pre-wrap text-sm leading-relaxed text-ink">{brief.executive_brief}</p>
                  {brief.note && <p className="text-[11px] text-amberink">{brief.note}</p>}
                  {memoryStatus?.last_error && (
                    <p className="rounded-lg bg-rust-light px-2.5 py-1.5 text-[11px] text-rust">
                      Hindsight memory warning: {memoryStatus.last_error}
                    </p>
                  )}
                  <div className="border-t border-line pt-3">
                    <ToneAdjuster
                      content={brief.executive_brief}
                      onAdjusted={(updated) => setBrief({ ...brief, executive_brief: updated })}
                    />
                  </div>
                </Card>

                {/* Interactive Talking Points Checklist */}
                <Card className="space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-2 text-sm font-semibold text-ink">
                      <CheckSquare className="h-4 w-4 text-sage" /> Interactive Talking Points
                    </span>
                    {selectedMeetingId && (
                      <Button size="sm" variant="ghost" onClick={() => persistPrepToMeeting()}>
                        <Save className="h-3 w-3" /> Save
                      </Button>
                    )}
                  </div>
                  <div className="space-y-2">
                    {talkingPoints.map((tp, idx) => (
                      <div
                        key={tp.id}
                        className="flex items-center gap-2 rounded-lg border border-line bg-canvas px-3 py-2 text-xs"
                      >
                        <input
                          type="checkbox"
                          checked={tp.completed}
                          onChange={() =>
                            setTalkingPoints((prev) =>
                              prev.map((x) => (x.id === tp.id ? { ...x, completed: !x.completed } : x))
                            )
                          }
                          className="accent-burnt"
                        />
                        <input
                          value={tp.text}
                          onChange={(e) =>
                            setTalkingPoints((prev) =>
                              prev.map((x) => (x.id === tp.id ? { ...x, text: e.target.value } : x))
                            )
                          }
                          className={`flex-1 bg-transparent focus:outline-none ${
                            tp.completed ? 'text-ink-subtle line-through' : 'text-ink'
                          }`}
                        />
                        <button
                          onClick={() => moveTalkingPoint(idx, -1)}
                          className="p-0.5 text-ink-subtle hover:text-ink"
                          aria-label="Move up"
                        >
                          <ArrowUp className="h-3 w-3" />
                        </button>
                        <button
                          onClick={() => moveTalkingPoint(idx, 1)}
                          className="p-0.5 text-ink-subtle hover:text-ink"
                          aria-label="Move down"
                        >
                          <ArrowDown className="h-3 w-3" />
                        </button>
                        <button
                          onClick={() => setTalkingPoints((prev) => prev.filter((x) => x.id !== tp.id))}
                          className="p-0.5 text-ink-subtle hover:text-rust"
                          aria-label="Remove"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                  <div className="flex gap-2">
                    <Input
                      value={newPointText}
                      onChange={(e) => setNewPointText(e.target.value)}
                      onKeyDown={(e) => e.key === 'Enter' && addTalkingPoint()}
                      placeholder="Add a talking point…"
                      className="text-xs"
                    />
                    <Button size="sm" variant="secondary" onClick={addTalkingPoint}>
                      <Plus className="h-3.5 w-3.5" /> Add
                    </Button>
                  </div>
                </Card>

                {/* Objection Handling Cards */}
                {brief.objections.length > 0 && (
                  <Card className="space-y-3">
                    <h2 className="text-sm font-semibold text-ink">Objection Handling</h2>
                    <div className="space-y-2">
                      {brief.objections.map((obj, idx) => {
                        const isOpen = openObjectionIdx === idx;
                        return (
                          <div key={idx} className="rounded-xl border border-line bg-cream-50/50">
                            <button
                              onClick={() => setOpenObjectionIdx(isOpen ? null : idx)}
                              className="flex w-full items-center justify-between px-4 py-3 text-left text-xs font-medium text-ink"
                            >
                              <span>{obj.objection}</span>
                              {isOpen ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                            </button>
                            {isOpen && (
                              <div className="space-y-2 border-t border-line px-4 py-3 text-xs text-ink-muted">
                                <p>
                                  <span className="font-semibold text-ink">Why raised:</span> {obj.why_raised}
                                </p>
                                <p>
                                  <span className="font-semibold text-ink">Suggested response:</span>{' '}
                                  {obj.suggested_response}
                                </p>
                                {obj.historical_context && (
                                  <p className="rounded-lg bg-surface p-2 text-[11px] text-sage">
                                    Historical context: {obj.historical_context}
                                  </p>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </Card>
                )}
              </div>

              {/* Right sidebar inside Brief */}
              <div className="space-y-4">
                <Card>
                  <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-rust">
                    Important Concerns
                  </h3>
                  {brief.important_concerns.length === 0 ? (
                    <p className="text-xs text-ink-subtle">No concerns flagged.</p>
                  ) : (
                    <ul className="space-y-1.5 text-xs text-ink">
                      {brief.important_concerns.map((c, i) => (
                        <li key={i} className="rounded-lg bg-rust-light/70 px-2.5 py-1.5">
                          {c}
                        </li>
                      ))}
                    </ul>
                  )}
                </Card>

                <Card>
                  <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-amberink">
                    Pending Commitments
                  </h3>
                  {brief.pending_commitments.length === 0 ? (
                    <p className="text-xs text-ink-subtle">No pending commitments.</p>
                  ) : (
                    <ul className="space-y-1.5 text-xs text-ink">
                      {brief.pending_commitments.map((c, i) => (
                        <li key={i} className="rounded-lg bg-amberink-light px-2.5 py-1.5">
                          {c}
                        </li>
                      ))}
                    </ul>
                  )}
                </Card>

                <Card>
                  <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-subtle">
                    Suggested Questions
                  </h3>
                  <ul className="space-y-1.5 text-xs text-ink-muted">
                    {brief.suggested_questions.map((q, i) => (
                      <li key={i}>• {q}</li>
                    ))}
                  </ul>
                </Card>

                <Card>
                  <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-sage">
                    Retrieved Memories ({retrievedMemories.length})
                  </h3>
                  {retrievedMemories.length === 0 ? (
                    <p className="text-xs text-ink-subtle">No historical memories matched yet.</p>
                  ) : (
                    <div className="space-y-2 text-xs">
                      {retrievedMemories.slice(0, 6).map((m) => (
                        <div key={m.id} className="rounded-lg border border-line bg-canvas p-2">
                          <p className="text-ink">{m.content}</p>
                          <p className="mt-1 text-[10px] text-ink-subtle">
                            {m.source_label} · {m.confidence}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </Card>
              </div>
            </div>
          ) : (
            <Card className="py-12 text-center">
              <BrainCircuit className="mx-auto mb-3 h-8 w-8 text-sage" />
              <h3 className="text-sm font-semibold text-ink">Ready to prepare with memory</h3>
              <p className="mx-auto mt-1 max-w-md text-xs text-ink-muted">
                Select a meeting or participant above and click “Generate Personalized Brief” to pull previous concerns, decisions, timelines, and commitments automatically.
              </p>
            </Card>
          )}
        </div>
      )}

      {/* TAB 2: Time-Boxed Agenda Builder */}
      {tab === 'agenda' && (
        <Card className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-ink">Time-Boxed Agenda Builder</h2>
              <p className="text-xs text-ink-muted">
                Total allocated: <strong>{totalAgendaMinutes} min</strong> / {duration} min ({remainingMinutes} min remaining)
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {[15, 30, 60].map((mins) => (
                <Button
                  key={mins}
                  size="sm"
                  variant={duration === mins ? 'primary' : 'secondary'}
                  disabled={buildingAgenda}
                  onClick={() => buildTimeBoxedAgenda(mins)}
                >
                  {mins} min
                </Button>
              ))}
              {selectedMeetingId && (
                <Button size="sm" variant="secondary" onClick={() => persistPrepToMeeting()}>
                  <Save className="h-3.5 w-3.5" /> Save Agenda
                </Button>
              )}
            </div>
          </div>

          <div className="h-2 w-full overflow-hidden rounded-full bg-cream-200">
            <div
              className={`h-full rounded-full transition-all ${
                totalAgendaMinutes > duration ? 'bg-rust' : 'bg-burnt'
              }`}
              style={{ width: `${Math.min(100, (totalAgendaMinutes / Math.max(1, duration)) * 100)}%` }}
            />
          </div>

          {agenda.length === 0 ? (
            <p className="text-xs text-ink-subtle">Choose 15, 30, or 60 minutes above or add items manually below.</p>
          ) : (
            <div className="space-y-3">
              {agenda.map((item, i) => (
                <div key={i} className="rounded-xl border border-line bg-canvas p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <input
                      value={item.topic}
                      onChange={(e) =>
                        setAgenda((prev) =>
                          prev.map((a, idx) => (idx === i ? { ...a, topic: e.target.value } : a))
                        )
                      }
                      className="flex-1 bg-transparent text-sm font-semibold text-ink focus:outline-none"
                    />
                    <div className="flex items-center gap-2">
                      <input
                        type="number"
                        min={1}
                        max={duration}
                        value={item.duration_minutes}
                        onChange={(e) => {
                          const val = Math.max(1, Number(e.target.value) || 1);
                          const otherSum = agenda.reduce((acc, a, idx) => (idx === i ? acc : acc + a.duration_minutes), 0);
                          if (otherSum + val > duration) {
                            toast(`Agenda cannot exceed ${duration} minutes.`, 'error');
                            return;
                          }
                          setAgenda((prev) =>
                            prev.map((a, idx) => (idx === i ? { ...a, duration_minutes: val } : a))
                          );
                        }}
                        className="w-16 rounded-md border border-line bg-surface px-2 py-1 text-right text-xs"
                      />
                      <span className="text-[11px] text-ink-subtle">min</span>
                      <button
                        onClick={() => setAgenda((prev) => prev.filter((_, idx) => idx !== i))}
                        className="rounded p-1 text-ink-subtle hover:bg-rust-light hover:text-rust"
                        aria-label="Remove agenda item"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                  {item.talking_points.length > 0 && (
                    <ul className="mt-2 space-y-1 text-xs text-ink-muted">
                      {item.talking_points.map((tp, j) => (
                        <li key={j}>• {tp}</li>
                      ))}
                    </ul>
                  )}
                </div>
              ))}
            </div>
          )}

          {/* Add manual agenda item */}
          <div className="flex flex-wrap gap-2 border-t border-line pt-4">
            <Input
              value={newAgendaTopic}
              onChange={(e) => setNewAgendaTopic(e.target.value)}
              placeholder="Add custom agenda topic…"
              className="flex-1 text-xs"
            />
            <Input
              type="number"
              min={1}
              max={duration}
              value={newAgendaMins}
              onChange={(e) => setNewAgendaMins(Number(e.target.value))}
              className="w-24 text-xs"
            />
            <Button size="sm" variant="secondary" onClick={addManualAgendaItem}>
              <Plus className="h-3.5 w-3.5" /> Add Item
            </Button>
          </div>
        </Card>
      )}

      {/* TAB 3: Stakeholder Roleplay Simulator */}
      {tab === 'roleplay' && (
        <Card className="space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div className="grid flex-1 gap-3 md:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-ink">Stakeholder Persona</label>
                <Select value={persona} onChange={(e) => setPersona(e.target.value)}>
                  <option>Skeptical CFO</option>
                  <option>Busy client</option>
                  <option>Technical reviewer</option>
                  <option>Project manager</option>
                  <option>Potential investor</option>
                </Select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-ink">Scenario</label>
                <Input
                  value={scenario}
                  onChange={(e) => setScenario(e.target.value)}
                  placeholder="Defend the 30-day rollout and security posture"
                />
              </div>
            </div>
            {rpHistory.length > 0 && (
              <Button size="sm" variant="ghost" onClick={() => setRpHistory([])}>
                <RotateCcw className="h-3.5 w-3.5" /> Reset
              </Button>
            )}
          </div>

          <div className="max-h-96 space-y-3 overflow-y-auto rounded-xl border border-line bg-canvas p-4">
            {rpHistory.length === 0 ? (
              <p className="text-center text-xs text-ink-subtle">
                Send your opening pitch or response below to practice against the {persona}. Retrieved memories for your selected participant are automatically woven into the simulation.
              </p>
            ) : (
              rpHistory.map((m, i) => (
                <div key={i} className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}>
                  <div
                    className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-xs leading-relaxed ${
                      m.role === 'user'
                        ? 'border border-caramel/45 bg-caramel-soft text-espresso'
                        : 'border border-taupe/35 bg-surface text-espresso'
                    }`}
                  >
                    {m.content}
                    {m.role === 'assistant' && m.memoriesUsed ? (
                      <p className="mt-1.5 text-[10px] text-sage">
                        Grounded in {m.memoriesUsed} memory item(s)
                      </p>
                    ) : null}
                  </div>
                  {m.feedback && (
                    <div className="mt-1.5 max-w-[85%] rounded-lg bg-sage-light px-3 py-1.5 text-[11px] text-sage">
                      <strong>Coach feedback:</strong> {m.feedback}
                    </div>
                  )}
                </div>
              ))
            )}
          </div>

          <form onSubmit={handleRoleplaySend} className="flex gap-2">
            <Input
              value={rpInput}
              onChange={(e) => setRpInput(e.target.value)}
              placeholder={`Respond to the ${persona}…`}
            />
            <Button type="submit" disabled={rpLoading || !rpInput.trim()}>
              {rpLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
            </Button>
          </form>
        </Card>
      )}

      {/* TAB 4: AI Follow-up Assistant */}
      {tab === 'followup' && (
        <Card className="space-y-4">
          <div className="grid gap-3 md:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-ink">Format</label>
              <Select value={followupFormat} onChange={(e) => setFollowupFormat(e.target.value)}>
                <option value="follow_up_email">Follow-up email</option>
                <option value="recap_message">Meeting recap message</option>
                <option value="next_steps">Next-step recommendations</option>
                <option value="participant_message">Personalized participant message</option>
                <option value="future_agenda">Future meeting agenda</option>
              </Select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-ink">Recipient name</label>
              <Input
                value={recipientName}
                onChange={(e) => setRecipientName(e.target.value)}
                placeholder="Maya Lin"
              />
            </div>
            <div className="flex items-end">
              <Button onClick={handleGenerateFollowup} disabled={generatingFollowup} className="w-full">
                {generatingFollowup ? <Loader2 className="h-4 w-4 animate-spin" /> : <Mail className="h-4 w-4" />}
                Generate Draft
              </Button>
            </div>
          </div>
          <Input
            value={followupNotes}
            onChange={(e) => setFollowupNotes(e.target.value)}
            placeholder="Optional custom instructions or updates to include…"
          />
          {followupDraft && (
            <div className="space-y-3 border-t border-line pt-4">
              <Textarea
                rows={10}
                value={followupDraft}
                onChange={(e) => setFollowupDraft(e.target.value)}
              />
              <div className="flex flex-wrap items-center justify-between gap-3">
                <ToneAdjuster content={followupDraft} onAdjusted={setFollowupDraft} />
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    navigator.clipboard.writeText(followupDraft);
                    toast('Copied follow-up draft to clipboard.', 'success');
                  }}
                >
                  <Copy className="h-3.5 w-3.5" /> Copy
                </Button>
              </div>
            </div>
          )}
        </Card>
      )}
    </div>
  );
}
