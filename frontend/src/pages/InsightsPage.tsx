import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Lightbulb, AlertTriangle, Info, AlertCircle, Sparkles } from 'lucide-react';
import { api } from '../lib/api';
import { Badge, Card } from '../components/ui/Card';
import { EmptyState, Spinner } from '../components/ui/Modal';
import type { InsightItem } from '../types';

export function InsightsPage() {
  const [insights, setInsights] = useState<InsightItem[]>([]);
  const [synthesis, setSynthesis] = useState<string | null>(null);
  const [provider, setProvider] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api
      .get<{ insights: InsightItem[]; llm_synthesis?: string | null; provider: string }>('/api/ai/insights')
      .then((res) => {
        setInsights(res.insights);
        setSynthesis(res.llm_synthesis || null);
        setProvider(res.provider);
      })
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="mx-auto max-w-5xl space-y-6 p-6 md:p-8">
      <div>
        <p className="text-xs font-medium uppercase tracking-wider text-sage">Cross-Meeting Intelligence</p>
        <h1 className="font-editorial mt-1 text-4xl text-ink">Smart Insights</h1>
        <p className="mt-1 text-sm text-ink-muted">
          Detects repeated topics, unresolved issues, overdue commitments, and changing priorities from stored records.
        </p>
      </div>

      {loading ? (
        <Spinner label="Analyzing stored meetings and memories…" />
      ) : (
        <>
          {synthesis && (
            <Card className="border-sage/20 bg-sage-light/50">
              <div className="mb-2 flex items-center gap-2 text-xs font-semibold text-sage">
                <Sparkles className="h-4 w-4" /> AI Priority & Conflict Synthesis
                <Badge variant="confirmed">{provider}</Badge>
              </div>
              <div className="whitespace-pre-wrap text-sm leading-relaxed text-ink">{synthesis}</div>
            </Card>
          )}

          {insights.length === 0 ? (
            <EmptyState
              icon={<Lightbulb className="h-5 w-5" />}
              title="Not enough cross-meeting signals yet"
              description="As you analyze more meetings and save memories, MeetMind will surface recurring themes, unresolved concerns, and missed follow-ups with linked evidence."
            />
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              {insights.map((ins) => (
                <Card key={ins.id} className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2">
                      {ins.severity === 'alert' ? (
                        <AlertCircle className="h-4 w-4 text-rust" />
                      ) : ins.severity === 'warning' ? (
                        <AlertTriangle className="h-4 w-4 text-amberink" />
                      ) : (
                        <Info className="h-4 w-4 text-sage" />
                      )}
                      <h2 className="text-sm font-semibold text-ink">{ins.title}</h2>
                    </div>
                    <Badge
                      variant={
                        ins.severity === 'alert'
                          ? 'danger'
                          : ins.severity === 'warning'
                          ? 'warning'
                          : 'cream'
                      }
                    >
                      {ins.type.replace('_', ' ')}
                    </Badge>
                  </div>
                  <p className="text-xs leading-relaxed text-ink-muted">{ins.description}</p>
                  {ins.evidence.length > 0 && (
                    <div className="space-y-1 border-t border-line pt-2.5 text-[11px]">
                      <p className="font-medium text-ink-subtle">Supporting evidence:</p>
                      {ins.evidence.map((ev, i) => (
                        <div key={i} className="flex items-center justify-between gap-2 text-ink-muted">
                          {ev.source_type === 'meeting' && ev.source_id ? (
                            <Link to={`/meetings/${ev.source_id}`} className="truncate text-sage hover:underline">
                              {ev.label}
                            </Link>
                          ) : (
                            <span className="truncate">{ev.label}</span>
                          )}
                          <span className="shrink-0 text-ink-subtle">{ev.date}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </Card>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
