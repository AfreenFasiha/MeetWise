import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Plus, CalendarDays, Wand2, Trash2, Users, Search } from 'lucide-react';
import { api } from '../lib/api';
import { formatDateTime, toDatetimeLocalValue } from '../lib/format';
import { useToast } from '../components/ui/Toast';
import { Button } from '../components/ui/Button';
import { Badge, Card, Input, Select, Textarea } from '../components/ui/Card';
import { EmptyState, Modal, Spinner } from '../components/ui/Modal';
import type { Meeting } from '../types';

export function MeetingsPage({ scope = 'all' }: { scope?: 'all' | 'upcoming' | 'past' }) {
  const { toast } = useToast();
  const [meetings, setMeetings] = useState<Meeting[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [pendingDelete, setPendingDelete] = useState<Meeting | null>(null);
  const [deleteMemories, setDeleteMemories] = useState(false);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [scheduledAt, setScheduledAt] = useState(toDatetimeLocalValue());
  const [duration, setDuration] = useState(30);
  const [location, setLocation] = useState('');
  const [meetingLink, setMeetingLink] = useState('');
  const [participantsText, setParticipantsText] = useState('');
  const [notes, setNotes] = useState('');
  const [status, setStatus] = useState<'scheduled' | 'completed'>('scheduled');
  const [submitting, setSubmitting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.get<{ meetings: Meeting[] }>(`/api/meetings?scope=${scope}`);
      setMeetings(res.meetings);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load meetings');
    } finally {
      setLoading(false);
    }
  }, [scope]);

  useEffect(() => {
    load();
  }, [load]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return meetings.filter((m) => {
      if (statusFilter && m.status !== statusFilter) return false;
      if (!q) return true;
      return (
        m.title.toLowerCase().includes(q) ||
        (m.description || '').toLowerCase().includes(q) ||
        (m.participant_names || []).some((n) => n.toLowerCase().includes(q))
      );
    });
  }, [meetings, searchQuery, statusFilter]);

  const handleCreate = async (e: React.FormEvent) => {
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
      await api.post('/api/meetings', {
        title: title.trim(),
        description: description.trim(),
        scheduled_at: iso,
        duration_minutes: Number(duration) || 30,
        location: location.trim(),
        meeting_link: meetingLink.trim(),
        participant_names,
        notes: notes.trim(),
        status,
      });
      toast('Meeting created.', 'success');
      setModalOpen(false);
      setTitle('');
      setDescription('');
      setLocation('');
      setMeetingLink('');
      setParticipantsText('');
      setNotes('');
      await load();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not create meeting', 'error');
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

  const heading =
    scope === 'upcoming' ? 'Upcoming Meetings' : scope === 'past' ? 'Past Meetings' : 'Meetings';

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-6 md:p-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-editorial text-4xl text-ink">{heading}</h1>
          <p className="mt-1 text-sm text-ink-muted">
            Schedule conversations, attach notes or recordings, and extract persistent memories.
          </p>
        </div>
        <Button onClick={() => setModalOpen(true)}>
          <Plus className="h-4 w-4" /> New Meeting
        </Button>
      </div>

      {/* Scope tabs */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex gap-1.5">
          {[
            { to: '/meetings', label: 'All', active: scope === 'all' },
            { to: '/upcoming', label: 'Upcoming', active: scope === 'upcoming' },
          ].map((t) => (
            <Link
              key={t.to}
              to={t.to}
              className={`rounded-lg px-3.5 py-1.5 text-xs font-medium transition-colors ${
                t.active ? 'bg-roasted text-cream-100' : 'border border-taupe/45 bg-surface text-mocha hover:text-espresso'
              }`}
            >
              {t.label}
            </Link>
          ))}
        </div>
        <div className="flex flex-1 gap-2 sm:max-w-md">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-ink-subtle" />
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search title or participant…"
              className="pl-9 text-xs"
            />
          </div>
          <Select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="w-36 text-xs"
          >
            <option value="">All statuses</option>
            <option value="scheduled">Scheduled</option>
            <option value="in_progress">In progress</option>
            <option value="completed">Completed</option>
            <option value="cancelled">Cancelled</option>
          </Select>
        </div>
      </div>

      {error && (
        <Card className="border-rust/25 bg-rust-light text-xs text-rust">{error}</Card>
      )}

      {loading ? (
        <div className="py-12">
          <Spinner label="Loading meetings…" />
        </div>
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={<CalendarDays className="h-5 w-5" />}
          title={meetings.length === 0 ? `No ${scope === 'upcoming' ? 'upcoming ' : ''}meetings yet` : 'No matching meetings'}
          description={
            meetings.length === 0
              ? 'Create your first meeting to store notes, summarize discussions, extract commitments, and build long-term memory.'
              : 'Try adjusting your search or status filter.'
          }
          action={
            meetings.length === 0 ? (
              <Button onClick={() => setModalOpen(true)}>
                <Plus className="h-4 w-4" /> Schedule Meeting
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {filtered.map((m) => (
            <Card key={m.id} className="flex flex-col justify-between gap-4">
              <div>
                <div className="flex items-start justify-between gap-2">
                  <Link
                    to={`/meetings/${m.id}`}
                    className="text-base font-semibold text-ink hover:underline"
                  >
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
                    {m.is_upcoming && m.status === 'scheduled' ? 'upcoming' : m.status.replace('_', ' ')}
                  </Badge>
                </div>
                <p className="mt-1 text-xs text-ink-muted">
                  {formatDateTime(m.scheduled_at)} · {m.duration_minutes} min
                  {m.location ? ` · ${m.location}` : ''}
                </p>
                {m.participant_names.length > 0 && (
                  <div className="mt-2.5 flex items-center gap-1.5 text-xs text-ink-muted">
                    <Users className="h-3.5 w-3.5 text-ink-subtle" />
                    <span>{m.participant_names.join(', ')}</span>
                  </div>
                )}
                {(m.summary?.summary || m.description) && (
                  <p className="mt-2.5 line-clamp-2 text-xs leading-relaxed text-ink-muted">
                    {m.summary?.summary || m.description}
                  </p>
                )}
              </div>

              <div className="flex items-center justify-between border-t border-line pt-3">
                <div className="flex gap-2">
                  <Link to={`/meetings/${m.id}`}>
                    <Button size="sm" variant="secondary">
                      Open
                    </Button>
                  </Link>
                  <Link to={`/prep?meeting=${m.id}`}>
                    <Button size="sm" variant="ghost">
                      <Wand2 className="h-3.5 w-3.5" /> Prepare
                    </Button>
                  </Link>
                </div>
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
          ))}
        </div>
      )}

      {/* Create Meeting Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Schedule or log a meeting"
        description="Participants are automatically added to your People profiles."
      >
        <form onSubmit={handleCreate} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-medium text-ink">Title *</label>
            <Input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Acme Security Discovery Call"
            />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-ink">Date & time</label>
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
                onChange={(e) => setStatus(e.target.value as 'scheduled' | 'completed')}
              >
                <option value="scheduled">Scheduled</option>
                <option value="completed">Completed</option>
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
            <label className="mb-1 block text-xs font-medium text-ink">Description / Objective</label>
            <Input
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Align on scope, risks, and implementation timeline"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-ink">Meeting notes (optional)</label>
            <Textarea
              rows={4}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Paste conversation notes or key points here…"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting ? 'Saving…' : 'Create Meeting'}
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
            Deleting removes the meeting record, summaries, and attached files. Long-term memories extracted from it remain saved unless you choose to remove them as well.
          </p>
          <label className="flex items-start gap-2.5 rounded-lg border border-line bg-cream-50 p-3 text-ink">
            <input
              type="checkbox"
              checked={deleteMemories}
              onChange={(e) => setDeleteMemories(e.target.checked)}
              className="mt-0.5 accent-rust"
            />
            <span>Also delete long-term memories extracted from this meeting</span>
          </label>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" size="sm" onClick={() => setPendingDelete(null)}>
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
