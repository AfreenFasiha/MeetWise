import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckSquare, Plus, Trash2, AlertCircle, Pencil, Search } from 'lucide-react';
import { api } from '../lib/api';
import { formatDate } from '../lib/format';
import { useToast } from '../components/ui/Toast';
import { Button } from '../components/ui/Button';
import { Badge, Card, Input, Select, Textarea } from '../components/ui/Card';
import { EmptyState, Modal, Spinner } from '../components/ui/Modal';
import type { Meeting, TaskItem } from '../types';

export function TasksPage() {
  const { toast } = useToast();
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [meetings, setMeetings] = useState<Meeting[]>([]);
  const [counts, setCounts] = useState({ total: 0, pending: 0, completed: 0, missed: 0, overdue: 0 });
  const [filter, setFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<TaskItem | null>(null);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [owner, setOwner] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [priority, setPriority] = useState<'low' | 'medium' | 'high'>('medium');
  const [meetingId, setMeetingId] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const qs = filter === 'all' ? '' : `?status=${filter}`;
      const [tRes, mRes] = await Promise.all([
        api.get<{ tasks: TaskItem[]; counts: typeof counts }>(`/api/tasks${qs}`),
        api.get<{ meetings: Meeting[] }>('/api/meetings'),
      ]);
      setTasks(tRes.tasks);
      setCounts(tRes.counts);
      setMeetings(mRes.meetings);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load tasks');
    } finally {
      setLoading(false);
    }
  }, [filter]);

  useEffect(() => {
    load();
  }, [load]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return tasks;
    return tasks.filter(
      (t) =>
        t.title.toLowerCase().includes(q) ||
        (t.owner || '').toLowerCase().includes(q) ||
        (t.description || '').toLowerCase().includes(q)
    );
  }, [tasks, search]);

  const resetForm = () => {
    setTitle(''); setDescription(''); setOwner(''); setDueDate(''); setPriority('medium'); setMeetingId('');
    setEditing(null);
  };

  const openEdit = (t: TaskItem) => {
    setEditing(t);
    setTitle(t.title);
    setDescription(t.description || '');
    setOwner(t.owner || '');
    setDueDate(t.due_date ? t.due_date.slice(0, 10) : '');
    setPriority(t.priority);
    setMeetingId(t.meeting_id || '');
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    const payload = {
      title: title.trim(),
      description: description.trim(),
      owner: owner.trim(),
      due_date: dueDate || null,
      priority,
      meeting_id: meetingId || null,
    };
    try {
      if (editing) {
        await api.patch(`/api/tasks/${editing.id}`, payload);
        toast('Commitment updated.', 'success');
      } else {
        await api.post('/api/tasks', payload);
        toast('Commitment added.', 'success');
      }
      setModalOpen(false);
      resetForm();
      await load();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not save task', 'error');
    }
  };

  const updateStatus = async (t: TaskItem, status: 'pending' | 'completed' | 'missed') => {
    try {
      await api.patch(`/api/tasks/${t.id}`, { status });
      await load();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Update failed', 'error');
    }
  };

  const deleteTask = async (id: string) => {
    try {
      await api.delete(`/api/tasks/${id}`);
      toast('Task deleted.', 'info');
      await load();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Delete failed', 'error');
    }
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6 p-6 md:p-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-editorial text-4xl text-ink">Tasks & Commitments</h1>
          <p className="mt-1 text-sm text-ink-muted">
            Track promises made in meetings and conversations before the next check-in.
          </p>
        </div>
        <Button
          onClick={() => {
            resetForm();
            setModalOpen(true);
          }}
        >
          <Plus className="h-4 w-4" /> New Commitment
        </Button>
      </div>

      {/* Filters & Search */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap gap-2">
          {[
            { id: 'all', label: `All (${counts.total})` },
            { id: 'pending', label: `Pending (${counts.pending})` },
            { id: 'overdue', label: `Overdue (${counts.overdue})` },
            { id: 'missed', label: `Missed (${counts.missed})` },
            { id: 'completed', label: `Completed (${counts.completed})` },
          ].map((f) => (
            <button
              key={f.id}
              onClick={() => setFilter(f.id)}
              className={`rounded-lg px-3.5 py-1.5 text-xs font-medium transition-colors ${
                filter === f.id ? 'bg-roasted text-cream-100' : 'border border-taupe/45 bg-surface text-mocha hover:text-espresso'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
        <div className="relative sm:w-64">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-ink-subtle" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search tasks or owner…"
            className="pl-9 text-xs"
          />
        </div>
      </div>

      {error && <Card className="border-rust/25 bg-rust-light text-xs text-rust">{error}</Card>}

      {loading ? (
        <Spinner label="Loading tasks…" />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={<CheckSquare className="h-5 w-5" />}
          title="No tasks in this view"
          description="Commitments extracted from meeting analysis appear here automatically, or add one manually."
        />
      ) : (
        <div className="space-y-2.5">
          {filtered.map((t) => (
            <Card key={t.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
              <div className="flex min-w-0 flex-1 items-start gap-3">
                <input
                  type="checkbox"
                  checked={t.status === 'completed'}
                  onChange={() => updateStatus(t, t.status === 'completed' ? 'pending' : 'completed')}
                  className="mt-1 accent-burnt"
                />
                <div className="min-w-0">
                  <p className={`text-sm font-medium ${t.status === 'completed' ? 'text-ink-subtle line-through' : 'text-ink'}`}>
                    {t.title}
                  </p>
                  <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-ink-subtle">
                    <Badge variant={t.priority === 'high' ? 'danger' : 'cream'}>{t.priority}</Badge>
                    {t.is_overdue && (
                      <Badge variant="danger">
                        <AlertCircle className="h-3 w-3" /> overdue
                      </Badge>
                    )}
                    {t.status === 'missed' && <Badge variant="danger">missed</Badge>}
                    {t.owner && <span>Owner: {t.owner}</span>}
                    {t.due_date && <span>Due: {formatDate(t.due_date)}</span>}
                    {t.meeting_id && (
                      <Link to={`/meetings/${t.meeting_id}`} className="text-sage hover:underline">
                        View meeting
                      </Link>
                    )}
                    <span>Source: {t.source_type}</span>
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                {t.status === 'pending' && (
                  <Button size="sm" variant="ghost" onClick={() => updateStatus(t, 'missed')}>
                    Mark missed
                  </Button>
                )}
                <button
                  onClick={() => openEdit(t)}
                  className="rounded p-1.5 text-ink-subtle hover:bg-cream-100 hover:text-ink"
                  aria-label="Edit task"
                >
                  <Pencil className="h-3.5 w-3.5" />
                </button>
                <button
                  onClick={() => deleteTask(t.id)}
                  className="rounded p-1.5 text-ink-subtle hover:bg-rust-light hover:text-rust"
                  aria-label="Delete task"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </Card>
          ))}
        </div>
      )}

      <Modal
        open={modalOpen}
        onClose={() => {
          setModalOpen(false);
          resetForm();
        }}
        title={editing ? 'Edit commitment' : 'Create commitment or task'}
      >
        <form onSubmit={handleSave} className="space-y-3">
          <Input placeholder="What needs to be delivered? *" value={title} onChange={(e) => setTitle(e.target.value)} />
          <Textarea rows={2} placeholder="Details / notes (optional)" value={description} onChange={(e) => setDescription(e.target.value)} />
          <div className="grid grid-cols-2 gap-3">
            <Input placeholder="Owner" value={owner} onChange={(e) => setOwner(e.target.value)} />
            <Input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Select value={priority} onChange={(e) => setPriority(e.target.value as 'low' | 'medium' | 'high')}>
              <option value="high">High priority</option>
              <option value="medium">Medium priority</option>
              <option value="low">Low priority</option>
            </Select>
            <Select value={meetingId} onChange={(e) => setMeetingId(e.target.value)}>
              <option value="">No linked meeting</option>
              {meetings.map((m) => (
                <option key={m.id} value={m.id}>{m.title}</option>
              ))}
            </Select>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setModalOpen(false)}>Cancel</Button>
            <Button type="submit">{editing ? 'Save Changes' : 'Add Task'}</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
