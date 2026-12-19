import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { CalendarDays, Link2, RefreshCw, Unlink, CheckCircle2, AlertCircle, Wand2 } from 'lucide-react';
import { api } from '../lib/api';
import { formatDateTime } from '../lib/format';
import { useToast } from '../components/ui/Toast';
import { Button } from '../components/ui/Button';
import { Badge, Card } from '../components/ui/Card';
import { EmptyState, Spinner } from '../components/ui/Modal';

interface CalStatus {
  configured: boolean;
  connected: boolean;
  synced_email?: string | null;
  last_synced_at?: string | null;
  last_error?: string | null;
  label: string;
}

interface CalEvent {
  id: string;
  title: string;
  description?: string;
  start: string;
  end: string;
  location?: string;
  meeting_link?: string;
  attendees: { name: string; email: string }[];
}

export function CalendarPage() {
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const { toast } = useToast();
  const [status, setStatus] = useState<CalStatus | null>(null);
  const [events, setEvents] = useState<CalEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);

  // Surface OAuth callback result
  useEffect(() => {
    const cal = params.get('calendar');
    if (cal === 'connected') {
      toast('Google Calendar connected successfully.', 'success');
      setParams({}, { replace: true });
    } else if (cal === 'error') {
      toast(params.get('msg') || 'Google Calendar connection failed.', 'error');
      setParams({}, { replace: true });
    }
  }, [params, setParams, toast]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const st = await api.get<CalStatus>('/api/calendar/status');
      setStatus(st);
      if (st.connected) {
        const ev = await api.get<{ events: CalEvent[]; synced: boolean; message?: string }>('/api/calendar/events');
        setEvents(ev.events || []);
        if (!ev.synced && ev.message) toast(ev.message, 'error');
      }
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to load calendar status', 'error');
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    load();
  }, [load]);

  const handleConnect = async () => {
    try {
      const res = await api.get<{ auth_url: string }>('/api/calendar/auth-url');
      window.location.href = res.auth_url;
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Google Calendar OAuth not configured', 'error');
    }
  };

  const handleDisconnect = async () => {
    try {
      await api.post('/api/calendar/disconnect');
      setEvents([]);
      toast('Disconnected Google Calendar.', 'info');
      await load();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Disconnect failed', 'error');
    }
  };

  const handleSync = async () => {
    setSyncing(true);
    try {
      const ev = await api.get<{ events: CalEvent[]; synced: boolean; message?: string }>('/api/calendar/events');
      setEvents(ev.events || []);
      toast(ev.synced ? 'Google Calendar synced.' : ev.message || 'Sync failed', ev.synced ? 'success' : 'error');
      await load();
    } finally {
      setSyncing(false);
    }
  };

  const importAndPrepare = async (ev: CalEvent) => {
    try {
      const created = await api.post<{ id: string }>('/api/meetings', {
        title: ev.title,
        description: ev.description || '',
        scheduled_at: ev.start || new Date().toISOString(),
        duration_minutes: 30,
        location: ev.location || '',
        meeting_link: ev.meeting_link || '',
        participant_names: (ev.attendees || []).map((a) => a.name || a.email).filter(Boolean),
      });
      toast('Imported event into Meetings.', 'success');
      navigate(`/prep?meeting=${created.id}`);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Import failed', 'error');
    }
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6 p-6 md:p-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-editorial text-4xl text-ink">Calendar & Sync</h1>
          <p className="mt-1 text-sm text-ink-muted">
            Connect Google Calendar via OAuth 2.0 to pull upcoming events accurately.
          </p>
        </div>
        {status?.connected && (
          <div className="flex gap-2">
            <Button variant="secondary" size="sm" onClick={handleSync} disabled={syncing}>
              <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} /> Sync
            </Button>
            <Button variant="danger" size="sm" onClick={handleDisconnect}>
              <Unlink className="h-3.5 w-3.5" /> Disconnect
            </Button>
          </div>
        )}
      </div>

      {loading ? (
        <Spinner label="Checking calendar integration…" />
      ) : (
        <>
          <Card className="flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                {status?.connected ? (
                  <CheckCircle2 className="h-4 w-4 text-sage" />
                ) : (
                  <AlertCircle className="h-4 w-4 text-amberink" />
                )}
                <span className="text-sm font-semibold text-ink">Google Calendar</span>
                <Badge variant={status?.connected ? 'confirmed' : status?.configured ? 'cream' : 'warning'}>
                  {status?.connected ? 'Connected' : status?.configured ? 'Ready to connect' : 'Not configured'}
                </Badge>
              </div>
              <p className="text-xs text-ink-muted">{status?.label}</p>
              {status?.synced_email && (
                <p className="text-xs text-ink-subtle">Account: {status.synced_email}</p>
              )}
              {status?.last_synced_at && (
                <p className="text-[11px] text-ink-subtle">Last synced: {formatDateTime(status.last_synced_at)}</p>
              )}
              {status?.last_error && <p className="text-xs text-rust">{status.last_error}</p>}
            </div>

            {!status?.connected && (
              <Button onClick={handleConnect} disabled={!status?.configured}>
                <Link2 className="h-4 w-4" /> Connect Google Calendar
              </Button>
            )}
          </Card>

          {status?.connected ? (
            events.length === 0 ? (
              <EmptyState
                icon={<CalendarDays className="h-5 w-5" />}
                title="No upcoming events in the next 30 days"
                description="Your Google Calendar is synced, and there are no upcoming events in this window."
              />
            ) : (
              <div className="space-y-3">
                {events.map((ev) => (
                  <Card key={ev.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
                    <div>
                      <p className="text-sm font-semibold text-ink">{ev.title}</p>
                      <p className="mt-0.5 text-xs text-ink-muted">{formatDateTime(ev.start)}</p>
                      {ev.attendees?.length > 0 && (
                        <p className="mt-1 text-[11px] text-ink-subtle">
                          {ev.attendees.map((a) => a.name || a.email).join(', ')}
                        </p>
                      )}
                    </div>
                    <Button size="sm" variant="secondary" onClick={() => importAndPrepare(ev)}>
                      <Wand2 className="h-3.5 w-3.5" /> Import & Prepare
                    </Button>
                  </Card>
                ))}
              </div>
            )
          ) : (
            <Card className="bg-cream-50/70 text-xs leading-relaxed text-ink-muted">
              <strong className="text-ink">Honest sync status:</strong> MeetMind AI does not display mock calendar events or simulated sync states. Configure{' '}
              <code className="rounded bg-cream-200 px-1 py-0.5">GOOGLE_CLIENT_ID</code> and{' '}
              <code className="rounded bg-cream-200 px-1 py-0.5">GOOGLE_CLIENT_SECRET</code> in{' '}
              <code className="rounded bg-cream-200 px-1 py-0.5">backend/.env</code> to enable live Google Calendar OAuth sync. Meanwhile, you can manage meetings directly in the Meetings module.
            </Card>
          )}
        </>
      )}
    </div>
  );
}
