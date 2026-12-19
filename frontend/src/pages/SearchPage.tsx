import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Search, MessageSquare, CalendarDays, Users, CheckSquare, BrainCircuit, FileText, X } from 'lucide-react';
import { api } from '../lib/api';
import { formatDate } from '../lib/format';
import { useToast } from '../components/ui/Toast';
import { Button } from '../components/ui/Button';
import { Badge, Card, Input } from '../components/ui/Card';
import type { ChatSession, Meeting, MeetingSummary, MemoryRecord, Participant, TaskItem } from '../types';

interface SearchResults {
  query: string;
  sessions: ChatSession[];
  meetings: Meeting[];
  participants: Participant[];
  tasks: TaskItem[];
  decisions_and_points: MeetingSummary[];
  memories: MemoryRecord[];
}

export function SearchPage() {
  const { toast } = useToast();
  const [query, setQuery] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [results, setResults] = useState<SearchResults | null>(null);
  const [searching, setSearching] = useState(false);

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    setSearching(true);
    try {
      const params = new URLSearchParams();
      if (query.trim()) params.set('q', query.trim());
      if (dateFrom) params.set('date_from', dateFrom);
      if (dateTo) params.set('date_to', dateTo);
      const res = await api.get<SearchResults>(`/api/search?${params.toString()}`);
      setResults(res);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Search failed', 'error');
    } finally {
      setSearching(false);
    }
  };

  const clearFilters = () => {
    setQuery('');
    setDateFrom('');
    setDateTo('');
    setResults(null);
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6 p-6 md:p-8">
      <div>
        <h1 className="font-editorial text-4xl text-ink">Global Search</h1>
        <p className="mt-1 text-sm text-ink-muted">
          Search across conversations, meetings, participants, commitments, and historical memories.
        </p>
      </div>

      <Card>
        <form onSubmit={handleSearch} className="grid gap-3 md:grid-cols-4">
          <div className="relative md:col-span-2">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-ink-subtle" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search security, timeline, client name…"
              className="pl-9"
            />
          </div>
          <Input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} aria-label="From date" />
          <div className="flex gap-2">
            <Input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} aria-label="To date" />
            <Button type="submit" disabled={searching}>
              {searching ? '…' : 'Search'}
            </Button>
            {(query || dateFrom || dateTo) && (
              <Button type="button" variant="ghost" onClick={clearFilters} aria-label="Clear filters">
                <X className="h-4 w-4" />
              </Button>
            )}
          </div>
        </form>
      </Card>

      {results && (
        <div className="space-y-5">
          {results.memories.length > 0 && (
            <Card>
              <h2 className="mb-3 flex items-center gap-1.5 text-sm font-semibold text-ink">
                <BrainCircuit className="h-4 w-4 text-sage" /> Memories ({results.memories.length})
              </h2>
              <div className="space-y-2 text-xs">
                {results.memories.map((m) => (
                  <div key={m.id} className="rounded-lg border border-line bg-canvas p-3">
                    <div className="mb-1 flex gap-1.5">
                      <Badge variant="cream">{m.category}</Badge>
                      <Badge variant={m.confidence === 'confirmed' ? 'confirmed' : 'inferred'}>{m.confidence}</Badge>
                    </div>
                    <p className="text-ink">{m.content}</p>
                    <p className="mt-1 text-[10px] text-ink-subtle">{m.source_label} · {formatDate(m.created_at)}</p>
                  </div>
                ))}
              </div>
            </Card>
          )}

          {results.meetings.length > 0 && (
            <Card>
              <h2 className="mb-3 flex items-center gap-1.5 text-sm font-semibold text-ink">
                <CalendarDays className="h-4 w-4" /> Meetings ({results.meetings.length})
              </h2>
              <div className="space-y-2 text-xs">
                {results.meetings.map((m) => (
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
            </Card>
          )}

          {results.sessions.length > 0 && (
            <Card>
              <h2 className="mb-3 flex items-center gap-1.5 text-sm font-semibold text-ink">
                <MessageSquare className="h-4 w-4" /> Conversations ({results.sessions.length})
              </h2>
              <div className="space-y-2 text-xs">
                {results.sessions.map((s) => (
                  <Link
                    key={s.id}
                    to={`/chat/${s.id}`}
                    className="flex items-center justify-between rounded-lg border border-line px-3 py-2 hover:bg-cream-50"
                  >
                    <span className="font-medium text-ink">{s.title}</span>
                    <span className="text-ink-subtle">{formatDate(s.updated_at)}</span>
                  </Link>
                ))}
              </div>
            </Card>
          )}

          {results.tasks.length > 0 && (
            <Card>
              <h2 className="mb-3 flex items-center gap-1.5 text-sm font-semibold text-ink">
                <CheckSquare className="h-4 w-4" /> Tasks & Commitments ({results.tasks.length})
              </h2>
              <div className="space-y-2 text-xs">
                {results.tasks.map((t) => (
                  <div key={t.id} className="flex items-center justify-between rounded-lg border border-line px-3 py-2">
                    <span className="text-ink">{t.title}</span>
                    <Badge variant={t.status === 'completed' ? 'confirmed' : 'cream'}>{t.status}</Badge>
                  </div>
                ))}
              </div>
            </Card>
          )}

          {results.participants.length > 0 && (
            <Card>
              <h2 className="mb-3 flex items-center gap-1.5 text-sm font-semibold text-ink">
                <Users className="h-4 w-4" /> Participants ({results.participants.length})
              </h2>
              <div className="flex flex-wrap gap-2">
                {results.participants.map((p) => (
                  <Link key={p.id} to="/people" className="rounded-full border border-line bg-cream-50 px-3 py-1 text-xs text-ink hover:bg-cream-100">
                    {p.name}
                  </Link>
                ))}
              </div>
            </Card>
          )}

          {results.decisions_and_points && results.decisions_and_points.length > 0 && (
            <Card>
              <h2 className="mb-3 flex items-center gap-1.5 text-sm font-semibold text-ink">
                <FileText className="h-4 w-4 text-ink-muted" /> Previous Discussion Points & Decisions ({results.decisions_and_points.length})
              </h2>
              <div className="space-y-2 text-xs">
                {results.decisions_and_points.map((s) => (
                  <Link
                    key={s.id}
                    to={`/meetings/${s.meeting_id}`}
                    className="block rounded-lg border border-line bg-canvas p-3 hover:bg-cream-50"
                  >
                    <p className="text-ink">{s.summary}</p>
                    {s.decisions?.length > 0 && (
                      <p className="mt-1 text-[11px] text-sage">Decisions: {s.decisions.join(' · ')}</p>
                    )}
                    <p className="mt-1 text-[10px] text-ink-subtle">{formatDate(s.created_at)}</p>
                  </Link>
                ))}
              </div>
            </Card>
          )}

          {results.memories.length === 0 &&
            results.meetings.length === 0 &&
            results.sessions.length === 0 &&
            results.tasks.length === 0 &&
            results.participants.length === 0 &&
            (!results.decisions_and_points || results.decisions_and_points.length === 0) && (
              <Card className="py-10 text-center text-xs text-ink-subtle">
                No matching records found for “{results.query}”.
              </Card>
            )}
        </div>
      )}
    </div>
  );
}
