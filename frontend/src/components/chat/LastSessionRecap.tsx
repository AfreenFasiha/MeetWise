import React, { useState } from 'react';
import { ChevronDown, ChevronUp, History, X, BrainCircuit, CheckSquare } from 'lucide-react';
import type { MemoryRecord, TaskItem } from '../../types';
import { Badge } from '../ui/Card';

interface RecapProps {
  title?: string;
  summary?: string;
  keyPoints?: string[];
  decisions?: string[];
  pendingItems?: TaskItem[];
  memories?: MemoryRecord[];
}

export function LastSessionRecap({
  title = 'Last Session Recap',
  summary,
  keyPoints = [],
  decisions = [],
  pendingItems = [],
  memories = [],
}: RecapProps) {
  const [expanded, setExpanded] = useState(false);
  const [dismissed, setDismissed] = useState(false);

  const hasContent = Boolean(summary || keyPoints.length || decisions.length || pendingItems.length || memories.length);
  if (dismissed || !hasContent) return null;

  return (
    <div className="rounded-xl border border-cream-300 bg-cream-50 p-3.5">
      <div className="flex items-start justify-between gap-3">
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="flex flex-1 items-start gap-2.5 text-left"
        >
          <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-surface text-ink-muted ring-1 ring-line">
            <History className="h-3.5 w-3.5" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold text-ink">{title}</span>
              {pendingItems.length > 0 && (
                <Badge variant="warning">{pendingItems.length} pending</Badge>
              )}
              {memories.length > 0 && (
                <Badge variant="confirmed">{memories.length} memories</Badge>
              )}
            </div>
            {summary && (
              <p className={`mt-1 text-xs leading-relaxed text-ink-muted ${expanded ? '' : 'line-clamp-2'}`}>
                {summary}
              </p>
            )}
          </div>
        </button>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="rounded-md p-1 text-ink-subtle hover:bg-cream-100 hover:text-ink"
            aria-label={expanded ? 'Collapse recap' : 'Expand recap'}
          >
            {expanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
          </button>
          <button
            type="button"
            onClick={() => setDismissed(true)}
            className="rounded-md p-1 text-ink-subtle hover:bg-cream-100 hover:text-ink"
            aria-label="Dismiss recap"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {expanded && (
        <div className="mt-3 grid gap-3 border-t border-cream-200 pt-3 text-xs md:grid-cols-2">
          {(keyPoints.length > 0 || decisions.length > 0) && (
            <div className="space-y-2">
              {keyPoints.length > 0 && (
                <div>
                  <p className="mb-1 font-medium text-ink">Discussion points</p>
                  <ul className="space-y-1 text-ink-muted">
                    {keyPoints.map((pt, i) => (
                      <li key={i} className="leading-relaxed">• {pt}</li>
                    ))}
                  </ul>
                </div>
              )}
              {decisions.length > 0 && (
                <div>
                  <p className="mb-1 font-medium text-ink">Decisions</p>
                  <ul className="space-y-1 text-ink-muted">
                    {decisions.map((d, i) => (
                      <li key={i} className="leading-relaxed">• {d}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}

          <div className="space-y-2">
            {pendingItems.length > 0 && (
              <div>
                <p className="mb-1 flex items-center gap-1 font-medium text-ink">
                  <CheckSquare className="h-3.5 w-3.5 text-amberink" /> Pending items
                </p>
                <ul className="space-y-1 text-ink-muted">
                  {pendingItems.slice(0, 4).map((t) => (
                    <li key={t.id}>• {t.title}</li>
                  ))}
                </ul>
              </div>
            )}
            {memories.length > 0 && (
              <div>
                <p className="mb-1 flex items-center gap-1 font-medium text-ink">
                  <BrainCircuit className="h-3.5 w-3.5 text-sage" /> Relevant memories
                </p>
                <ul className="space-y-1 text-ink-muted">
                  {memories.slice(0, 4).map((m) => (
                    <li key={m.id}>
                      • {m.content}{' '}
                      <span className="text-[10px] text-ink-subtle">({m.source_label})</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
