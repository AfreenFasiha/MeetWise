import React, { useCallback, useEffect, useState } from 'react';
import { Outlet, useLocation, useNavigate, useParams } from 'react-router-dom';
import { Menu, PanelRightOpen, Sparkles } from 'lucide-react';
import { Sidebar } from './Sidebar';
import { ContextPanel } from './ContextPanel';
import { NotificationBell } from './NotificationBell';
import { OnboardingModal } from '../onboarding/OnboardingModal';
import { Modal } from '../ui/Modal';
import { Button } from '../ui/Button';
import { api } from '../../lib/api';
import { useToast } from '../ui/Toast';
import type { ChatSession } from '../../types';

export interface OutletContextValue {
  refreshSidebar: () => void;
  refreshContext: () => void;
  startNewChat: () => Promise<void>;
}

export function AppShell() {
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [contextOpen, setContextOpen] = useState(true);
  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const [contextRefreshKey, setContextRefreshKey] = useState(0);
  const [pendingDeleteSession, setPendingDeleteSession] = useState<ChatSession | null>(null);
  const [deleteWithMemories, setDeleteWithMemories] = useState(false);
  const navigate = useNavigate();
  const location = useLocation();
  const { sessionId } = useParams();
  const { toast } = useToast();

  const loadSessions = useCallback(async () => {
    try {
      const res = await api.get<{ sessions: ChatSession[] }>('/api/sessions');
      setSessions(res.sessions);
    } catch {
      /* handled silently on shell mount */
    }
  }, []);

  useEffect(() => {
    loadSessions();
  }, [loadSessions, location.pathname]);

  const startNewChat = useCallback(async () => {
    try {
      const ses = await api.post<ChatSession>('/api/sessions', { title: 'New conversation' });
      await loadSessions();
      navigate(`/chat/${ses.id}`);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not create conversation', 'error');
    }
  }, [loadSessions, navigate, toast]);

  const requestDeleteSession = (id: string) => {
    const found = sessions.find((s) => s.id === id) || null;
    setDeleteWithMemories(false);
    setPendingDeleteSession(found);
  };

  const confirmDeleteSession = async () => {
    if (!pendingDeleteSession) return;
    const id = pendingDeleteSession.id;
    try {
      const res = await api.delete<{ deleted_memories: number }>(
        `/api/sessions/${id}?delete_memories=${deleteWithMemories}`
      );
      toast(
        deleteWithMemories
          ? `Conversation deleted along with ${res.deleted_memories} linked memory item(s).`
          : 'Conversation deleted. Long-term memories preserved.',
        'info'
      );
      setPendingDeleteSession(null);
      await loadSessions();
      setContextRefreshKey((k) => k + 1);
      if (sessionId === id) navigate('/');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Delete failed', 'error');
    }
  };

  const handleRenameSession = async (id: string, title: string) => {
    try {
      await api.patch(`/api/sessions/${id}`, { title });
      await loadSessions();
      toast('Conversation renamed.', 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Rename failed', 'error');
    }
  };

  const outletCtx: OutletContextValue = {
    refreshSidebar: loadSessions,
    refreshContext: () => setContextRefreshKey((k) => k + 1),
    startNewChat,
  };

  return (
    <div className="flex h-screen w-full overflow-hidden bg-canvas text-ink">
      <Sidebar
        collapsed={sidebarCollapsed}
        onToggle={() => setSidebarCollapsed((c) => !c)}
        sessions={sessions}
        activeSessionId={sessionId}
        onNewChat={startNewChat}
        onDeleteSession={requestDeleteSession}
        onRenameSession={handleRenameSession}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        {/* Top bar (mobile menu + notifications + context panel toggle) */}
        <header className="flex h-14 shrink-0 items-center justify-between border-b border-taupe/35 bg-surface/90 px-4 backdrop-blur-sm">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setMobileMenuOpen(true)}
              className="rounded-lg p-1.5 text-mocha hover:bg-cream-200/70 lg:hidden"
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="flex items-center gap-2 lg:hidden">
              <img
                src="/logo.jpg"
                alt="MeetMind AI logo"
                className="h-7 w-7 rounded-lg bg-limestone object-contain p-0.5"
              />
              <span className="text-sm font-semibold text-espresso">MeetMind AI</span>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <NotificationBell />
            {!contextOpen && (
              <button
                onClick={() => setContextOpen(true)}
                className="hidden items-center gap-1.5 rounded-lg border border-taupe/45 bg-surface px-2.5 py-1.5 text-xs font-medium text-mocha transition-colors hover:bg-cream-50 hover:text-espresso xl:inline-flex"
              >
                <PanelRightOpen className="h-3.5 w-3.5" />
                Context
              </button>
            )}
          </div>
        </header>

        <main className="min-h-0 flex-1 overflow-y-auto">
          <Outlet context={outletCtx} />
        </main>
      </div>

      <ContextPanel
        open={contextOpen}
        onClose={() => setContextOpen(false)}
        refreshKey={contextRefreshKey}
      />

      <Modal
        open={Boolean(pendingDeleteSession)}
        onClose={() => setPendingDeleteSession(null)}
        title="Delete conversation?"
        description={pendingDeleteSession?.title || 'Conversation'}
      >
        <div className="space-y-4 text-xs text-ink-muted">
          <p className="leading-relaxed">
            Deleting this conversation removes its messages from the application database. By default, extracted long-term memories stay saved so future meeting briefs still benefit from them.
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
            <Button variant="secondary" size="sm" onClick={() => setPendingDeleteSession(null)}>
              Cancel
            </Button>
            <Button variant="danger" size="sm" onClick={confirmDeleteSession}>
              Delete Conversation
            </Button>
          </div>
        </div>
      </Modal>

      <OnboardingModal />
    </div>
  );
}
