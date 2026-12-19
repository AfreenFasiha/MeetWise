import React, { useState } from 'react';
import { Sparkles, ArrowRight, BrainCircuit, ShieldCheck, CalendarDays } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { Button } from '../components/ui/Button';
import { Badge, Input } from '../components/ui/Card';

export function AuthPage() {
  const { loginWithEmail, registerWithEmail, loginWithGoogle, firebaseConfigured } = useAuth();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (mode === 'register' && !name.trim()) {
      setError('Please enter your name.');
      return;
    }
    if (!email.trim() || !email.includes('@')) {
      setError('Please enter a valid email address.');
      return;
    }
    if (password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }
    setSubmitting(true);
    try {
      if (mode === 'register') {
        await registerWithEmail(name.trim(), email.trim(), password);
      } else {
        await loginWithEmail(email.trim(), password);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogle = async () => {
    setError('');
    try {
      await loginWithGoogle();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google Sign-In is not configured.');
    }
  };

  return (
    <div className="min-h-screen bg-cream-100 p-4 md:flex md:items-center md:justify-center md:p-8">
      <div className="mx-auto grid w-full max-w-5xl overflow-hidden rounded-3xl border border-taupe/40 bg-surface shadow-modal md:grid-cols-2">
        {/* Editorial Left Column — Warm Cream + Espresso + Burnt Orange accents */}
        <div className="flex flex-col justify-between border-b border-taupe/30 bg-cream-50 p-8 md:border-b-0 md:border-r md:p-12">
          <div className="flex items-center gap-2.5">
            <img
              src="/logo.jpg"
              alt="MeetMind AI logo"
              className="h-11 w-11 rounded-xl bg-limestone object-contain p-0.5 border border-obsidian/15"
            />
            <div>
              <div className="text-sm font-semibold tracking-tight text-espresso">MeetMind AI</div>
              <div className="text-[11px] text-taupe-dark">Persistent Meeting Intelligence</div>
            </div>
          </div>

          <div className="my-10 space-y-4">
            <h1 className="font-editorial text-4xl leading-[1.08] text-espresso md:text-5xl">
              Your meetings remember. Your AI prepares.
            </h1>
            <p className="max-w-sm text-sm leading-relaxed text-mocha">
              Every discussion, concern, decision, and commitment stays connected across sessions so your next briefing already knows what matters.
            </p>

            <div className="space-y-2.5 pt-3 text-xs text-mocha">
              <div className="flex items-center gap-2.5">
                <BrainCircuit className="h-4 w-4 text-burnt" />
                <span>Hindsight long-term memory across meetings and chats</span>
              </div>
              <div className="flex items-center gap-2.5">
                <CalendarDays className="h-4 w-4 text-roasted" />
                <span>Personalized briefs, talking points, and follow-ups</span>
              </div>
              <div className="flex items-center gap-2.5">
                <ShieldCheck className="h-4 w-4 text-roasted" />
                <span>User-isolated storage with granular deletion controls</span>
              </div>
            </div>
          </div>

          <div className="text-[11px] text-ink-subtle">
            {firebaseConfigured ? (
              <Badge variant="confirmed">Firebase Authentication active</Badge>
            ) : (
              <Badge variant="warning">Local Dev Auth active (add Firebase env vars for Google OAuth)</Badge>
            )}
          </div>
        </div>

        {/* Form Right Column */}
        <div className="flex flex-col justify-center p-8 md:p-12">
          <div className="mb-6">
            <h2 className="font-editorial text-3xl text-ink">
              {mode === 'login' ? 'Sign in to MeetMind AI' : 'Create your workspace'}
            </h2>
            <p className="mt-1.5 text-sm text-ink-muted">
              {mode === 'login'
                ? 'Pick up right where your last conversation left off.'
                : 'Start building persistent context for every client and team meeting.'}
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'register' && (
              <div>
                <label className="mb-1.5 block text-xs font-medium text-ink">Full name</label>
                <Input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Alex Rivera"
                  autoComplete="name"
                />
              </div>
            )}

            <div>
              <label className="mb-1.5 block text-xs font-medium text-ink">Email address</label>
              <Input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@company.com"
                autoComplete="email"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-ink">Password</label>
              <Input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="At least 6 characters"
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              />
            </div>

            {error && (
              <p className="rounded-lg bg-rust-light px-3 py-2 text-xs text-rust">{error}</p>
            )}

            <Button type="submit" size="lg" className="w-full" disabled={submitting}>
              {submitting
                ? 'Please wait…'
                : mode === 'login'
                ? 'Sign in'
                : 'Get started'}
              <ArrowRight className="h-4 w-4" />
            </Button>
          </form>

          {firebaseConfigured && (
            <div className="mt-4">
              <div className="relative my-4 flex items-center justify-center">
                <span className="w-full border-t border-line" />
                <span className="bg-surface px-3 text-[11px] uppercase tracking-wide text-ink-subtle">or</span>
                <span className="w-full border-t border-line" />
              </div>
              <Button variant="secondary" size="lg" className="w-full" onClick={handleGoogle}>
                Continue with Google
              </Button>
            </div>
          )}

          <p className="mt-6 text-center text-xs text-ink-muted">
            {mode === 'login' ? 'New to MeetMind AI?' : 'Already have an account?'}{' '}
            <button
              type="button"
              onClick={() => {
                setMode(mode === 'login' ? 'register' : 'login');
                setError('');
              }}
              className="font-semibold text-ink underline-offset-2 hover:underline"
            >
              {mode === 'login' ? 'Create account' : 'Sign in'}
            </button>
          </p>
        </div>
      </div>
    </div>
  );
}
