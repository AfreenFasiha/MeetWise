import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  BrainCircuit,
  Plus,
  Search,
  Sparkles,
  Trash2,
  CheckCircle2,
  AlertTriangle,
  Pencil,
  RefreshCw,
} from 'lucide-react';
import { api } from '../lib/api';
import { formatDate } from '../lib/format';
import { useToast } from '../components/ui/Toast';
import { Button } from '../components/ui/Button';
import { Badge, Card, Input, Select, Textarea } from '../components/ui/Card';
import { EmptyState, Modal, Spinner } from '../components/ui/Modal';
import type { MemoryRecord, MemoryStatus } from '../types';

const CATEGORIES = [
  'fact',
  'decision',
  'commitment',
  'concern',
  'requirement',
  'preference',
  'participant',
  'unresolved',
  'topic',
  'context',
];

export function MemoryPage() {
  const { toast } = useToast();
  const [memories, setMemories] = useState<MemoryRecord[]>([]);
  const [status, setStatus] = useState<MemoryStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  const [confidence, setConfidence] = useState('');
  const [sourceType, setSourceType] = useState('');
  const [reflectQuery, setReflectQuery] = useState('');
  const [reflection, setReflection] = useState('');
  const [reflecting, setReflecting] = useState(false);

  const [addOpen, setAddOpen] = useState(false);
  const [newContent, setNewContent] = useState('');
  const [newCategory, setNewCategory] = useState('fact');
  const [newConfidence, setNewConfidence] = useState<'confirmed' | 'inferred'>('confirmed');
  const [newParticipants, setNewParticipants] = useState('');

  // Edit / curate modal
  const [editing, setEditing] = useState<MemoryRecord | null>(null);
  const [editContent, setEditContent] = useState('');
  const [editCategory, setEditCategory] = useState('fact');
  const [editConfidence, setEditConfidence] = useState<'confirmed' | 'inferred'>('confirmed');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams();
      if (category) params.set('category', category);
      if (confidence) params.set('confidence', confidence);
      if (sourceType) params.set('source_type', sourceType);
      if (search.trim()) params.set('search', search.trim());
      const res = await api.get<{ memories: MemoryRecord[]; memory_status: MemoryStatus }>(
        `/api/memories?${params.toString()}`
      );
      setMemories(res.memories);
      setStatus(res.memory_status);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load memories');
    } finally {
      setLoading(false);
    }
  }, [category, confidence, sourceType, search]);

  useEffect(() => {
    load();
  }, [load]);

  const handleReflect = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reflectQuery.trim()) return;
    setReflecting(true);
    try {
      const res = await api.post<{ answer: string; provider: string }>('/api/memories/reflect', {
        query: reflectQuery.trim(),
      });
      setReflection(res.answer);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Recall reflection failed', 'error');
    } finally {
      setReflecting(false);
    }
  };

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newContent.trim()) return;
    try {
      await api.post('/api/memories', {
        content: newContent.trim(),
        category: newCategory,
        confidence: newConfidence,
        participant_names: newParticipants
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
      });
      toast('Memory saved.', 'success');
      setAddOpen(false);
      setNewContent('');
      setNewParticipants('');
      await load();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Save failed', 'error');
    }
  };

  const openEdit = (m: MemoryRecord) => {
    setEditing(m);
    setEditContent(m.content);
    setEditCategory(m.category);
    setEditConfidence(m.confidence === 'inferred' ? 'inferred' : 'confirmed');
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing || !editContent.trim()) return;
    try {
      await api.patch(`/api/memories/${editing.id}`, {
        content: editContent.trim(),
        category: editCategory,
        confidence: editConfidence,
      });
      toast('Memory updated.', 'success');
      setEditing(null);
      await load();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Update failed', 'error');
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await api.delete(`/api/memories/${id}`);
      toast('Memory deleted.', 'info');
      await load();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Delete failed', 'error');
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-6 md:p-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium uppercase tracking-wider text-sage">Long-Term Context Layer</p>
          <h1 className="font-editorial mt-1 text-4xl text-ink">AI Memory</h1>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            {status && (
              <Badge variant={status.live_hindsight ? 'confirmed' : 'warning'}>
                {status.live_hindsight ? (
                  <CheckCircle2 className="h-3 w-3" />
                ) : (
                  <AlertTriangle className="h-3 w-3" />
                )}
                {status.label}
              </Badge>
            )}
          </div>
        </div>
        <div className="flex gap-2">
          <Button variant="secondary" size="sm" onClick={load}>
            <RefreshCw className="h-3.5 w-3.5" /> Refresh
          </Button>
          <Button onClick={() => setAddOpen(true)}>
            <Plus className="h-4 w-4" /> Add Memory
          </Button>
        </div>
      </div>

      {/* Reflect / Recall query */}
      <Card className="bg-cream-50/70">
        <form onSubmit={handleReflect} className="flex flex-col gap-3 sm:flex-row">
          <Input
            value={reflectQuery}
            onChange={(e) => setReflectQuery(e.target.value)}
            placeholder="Ask your memory bank: e.g. What did the client worry about regarding security or timeline?"
            className="bg-surface"
          />
          <Button type="submit" disabled={reflecting}>
            <Sparkles className="h-4 w-4" /> {reflecting ? 'Recalling…' : 'Recall & Reflect'}
          </Button>
        </form>
        {reflection && (
          <div className="mt-4 whitespace-pre-wrap rounded-xl border border-line bg-surface p-4 text-xs leading-relaxed text-ink">
            {reflection}
          </div>
        )}
      </Card>

      {/* Filters */}
      <div className="grid gap-3 sm:grid-cols-4">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-ink-subtle" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search memories…"
            className="pl-9"
          />
        </div>
        <Select value={category} onChange={(e) => setCategory(e.target.value)}>
          <option value="">All categories</option>
          {CATEGORIES.map((c) => (
            <option key={c} value={c}>{c}</option>
          ))}
        </Select>
        <Select value={confidence} onChange={(e) => setConfidence(e.target.value)}>
          <option value="">Confirmed & Inferred</option>
          <option value="confirmed">Confirmed only</option>
          <option value="inferred">Inferred only</option>
        </Select>
        <Select value={sourceType} onChange={(e) => setSourceType(e.target.value)}>
          <option value="">All origins</option>
          <option value="meeting">From Meetings</option>
          <option value="session">From Chats</option>
          <option value="manual">Manual Notes</option>
        </Select>
      </div>

      {error && <Card className="border-rust/25 bg-rust-light text-xs text-rust">{error}</Card>}

      {loading ? (
        <Spinner label="Loading memories…" />
      ) : memories.length === 0 ? (
        <EmptyState
          icon={<BrainCircuit className="h-5 w-5" />}
          title="No memories found"
          description="Analyze meeting notes, chat with MeetMind AI, or add a confirmed fact manually to build cross-session context."
          action={
            <Button onClick={() => setAddOpen(true)}>
              <Plus className="h-4 w-4" /> Add Memory
            </Button>
          }
        />
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {memories.map((m) => (
            <Card key={m.id} className="flex flex-col justify-between gap-3 p-4">
              <div>
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap gap-1.5">
                    <Badge variant="cream">{m.category}</Badge>
                    <Badge variant={m.confidence === 'confirmed' ? 'confirmed' : 'inferred'}>
                      {m.confidence}
                    </Badge>
                    <Badge variant={m.live_hindsight ? 'confirmed' : 'neutral'}>
                      {m.live_hindsight ? 'Hindsight' : 'Local fallback'}
                    </Badge>
                  </div>
                  <div className="flex gap-1">
                    <button
                      onClick={() => openEdit(m)}
                      className="rounded p-1 text-ink-subtle hover:bg-cream-100 hover:text-ink"
                      aria-label="Edit memory"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      onClick={() => handleDelete(m.id)}
                      className="rounded p-1 text-ink-subtle hover:bg-rust-light hover:text-rust"
                      aria-label="Delete memory"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
                <p className="text-sm leading-relaxed text-ink">{m.content}</p>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-2 text-[11px] text-ink-subtle">
                <span>
                  Origin:{' '}
                  {m.source_type === 'meeting' && m.source_id ? (
                    <Link to={`/meetings/${m.source_id}`} className="font-medium text-sage hover:underline">
                      {m.source_label}
                    </Link>
                  ) : m.source_type === 'session' && m.source_id ? (
                    <Link to={`/chat/${m.source_id}`} className="font-medium text-sage hover:underline">
                      {m.source_label}
                    </Link>
                  ) : (
                    <span>{m.source_label || 'Manual'}</span>
                  )}
                </span>
                <span>{formatDate(m.created_at)}</span>
              </div>
            </Card>
          ))}
        </div>
      )}

      {/* Add Memory Modal */}
      <Modal open={addOpen} onClose={() => setAddOpen(false)} title="Save a long-term memory">
        <form onSubmit={handleAdd} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-medium text-ink">Memory content *</label>
            <Textarea
              rows={3}
              value={newContent}
              onChange={(e) => setNewContent(e.target.value)}
              placeholder="e.g. Client prefers SOC 2 evidence before signing the contract."
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-ink">Category</label>
              <Select value={newCategory} onChange={(e) => setNewCategory(e.target.value)}>
                {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
              </Select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-ink">Confidence</label>
              <Select
                value={newConfidence}
                onChange={(e) => setNewConfidence(e.target.value as 'confirmed' | 'inferred')}
              >
                <option value="confirmed">Confirmed</option>
                <option value="inferred">Inferred</option>
              </Select>
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-ink">Participants (comma-separated)</label>
            <Input
              value={newParticipants}
              onChange={(e) => setNewParticipants(e.target.value)}
              placeholder="Maya Lin"
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setAddOpen(false)}>Cancel</Button>
            <Button type="submit">Save Memory</Button>
          </div>
        </form>
      </Modal>

      {/* Edit / Curate Memory Modal */}
      <Modal open={Boolean(editing)} onClose={() => setEditing(null)} title="Edit & curate memory">
        <form onSubmit={handleSaveEdit} className="space-y-4">
          <Textarea
            rows={3}
            value={editContent}
            onChange={(e) => setEditContent(e.target.value)}
          />
          <div className="grid grid-cols-2 gap-3">
            <Select value={editCategory} onChange={(e) => setEditCategory(e.target.value)}>
              {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
            </Select>
            <Select
              value={editConfidence}
              onChange={(e) => setEditConfidence(e.target.value as 'confirmed' | 'inferred')}
            >
              <option value="confirmed">Confirmed</option>
              <option value="inferred">Inferred</option>
            </Select>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setEditing(null)}>Cancel</Button>
            <Button type="submit">Save Changes</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
