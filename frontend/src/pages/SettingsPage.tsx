import React, { useCallback, useEffect, useState } from 'react';
import { Shield, Database, Trash2, Download, Save, KeyRound, BrainCircuit } from 'lucide-react';
import { sendPasswordResetEmail } from 'firebase/auth';
import { useAuth } from '../context/AuthContext';
import { firebaseAuth, isFirebaseClientConfigured } from '../lib/firebase';
import { api, downloadAuthenticatedFile } from '../lib/api';
import { formatBytes } from '../lib/format';
import { useToast } from '../components/ui/Toast';
import { Button } from '../components/ui/Button';
import { Badge, Card, Input, Select } from '../components/ui/Card';
import { Spinner } from '../components/ui/Modal';
import type { IntegrationStatus, UploadedFileDoc, UserPreferences } from '../types';

export function SettingsPage() {
  const { user, profile, refreshProfile, logout } = useAuth();
  const { toast } = useToast();

  const [status, setStatus] = useState<IntegrationStatus | null>(null);
  const [prefs, setPrefs] = useState<UserPreferences | null>(null);
  const [files, setFiles] = useState<UploadedFileDoc[]>([]);
  const [name, setName] = useState(profile?.name || '');
  const [role, setRole] = useState(profile?.role || '');
  const [org, setOrg] = useState(profile?.organization || '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const loadAll = useCallback(async () => {
    setError('');
    try {
      const [st, pr, fl] = await Promise.all([
        api.get<IntegrationStatus>('/api/status'),
        api.get<UserPreferences>('/api/preferences'),
        api.get<{ files: UploadedFileDoc[] }>('/api/files'),
      ]);
      setStatus(st);
      setPrefs(pr);
      setFiles(fl.files);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load settings');
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  useEffect(() => {
    if (profile) {
      setName(profile.name || '');
      setRole(profile.role || '');
      setOrg(profile.organization || '');
    }
  }, [profile]);

  const saveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      toast('Name cannot be empty.', 'error');
      return;
    }
    setSaving(true);
    try {
      await api.patch('/api/profile', { name: name.trim(), role: role.trim(), organization: org.trim() });
      await refreshProfile();
      toast('Profile updated.', 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not update profile', 'error');
    } finally {
      setSaving(false);
    }
  };

  const updatePref = async (patch: Partial<UserPreferences>) => {
    if (!prefs) return;
    try {
      const next = { ...prefs, ...patch };
      setPrefs(next);
      await api.patch('/api/preferences', patch);
      toast('Preference saved.', 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not save preference', 'error');
    }
  };

  const deleteFile = async (id: string) => {
    try {
      await api.delete(`/api/files/${id}`);
      toast('File deleted.', 'info');
      await loadAll();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Delete failed', 'error');
    }
  };

  const exportAllData = async () => {
    try {
      const data = await api.get<Record<string, unknown>>('/api/account/export');
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `meetmind-export-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      toast('Full account data exported as JSON.', 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Export failed', 'error');
    }
  };

  const clearMemoriesOnly = async () => {
    if (!window.confirm('Clear ALL saved long-term memories (keeping your meetings and conversations)?')) return;
    try {
      const res = await api.delete<{ deleted_count: number }>('/api/memories');
      toast(`Cleared ${res.deleted_count} long-term memory item(s).`, 'info');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not clear memories', 'error');
    }
  };

  const wipeData = async (deleteMemories: boolean) => {
    const msg = deleteMemories
      ? 'Delete ALL meetings, conversations, tasks, files, AND long-term memories?'
      : 'Delete all conversations and meetings while keeping your long-term memories?';
    if (!window.confirm(msg)) return;
    try {
      await api.delete(`/api/account/data?delete_memories=${deleteMemories}`);
      toast(
        deleteMemories
          ? 'All workspace data and memories deleted.'
          : 'App records deleted. Long-term memories preserved.',
        'info'
      );
      await loadAll();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Deletion failed', 'error');
    }
  };

  const sendReset = async () => {
    if (!isFirebaseClientConfigured || !firebaseAuth || !user?.email) return;
    try {
      await sendPasswordResetEmail(firebaseAuth, user.email);
      toast(`Password reset email sent to ${user.email}.`, 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not send reset email', 'error');
    }
  };

  if (error && !status) {
    return (
      <div className="p-8">
        <Card className="border-rust/25 bg-rust-light text-sm text-rust">{error}</Card>
      </div>
    );
  }

  if (!status || !prefs) {
    return (
      <div className="flex h-full items-center justify-center p-10">
        <Spinner label="Loading settings…" />
      </div>
    );
  }

  const missingEnv: string[] = [];
  if (!status.llm.configured) missingEnv.push('GROQ_API_KEY (Groq LLM + Whisper transcription)');
  if (!status.memory.configured) missingEnv.push('HINDSIGHT_BASE_URL & HINDSIGHT_API_KEY (Live Hindsight memory)');
  if (!status.database.firebase_configured) missingEnv.push('FIREBASE_SERVICE_ACCOUNT_* & VITE_FIREBASE_* (Auth, Firestore, Storage)');
  if (!status.calendar.configured) missingEnv.push('GOOGLE_CLIENT_ID & GOOGLE_CLIENT_SECRET (Google Calendar OAuth)');

  return (
    <div className="mx-auto max-w-5xl space-y-6 p-6 md:p-8">
      <div>
        <h1 className="font-editorial text-4xl text-ink">Settings & Privacy</h1>
        <p className="mt-1 text-sm text-ink-muted">
          Manage your profile, notifications, uploaded files, integration diagnostics, and memory privacy.
        </p>
      </div>

      {/* System Integration Diagnostics */}
      <Card className="space-y-4">
        <div className="flex items-center gap-2 text-sm font-semibold text-ink">
          <Database className="h-4 w-4 text-sage" /> Connected Services (Live Status)
        </div>
        <div className="grid gap-3 text-xs sm:grid-cols-2 lg:grid-cols-3">
          {[
            { label: 'Database', value: status.database.label, ok: status.database.mode === 'firebase' },
            { label: 'Storage', value: status.storage.label, ok: status.storage.mode === 'firebase_storage' },
            { label: 'LLM (Groq)', value: status.llm.label, ok: status.llm.configured },
            { label: 'Transcription', value: status.transcription.label, ok: status.transcription.configured },
            { label: 'Long-Term Memory', value: status.memory.label, ok: status.memory.live_hindsight },
            { label: 'Google Calendar', value: status.calendar.label, ok: status.calendar.connected },
          ].map((item) => (
            <div key={item.label} className="rounded-lg border border-line bg-canvas p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="font-medium text-ink">{item.label}</span>
                <Badge variant={item.ok ? 'confirmed' : 'warning'}>{item.ok ? 'Live' : 'Fallback / Off'}</Badge>
              </div>
              <p className="mt-1.5 text-[11px] text-ink-muted">{item.value}</p>
            </div>
          ))}
        </div>

        {missingEnv.length > 0 && (
          <div className="rounded-lg border border-amberink/20 bg-amberink-light/60 p-3 text-xs text-ink-muted">
            <p className="font-semibold text-amberink">Credentials needed for full live cloud mode:</p>
            <ul className="mt-1 space-y-0.5 pl-4 text-[11px] list-disc">
              {missingEnv.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </div>
        )}
      </Card>

      {/* Profile */}
      <Card>
        <h2 className="mb-4 text-sm font-semibold text-ink">Profile</h2>
        <form onSubmit={saveProfile} className="grid gap-3 sm:grid-cols-3">
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Full name" />
          <Input value={role} onChange={(e) => setRole(e.target.value)} placeholder="Role" />
          <Input value={org} onChange={(e) => setOrg(e.target.value)} placeholder="Organization" />
          <div className="sm:col-span-3">
            <Button type="submit" size="sm" disabled={saving}>
              <Save className="h-3.5 w-3.5" /> {saving ? 'Saving…' : 'Save Profile'}
            </Button>
          </div>
        </form>
      </Card>

      {/* Preferences */}
      <Card className="space-y-3">
        <h2 className="text-sm font-semibold text-ink">Memory, Notification & Prep Preferences</h2>
        {[
          { key: 'auto_extract_memory' as const, label: 'Auto-extract durable memories from chat messages' },
          { key: 'meeting_reminders' as const, label: 'Upcoming meeting reminders (within 24 hours)' },
          { key: 'task_reminders' as const, label: 'Overdue task deadline reminders' },
          { key: 'email_digests' as const, label: 'Email digest preference (requires email provider)' },
        ].map((item) => (
          <label key={item.key} className="flex items-center justify-between rounded-lg border border-line px-3.5 py-2.5 text-xs">
            <span className="text-ink">{item.label}</span>
            <input
              type="checkbox"
              checked={Boolean(prefs[item.key])}
              onChange={(e) => updatePref({ [item.key]: e.target.checked })}
              className="h-4 w-4 accent-burnt"
            />
          </label>
        ))}

        <div className="grid gap-3 pt-2 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-medium text-ink">Default meeting duration</label>
            <Select
              value={prefs.default_meeting_duration || 30}
              onChange={(e) => updatePref({ default_meeting_duration: Number(e.target.value) })}
            >
              <option value={15}>15 minutes</option>
              <option value={30}>30 minutes</option>
              <option value={45}>45 minutes</option>
              <option value={60}>60 minutes</option>
            </Select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-ink">Default follow-up tone</label>
            <Select
              value={prefs.default_tone || 'executive'}
              onChange={(e) => updatePref({ default_tone: e.target.value })}
            >
              <option value="executive">Executive</option>
              <option value="concise">Concise</option>
              <option value="persuasive">Persuasive</option>
              <option value="technical">Technical</option>
              <option value="warm">Warm</option>
            </Select>
          </div>
        </div>
      </Card>

      {/* Account Security */}
      <Card className="space-y-3">
        <div className="flex items-center gap-2 text-sm font-semibold text-ink">
          <KeyRound className="h-4 w-4 text-ink-muted" /> Account Security
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-line bg-canvas p-3 text-xs">
          <div>
            <p className="font-medium text-ink">{user?.email}</p>
            <p className="text-[11px] text-ink-subtle">
              Authentication provider: {user?.auth_mode === 'firebase' ? 'Firebase Authentication' : 'Local Dev Token (PBKDF2 + HMAC)'}
            </p>
          </div>
          <div className="flex gap-2">
            {isFirebaseClientConfigured && (
              <Button variant="secondary" size="sm" onClick={sendReset}>
                Send Password Reset
              </Button>
            )}
            <Button variant="ghost" size="sm" onClick={logout}>
              Log Out
            </Button>
          </div>
        </div>
      </Card>

      {/* Uploaded Files */}
      <Card className="space-y-3">
        <h2 className="text-sm font-semibold text-ink">Uploaded Files ({files.length})</h2>
        {files.length === 0 ? (
          <p className="text-xs text-ink-subtle">No files uploaded yet.</p>
        ) : (
          <div className="space-y-2 text-xs">
            {files.map((f) => (
              <div key={f.id} className="flex items-center justify-between rounded-lg border border-line px-3 py-2">
                <div>
                  <p className="font-medium text-ink">{f.filename}</p>
                  <p className="text-[10px] text-ink-subtle">{formatBytes(f.size_bytes)} · {f.storage_mode}</p>
                </div>
                <div className="flex gap-1.5">
                  <button
                    onClick={() => downloadAuthenticatedFile(`/api/files/${f.id}/download`, f.filename)}
                    className="rounded p-1.5 text-ink-subtle hover:bg-cream-100 hover:text-ink"
                    aria-label="Download"
                  >
                    <Download className="h-3.5 w-3.5" />
                  </button>
                  <button
                    onClick={() => deleteFile(f.id)}
                    className="rounded p-1.5 text-ink-subtle hover:bg-rust-light hover:text-rust"
                    aria-label="Delete file"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      {/* Privacy & Deletion */}
      <Card className="space-y-3 border-rust/20">
        <div className="flex items-center gap-2 text-sm font-semibold text-ink">
          <Shield className="h-4 w-4 text-rust" /> Privacy, Export & Data Deletion
        </div>
        <p className="text-xs leading-relaxed text-ink-muted">
          Deleting a <strong>conversation or meeting</strong> removes its record from Firestore while keeping extracted long-term facts in Hindsight unless you explicitly check the option to delete linked memories too. You can also export your data or clear long-term memories independently below.
        </p>
        <div className="flex flex-wrap gap-2 pt-1">
          <Button variant="secondary" size="sm" onClick={exportAllData}>
            <Download className="h-3.5 w-3.5" /> Export All Data (JSON)
          </Button>
          <Button variant="secondary" size="sm" onClick={clearMemoriesOnly}>
            <BrainCircuit className="h-3.5 w-3.5" /> Clear Long-Term Memories Only
          </Button>
          <Button variant="secondary" size="sm" onClick={() => wipeData(false)}>
            Clear Chats & Meetings (Keep Memories)
          </Button>
          <Button variant="danger" size="sm" onClick={() => wipeData(true)}>
            Delete All Data & Long-Term Memories
          </Button>
        </div>
      </Card>
    </div>
  );
}
