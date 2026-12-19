import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useOutletContext } from 'react-router-dom';
import {
  CalendarDays,
  CheckSquare,
  BrainCircuit,
  MessageSquare,
  Wand2,
  Plus,
  Bell,
  ArrowRight,
  Clock,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { api } from '../lib/api';
import { formatDate, formatDateTime } from '../lib/format';
import { Button } from '../components/ui/Button';
import { Badge, Card, Input } from '../components/ui/Card';
import { EmptyState, Spinner } from '../components/ui/Modal';
import type { OutletContextValue } from '../components/layout/AppShell';
import type { ChatSession, Meeting, MemoryRecord, MemoryStatus, NotificationItem, TaskItem } from '../types';

interface DashboardData {
  stats: {
    total_meetings: number;
    upcoming_meetings: number;
    pending_commitments: number;
    completed_tasks: number;
    overdue_tasks: number;
    missed_commitments: number;
    total_memories: number;
    total_participants: number;
    total_conversations: number;
  };
  upcoming_meetings: Meeting[];
  recent_meetings: Meeting[];
  pending_commitments: TaskItem[];
  completed_tasks: TaskItem[];
  recent_conversations: ChatSession[];
  reminders: NotificationItem[];
  recent_memories: MemoryRecord[];
  memory_status: MemoryStatus;
  calendar_status: { connected: boolean; configured: boolean; label: string };
}

export function DashboardPage() {
  const { profile, user } = useAuth();
  const { startNewChat } = useOutletContext<OutletContextValue>();
  const navigate = useNavigate();
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [quickPrepTitle, setQuickPrepTitle] = useState('');

  useEffect(() => {
    api
      .get<DashboardData>('/api/dashboard')
      .then(setData)
      .catch((err) => setError(err instanceof Error ? err.message : 'Failed to load dashboard'))
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <div className="flex h-full items-center justify-center p-10">
        <Spinner label="Loading workspace…" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="p-8">
        <Card className="border-rust/20 bg-rust-light text-sm text-rust">{error || 'Unable to load dashboard.'}</Card>
      </div>
    );
  }

  const firstName = (profile?.name || user?.name || 'there').split(' ')[0];
  const statCards = [
    { label: 'Total Meetings', value: data.stats.total_meetings, icon: CalendarDays, to: '/meetings' },
    { label: 'Pending Commitments', value: data.stats.pending_commitments, icon: CheckSquare, to: '/tasks' },
    { label: 'Completed Tasks', value: data.stats.completed_tasks, icon: Clock, to: '/tasks' },
    { label: 'Saved Memories', value: data.stats.total_memories, icon: BrainCircuit, to: '/memory' },
  ];

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-6 md:p-8">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs font-medium uppercase tracking-wider text-ink-subtle">Workspace Overview</p>
          <h1 className="font-editorial mt-1 text-4xl text-ink">Good to see you, {firstName}.</h1>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <Badge variant={data.memory_status.live_hindsight ? 'confirmed' : 'warning'}>
              {data.memory_status.live_hindsight ? 'Hindsight Connected' : 'Memory: Local Dev Fallback'}
            </Badge>
            <Badge variant={data.calendar_status.connected ? 'confirmed' : 'neutral'}>
              {data.calendar_status.connected ? 'Calendar Synced' : 'Calendar Not Connected'}
            </Badge>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={startNewChat}>
            <MessageSquare className="h-4 w-4" />
            New Chat
          </Button>
          <Link to="/prep">
            <Button>
              <Wand2 className="h-4 w-4" />
              Prepare Meeting
            </Button>
          </Link>
        </div>
      </div>

      {/* Real stored stats */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {statCards.map((s) => {
          const Icon = s.icon;
          return (
            <Link key={s.label} to={s.to} className="group">
              <Card className="transition-colors group-hover:border-caramel">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-mocha">{s.label}</span>
                  <div className="rounded-md bg-cream-100 p-1.5 text-roasted transition-colors group-hover:bg-burnt-soft group-hover:text-burnt">
                    <Icon className="h-3.5 w-3.5" />
                  </div>
                </div>
                <div className="mt-3 text-3xl font-semibold tracking-tight text-espresso">{s.value}</div>
              </Card>
            </Link>
          );
        })}
      </div>

      {/* Quick Meeting Preparation */}
      <Card className="bg-cream-50/70">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const q = quickPrepTitle.trim();
            navigate(q ? `/prep?title=${encodeURIComponent(q)}` : '/prep');
          }}
          className="flex flex-col gap-3 sm:flex-row sm:items-center"
        >
          <div className="min-w-0 sm:w-52">
            <p className="text-xs font-semibold text-ink">Quick Meeting Prep</p>
            <p className="text-[11px] text-ink-muted">Build a memory-backed brief</p>
          </div>
          <Input
            value={quickPrepTitle}
            onChange={(e) => setQuickPrepTitle(e.target.value)}
            placeholder="Meeting topic or client name…"
            className="flex-1 bg-surface text-xs"
          />
          <Button type="submit" size="sm">
            <Wand2 className="h-3.5 w-3.5" /> Start Prep
          </Button>
        </form>
      </Card>

      {/* Main grid */}
      <div className="grid gap-6 lg:grid-cols-3">
        {/* Upcoming & Recent Meetings */}
        <div className="space-y-6 lg:col-span-2">
          <Card>
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-ink">Upcoming Meetings</h2>
              <Link to="/meetings" className="inline-flex items-center gap-1 text-xs font-medium text-sage hover:underline">
                Manage <ArrowRight className="h-3 w-3" />
              </Link>
            </div>
            {data.upcoming_meetings.length === 0 ? (
              <EmptyState
                icon={<CalendarDays className="h-5 w-5" />}
                title="No upcoming meetings"
                description="Schedule a meeting to start preparing personalized, memory-backed briefings."
                action={
                  <Link to="/meetings">
                    <Button size="sm" variant="secondary">
                      <Plus className="h-3.5 w-3.5" /> Schedule Meeting
                    </Button>
                  </Link>
                }
              />
            ) : (
              <div className="divide-y divide-line">
                {data.upcoming_meetings.map((m) => (
                  <div key={m.id} className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
                    <div className="min-w-0">
                      <Link to={`/meetings/${m.id}`} className="truncate text-sm font-medium text-ink hover:underline">
                        {m.title}
                      </Link>
                      <p className="mt-0.5 text-xs text-ink-muted">
                        {formatDateTime(m.scheduled_at)} · {m.duration_minutes} min
                        {m.participant_names.length > 0 && ` · ${m.participant_names.join(', ')}`}
                      </p>
                    </div>
                    <Link to={`/prep?meeting=${m.id}`}>
                      <Button size="sm" variant="secondary">
                        <Wand2 className="h-3.5 w-3.5" /> Prepare
                      </Button>
                    </Link>
                  </div>
                ))}
              </div>
            )}
          </Card>

          <Card>
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-ink">Recent Meetings</h2>
              <Link to="/meetings" className="text-xs font-medium text-sage hover:underline">
                View all
              </Link>
            </div>
            {data.recent_meetings.length === 0 ? (
              <p className="text-xs text-ink-subtle">No past meetings recorded yet.</p>
            ) : (
              <div className="divide-y divide-line">
                {data.recent_meetings.map((m) => (
                  <Link
                    key={m.id}
                    to={`/meetings/${m.id}`}
                    className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0 hover:bg-cream-50/60"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-ink">{m.title}</p>
                      <p className="mt-0.5 text-xs text-ink-muted">
                        {formatDate(m.scheduled_at)}
                        {m.participant_names.length > 0 && ` · ${m.participant_names.join(', ')}`}
                      </p>
                    </div>
                    <Badge variant={m.status === 'completed' ? 'confirmed' : 'neutral'}>{m.status}</Badge>
                  </Link>
                ))}
              </div>
            )}
          </Card>
        </div>

        {/* Right column: Commitments, Conversations, Reminders */}
        <div className="space-y-6">
          <Card>
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-ink">Pending Commitments</h2>
              <Link to="/tasks" className="text-xs font-medium text-sage hover:underline">
                All
              </Link>
            </div>
            {data.pending_commitments.length === 0 ? (
              <p className="text-xs text-ink-subtle">Nothing pending right now.</p>
            ) : (
              <ul className="space-y-2">
                {data.pending_commitments.map((t) => (
                  <li key={t.id} className="rounded-lg border border-line bg-canvas p-2.5 text-xs">
                    <p className="font-medium text-ink">{t.title}</p>
                    <div className="mt-1 flex items-center gap-2 text-[11px] text-ink-subtle">
                      <Badge variant={t.priority === 'high' ? 'danger' : 'cream'}>{t.priority}</Badge>
                      {t.due_date && <span>Due {formatDate(t.due_date)}</span>}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card>
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-ink">Recent Conversations</h2>
              <button onClick={startNewChat} className="text-xs font-medium text-sage hover:underline">
                New
              </button>
            </div>
            {data.recent_conversations.length === 0 ? (
              <p className="text-xs text-ink-subtle">Start a chat to explore your meeting memory.</p>
            ) : (
              <ul className="space-y-1.5">
                {data.recent_conversations.map((ses) => (
                  <li key={ses.id}>
                    <Link
                      to={`/chat/${ses.id}`}
                      className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-xs text-ink-muted transition-colors hover:bg-cream-100 hover:text-ink"
                    >
                      <MessageSquare className="h-3.5 w-3.5 shrink-0 text-ink-subtle" />
                      <span className="truncate">{ses.title || 'New conversation'}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card>
            <div className="mb-3 flex items-center gap-2">
              <Bell className="h-4 w-4 text-ink-subtle" />
              <h2 className="text-sm font-semibold text-ink">Important Reminders</h2>
            </div>
            {data.reminders.length === 0 ? (
              <p className="text-xs text-ink-subtle">No reminders yet. Extracted commitments appear here.</p>
            ) : (
              <ul className="space-y-2 text-xs">
                {data.reminders.map((n) => (
                  <li key={n.id}>
                    <Link
                      to={n.link || '/tasks'}
                      className="block rounded-lg border border-line bg-cream-50/70 p-2.5 transition-colors hover:bg-cream-100"
                    >
                      <p className="font-medium text-ink">{n.title}</p>
                      <p className="mt-0.5 line-clamp-2 text-[11px] text-ink-muted">{n.body}</p>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}
