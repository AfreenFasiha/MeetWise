import React, { useState } from 'react';
import { SlidersHorizontal, Loader2 } from 'lucide-react';
import { api } from '../../lib/api';
import { useToast } from '../ui/Toast';

const TONES = [
  { id: 'executive', label: 'Executive' },
  { id: 'concise', label: 'Concise' },
  { id: 'persuasive', label: 'Persuasive' },
  { id: 'technical', label: 'Technical' },
  { id: 'five_minute_sync', label: '5-min sync' },
] as const;

export function ToneAdjuster({
  content,
  onAdjusted,
}: {
  content: string;
  onAdjusted: (updated: string, provider?: string) => void;
}) {
  const [loadingTone, setLoadingTone] = useState<string | null>(null);
  const { toast } = useToast();

  const applyTone = async (tone: string) => {
    if (!content.trim()) return;
    setLoadingTone(tone);
    try {
      const res = await api.post<{ content: string; provider: string; used_llm: boolean }>('/api/ai/tone', {
        content,
        tone,
      });
      onAdjusted(res.content, res.provider);
      toast(
        res.used_llm
          ? `Adjusted tone to ${tone.replace('_', ' ')}.`
          : 'Groq API key not configured — applied local fallback.',
        res.used_llm ? 'success' : 'info'
      );
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Tone adjustment failed', 'error');
    } finally {
      setLoadingTone(null);
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <span className="mr-1 inline-flex items-center gap-1 text-[11px] font-medium text-ink-subtle">
        <SlidersHorizontal className="h-3 w-3" /> Tone:
      </span>
      {TONES.map((t) => (
        <button
          key={t.id}
          type="button"
          disabled={Boolean(loadingTone) || !content.trim()}
          onClick={() => applyTone(t.id)}
          className="inline-flex items-center gap-1 rounded-full border border-line bg-surface px-2.5 py-1 text-[11px] font-medium text-ink-muted transition-colors hover:border-cream-300 hover:bg-cream-50 hover:text-ink disabled:opacity-50"
        >
          {loadingTone === t.id && <Loader2 className="h-3 w-3 animate-spin" />}
          {t.label}
        </button>
      ))}
    </div>
  );
}
