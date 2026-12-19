import React, { useEffect, useState } from 'react';
import { Download } from 'lucide-react';
import { api } from '../lib/api';
import { useToast } from '../components/ui/Toast';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { Spinner } from '../components/ui/Modal';

interface AnalyticsData {
  totals: {
    total_meetings: number;
    completed_tasks: number;
    pending_tasks: number;
    missed_commitments: number;
    overdue_tasks: number;
    total_conversations: number;
    total_participants: number;
    total_memories: number;
  };
  weekly_activity: { label: string; meetings: number }[];
  participant_history: { name: string; meetings: number }[];
  memory_categories: { category: string; count: number }[];
}

export function AnalyticsPage() {
  const { toast } = useToast();
  const [data, setData] = useState<AnalyticsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    api
      .get<AnalyticsData>('/api/analytics')
      .then(setData)
      .catch((err) => setError(err instanceof Error ? err.message : 'Failed to load analytics'))
      .finally(() => setLoading(false));
  }, []);

  const exportCsv = () => {
    if (!data) return;
    const rows = [
      ['Metric', 'Value'],
      ['Total Meetings', data.totals.total_meetings],
      ['Completed Tasks', data.totals.completed_tasks],
      ['Pending Tasks', data.totals.pending_tasks],
      ['Overdue Tasks', data.totals.overdue_tasks],
      ['Missed Commitments', data.totals.missed_commitments],
      ['Total Conversations', data.totals.total_conversations],
      ['Total Participants', data.totals.total_participants],
      ['Total Memories', data.totals.total_memories],
    ];
    const csv = rows.map((r) => r.join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'meetmind-analytics-report.csv';
    a.click();
    URL.revokeObjectURL(url);
    toast('Analytics report exported as CSV.', 'success');
  };

  if (loading) {
    return (
      <div className="flex h-full items-center justify-center p-10">
        <Spinner label="Computing analytics from real records…" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="p-8">
        <Card className="border-rust/25 bg-rust-light text-sm text-rust">{error || 'Unable to load analytics.'}</Card>
      </div>
    );
  }

  const maxWeekly = Math.max(1, ...data.weekly_activity.map((w) => w.meetings));
  const maxParticipant = Math.max(1, ...data.participant_history.map((p) => p.meetings));
  const maxCategory = Math.max(1, ...data.memory_categories.map((c) => c.count));

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-6 md:p-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-editorial text-4xl text-ink">Analytics & Reports</h1>
          <p className="mt-1 text-sm text-ink-muted">
            Computed strictly from your stored meetings, commitments, participants, and memories.
          </p>
        </div>
        <Button variant="secondary" size="sm" onClick={exportCsv}>
          <Download className="h-3.5 w-3.5" /> Export CSV
        </Button>
      </div>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
        {[
          { label: 'Total Meetings', val: data.totals.total_meetings },
          { label: 'Completed Tasks', val: data.totals.completed_tasks },
          { label: 'Pending Tasks', val: data.totals.pending_tasks },
          { label: 'Overdue Tasks', val: data.totals.overdue_tasks },
          { label: 'Missed Commitments', val: data.totals.missed_commitments },
        ].map((item) => (
          <Card key={item.label}>
            <p className="text-xs font-medium text-ink-muted">{item.label}</p>
            <p className="mt-2 text-3xl font-semibold text-ink">{item.val}</p>
          </Card>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <h2 className="mb-4 text-sm font-semibold text-espresso">Weekly Meeting Frequency (Last 6 Weeks)</h2>
          <div className="flex h-44 items-end gap-3 pt-4">
            {data.weekly_activity.map((w) => (
              <div key={w.label} className="flex flex-1 flex-col items-center gap-2">
                <span className="text-[11px] font-semibold text-espresso">{w.meetings}</span>
                <div className="flex w-full items-end justify-center rounded-t-lg bg-cream-100" style={{ height: '120px' }}>
                  <div
                    className="w-full rounded-t-lg bg-burnt transition-all hover:bg-caramel"
                    style={{ height: `${(w.meetings / maxWeekly) * 100}%`, minHeight: w.meetings > 0 ? '8px' : '0' }}
                  />
                </div>
                <span className="text-[10px] text-taupe-dark">{w.label}</span>
              </div>
            ))}
          </div>
        </Card>

        <Card>
          <h2 className="mb-4 text-sm font-semibold text-espresso">Participant Interaction History</h2>
          {data.participant_history.length === 0 ? (
            <p className="text-xs text-taupe-dark">No participant meetings logged yet.</p>
          ) : (
            <div className="space-y-3">
              {data.participant_history.map((p, idx) => (
                <div key={p.name} className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="font-medium text-espresso">{p.name}</span>
                    <span className="text-taupe-dark">{p.meetings} meeting(s)</span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-cream-100">
                    <div
                      className={`h-2 rounded-full ${idx % 2 === 0 ? 'bg-caramel' : 'bg-roasted'}`}
                      style={{ width: `${(p.meetings / maxParticipant) * 100}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      <Card>
        <h2 className="mb-4 text-sm font-semibold text-espresso">Long-Term Memory Breakdown ({data.totals.total_memories})</h2>
        {data.memory_categories.length === 0 ? (
          <p className="text-xs text-taupe-dark">No memories saved yet.</p>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {data.memory_categories.map((c, idx) => (
              <div key={c.category} className="space-y-1 rounded-lg border border-taupe/35 bg-cream-50 p-3">
                <div className="flex justify-between text-xs">
                  <span className="font-medium capitalize text-espresso">{c.category}</span>
                  <span className="text-roasted">{c.count}</span>
                </div>
                <div className="h-1.5 w-full rounded-full bg-cream-200">
                  <div
                    className={`h-1.5 rounded-full ${idx % 3 === 0 ? 'bg-burnt' : idx % 3 === 1 ? 'bg-roasted' : 'bg-mocha'}`}
                    style={{ width: `${(c.count / maxCategory) * 100}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
