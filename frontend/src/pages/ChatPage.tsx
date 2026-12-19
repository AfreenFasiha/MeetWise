import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useOutletContext, useParams } from 'react-router-dom';
import {
  Send,
  BrainCircuit,
  Pencil,
  Check,
  Trash2,
  Sparkles,
  BookmarkPlus,
  Loader2,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { api, streamChatMessage } from '../lib/api';
import { useToast } from '../components/ui/Toast';
import { Badge, Input } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { Modal, Spinner } from '../components/ui/Modal';
import { LastSessionRecap } from '../components/chat/LastSessionRecap';
import type { OutletContextValue } from '../components/layout/AppShell';
import type { ChatMessage, ChatSession, MemoryRecord, Participant, TaskItem } from '../types';

interface RecapData {
  previous_session?: ChatSession | null;
  summary?: string;
  key_points?: string[];
  decisions?: string[];
  pending_items?: TaskItem[];
  relevant_memories?: MemoryRecord[];
}

export function ChatPage() {
  const { sessionId } = useParams();
  const navigate = useNavigate();
  const { refreshSidebar, refreshContext } = useOutletContext<OutletContextValue>();
  const { toast } = useToast();

  const [session, setSession] = useState<ChatSession | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [recap, setRecap] = useState<RecapData | null>(null);
  const [participants, setParticipants] = useState<Participant[]>([]);
  const [selectedParticipantId, setSelectedParticipantId] = useState<string>('');
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [streamingText, setStreamingText] = useState('');
  const [retrievedMemories, setRetrievedMemories] = useState<MemoryRecord[]>([]);
  const [extractedMemories, setExtractedMemories] = useState<MemoryRecord[]>([]);
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState('');
  const [savingMemory, setSavingMemory] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteWithMemories, setDeleteWithMemories] = useState(false);
  const [expandedMemMsg, setExpandedMemMsg] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!sessionId) {
      api.post<ChatSession>('/api/sessions', { title: 'New conversation' }).then((s) => {
        refreshSidebar();
        navigate(`/chat/${s.id}`, { replace: true });
      });
      return;
    }
    setLoading(true);
    setRetrievedMemories([]);
    setExtractedMemories([]);
    Promise.all([
      api.get<{ session: ChatSession; messages: ChatMessage[] }>(`/api/sessions/${sessionId}`),
      api.get<RecapData>(`/api/sessions/${sessionId}/recap`),
      api.get<{ participants: Participant[] }>('/api/participants'),
    ])
      .then(([sesRes, recapRes, parRes]) => {
        setSession(sesRes.session);
        setTitleDraft(sesRes.session.title);
        setMessages(sesRes.messages);
        setRecap(recapRes);
        setParticipants(parRes.participants);
        if (sesRes.session.participant_ids?.length) {
          setSelectedParticipantId(sesRes.session.participant_ids[0]);
        }
      })
      .catch((err) => {
        toast(err instanceof Error ? err.message : 'Conversation not found', 'error');
        navigate('/');
      })
      .finally(() => setLoading(false));
  }, [sessionId, navigate, refreshSidebar, toast]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, streamingText]);

  const handleRename = async () => {
    if (!session || !titleDraft.trim()) return;
    try {
      const updated = await api.patch<ChatSession>(`/api/sessions/${session.id}`, {
        title: titleDraft.trim(),
      });
      setSession(updated);
      setEditingTitle(false);
      refreshSidebar();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Rename failed', 'error');
    }
  };

  const handleDelete = async (deleteMemories: boolean) => {
    if (!session) return;
    try {
      await api.delete(`/api/sessions/${session.id}?delete_memories=${deleteMemories}`);
      toast(
        deleteMemories
          ? 'Conversation and linked memories deleted.'
          : 'Conversation deleted. Long-term memories preserved.',
        'info'
      );
      refreshSidebar();
      refreshContext();
      navigate('/');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Delete failed', 'error');
    }
  };

  const handleSaveToMemory = async () => {
    if (!session) return;
    setSavingMemory(true);
    try {
      const res = await api.post<{ saved_count: number }>(`/api/sessions/${session.id}/save-memory`);
      toast(`Saved ${res.saved_count} memory item(s) to persistent memory.`, 'success');
      refreshContext();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not save memories', 'error');
    } finally {
      setSavingMemory(false);
    }
  };

  const handleSend = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const content = input.trim();
    if (!content || !session || sending) return;
    setInput('');
    setSending(true);
    setStreamingText('');

    const tempUser: ChatMessage = {
      id: `tmp_${Date.now()}`,
      session_id: session.id,
      role: 'user',
      content,
      created_at: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, tempUser]);

    try {
      await streamChatMessage(
        session.id,
        {
          content,
          participant_ids: selectedParticipantId ? [selectedParticipantId] : [],
          use_memory: true,
        },
        (evt) => {
          if (evt.type === 'user_message') {
            const realUser = evt.message as ChatMessage;
            setMessages((prev) => prev.map((m) => (m.id === tempUser.id ? realUser : m)));
            setRetrievedMemories((evt.retrieved_memories as MemoryRecord[]) || []);
            const extracted = (evt.extracted_memories as MemoryRecord[]) || [];
            setExtractedMemories(extracted);
            if (extracted.length > 0) refreshContext();
          } else if (evt.type === 'delta') {
            setStreamingText((prev) => prev + String(evt.text || ''));
          } else if (evt.type === 'done') {
            const assistantMsg = evt.assistant_message as ChatMessage;
            setMessages((prev) => [...prev, assistantMsg]);
            setStreamingText('');
            if (evt.session_title) {
              setSession((prev) => (prev ? { ...prev, title: String(evt.session_title) } : prev));
              setTitleDraft(String(evt.session_title));
            }
            refreshSidebar();
          }
        }
      );
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to send message', 'error');
      setStreamingText('');
    } finally {
      setSending(false);
    }
  };

  if (loading) {
    return (
      <div className="flex h-full items-center justify-center">
        <Spinner label="Loading conversation…" />
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col">
      {/* Chat header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-surface px-5 py-3">
        <div className="flex min-w-0 items-center gap-2">
          {editingTitle ? (
            <div className="flex items-center gap-1.5">
              <Input
                value={titleDraft}
                onChange={(e) => setTitleDraft(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleRename()}
                className="h-8 w-64 text-xs"
              />
              <Button size="sm" onClick={handleRename}>
                <Check className="h-3.5 w-3.5" />
              </Button>
            </div>
          ) : (
            <>
              <h1 className="truncate text-sm font-semibold text-ink">{session?.title}</h1>
              <button
                onClick={() => setEditingTitle(true)}
                className="rounded p-1 text-ink-subtle hover:bg-cream-100 hover:text-ink"
                aria-label="Rename conversation"
              >
                <Pencil className="h-3.5 w-3.5" />
              </button>
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {participants.length > 0 && (
            <select
              value={selectedParticipantId}
              onChange={(e) => setSelectedParticipantId(e.target.value)}
              className="rounded-lg border border-line bg-cream-50 px-2.5 py-1 text-xs text-ink focus:outline-none"
              aria-label="Focus participant"
            >
              <option value="">All context</option>
              {participants.map((p) => (
                <option key={p.id} value={p.id}>
                  Participant: {p.name}
                </option>
              ))}
            </select>
          )}
          <Button size="sm" variant="secondary" onClick={handleSaveToMemory} disabled={savingMemory || messages.length === 0}>
            {savingMemory ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <BookmarkPlus className="h-3.5 w-3.5" />}
            Extract to Memory
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              setDeleteWithMemories(false);
              setDeleteOpen(true);
            }}
            title="Delete conversation"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>

      {/* Messages area — Warm Cream canvas */}
      <div className="flex-1 overflow-y-auto bg-canvas px-4 py-6 md:px-8">
        <div className="mx-auto max-w-3xl space-y-5">
          {recap && (
            <LastSessionRecap
              title="Last Session Recap"
              summary={recap.summary}
              keyPoints={recap.key_points}
              decisions={recap.decisions}
              pendingItems={recap.pending_items}
              memories={recap.relevant_memories}
            />
          )}

          {messages.length === 0 && !streamingText && (
            <div className="py-12 text-center">
              <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-burnt-soft text-burnt">
                <Sparkles className="h-5 w-5" />
              </div>
              <h2 className="font-editorial text-3xl text-espresso">What would you like to remember or prepare?</h2>
              <p className="mx-auto mt-2 max-w-md text-sm text-mocha">
                Share meeting notes, ask about past commitments, or prepare for an upcoming stakeholder conversation.
              </p>
              <div className="mx-auto mt-6 grid max-w-xl gap-2 sm:grid-cols-2">
                {[
                  'Summarize open commitments from my recent meetings',
                  'What security concerns were raised previously?',
                  'Help me prepare a 30-minute discovery call agenda',
                  'Remember that our client expects implementation in 30 days',
                ].map((prompt) => (
                  <button
                    key={prompt}
                    onClick={() => setInput(prompt)}
                    className="rounded-xl border border-taupe/45 bg-surface px-3.5 py-2.5 text-left text-xs text-mocha transition-colors hover:border-caramel hover:bg-caramel-soft hover:text-espresso"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </div>
          )}

          {messages.map((msg) => (
            <div
              key={msg.id}
              className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
            >
              <div
                className={
                  msg.role === 'user'
                    ? 'max-w-[82%] rounded-2xl rounded-br-md border border-caramel/45 bg-caramel-soft px-4 py-3 text-sm leading-relaxed text-espresso shadow-soft'
                    : 'max-w-[88%] rounded-2xl rounded-bl-md border border-taupe/35 bg-surface px-4 py-3 text-sm leading-relaxed text-espresso shadow-soft'
                }
              >
                <div className="whitespace-pre-wrap">{msg.content}</div>
                {msg.role === 'assistant' && msg.provider && msg.provider !== 'groq' && (
                  <div className="mt-2">
                    <Badge variant="warning">
                      {msg.provider === 'unconfigured' ? 'GROQ_API_KEY not configured' : msg.provider}
                    </Badge>
                  </div>
                )}
                {msg.role === 'assistant' && msg.retrieved_memories && msg.retrieved_memories.length > 0 && (
                  <div className="mt-2.5 border-t border-taupe/30 pt-2">
                    <button
                      type="button"
                      onClick={() => setExpandedMemMsg(expandedMemMsg === msg.id ? null : msg.id)}
                      className="inline-flex items-center gap-1.5 text-[11px] font-medium text-burnt hover:underline"
                    >
                      <BrainCircuit className="h-3 w-3" />
                      Used {msg.retrieved_memories.length} remembered item(s)
                      {expandedMemMsg === msg.id ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
                    </button>
                    {expandedMemMsg === msg.id && (
                      <div className="mt-2 space-y-1.5">
                        {msg.retrieved_memories.map((rm) => (
                          <div key={rm.id} className="rounded-lg border-l-2 border-burnt bg-cream-50 px-2.5 py-1.5 text-[11px] text-mocha">
                            <p className="text-espresso">{rm.content}</p>
                            <p className="mt-0.5 text-[10px] text-roasted">
                              {rm.category} · {rm.confidence} ·{' '}
                              {rm.source_type === 'meeting' && rm.source_id ? (
                                <Link to={`/meetings/${rm.source_id}`} className="font-medium text-burnt hover:underline">
                                  {rm.source_label}
                                </Link>
                              ) : (
                                rm.source_label
                              )}
                            </p>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          ))}

          {streamingText && (
            <div className="flex justify-start">
              <div className="max-w-[88%] rounded-2xl rounded-bl-md border border-line bg-surface px-4 py-3 text-sm leading-relaxed text-ink shadow-soft">
                <div className="whitespace-pre-wrap">{streamingText}</div>
              </div>
            </div>
          )}

          {(retrievedMemories.length > 0 || extractedMemories.length > 0) && (
            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-burnt/25 bg-burnt-soft px-3.5 py-2.5 text-[11px] text-mocha">
              <BrainCircuit className="h-3.5 w-3.5 shrink-0 text-burnt" />
              {retrievedMemories.length > 0 && (
                <span>Retrieved <strong className="text-espresso">{retrievedMemories.length}</strong> memory item(s)</span>
              )}
              {extractedMemories.length > 0 && (
                <Badge variant="confirmed">+{extractedMemories.length} new memory saved</Badge>
              )}
            </div>
          )}

          <div ref={bottomRef} />
        </div>
      </div>

      {/* Composer */}
      <div className="border-t border-line bg-surface px-4 py-3 md:px-8">
        <form onSubmit={handleSend} className="mx-auto flex max-w-3xl items-end gap-2">
          <textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                handleSend();
              }
            }}
            rows={1}
            placeholder="Ask MeetMind AI, paste meeting notes, or record a commitment…"
            className="max-h-40 flex-1 resize-none rounded-xl border border-line bg-canvas px-4 py-3 text-sm text-ink placeholder:text-ink-subtle focus:border-ink/40 focus:outline-none focus:ring-2 focus:ring-ink/5"
          />
          <Button type="submit" disabled={!input.trim() || sending} className="h-11 rounded-xl px-4">
            {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
          </Button>
        </form>
        <p className="mx-auto mt-1.5 max-w-3xl text-center text-[10px] text-ink-subtle">
          Full conversation saved to your history · Durable facts extracted to your memory layer
        </p>
      </div>

      <Modal
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        title="Delete conversation?"
        description={session?.title}
      >
        <div className="space-y-4 text-xs text-ink-muted">
          <p className="leading-relaxed">
            Deleting removes the conversation history from your database. Extracted long-term memories remain available for future meetings unless you check the box below.
          </p>
          <label className="flex items-start gap-2.5 rounded-lg border border-line bg-cream-50 p-3 text-ink">
            <input
              type="checkbox"
              checked={deleteWithMemories}
              onChange={(e) => setDeleteWithMemories(e.target.checked)}
              className="mt-0.5 accent-rust"
            />
            <span>Also delete long-term memories extracted from this conversation</span>
          </label>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" size="sm" onClick={() => setDeleteOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              size="sm"
              onClick={async () => {
                setDeleteOpen(false);
                await handleDelete(deleteWithMemories);
              }}
            >
              Delete Conversation
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
