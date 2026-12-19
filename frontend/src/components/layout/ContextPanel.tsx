import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  BrainCircuit,
  CalendarDays,
  CheckSquare,
  PanelRightClose,
  Users,
  Database,
} from 'lucide-react';
import { api } from '../../lib/api';
import { formatDate } from '../../lib/format';
import { Badge } from '../ui/Card';
import type { MemoryRecord, MemoryStatus, Meeting, Participant, TaskItem } from '../../types';

export function ContextPanel({
  open,
  onClose,
  refreshKey,
}: {
  open: boolean;
  onClose: () => void;
  refreshKey: number;
}) {
  const [memories, setMemories] = useState<MemoryRecord[]>([]);
  const [memoryStatus, setMemoryStatus] = useState<MemoryStatus | null>(null);
  const [meetings, setMeetings] = useState<Meeting[]>([]);
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [participants, setParticipants] = useState<Participant[]>([]);

  useEffect(() => {
    if (!open) return;
    Promise.all([
      api.get<{ memories: MemoryRecord[]; memory_status: MemoryStatus }>('/api/memories'),
      api.get<{ meetings: Meeting[] }>('/api/meetings'),
      api.get<{ tasks: TaskItem[] }>('/api/tasks?status=pending'),
      api.get<{ participants: Participant[] }>('/api/participants'),
    ])
      .then(([memRes, mtgRes, tskRes, parRes]) => {
        setMemories(memRes.memories.slice(0, 6));
        setMemoryStatus(memRes.memory_status);
        setMeetings(mtgRes.meetings.slice(0, 4));
        setTasks(tskRes.tasks.slice(0, 5));
        setParticipants(parRes.participants.slice(0, 5));
      })
      .catch(() => {
        /* non-fatal */
      });
  }, [open, refreshKey]);

  if (!open) return null;

  return (
    <aside className="hidden h-full w-[300px] shrink-0 flex-col border-l border-taupe/35 bg-surface xl:flex">
      <div className="flex h-14 items-center justify-between border-b border-taupe/30 px-4">
        <div className="flex items-center gap-2 text-xs font-semibold text-espresso">
          <BrainCircuit className="h-4 w-4 text-burnt" />
          Live Context
        </div>
        <button
          onClick={onClose}
          className="rounded-md p-1.5 text-taupe-dark hover:bg-cream-100 hover:text-espresso"
          aria-label="Close context panel"
        >
          <PanelRightClose className="h-4 w-4" />
        </button>
      </div>

      <div className="flex-1 space-y-5 overflow-y-auto p-4 text-xs">
        {/* Memory provider status */}
        {memoryStatus && (
          <div className="rounded-lg border border-line bg-cream-50 p-2.5">
            <div className="flex items-center gap-1.5 font-medium text-ink">
              <Database className="h-3.5 w-3.5 text-ink-muted" />
              <span>Memory Layer</span>
            </div>
            <div className="mt-1.5">
              <Badge variant={memoryStatus.live_hindsight ? 'confirmed' : 'warning'}>
                {memoryStatus.live_hindsight ? 'Live Hindsight' : 'Local Dev Fallback'}
              </Badge>
            </div>
          </div>
        )}

        {/* Recent Memories */}
        <section>
          <div className="mb-2 flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-ink-subtle">
              Remembered Context
            </span>
            <Link to="/memory" className="text-[11px] font-medium text-sage hover:underline">
              View all
            </Link>
          </div>
          {memories.length === 0 ? (
            <p className="text-[11px] text-ink-subtle">
              No saved memories yet. Add meeting notes or chat takeaways to build context.
            </p>
          ) : (
            <div className="space-y-2">
              {memories.map((m) => (
                <div key={m.id} className="rounded-lg border border-line bg-canvas p-2.5">
                  <div className="mb-1 flex items-center gap-1.5">
                    <Badge variant={m.confidence === 'confirmed' ? 'confirmed' : 'inferred'}>
                      {m.category}
                    </Badge>
                  </div>
                  <p className="leading-relaxed text-ink">{m.content}</p>
                  <p className="mt-1 text-[10px] text-ink-subtle">{m.source_label}</p>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Pending Commitments */}
        <section>
          <div className="mb-2 flex items-center justify-between">
            <span className="flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wider text-ink-subtle">
              <CheckSquare className="h-3 w-3" /> Open Commitments
            </span>
            <Link to="/tasks" className="text-[11px] font-medium text-sage hover:underline">
              Tasks
            </Link>
          </div>
          {tasks.length === 0 ? (
            <p className="text-[11px] text-ink-subtle">No pending commitments.</p>
          ) : (
            <ul className="space-y-1.5">
              {tasks.map((t) => (
                <li key={t.id} className="rounded-lg border border-line px-2.5 py-2 text-ink">
                  <p className="line-clamp-2 font-medium">{t.title}</p>
                  {t.due_date && (
                    <p className="mt-0.5 text-[10px] text-ink-subtle">Due {formatDate(t.due_date)}</p>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Recent Meetings */}
        <section>
          <div className="mb-2 flex items-center justify-between">
            <span className="flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wider text-ink-subtle">
              <CalendarDays className="h-3 w-3" /> Meetings
            </span>
            <Link to="/meetings" className="text-[11px] font-medium text-sage hover:underline">
              All
            </Link>
          </div>
          {meetings.length === 0 ? (
            <p className="text-[11px] text-ink-subtle">No meetings logged yet.</p>
          ) : (
            <div className="space-y-1.5">
              {meetings.map((m) => (
                <Link
                  key={m.id}
                  to={`/meetings/${m.id}`}
                  className="block rounded-lg border border-line px-2.5 py-2 transition-colors hover:bg-cream-50"
                >
                  <p className="truncate font-medium text-ink">{m.title}</p>
                  <p className="mt-0.5 text-[10px] text-ink-subtle">{formatDate(m.scheduled_at)}</p>
                </Link>
              ))}
            </div>
          )}
        </section>

        {/* People */}
        {participants.length > 0 && (
          <section>
            <div className="mb-2 flex items-center justify-between">
              <span className="flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wider text-ink-subtle">
                <Users className="h-3 w-3" /> People
              </span>
              <Link to="/people" className="text-[11px] font-medium text-sage hover:underline">
                View
              </Link>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {participants.map((p) => (
                <Link
                  key={p.id}
                  to="/people"
                  className="rounded-full border border-line bg-cream-50 px-2.5 py-0.5 text-[11px] text-ink hover:bg-cream-100"
                >
                  {p.name}
                </Link>
              ))}
            </div>
          </section>
        )}
      </div>
    </aside>
  );
}
