import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell, CheckCheck, Clock } from 'lucide-react';
import { api } from '../../lib/api';
import { formatDateTime } from '../../lib/format';
import type { NotificationItem } from '../../types';

export function NotificationBell() {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [unread, setUnread] = useState(0);
  const [loading, setLoading] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get<{ notifications: NotificationItem[]; unread_count: number }>(
        '/api/notifications'
      );
      setItems(res.notifications);
      setUnread(res.unread_count);
    } catch {
      /* non-fatal */
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!open) return;
    const onOutside = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, [open]);

  const markAllRead = async () => {
    try {
      await api.post('/api/notifications/mark-all-read');
      setItems((prev) => prev.map((n) => ({ ...n, read: true })));
      setUnread(0);
    } catch {
      /* ignore */
    }
  };

  const handleClickItem = async (n: NotificationItem) => {
    if (!n.read) {
      api.patch(`/api/notifications/${n.id}`, { read: true }).catch(() => {});
      setItems((prev) => prev.map((x) => (x.id === n.id ? { ...x, read: true } : x)));
      setUnread((c) => Math.max(0, c - 1));
    }
    setOpen(false);
    if (n.link) navigate(n.link);
  };

  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => {
          const next = !open;
          setOpen(next);
          if (next) load();
        }}
        className="relative inline-flex items-center justify-center rounded-lg border border-taupe/45 bg-surface p-1.5 text-mocha transition-colors hover:bg-cream-50 hover:text-espresso"
        aria-label="Notifications"
      >
        <Bell className="h-4 w-4" />
        {unread > 0 && (
          <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-burnt px-1 text-[9px] font-semibold text-white">
            {unread > 9 ? '9+' : unread}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 top-10 z-50 w-80 overflow-hidden rounded-xl border border-line bg-surface shadow-modal">
          <div className="flex items-center justify-between border-b border-line px-3.5 py-2.5">
            <span className="text-xs font-semibold text-ink">Reminders & Notifications</span>
            {unread > 0 && (
              <button
                onClick={markAllRead}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-sage hover:underline"
              >
                <CheckCheck className="h-3 w-3" /> Mark all read
              </button>
            )}
          </div>
          <div className="max-h-80 overflow-y-auto">
            {loading && items.length === 0 ? (
              <p className="p-4 text-center text-xs text-ink-subtle">Checking reminders…</p>
            ) : items.length === 0 ? (
              <p className="p-6 text-center text-xs text-ink-subtle">
                You’re all caught up. Upcoming meeting and deadline reminders appear here.
              </p>
            ) : (
              <ul className="divide-y divide-line">
                {items.slice(0, 12).map((n) => (
                  <li key={n.id}>
                    <button
                      onClick={() => handleClickItem(n)}
                      className={`flex w-full items-start gap-2.5 px-3.5 py-3 text-left text-xs transition-colors hover:bg-cream-50 ${
                        !n.read ? 'bg-cream-50/70' : ''
                      }`}
                    >
                      <span
                        className={`mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full ${
                          !n.read ? 'bg-sage' : 'bg-transparent'
                        }`}
                      />
                      <div className="min-w-0 flex-1">
                        <p className="font-medium text-ink">{n.title}</p>
                        {n.body && <p className="mt-0.5 line-clamp-2 text-[11px] text-ink-muted">{n.body}</p>}
                        <p className="mt-1 inline-flex items-center gap-1 text-[10px] text-ink-subtle">
                          <Clock className="h-2.5 w-2.5" /> {formatDateTime(n.created_at)}
                        </p>
                      </div>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
