import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Clock,
  Pencil,
  Plus,
  Trash2,
  Users,
  Wand2,
} from 'lucide-react';
import { api } from '../lib/api';
import { formatDateTime, toDatetimeLocalValue } from '../lib/format';
import { useToast } from '../components/ui/Toast';
import { Button } from '../components/ui/Button';
import { Badge, Card, Input, Select, Textarea } from '../components/ui/Card';
import { EmptyState, Modal, Spinner } from '../components/ui/Modal';
import type { Meeting } from '../types';

type CalendarTab = 'month' | 'upcoming' | 'past';

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function localDateKey(isoOrDate: string | Date): string {
  const d = typeof isoOrDate === 'string' ? new Date(isoOrDate) : isoOrDate;
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function CalendarPage() {
  const { toast } = useToast();
  const [meetings, setMeetings] = useState<Meeting[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [tab, setTab] = useState<CalendarTab>('month');

  const today = useMemo(() => new Date(), []);
  const [cursorMonth, setCursorMonth] = useState(() => new Date(today.getFullYear(), today.getMonth(), 1));
  const [selectedDateKey, setSelectedDateKey] = useState(() => localDateKey(today));

  // Create / Edit modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Meeting | null>(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [scheduledAt, setScheduledAt] = useState(toDatetimeLocalValue());
  const [duration, setDuration] = useState(30);
  const [participantsText, setParticipantsText] = useState('');
  const [location, setLocation] = useState('');
  const [meetingLink, setMeetingLink] = useState('');
  const [status, setStatus] = useState<Meeting['status']>('scheduled');
  const [submitting, setSubmitting] = useState(false);

  // Delete confirmation modal
  const [pendingDelete, setPendingDelete] = useState<Meeting | null>(null);
  const [deleteMemories, setDeleteMemories] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.get<{ meetings: Meeting[] }>('/api/meetings?scope=all');
      setMeetings(res.meetings);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load calendar events');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const meetingsByDay = useMemo(() => {
    const map: Record<string, Meeting[]> = {};
    for (const m of meetings) {
      const key = localDateKey(m.scheduled_at);
      if (!key) continue;
      if (!map[key]) map[key] = [];
      map[key].push(m);
    }
    for (const key of Object.keys(map)) {
      map[key].sort((a, b) => a.scheduled_at.localeCompare(b.scheduled_at));
    }
    return map;
  }, [meetings]);

  const upcomingMeetings = useMemo(
    () =>
      meetings
        .filter((m) => m.is_upcoming)
        .sort((a, b) => a.scheduled_at.localeCompare(b.scheduled_at)),
    [meetings]
  );

  const pastMeetings = useMemo(
    () =>
      meetings
        .filter((m) => !m.is_upcoming)
        .sort((a, b) => b.scheduled_at.localeCompare(a.scheduled_at)),
    [meetings]
  );

  const monthDays = useMemo(() => {
    const year = cursorMonth.getFullYear();
    const month = cursorMonth.getMonth();
    const firstWeekday = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const cells: Array<{ date: Date; inMonth: boolean; key: string }> = [];

    for (let i = firstWeekday - 1; i >= 0; i--) {
      const d = new Date(year, month, -i);
      cells.push({ date: d, inMonth: false, key: localDateKey(d) });
    }
    for (let day = 1; day <= daysInMonth; day++) {
      const d = new Date(year, month, day);
      cells.push({ date: d, inMonth: true, key: localDateKey(d) });
    }
    while (cells.length % 7 !== 0) {
      const nextIdx = cells.length - (firstWeekday + daysInMonth) + 1;
      const d = new Date(year, month + 1, nextIdx);
      cells.push({ date: d, inMonth: false, key: localDateKey(d) });
    }
    return cells;
  }, [cursorMonth]);

  const openCreateModal = (dateKey?: string) => {
    setEditing(null);
    setTitle('');
    setDescription('');
    setLocation('');
    setMeetingLink('');
    setParticipantsText('');
    setDuration(30);
    setStatus('scheduled');
    if (dateKey) {
      setScheduledAt(`${dateKey}T10:00`);
    } else {
      setScheduledAt(toDatetimeLocalValue());
    }
    setModalOpen(true);
  };

  const openEditModal = (m: Meeting) => {
    setEditing(m);
    setTitle(m.title);
    setDescription(m.description || '');
    setScheduledAt(toDatetimeLocalValue(m.scheduled_at));
    setDuration(m.duration_minutes || 30);
    setParticipantsText((m.participant_names || []).join(', '));
    setLocation(m.location || '');
    setMeetingLink(m.meeting_link || '');
    setStatus(m.status);
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      toast('Please enter a meeting title.', 'error');
      return;
    }
    setSubmitting(true);
    try {
      const participant_names = participantsText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      const iso = scheduledAt ? new Date(scheduledAt).toISOString() : new Date().toISOString();
      const payload = {
        title: title.trim(),
        description: description.trim(),
        scheduled_at: iso,
        duration_minutes: Number(duration) || 30,
        participant_names,
        location: location.trim(),
        meeting_link: meetingLink.trim(),
        status,
      };
      if (editing) {
        await api.patch(`/api/meetings/${editing.id}`, payload);
        toast('Meeting updated.', 'success');
      } else {
        await api.post('/api/meetings', payload);
        toast('Meeting scheduled.', 'success');
      }
      setModalOpen(false);
      await load();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not save meeting', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const confirmDelete = async () => {
    if (!pendingDelete) return;
    try {
      const res = await api.delete<{ deleted_memories: number }>(
        `/api/meetings/${pendingDelete.id}?delete_memories=${deleteMemories}`
      );
      toast(
        deleteMemories
          ? `Meeting and ${res.deleted_memories} linked memory item(s) deleted.`
          : 'Meeting deleted. Long-term memories preserved.',
        'info'
      );
      setPendingDelete(null);
      await load();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Delete failed', 'error');
    }
  };

  const selectedDayMeetings = meetingsByDay[selectedDateKey] || [];
  const todayKey = localDateKey(today);

  const renderMeetingRow = (m: Meeting) => (
    <Card key={m.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <Link to={`/meetings/${m.id}`} className="truncate text-sm font-semibold text-ink hover:underline">
            {m.title}
          </Link>
          <Badge
            variant={
              m.status === 'completed'
                ? 'confirmed'
                : m.status === 'cancelled'
                ? 'danger'
                : m.is_upcoming
                ? 'cream'
                : 'neutral'
            }
          >
            {m.status.replace('_', ' ')}
          </Badge>
        </div>
        <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-ink-muted">
          <span className="inline-flex items-center gap-1">
            <Clock className="h-3 w-3" /> {formatDateTime(m.scheduled_at)} ({m.duration_minutes} min)
          </span>
          {m.participant_names.length > 0 && (
            <span className="inline-flex items-center gap-1">
              · <Users className="h-3 w-3" /> {m.participant_names.join(', ')}
            </span>
          )}
        </p>
        {m.description && (
          <p className="mt-1 line-clamp-1 text-xs text-ink-subtle">{m.description}</p>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        <Link to={`/prep?meeting=${m.id}`}>
          <Button size="sm" variant="outline">
            <Wand2 className="h-3.5 w-3.5" /> Prepare
          </Button>
        </Link>
        <Link to={`/meetings/${m.id}`}>
          <Button size="sm" variant="secondary">
            Open
          </Button>
        </Link>
        <button
          onClick={() => openEditModal(m)}
          className="rounded-lg p-1.5 text-ink-subtle hover:bg-cream-100 hover:text-ink"
          aria-label="Edit meeting"
        >
          <Pencil className="h-3.5 w-3.5" />
        </button>
        <button
          onClick={() => {
            setDeleteMemories(false);
            setPendingDelete(m);
          }}
          className="rounded-lg p-1.5 text-ink-subtle hover:bg-rust-light hover:text-rust"
          aria-label="Delete meeting"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      </div>
    </Card>
  );

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-6 md:p-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-editorial text-4xl text-ink">Calendar</h1>
          <p className="mt-1 text-sm text-ink-muted">
            Schedule, edit, and review all meetings stored in your workspace.
          </p>
        </div>
        <Button onClick={() => openCreateModal(tab === 'month' ? selectedDateKey : undefined)}>
          <Plus className="h-4 w-4" /> New Meeting
        </Button>
      </div>

      {/* View tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-2">
          {[
            { id: 'month' as const, label: 'Month Grid' },
            { id: 'upcoming' as const, label: `Upcoming (${upcomingMeetings.length})` },
            { id: 'past' as const, label: `Past (${pastMeetings.length})` },
          ].map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={`rounded-lg px-3.5 py-1.5 text-xs font-medium transition-colors ${
                tab === t.id
                  ? 'bg-roasted text-cream-100'
                  : 'border border-taupe/45 bg-surface text-mocha hover:text-espresso'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {tab === 'month' && (
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                setCursorMonth(new Date(today.getFullYear(), today.getMonth(), 1));
                setSelectedDateKey(todayKey);
              }}
            >
              Today
            </Button>
            <button
              onClick={() =>
                setCursorMonth((d) => new Date(d.getFullYear(), d.getMonth() - 1, 1))
              }
              className="rounded-lg border border-taupe/45 bg-surface p-1.5 text-mocha hover:bg-cream-50 hover:text-espresso"
              aria-label="Previous month"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span className="min-w-[140px] text-center text-sm font-semibold text-espresso">
              {cursorMonth.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}
            </span>
            <button
              onClick={() =>
                setCursorMonth((d) => new Date(d.getFullYear(), d.getMonth() + 1, 1))
              }
              className="rounded-lg border border-taupe/45 bg-surface p-1.5 text-mocha hover:bg-cream-50 hover:text-espresso"
              aria-label="Next month"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        )}
      </div>

      {error && <Card className="border-rust/25 bg-rust-light text-xs text-rust">{error}</Card>}

      {loading ? (
        <div className="py-12">
          <Spinner label="Loading calendar…" />
        </div>
      ) : tab === 'month' ? (
        <div className="grid gap-6 lg:grid-cols-3">
          {/* Month Grid */}
          <Card className="p-4 lg:col-span-2">
            <div className="mb-2 grid grid-cols-7 gap-1 text-center text-[11px] font-semibold uppercase tracking-wider text-ink-subtle">
              {WEEKDAYS.map((w) => (
                <div key={w} className="py-1">
                  {w}
                </div>
              ))}
            </div>
            <div className="grid grid-cols-7 gap-1.5">
              {monthDays.map((cell) => {
                const dayMeetings = meetingsByDay[cell.key] || [];
                const isSelected = cell.key === selectedDateKey;
                const isToday = cell.key === todayKey;
                return (
                  <button
                    key={cell.key}
                    type="button"
                    onClick={() => setSelectedDateKey(cell.key)}
                    className={`flex min-h-[76px] flex-col items-start justify-between rounded-xl border p-2 text-left transition-colors ${
                      isSelected
                        ? 'border-burnt bg-burnt-soft/70 ring-1 ring-burnt/40'
                        : cell.inMonth
                        ? 'border-taupe/30 bg-cream-50/70 hover:border-caramel hover:bg-surface'
                        : 'border-transparent bg-transparent text-ink-subtle/60 hover:bg-cream-50/40'
                    }`}
                  >
                    <span
                      className={`inline-flex h-6 w-6 items-center justify-center rounded-full text-xs font-medium ${
                        isToday
                          ? 'bg-burnt text-white'
                          : cell.inMonth
                          ? 'text-espresso'
                          : 'text-ink-subtle/60'
                      }`}
                    >
                      {cell.date.getDate()}
                    </span>
                    {dayMeetings.length > 0 && (
                      <div className="mt-1 w-full space-y-0.5">
                        {dayMeetings.slice(0, 2).map((m) => (
                          <div
                            key={m.id}
                            className="truncate rounded bg-roasted px-1.5 py-0.5 text-[10px] font-medium text-cream-100"
                          >
                            {m.title}
                          </div>
                        ))}
                        {dayMeetings.length > 2 && (
                          <div className="text-[10px] font-medium text-burnt">
                            +{dayMeetings.length - 2} more
                          </div>
                        )}
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          </Card>

          {/* Selected Day Panel */}
          <Card className="flex flex-col justify-between space-y-4">
            <div className="space-y-4">
              <div className="flex items-center justify-between border-b border-line pb-3">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-subtle">
                    Selected Day
                  </p>
                  <h2 className="text-base font-semibold text-ink">
                    {new Date(`${selectedDateKey}T12:00:00`).toLocaleDateString(undefined, {
                      weekday: 'long',
                      month: 'short',
                      day: 'numeric',
                    })}
                  </h2>
                </div>
                <Button size="sm" variant="outline" onClick={() => openCreateModal(selectedDateKey)}>
                  <Plus className="h-3.5 w-3.5" /> Add
                </Button>
              </div>

              {selectedDayMeetings.length === 0 ? (
                <p className="py-6 text-center text-xs text-ink-subtle">
                  No meetings scheduled on this day.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {selectedDayMeetings.map((m) => (
                    <div key={m.id} className="rounded-xl border border-taupe/35 bg-cream-50 p-3 text-xs">
                      <div className="flex items-start justify-between gap-2">
                        <Link to={`/meetings/${m.id}`} className="font-semibold text-ink hover:underline">
                          {m.title}
                        </Link>
                        <Badge variant={m.status === 'completed' ? 'confirmed' : 'cream'}>
                          {m.status}
                        </Badge>
                      </div>
                      <p className="mt-1 text-[11px] text-ink-muted">
                        {formatDateTime(m.scheduled_at)} · {m.duration_minutes} min
                      </p>
                      {m.participant_names.length > 0 && (
                        <p className="mt-1 text-[11px] text-ink-subtle">
                          {m.participant_names.join(', ')}
                        </p>
                      )}
                      <div className="mt-2.5 flex flex-wrap items-center gap-2 border-t border-line pt-2">
                        <Link to={`/prep?meeting=${m.id}`} className="font-medium text-burnt hover:underline">
                          Prepare
                        </Link>
                        <button
                          onClick={() => openEditModal(m)}
                          className="font-medium text-roasted hover:underline"
                        >
                          Edit
                        </button>
                        <button
                          onClick={() => {
                            setDeleteMemories(false);
                            setPendingDelete(m);
                          }}
                          className="font-medium text-rust hover:underline"
                        >
                          Delete
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </Card>
        </div>
      ) : tab === 'upcoming' ? (
        upcomingMeetings.length === 0 ? (
          <EmptyState
            icon={<CalendarDays className="h-5 w-5" />}
            title="No upcoming meetings"
            description="Schedule a meeting to see it here and in your Dashboard."
            action={
              <Button onClick={() => openCreateModal()}>
                <Plus className="h-4 w-4" /> Schedule Meeting
              </Button>
            }
          />
        ) : (
          <div className="space-y-3">{upcomingMeetings.map(renderMeetingRow)}</div>
        )
      ) : pastMeetings.length === 0 ? (
        <EmptyState
          icon={<CalendarDays className="h-5 w-5" />}
          title="No past meetings yet"
          description="Completed or past meetings will appear here with their summaries and action items."
        />
      ) : (
        <div className="space-y-3">{pastMeetings.map(renderMeetingRow)}</div>
      )}

      {/* Create / Edit Meeting Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit meeting' : 'Schedule meeting'}
        description="Stored in your workspace and synced with Dashboard, Upcoming, and Prep Studio."
      >
        <form onSubmit={handleSave} className="space-y-3.5">
          <div>
            <label className="mb-1 block text-xs font-medium text-ink">Title *</label>
            <Input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Q1 Security & Pricing Review"
            />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-ink">Date & time *</label>
              <Input
                type="datetime-local"
                value={scheduledAt}
                onChange={(e) => setScheduledAt(e.target.value)}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-ink">Duration (minutes)</label>
              <Input
                type="number"
                min={5}
                max={480}
                value={duration}
                onChange={(e) => setDuration(Number(e.target.value))}
              />
            </div>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-ink">Participants (comma-separated)</label>
              <Input
                value={participantsText}
                onChange={(e) => setParticipantsText(e.target.value)}
                placeholder="Maya Lin, Jordan Vance"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-ink">Status</label>
              <Select
                value={status}
                onChange={(e) => setStatus(e.target.value as Meeting['status'])}
              >
                <option value="scheduled">Scheduled</option>
                <option value="in_progress">In progress</option>
                <option value="completed">Completed</option>
                <option value="cancelled">Cancelled</option>
              </Select>
            </div>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-ink">Location (optional)</label>
              <Input value={location} onChange={(e) => setLocation(e.target.value)} placeholder="Zoom / Room 4B" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-ink">Meeting link (optional)</label>
              <Input value={meetingLink} onChange={(e) => setMeetingLink(e.target.value)} placeholder="https://…" />
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-ink">Description</label>
            <Textarea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Agenda notes or meeting objective…"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting ? 'Saving…' : editing ? 'Save Changes' : 'Create Meeting'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Delete Confirmation Modal */}
      <Modal
        open={Boolean(pendingDelete)}
        onClose={() => setPendingDelete(null)}
        title="Delete meeting?"
        description={pendingDelete?.title}
      >
        <div className="space-y-4 text-xs text-ink-muted">
          <p className="leading-relaxed">
            Deleting removes the meeting record, summaries, and attached files. Long-term memories extracted from it remain saved unless you check the box below.
          </p>
          <label className="flex items-start gap-2.5 rounded-lg border border-line bg-cream-50 p-3 text-ink">
            <input
              type="checkbox"
              checked={deleteMemories}
              onChange={(e) => setDeleteMemories(e.target.checked)}
              className="mt-0.5 accent-burnt"
            />
            <span>Also delete long-term memories extracted from this meeting</span>
          </label>
          <div className="flex justify-end gap-2">
            <Button variant="outline" size="sm" onClick={() => setPendingDelete(null)}>
              Cancel
            </Button>
            <Button variant="danger" size="sm" onClick={confirmDelete}>
              Delete Meeting
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
