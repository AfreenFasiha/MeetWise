import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  Users,
  Plus,
  Trash2,
  Building2,
  BrainCircuit,
  CalendarDays,
  CheckSquare,
  Pencil,
  Wand2,
  Search,
} from 'lucide-react';
import { api } from '../lib/api';
import { formatDate } from '../lib/format';
import { useToast } from '../components/ui/Toast';
import { Button } from '../components/ui/Button';
import { Badge, Card, Input, Textarea } from '../components/ui/Card';
import { EmptyState, Modal, Spinner } from '../components/ui/Modal';
import type { Meeting, MemoryRecord, Participant, TaskItem } from '../types';

export function PeoplePage() {
  const [params] = useSearchParams();
  const { toast } = useToast();
  const [people, setPeople] = useState<Participant[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<{
    participant: Participant;
    meetings: Meeting[];
    tasks: TaskItem[];
    memories: MemoryRecord[];
  } | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Participant | null>(null);

  const [name, setName] = useState('');
  const [role, setRole] = useState('');
  const [org, setOrg] = useState('');
  const [email, setEmail] = useState('');
  const [concerns, setConcerns] = useState('');
  const [preferences, setPreferences] = useState('');
  const [notes, setNotes] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get<{ participants: Participant[] }>('/api/participants');
      setPeople(res.participants);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to load participants', 'error');
    } finally {
      setLoading(false);
    }
  }, [toast]);

  const openProfile = useCallback(
    async (id: string) => {
      try {
        const res = await api.get<{
          participant: Participant;
          meetings: Meeting[];
          tasks: TaskItem[];
          memories: MemoryRecord[];
        }>(`/api/participants/${id}`);
        setSelected(res);
      } catch (err) {
        toast(err instanceof Error ? err.message : 'Could not load profile', 'error');
      }
    },
    [toast]
  );

  useEffect(() => {
    load();
    const idParam = params.get('id');
    if (idParam) openProfile(idParam);
  }, [load, openProfile, params]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return people;
    return people.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        (p.role || '').toLowerCase().includes(q) ||
        (p.organization || '').toLowerCase().includes(q)
    );
  }, [people, search]);

  const resetForm = () => {
    setName(''); setRole(''); setOrg(''); setEmail(''); setConcerns(''); setPreferences(''); setNotes('');
    setEditing(null);
  };

  const openEditModal = (p: Participant) => {
    setEditing(p);
    setName(p.name);
    setRole(p.role || '');
    setOrg(p.organization || '');
    setEmail(p.email || '');
    setConcerns((p.concerns || []).join(', '));
    setPreferences((p.preferences || []).join(', '));
    setNotes(p.notes || '');
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    const payload = {
      name: name.trim(),
      role: role.trim(),
      organization: org.trim(),
      email: email.trim(),
      concerns: concerns.split(',').map((s) => s.trim()).filter(Boolean),
      preferences: preferences.split(',').map((s) => s.trim()).filter(Boolean),
      notes: notes.trim(),
    };
    try {
      if (editing) {
        await api.patch(`/api/participants/${editing.id}`, payload);
        toast('Participant profile updated.', 'success');
        await openProfile(editing.id);
      } else {
        await api.post('/api/participants', payload);
        toast('Participant profile created.', 'success');
      }
      setModalOpen(false);
      resetForm();
      await load();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Save failed', 'error');
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await api.delete(`/api/participants/${id}`);
      toast('Participant removed.', 'info');
      if (selected?.participant.id === id) setSelected(null);
      await load();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Delete failed', 'error');
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-6 md:p-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-editorial text-4xl text-ink">People</h1>
          <p className="mt-1 text-sm text-ink-muted">
            Participant histories, stated concerns, preferences, and open commitments—no unsupported profiling.
          </p>
        </div>
        <Button
          onClick={() => {
            resetForm();
            setModalOpen(true);
          }}
        >
          <Plus className="h-4 w-4" /> Add Participant
        </Button>
      </div>

      <div className="relative max-w-sm">
        <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-ink-subtle" />
        <Input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search people by name or org…"
          className="pl-9 text-xs"
        />
      </div>

      {loading ? (
        <Spinner label="Loading participants…" />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={<Users className="h-5 w-5" />}
          title="No participants found"
          description="Participants are created automatically when you schedule a meeting, or you can add profiles here."
          action={<Button onClick={() => setModalOpen(true)}><Plus className="h-4 w-4" /> Add Participant</Button>}
        />
      ) : (
        <div className="grid gap-6 lg:grid-cols-3">
          <div className="space-y-3 lg:col-span-1">
            {filtered.map((p) => (
              <button
                key={p.id}
                onClick={() => openProfile(p.id)}
                className={`w-full rounded-xl border p-4 text-left transition-colors ${
                  selected?.participant.id === p.id
                    ? 'border-burnt/60 bg-surface ring-1 ring-burnt/20 shadow-soft'
                    : 'border-taupe/35 bg-surface hover:bg-cream-50'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-sm font-semibold text-ink">{p.name}</p>
                    <p className="mt-0.5 text-xs text-ink-muted">
                      {[p.role, p.organization].filter(Boolean).join(' · ') || 'No role added'}
                    </p>
                  </div>
                  <Badge variant="cream">{p.meeting_count || 0} mtgs</Badge>
                </div>
                {(p.open_commitments || 0) > 0 && (
                  <p className="mt-2 text-[11px] font-medium text-amberink">
                    {p.open_commitments} open commitment(s)
                  </p>
                )}
              </button>
            ))}
          </div>

          <div className="lg:col-span-2">
            {selected ? (
              <Card className="space-y-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="font-editorial text-3xl text-ink">{selected.participant.name}</h2>
                    <p className="mt-1 flex items-center gap-1.5 text-xs text-ink-muted">
                      <Building2 className="h-3.5 w-3.5" />
                      {[selected.participant.role, selected.participant.organization, selected.participant.email]
                        .filter(Boolean)
                        .join(' · ') || 'Details not specified'}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Link to={`/prep?participant=${selected.participant.id}`}>
                      <Button size="sm" variant="secondary">
                        <Wand2 className="h-3.5 w-3.5" /> Prepare Meeting
                      </Button>
                    </Link>
                    <Button size="sm" variant="secondary" onClick={() => openEditModal(selected.participant)}>
                      <Pencil className="h-3.5 w-3.5" /> Edit
                    </Button>
                    <Button
                      size="sm"
                      variant="danger"
                      onClick={() => handleDelete(selected.participant.id)}
                      aria-label="Delete participant"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>

                {selected.participant.notes && (
                  <p className="rounded-lg bg-cream-50 p-3 text-xs leading-relaxed text-ink-muted">
                    {selected.participant.notes}
                  </p>
                )}

                {(selected.participant.concerns?.length > 0 || selected.participant.preferences?.length > 0) && (
                  <div className="grid gap-4 sm:grid-cols-2">
                    {selected.participant.concerns?.length > 0 && (
                      <div>
                        <p className="mb-1.5 text-xs font-semibold text-rust">Stated Concerns</p>
                        <div className="flex flex-wrap gap-1.5">
                          {selected.participant.concerns.map((c, i) => (
                            <Badge key={i} variant="danger">{c}</Badge>
                          ))}
                        </div>
                      </div>
                    )}
                    {selected.participant.preferences?.length > 0 && (
                      <div>
                        <p className="mb-1.5 text-xs font-semibold text-sage">Preferences</p>
                        <div className="flex flex-wrap gap-1.5">
                          {selected.participant.preferences.map((pr, i) => (
                            <Badge key={i} variant="confirmed">{pr}</Badge>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                <div>
                  <h3 className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-ink-subtle">
                    <BrainCircuit className="h-3.5 w-3.5 text-sage" /> Remembered Context ({selected.memories.length})
                  </h3>
                  {selected.memories.length === 0 ? (
                    <p className="text-xs text-ink-subtle">No memories linked to this participant yet.</p>
                  ) : (
                    <div className="space-y-2 text-xs">
                      {selected.memories.map((m) => (
                        <div key={m.id} className="rounded-lg border border-line bg-canvas p-2.5">
                          <p className="text-ink">{m.content}</p>
                          <p className="mt-1 text-[10px] text-ink-subtle">{m.source_label} · {m.confidence}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div>
                  <h3 className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-ink-subtle">
                    <CheckSquare className="h-3.5 w-3.5 text-amberink" /> Commitments & Tasks ({selected.tasks.length})
                  </h3>
                  {selected.tasks.length === 0 ? (
                    <p className="text-xs text-ink-subtle">No tasks linked to this participant.</p>
                  ) : (
                    <div className="space-y-1.5 text-xs">
                      {selected.tasks.map((t) => (
                        <div key={t.id} className="flex items-center justify-between rounded-lg border border-line px-3 py-2">
                          <span className={t.status === 'completed' ? 'text-ink-subtle line-through' : 'text-ink'}>
                            {t.title}
                          </span>
                          <Badge variant={t.status === 'completed' ? 'confirmed' : t.status === 'missed' ? 'danger' : 'cream'}>
                            {t.status}
                          </Badge>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div>
                  <h3 className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-ink-subtle">
                    <CalendarDays className="h-3.5 w-3.5" /> Meeting History ({selected.meetings.length})
                  </h3>
                  {selected.meetings.length === 0 ? (
                    <p className="text-xs text-ink-subtle">No meetings yet.</p>
                  ) : (
                    <div className="space-y-1.5 text-xs">
                      {selected.meetings.map((m) => (
                        <Link
                          key={m.id}
                          to={`/meetings/${m.id}`}
                          className="flex items-center justify-between rounded-lg border border-line px-3 py-2 hover:bg-cream-50"
                        >
                          <span className="font-medium text-ink">{m.title}</span>
                          <span className="text-ink-subtle">{formatDate(m.scheduled_at)}</span>
                        </Link>
                      ))}
                    </div>
                  )}
                </div>
              </Card>
            ) : (
              <Card className="py-16 text-center text-xs text-ink-subtle">
                Select a participant to inspect their meeting history, concerns, and commitments.
              </Card>
            )}
          </div>
        </div>
      )}

      <Modal
        open={modalOpen}
        onClose={() => {
          setModalOpen(false);
          resetForm();
        }}
        title={editing ? 'Edit participant profile' : 'Add participant profile'}
      >
        <form onSubmit={handleSave} className="space-y-3">
          <Input placeholder="Full name *" value={name} onChange={(e) => setName(e.target.value)} />
          <div className="grid grid-cols-2 gap-3">
            <Input placeholder="Role" value={role} onChange={(e) => setRole(e.target.value)} />
            <Input placeholder="Organization" value={org} onChange={(e) => setOrg(e.target.value)} />
          </div>
          <Input placeholder="Email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          <Input placeholder="Known concerns (comma-separated)" value={concerns} onChange={(e) => setConcerns(e.target.value)} />
          <Input placeholder="Preferences (comma-separated)" value={preferences} onChange={(e) => setPreferences(e.target.value)} />
          <Textarea rows={2} placeholder="Notes" value={notes} onChange={(e) => setNotes(e.target.value)} />
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setModalOpen(false)}>Cancel</Button>
            <Button type="submit">{editing ? 'Save Changes' : 'Save Profile'}</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
