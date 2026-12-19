import React, { useState } from 'react';
import { Sparkles, X, ShieldCheck, ArrowRight, FileText, BrainCircuit } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { api } from '../../lib/api';
import { Button } from '../ui/Button';
import { Input } from '../ui/Card';
import { useToast } from '../ui/Toast';

export function OnboardingModal() {
  const { user, profile, showOnboarding, dismissOnboarding, refreshProfile, loginWithGoogle, firebaseConfigured } =
    useAuth();
  const { toast } = useToast();
  const [name, setName] = useState(profile?.name || user?.name || '');
  const [email, setEmail] = useState(profile?.email || user?.email || '');
  const [role, setRole] = useState(profile?.role || '');
  const [org, setOrg] = useState(profile?.organization || '');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  if (!showOnboarding || !user) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!name.trim()) {
      setError('Please enter your name.');
      return;
    }
    if (!email.trim() || !email.includes('@')) {
      setError('Please enter a valid email address.');
      return;
    }
    setSaving(true);
    try {
      await api.patch('/api/profile', {
        name: name.trim(),
        role: role.trim(),
        organization: org.trim(),
        onboarding_completed: true,
      });
      await refreshProfile();
      dismissOnboarding();
      toast('Welcome to MeetMind AI. Your workspace is ready.', 'success');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save profile.');
    } finally {
      setSaving(false);
    }
  };

  const handleGoogle = async () => {
    setError('');
    try {
      await loginWithGoogle();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google Sign-In unavailable.');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink/50 p-4 backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-label="Welcome to MeetMind AI"
    >
      <div className="relative grid w-full max-w-4xl overflow-hidden rounded-3xl border border-line bg-surface shadow-modal md:grid-cols-2">
        <button
          type="button"
          onClick={dismissOnboarding}
          aria-label="Close welcome dialog"
          className="absolute right-4 top-4 z-10 rounded-full p-2 text-ink-subtle transition-colors hover:bg-cream-100 hover:text-ink"
        >
          <X className="h-4 w-4" />
        </button>

        {/* Left warm cream/beige editorial visual section */}
        <div className="flex flex-col justify-between bg-cream-100 p-8 md:p-10">
          <div className="flex items-center gap-2.5">
            <img
              src="/logo.jpg"
              alt="MeetMind AI logo"
              className="h-10 w-10 rounded-xl bg-limestone object-contain p-0.5 border border-obsidian/15"
            />
            <span className="text-sm font-semibold tracking-tight text-espresso">MeetMind AI</span>
          </div>

          {/* Original editorial memory-card illustration */}
          <div className="my-8 space-y-3">
            <div className="rounded-2xl border border-taupe/40 bg-surface p-4 shadow-soft">
              <div className="flex items-center justify-between text-[11px] font-medium text-taupe-dark">
                <span className="inline-flex items-center gap-1.5">
                  <FileText className="h-3.5 w-3.5 text-roasted" /> Meeting 01 · Discovery
                </span>
                <span className="text-roasted">Saved</span>
              </div>
              <p className="mt-2 text-xs leading-relaxed text-espresso">
                “Security review is the top priority. Implementation requested within 30 days with a cost breakdown.”
              </p>
            </div>

            <div className="ml-6 rounded-2xl border border-caramel/50 bg-caramel-soft p-4">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-burnt-dark">
                <BrainCircuit className="h-3.5 w-3.5 text-burnt" /> Persistent Memory Connected
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                <span className="rounded-md bg-surface px-2 py-0.5 text-[11px] text-roasted ring-1 ring-taupe/40">
                  Security priority
                </span>
                <span className="rounded-md bg-surface px-2 py-0.5 text-[11px] text-roasted ring-1 ring-taupe/40">
                  30-day timeline
                </span>
                <span className="rounded-md bg-surface px-2 py-0.5 text-[11px] text-burnt-dark ring-1 ring-burnt/30">
                  Pending cost breakdown
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2 rounded-xl border border-taupe/40 bg-surface px-3.5 py-2.5 text-xs text-mocha">
              <ShieldCheck className="h-4 w-4 shrink-0 text-roasted" />
              <span>Your next meeting brief automatically starts with this context.</span>
            </div>
          </div>

          <div>
            <p className="font-editorial text-3xl leading-tight text-espresso">
              Every conversation builds context.
            </p>
            <p className="mt-1.5 text-xs text-mocha">Your meetings remember. Your AI prepares.</p>
          </div>
        </div>

        {/* Right white form section */}
        <div className="flex flex-col justify-center bg-surface p-8 md:p-10">
          <div className="mb-6">
            <h2 className="font-editorial text-4xl leading-tight text-ink">Welcome to MeetMind AI</h2>
            <p className="mt-2 text-sm text-ink-muted">
              Prepare smarter. Remember everything that matters.
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-ink">Full name</label>
              <Input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Your name"
                autoComplete="name"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-ink">Email</label>
              <Input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@company.com"
                disabled
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-ink">Role (optional)</label>
                <Input
                  value={role}
                  onChange={(e) => setRole(e.target.value)}
                  placeholder="Account Lead"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-ink">Organization (optional)</label>
                <Input
                  value={org}
                  onChange={(e) => setOrg(e.target.value)}
                  placeholder="Company"
                />
              </div>
            </div>

            {error && (
              <p className="rounded-lg bg-rust-light px-3 py-2 text-xs text-rust">{error}</p>
            )}

            <Button type="submit" size="lg" className="w-full" disabled={saving}>
              {saving ? 'Saving…' : 'Get started'}
              <ArrowRight className="h-4 w-4" />
            </Button>

            {firebaseConfigured && (
              <Button
                type="button"
                variant="secondary"
                size="lg"
                className="w-full"
                onClick={handleGoogle}
              >
                Continue with Google
              </Button>
            )}

            <p className="pt-2 text-center text-[11px] leading-relaxed text-ink-subtle">
              By continuing, you acknowledge MeetMind AI’s{' '}
              <a href="/settings" onClick={dismissOnboarding} className="underline hover:text-ink">
                Privacy controls
              </a>{' '}
              and{' '}
              <a href="/settings" onClick={dismissOnboarding} className="underline hover:text-ink">
                Data &amp; Memory terms
              </a>
              . You can delete conversations and memories independently anytime.
            </p>
          </form>
        </div>
      </div>
    </div>
  );
}
