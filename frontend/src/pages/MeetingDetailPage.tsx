import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useOutletContext, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Sparkles,
  Upload,
  FileAudio,
  FileText,
  Download,
  Copy,
  Wand2,
  BrainCircuit,
  CheckSquare,
  Loader2,
  Trash2,
  Pencil,
  Plus,
  ExternalLink,
  Clock,
} from 'lucide-react';
import { api, downloadAuthenticatedFile } from '../lib/api';
import { formatBytes, formatDateTime, toDatetimeLocalValue } from '../lib/format';
import { useToast } from '../components/ui/Toast';
import { Button } from '../components/ui/Button';
import { Badge, Card, Input, Select, Textarea } from '../components/ui/Card';
import { Modal, Spinner } from '../components/ui/Modal';
import type { OutletContextValue } from '../components/layout/AppShell';
import type {
  Meeting,
  MeetingSummary,
  MemoryRecord,
  Participant,
  TaskItem,
  UploadedFileDoc,
} from '../types';

export function MeetingDetailPage() {
  const { meetingId } = useParams();
  const navigate = useNavigate();
  const { refreshContext } = useOutletContext<OutletContextValue>();
  const { toast } = useToast();

  const [meeting, setMeeting] = useState<Meeting | null>(null);
  const [summary, setSummary] = useState<MeetingSummary | null>(null);
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [files, setFiles] = useState<UploadedFileDoc[]>([]);
  const [participants, setParticipants] = useState<Participant[]>([]);
  const [memories, setMemories] = useState<MemoryRecord[]>([]);
  const [notesDraft, setNotesDraft] = useState('');
  const [loading, setLoading] = useState(true);
  const [savingNotes, setSavingNotes] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [uploading, setUploading] = useState(false);

  // Edit meeting modal
  const [editOpen, setEditOpen] = useState(false);
  const [editTitle, setEditTitle] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [editDate, setEditDate] = useState('');
  const [editDuration, setEditDuration] = useState(30);
  const [editLocation, setEditLocation] = useState('');
  const [editLink, setEditLink] = useState('');
  const [editStatus, setEditStatus] = useState<Meeting['status']>('scheduled');
  const [editParticipants, setEditParticipants] = useState('');

  // Quick add action item
  const [newTaskTitle, setNewTaskTitle] = useState('');

  // Delete confirmation modal
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteWithMemories, setDeleteWithMemories] = useState(false);

  const load = useCallback(async () => {
    if (!meetingId) return;
    try {
      const res = await api.get<{
        meeting: Meeting;
        summary: MeetingSummary | null;
        action_items: TaskItem[];
        files: UploadedFileDoc[];
        participants: Participant[];
        memories: MemoryRecord[];
      }>(`/api/meetings/${meetingId}`);
      setMeeting(res.meeting);
      setNotesDraft(res.meeting.notes || '');
      setSummary(res.summary);
      setTasks(res.action_items);
      setFiles(res.files);
      setParticipants(res.participants);
      setMemories(res.memories);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Meeting not found', 'error');
      navigate('/meetings');
    } finally {
      setLoading(false);
    }
  }, [meetingId, navigate, toast]);

  useEffect(() => {
    load();
  }, [load]);

  const openEditModal = () => {
    if (!meeting) return;
    setEditTitle(meeting.title);
    setEditDesc(meeting.description || '');
    setEditDate(toDatetimeLocalValue(meeting.scheduled_at));
    setEditDuration(meeting.duration_minutes || 30);
    setEditLocation(meeting.location || '');
    setEditLink(meeting.meeting_link || '');
    setEditStatus(meeting.status);
    setEditParticipants((meeting.participant_names || []).join(', '));
    setEditOpen(true);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!meeting || !editTitle.trim()) return;
    try {
      await api.patch(`/api/meetings/${meeting.id}`, {
        title: editTitle.trim(),
        description: editDesc.trim(),
        scheduled_at: editDate ? new Date(editDate).toISOString() : meeting.scheduled_at,
        duration_minutes: Number(editDuration) || 30,
        location: editLocation.trim(),
        meeting_link: editLink.trim(),
        status: editStatus,
        participant_names: editParticipants.split(',').map((s) => s.trim()).filter(Boolean),
      });
      toast('Meeting details updated.', 'success');
      setEditOpen(false);
      await load();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to update meeting', 'error');
    }
  };

  const handleSaveNotes = async () => {
    if (!meeting) return;
    setSavingNotes(true);
    try {
      await api.patch(`/api/meetings/${meeting.id}`, { notes: notesDraft });
      toast('Meeting notes saved.', 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not save notes', 'error');
    } finally {
      setSavingNotes(false);
    }
  };

  const handleAnalyze = async () => {
    if (!meeting) return;
    if (!notesDraft.trim()) {
      toast('Add meeting notes or upload a text document first.', 'error');
      return;
    }
    setAnalyzing(true);
    try {
      const res = await api.post<{
        summary: MeetingSummary;
        memories_saved: MemoryRecord[];
        tasks_created: TaskItem[];
        used_llm: boolean;
      }>(`/api/meetings/${meeting.id}/analyze`, {
        notes: notesDraft,
        save_to_memory: true,
        create_tasks: true,
      });
      toast(
        `Summary updated · ${res.memories_saved.length} memory item(s) saved · ${res.tasks_created.length} task(s) extracted.`,
        'success'
      );
      refreshContext();
      await load();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Analysis failed', 'error');
    } finally {
      setAnalyzing(false);
    }
  };

  const handleUpload = async (file: File, kind: 'document' | 'audio') => {
    if (!meeting) return;
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('kind', kind);
      fd.append('transcribe', kind === 'audio' ? 'true' : 'false');
      const res = await api.post<{
        file: UploadedFileDoc;
        transcription?: { transcribed: boolean; error?: string | null };
        notes_updated: boolean;
      }>(`/api/meetings/${meeting.id}/upload`, fd);
      if (kind === 'audio' && res.transcription && !res.transcription.transcribed) {
        toast(res.transcription.error || 'Audio saved; transcription unavailable.', 'info');
      } else {
        toast(
          res.notes_updated
            ? 'File uploaded and content added to meeting notes.'
            : 'File uploaded.',
          'success'
        );
      }
      await load();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Upload failed', 'error');
    } finally {
      setUploading(false);
    }
  };

  const handleDeleteFile = async (fileId: string) => {
    try {
      await api.delete(`/api/files/${fileId}`);
      toast('Attachment deleted.', 'info');
      await load();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not delete file', 'error');
    }
  };

  const handleExportBrief = async () => {
    if (!meeting) return;
    try {
      const res = await api.get<{ markdown: string; filename: string }>(
        `/api/meetings/${meeting.id}/export`
      );
      await navigator.clipboard.writeText(res.markdown);
      toast('Meeting brief copied to clipboard and downloaded as Markdown.', 'success');
      const blob = new Blob([res.markdown], { type: 'text/markdown' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = res.filename;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Export failed', 'error');
    }
  };

  const handleAddTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!meeting || !newTaskTitle.trim()) return;
    try {
      await api.post('/api/tasks', {
        title: newTaskTitle.trim(),
        meeting_id: meeting.id,
        participant_id: meeting.participant_ids?.[0] || null,
        source_type: 'meeting',
      });
      setNewTaskTitle('');
      toast('Action item added.', 'success');
      await load();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not add action item', 'error');
    }
  };

  const toggleTask = async (t: TaskItem) => {
    try {
      const next = t.status === 'completed' ? 'pending' : 'completed';
      await api.patch(`/api/tasks/${t.id}`, { status: next });
      await load();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not update task', 'error');
    }
  };

  const deleteTask = async (taskId: string) => {
    try {
      await api.delete(`/api/tasks/${taskId}`);
      toast('Action item removed.', 'info');
      await load();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not delete task', 'error');
    }
  };

  const confirmDeleteMeeting = async () => {
    if (!meeting) return;
    try {
      const res = await api.delete<{ deleted_memories: number }>(
        `/api/meetings/${meeting.id}?delete_memories=${deleteWithMemories}`
      );
      toast(
        deleteWithMemories
          ? `Meeting and ${res.deleted_memories} linked memory item(s) deleted.`
          : 'Meeting deleted (memories kept in AI Memory).',
        'info'
      );
      refreshContext();
      navigate('/meetings');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Delete failed', 'error');
    }
  };

  if (loading || !meeting) {
    return (
      <div className="flex h-full items-center justify-center p-10">
        <Spinner label="Loading meeting…" />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-6 md:p-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Link to="/meetings" className="mb-2 inline-flex items-center gap-1 text-xs text-ink-muted hover:text-ink">
            <ArrowLeft className="h-3.5 w-3.5" /> All Meetings
          </Link>
          <h1 className="font-editorial text-4xl text-ink">{meeting.title}</h1>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-ink-muted">
            <span>{formatDateTime(meeting.scheduled_at)}</span>
            <span>·</span>
            <span>{meeting.duration_minutes} min</span>
            {meeting.location && (
              <>
                <span>·</span>
                <span>{meeting.location}</span>
              </>
            )}
            {meeting.participant_names.length > 0 && (
              <>
                <span>·</span>
                <span>{meeting.participant_names.join(', ')}</span>
              </>
            )}
            <Badge variant={meeting.status === 'completed' ? 'confirmed' : meeting.status === 'cancelled' ? 'danger' : 'cream'}>
              {meeting.status.replace('_', ' ')}
            </Badge>
            {meeting.meeting_link && (
              <a
                href={meeting.meeting_link}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-sage hover:underline"
              >
                Join <ExternalLink className="h-3 w-3" />
              </a>
            )}
          </div>
          {meeting.description && (
            <p className="mt-2 max-w-2xl text-xs text-ink-muted">{meeting.description}</p>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" size="sm" onClick={openEditModal}>
            <Pencil className="h-3.5 w-3.5" /> Edit
          </Button>
          <Link to={`/prep?meeting=${meeting.id}`}>
            <Button variant="secondary" size="sm">
              <Wand2 className="h-3.5 w-3.5" /> Prepare Next Brief
            </Button>
          </Link>
          <Button variant="secondary" size="sm" onClick={handleExportBrief}>
            <Copy className="h-3.5 w-3.5" /> Export MD
          </Button>
          <Button
            variant="danger"
            size="sm"
            onClick={() => {
              setDeleteWithMemories(false);
              setDeleteOpen(true);
            }}
            aria-label="Delete meeting"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        {/* Left: Notes, Summary, Agenda */}
        <div className="space-y-6 lg:col-span-2">
          <Card>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-ink">Meeting Notes & Transcript</h2>
              <div className="flex gap-2">
                <Button size="sm" variant="secondary" onClick={handleSaveNotes} disabled={savingNotes}>
                  {savingNotes ? 'Saving…' : 'Save Notes'}
                </Button>
                <Button size="sm" onClick={handleAnalyze} disabled={analyzing}>
                  {analyzing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
                  Analyze & Remember
                </Button>
              </div>
            </div>
            <Textarea
              rows={7}
              value={notesDraft}
              onChange={(e) => setNotesDraft(e.target.value)}
              placeholder="Paste what was discussed. Example: The client emphasized that security is their primary concern, requested implementation within 30 days, and asked for a detailed cost breakdown."
            />
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-line bg-cream-50 px-3 py-1.5 text-xs font-medium text-ink hover:bg-cream-100">
                <FileText className="h-3.5 w-3.5" />
                Upload Doc / Notes
                <input
                  type="file"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleUpload(f, 'document');
                    e.target.value = '';
                  }}
                />
              </label>
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-line bg-cream-50 px-3 py-1.5 text-xs font-medium text-ink hover:bg-cream-100">
                <FileAudio className="h-3.5 w-3.5" />
                Upload Audio
                <input
                  type="file"
                  accept="audio/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleUpload(f, 'audio');
                    e.target.value = '';
                  }}
                />
              </label>
              {uploading && <Spinner label="Uploading…" />}
            </div>
          </Card>

          {summary && (
            <Card className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-ink">AI Meeting Summary</h2>
                <Badge variant={summary.used_llm ? 'confirmed' : 'warning'}>
                  {summary.used_llm ? 'Groq LLM' : 'Rule-based fallback'}
                </Badge>
              </div>
              <p className="text-sm leading-relaxed text-ink">{summary.summary}</p>
              {summary.note && <p className="text-[11px] text-amberink">{summary.note}</p>}

              <div className="grid gap-4 sm:grid-cols-2">
                {summary.key_points.length > 0 && (
                  <div>
                    <h3 className="mb-1.5 text-xs font-semibold text-ink">Key Discussion Points</h3>
                    <ul className="space-y-1 text-xs text-ink-muted">
                      {summary.key_points.map((pt, i) => (
                        <li key={i}>• {pt}</li>
                      ))}
                    </ul>
                  </div>
                )}
                {summary.decisions.length > 0 && (
                  <div>
                    <h3 className="mb-1.5 text-xs font-semibold text-ink">Decisions</h3>
                    <ul className="space-y-1 text-xs text-ink-muted">
                      {summary.decisions.map((d, i) => (
                        <li key={i}>• {d}</li>
                      ))}
                    </ul>
                  </div>
                )}
                {summary.concerns.length > 0 && (
                  <div>
                    <h3 className="mb-1.5 text-xs font-semibold text-rust">Concerns Raised</h3>
                    <ul className="space-y-1 text-xs text-ink-muted">
                      {summary.concerns.map((c, i) => (
                        <li key={i}>• {c}</li>
                      ))}
                    </ul>
                  </div>
                )}
                {summary.questions.length > 0 && (
                  <div>
                    <h3 className="mb-1.5 text-xs font-semibold text-ink">Important Questions</h3>
                    <ul className="space-y-1 text-xs text-ink-muted">
                      {summary.questions.map((q, i) => (
                        <li key={i}>• {q}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
              {summary.follow_up_suggestions.length > 0 && (
                <div className="rounded-lg bg-cream-50 p-3 text-xs">
                  <p className="mb-1 font-semibold text-ink">Follow-up Suggestions</p>
                  <ul className="space-y-1 text-ink-muted">
                    {summary.follow_up_suggestions.map((f, i) => (
                      <li key={i}>• {f}</li>
                    ))}
                  </ul>
                </div>
              )}
            </Card>
          )}

          {(meeting.agenda?.length > 0 || meeting.talking_points?.length > 0) && (
            <Card className="space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="flex items-center gap-1.5 text-sm font-semibold text-ink">
                  <Clock className="h-4 w-4 text-sage" /> Saved Agenda & Talking Points
                </h2>
                <Link to={`/prep?meeting=${meeting.id}`} className="text-xs font-medium text-sage hover:underline">
                  Edit in Prep Studio
                </Link>
              </div>
              {meeting.agenda?.length > 0 && (
                <div className="space-y-2 text-xs">
                  {meeting.agenda.map((ag, i) => (
                    <div key={i} className="flex items-center justify-between rounded-lg border border-line bg-canvas px-3 py-2">
                      <span className="font-medium text-ink">{ag.topic}</span>
                      <Badge variant="cream">{ag.duration_minutes} min</Badge>
                    </div>
                  ))}
                </div>
              )}
              {meeting.talking_points?.length > 0 && (
                <ul className="space-y-1.5 text-xs text-ink-muted">
                  {meeting.talking_points.map((tp) => (
                    <li key={tp.id} className={tp.completed ? 'line-through' : ''}>
                      • {tp.text}
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          )}
        </div>

        {/* Right: Memories, Tasks, Files, Participants */}
        <div className="space-y-6">
          <Card>
            <div className="mb-3 flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-sm font-semibold text-ink">
                <BrainCircuit className="h-4 w-4 text-sage" /> Extracted Memories
              </span>
              <Link to="/memory" className="text-[11px] font-medium text-sage hover:underline">
                Manage
              </Link>
            </div>
            {memories.length === 0 ? (
              <p className="text-xs text-ink-subtle">
                Click “Analyze & Remember” to extract long-term context from this meeting.
              </p>
            ) : (
              <div className="space-y-2">
                {memories.map((m) => (
                  <div key={m.id} className="rounded-lg border border-line bg-canvas p-2.5 text-xs">
                    <div className="mb-1 flex flex-wrap gap-1">
                      <Badge variant={m.confidence === 'confirmed' ? 'confirmed' : 'inferred'}>
                        {m.category} · {m.confidence}
                      </Badge>
                    </div>
                    <p className="text-ink">{m.content}</p>
                  </div>
                ))}
              </div>
            )}
          </Card>

          <Card className="space-y-3">
            <div className="flex items-center gap-1.5 text-sm font-semibold text-ink">
              <CheckSquare className="h-4 w-4 text-ink-muted" /> Action Items ({tasks.length})
            </div>
            {tasks.length === 0 ? (
              <p className="text-xs text-ink-subtle">No action items linked yet.</p>
            ) : (
              <ul className="space-y-2 text-xs">
                {tasks.map((t) => (
                  <li key={t.id} className="flex items-start justify-between gap-2 rounded-lg border border-line p-2.5">
                    <div className="flex items-start gap-2">
                      <input
                        type="checkbox"
                        checked={t.status === 'completed'}
                        onChange={() => toggleTask(t)}
                        className="mt-0.5 accent-burnt"
                      />
                      <span className={t.status === 'completed' ? 'text-ink-subtle line-through' : 'text-ink'}>
                        {t.title}
                      </span>
                    </div>
                    <button
                      onClick={() => deleteTask(t.id)}
                      className="text-ink-subtle hover:text-rust"
                      aria-label="Delete action item"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <form onSubmit={handleAddTask} className="flex gap-1.5">
              <Input
                value={newTaskTitle}
                onChange={(e) => setNewTaskTitle(e.target.value)}
                placeholder="Add action item…"
                className="py-1.5 text-xs"
              />
              <Button type="submit" size="sm" variant="secondary">
                <Plus className="h-3.5 w-3.5" />
              </Button>
            </form>
          </Card>

          <Card>
            <div className="mb-3 flex items-center gap-1.5 text-sm font-semibold text-ink">
              <Upload className="h-4 w-4 text-ink-muted" /> Uploaded Files
            </div>
            {files.length === 0 ? (
              <p className="text-xs text-ink-subtle">No attachments yet.</p>
            ) : (
              <ul className="space-y-2 text-xs">
                {files.map((f) => (
                  <li key={f.id} className="flex items-center justify-between gap-2 rounded-lg border border-line p-2">
                    <div className="min-w-0">
                      <p className="truncate font-medium text-ink">{f.filename}</p>
                      <p className="text-[10px] text-ink-subtle">
                        {formatBytes(f.size_bytes)} · {f.kind}
                        {f.kind === 'audio' && (f.transcribed ? ' · transcribed' : ' · not transcribed')}
                      </p>
                      {f.transcription_error && (
                        <p className="mt-0.5 text-[10px] text-rust">{f.transcription_error}</p>
                      )}
                    </div>
                    <div className="flex gap-1">
                      <button
                        onClick={() => downloadAuthenticatedFile(`/api/files/${f.id}/download`, f.filename)}
                        className="rounded p-1 text-ink-subtle hover:bg-cream-100 hover:text-ink"
                        aria-label="Download file"
                      >
                        <Download className="h-3.5 w-3.5" />
                      </button>
                      <button
                        onClick={() => handleDeleteFile(f.id)}
                        className="rounded p-1 text-ink-subtle hover:bg-rust-light hover:text-rust"
                        aria-label="Delete file"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          {participants.length > 0 && (
            <Card>
              <h3 className="mb-2 text-sm font-semibold text-ink">Participants</h3>
              <div className="space-y-2 text-xs">
                {participants.map((p) => (
                  <Link
                    key={p.id}
                    to={`/people?id=${p.id}`}
                    className="block rounded-lg border border-line bg-cream-50/60 p-2.5 transition-colors hover:bg-cream-100"
                  >
                    <p className="font-medium text-ink">{p.name}</p>
                    <p className="text-[11px] text-ink-muted">
                      {[p.role, p.organization].filter(Boolean).join(' · ') || 'Participant profile'}
                    </p>
                  </Link>
                ))}
              </div>
            </Card>
          )}
        </div>
      </div>

      {/* Edit Meeting Modal */}
      <Modal open={editOpen} onClose={() => setEditOpen(false)} title="Edit meeting details">
        <form onSubmit={handleSaveEdit} className="space-y-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-ink">Title *</label>
            <Input value={editTitle} onChange={(e) => setEditTitle(e.target.value)} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-ink">Date & time</label>
              <Input type="datetime-local" value={editDate} onChange={(e) => setEditDate(e.target.value)} />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-ink">Duration (min)</label>
              <Input type="number" min={5} max={480} value={editDuration} onChange={(e) => setEditDuration(Number(e.target.value))} />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-ink">Status</label>
              <Select value={editStatus} onChange={(e) => setEditStatus(e.target.value as Meeting['status'])}>
                <option value="scheduled">Scheduled</option>
                <option value="in_progress">In progress</option>
                <option value="completed">Completed</option>
                <option value="cancelled">Cancelled</option>
              </Select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-ink">Location</label>
              <Input value={editLocation} onChange={(e) => setEditLocation(e.target.value)} />
            </div>
          </div>
          <Input placeholder="Meeting link (https://…)" value={editLink} onChange={(e) => setEditLink(e.target.value)} />
          <Input placeholder="Participants (comma-separated)" value={editParticipants} onChange={(e) => setEditParticipants(e.target.value)} />
          <Textarea rows={2} placeholder="Description / Objective" value={editDesc} onChange={(e) => setEditDesc(e.target.value)} />
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setEditOpen(false)}>Cancel</Button>
            <Button type="submit">Save Changes</Button>
          </div>
        </form>
      </Modal>

      {/* Delete Confirmation Modal */}
      <Modal
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        title="Delete meeting?"
        description={meeting.title}
      >
        <div className="space-y-4 text-xs text-ink-muted">
          <p className="leading-relaxed">
            Deleting removes this meeting, its summary, and attached files. Choose whether to also delete extracted long-term memories.
          </p>
          <label className="flex items-start gap-2.5 rounded-lg border border-line bg-cream-50 p-3 text-ink">
            <input
              type="checkbox"
              checked={deleteWithMemories}
              onChange={(e) => setDeleteWithMemories(e.target.checked)}
              className="mt-0.5 accent-rust"
            />
            <span>Also delete long-term memories extracted from this meeting</span>
          </label>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" size="sm" onClick={() => setDeleteOpen(false)}>Cancel</Button>
            <Button variant="danger" size="sm" onClick={confirmDeleteMeeting}>Delete Meeting</Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
