import React, { useMemo, useState } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import {
  Sparkles,
  Plus,
  Search,
  LayoutDashboard,
  CalendarDays,
  CalendarClock,
  BrainCircuit,
  Users,
  CheckSquare,
  Lightbulb,
  BarChart3,
  Settings,
  LogOut,
  PanelLeftClose,
  PanelLeftOpen,
  MessageSquare,
  Wand2,
  Trash2,
  Pencil,
  Check,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { groupSessionsByDate } from '../../lib/format';
import { cn } from '../../lib/cn';
import type { ChatSession } from '../../types';

interface SidebarProps {
  collapsed: boolean;
  onToggle: () => void;
  sessions: ChatSession[];
  activeSessionId?: string;
  onNewChat: () => void;
  onDeleteSession: (id: string) => void;
  onRenameSession: (id: string, title: string) => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

const navItems = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/prep', label: 'Prep Studio', icon: Wand2 },
  { to: '/meetings', label: 'Meetings', icon: CalendarDays },
  { to: '/upcoming', label: 'Upcoming', icon: CalendarClock },
  { to: '/memory', label: 'AI Memory', icon: BrainCircuit },
  { to: '/people', label: 'People', icon: Users },
  { to: '/tasks', label: 'Tasks', icon: CheckSquare },
  { to: '/insights', label: 'AI Insights', icon: Lightbulb },
  { to: '/analytics', label: 'Analytics', icon: BarChart3 },
  { to: '/calendar', label: 'Calendar', icon: CalendarDays },
  { to: '/settings', label: 'Settings', icon: Settings },
];

export function Sidebar({
  collapsed,
  onToggle,
  sessions,
  activeSessionId,
  onNewChat,
  onDeleteSession,
  onRenameSession,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const { user, profile, logout, setShowOnboarding } = useAuth();
  const [historyFilter, setHistoryFilter] = useState('');
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const navigate = useNavigate();

  const grouped = useMemo(() => {
    const q = historyFilter.trim().toLowerCase();
    const filtered = q
      ? sessions.filter((s) => (s.title || '').toLowerCase().includes(q))
      : sessions;
    return groupSessionsByDate(filtered.slice(0, 24));
  }, [sessions, historyFilter]);

  const handleNav = () => onCloseMobile();

  const content = (
    <aside
      className={cn(
        'flex h-full flex-col border-r border-mocha bg-espresso text-cream-100 transition-all duration-200',
        collapsed ? 'w-[68px]' : 'w-[264px]'
      )}
    >
      {/* Logo & collapse */}
      <div className="flex h-14 items-center justify-between border-b border-mocha/90 px-3">
        <button
          onClick={() => navigate('/')}
          className="flex items-center gap-2.5 overflow-hidden text-left"
        >
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-burnt text-white shadow-soft">
            <Sparkles className="h-4 w-4" />
          </div>
          {!collapsed && (
            <div className="min-w-0">
              <div className="truncate text-sm font-semibold tracking-tight text-cream-100">MeetMind AI</div>
              <div className="truncate text-[10px] text-taupe">Persistent memory</div>
            </div>
          )}
        </button>
        <button
          onClick={onToggle}
          className="hidden rounded-md p-1.5 text-taupe transition-colors hover:bg-mocha hover:text-cream-100 lg:inline-flex"
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        >
          {collapsed ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
        </button>
      </div>

      {/* Primary actions */}
      <div className="space-y-1.5 p-2.5">
        <button
          onClick={() => {
            onNewChat();
            onCloseMobile();
          }}
          className={cn(
            'flex w-full items-center gap-2 rounded-lg bg-burnt px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-caramel hover:text-espresso',
            collapsed && 'justify-center px-0'
          )}
          title="New Chat"
        >
          <Plus className="h-4 w-4 shrink-0" />
          {!collapsed && <span>New Chat</span>}
        </button>

        <NavLink
          to="/search"
          onClick={handleNav}
          className={({ isActive }) =>
            cn(
              'flex w-full items-center gap-2 rounded-lg border border-mocha bg-mocha/60 px-3 py-1.5 text-xs text-taupe transition-colors hover:border-roasted hover:bg-mocha hover:text-cream-100',
              isActive && 'border-burnt/60 bg-roasted text-cream-100',
              collapsed && 'justify-center px-0'
            )
          }
          title="Search"
        >
          <Search className="h-3.5 w-3.5 shrink-0" />
          {!collapsed && <span>Global Search</span>}
        </NavLink>
      </div>

      {/* Navigation */}
      <div className="flex-1 overflow-y-auto px-2 pb-3">
        <nav className="space-y-0.5">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                onClick={handleNav}
                title={item.label}
                className={({ isActive }) =>
                  cn(
                    'relative flex items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-[13px] font-medium transition-colors',
                    isActive
                      ? 'bg-roasted text-cream-100 before:absolute before:left-0 before:top-1.5 before:bottom-1.5 before:w-[3px] before:rounded-r before:bg-burnt'
                      : 'text-taupe hover:bg-mocha hover:text-cream-100',
                    collapsed && 'justify-center px-0'
                  )
                }
              >
                {({ isActive }) => (
                  <>
                    <Icon className={cn('h-4 w-4 shrink-0', isActive ? 'text-caramel' : 'text-taupe')} />
                    {!collapsed && <span className="truncate">{item.label}</span>}
                  </>
                )}
              </NavLink>
            );
          })}
        </nav>

        {/* Grouped Chat History */}
        {!collapsed && (
          <div className="mt-5 border-t border-mocha pt-3">
            <div className="mb-2 flex items-center justify-between px-2">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-taupe/80">
                Chat History
              </span>
            </div>
            {sessions.length > 3 && (
              <div className="mb-2 px-1">
                <input
                  value={historyFilter}
                  onChange={(e) => setHistoryFilter(e.target.value)}
                  placeholder="Filter chats…"
                  className="w-full rounded-md border border-mocha bg-mocha/60 px-2.5 py-1 text-[11px] text-cream-100 placeholder:text-taupe/70 focus:border-caramel focus:outline-none"
                />
              </div>
            )}
            {grouped.length === 0 ? (
              <p className="px-2 py-1 text-[11px] text-taupe/70">No conversations yet.</p>
            ) : (
              <div className="space-y-3">
                {grouped.map((group) => (
                  <div key={group.label}>
                    <div className="mb-1 px-2 text-[10px] font-medium uppercase tracking-wide text-taupe/70">
                      {group.label}
                    </div>
                    <div className="space-y-0.5">
                      {group.items.map((ses) => (
                        <div
                          key={ses.id}
                          className={cn(
                            'group relative flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs transition-colors',
                            activeSessionId === ses.id
                              ? 'bg-roasted text-cream-100 font-medium before:absolute before:left-0 before:top-1.5 before:bottom-1.5 before:w-[2px] before:rounded-r before:bg-burnt'
                              : 'text-taupe hover:bg-mocha hover:text-cream-100'
                          )}
                        >
                          {renamingId === ses.id ? (
                            <form
                              onSubmit={(e) => {
                                e.preventDefault();
                                if (renameDraft.trim()) {
                                  onRenameSession(ses.id, renameDraft.trim());
                                }
                                setRenamingId(null);
                              }}
                              className="flex flex-1 items-center gap-1"
                            >
                              <input
                                autoFocus
                                value={renameDraft}
                                onChange={(e) => setRenameDraft(e.target.value)}
                                onBlur={() => setRenamingId(null)}
                                className="w-full rounded border border-caramel/60 bg-espresso px-1.5 py-0.5 text-xs text-cream-100 focus:outline-none"
                              />
                              <button
                                type="submit"
                                onMouseDown={(e) => e.preventDefault()}
                                className="rounded p-0.5 text-caramel hover:bg-mocha"
                                aria-label="Save title"
                              >
                                <Check className="h-3 w-3" />
                              </button>
                            </form>
                          ) : (
                            <>
                              <button
                                onClick={() => {
                                  navigate(`/chat/${ses.id}`);
                                  onCloseMobile();
                                }}
                                className="flex min-w-0 flex-1 items-center gap-2 text-left"
                              >
                                <MessageSquare className="h-3.5 w-3.5 shrink-0 opacity-80" />
                                <span className="truncate">{ses.title || 'New conversation'}</span>
                              </button>
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setRenamingId(ses.id);
                                  setRenameDraft(ses.title || '');
                                }}
                                className="hidden rounded p-0.5 text-taupe hover:bg-roasted hover:text-cream-100 group-hover:inline-flex"
                                aria-label="Rename conversation"
                              >
                                <Pencil className="h-3 w-3" />
                              </button>
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onDeleteSession(ses.id);
                                }}
                                className="hidden rounded p-0.5 text-taupe hover:bg-burnt/25 hover:text-caramel group-hover:inline-flex"
                                aria-label="Delete conversation"
                              >
                                <Trash2 className="h-3 w-3" />
                              </button>
                            </>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* User profile footer */}
      <div className="border-t border-mocha bg-mocha/35 p-2.5">
        <div className={cn('flex items-center gap-2.5', collapsed && 'flex-col justify-center')}>
          <button
            onClick={() => setShowOnboarding(true)}
            className="flex min-w-0 flex-1 items-center gap-2 rounded-lg p-1 text-left transition-colors hover:bg-mocha"
            title="Profile & Welcome"
          >
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-roasted text-xs font-semibold text-cream-100 ring-1 ring-caramel/40">
              {(profile?.name || user?.name || 'U').slice(0, 1).toUpperCase()}
            </div>
            {!collapsed && (
              <div className="min-w-0 flex-1">
                <div className="truncate text-xs font-medium text-cream-100">{profile?.name || user?.name}</div>
                <div className="truncate text-[10px] text-taupe">
                  {user?.auth_mode === 'firebase' ? 'Firebase Auth' : 'Local Dev Mode'}
                </div>
              </div>
            )}
          </button>
          <button
            onClick={logout}
            title="Log out"
            aria-label="Log out"
            className="rounded-lg p-1.5 text-taupe transition-colors hover:bg-burnt/25 hover:text-caramel"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>
    </aside>
  );

  return (
    <>
      <div className="hidden h-full lg:block">{content}</div>
      {mobileOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div className="fixed inset-0 bg-espresso/60 backdrop-blur-sm" onClick={onCloseMobile} />
          <div className="relative z-50 h-full">{content}</div>
        </div>
      )}
    </>
  );
}
