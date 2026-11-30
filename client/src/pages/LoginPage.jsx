import { useState } from 'react';
import { Navigate, Link, useLocation, useNavigate } from 'react-router-dom';
import { ArrowRight, CheckCircle2, Loader2, Lock, Mail, ShieldCheck, Sparkles } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { Button, Field, Input, PasswordInput } from '../components/ui';
import { BrandMark } from '../components/layout/BrandMark';

const HIGHLIGHTS = [
  'Rule-based reply drafts, never auto-sent',
  'Every approval recorded with the acting user',
  'Sample requests tracked from ASIN to delivery',
];

export default function LoginPage() {
  const { login, isAuthenticated, status } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  if (status === 'loading') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-canvas">
        <Loader2 className="h-5 w-5 animate-spin text-brand-600" />
      </div>
    );
  }

  if (isAuthenticated) {
    const destination = location.state?.from?.pathname ?? '/app/overview';
    return <Navigate to={destination} replace />;
  }

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError(null);

    if (!email.trim() || !password) {
      setError('Enter your email address and password to continue.');
      return;
    }

    setSubmitting(true);
    try {
      await login({ email: email.trim(), password });
      navigate(location.state?.from?.pathname ?? '/app/overview', { replace: true });
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen bg-canvas">
      {/* Brand panel */}
      <div className="relative hidden w-[52%] flex-col justify-between overflow-hidden bg-ink p-12 lg:flex">
        <div className="pointer-events-none absolute -left-24 -top-24 h-[420px] w-[420px] rounded-full bg-brand-600/30 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-32 right-0 h-[380px] w-[380px] rounded-full bg-brand-400/20 blur-3xl" />
        <div
          className="pointer-events-none absolute inset-0 opacity-[0.07]"
          style={{
            backgroundImage:
              'linear-gradient(to right, #ffffff 1px, transparent 1px), linear-gradient(to bottom, #ffffff 1px, transparent 1px)',
            backgroundSize: '56px 56px',
          }}
        />

        <div className="relative flex items-center gap-3">
          <BrandMark className="h-10 w-10 text-brand-500" />
          <div>
            <p className="text-[15px] font-semibold tracking-tight text-white">ACC Automation</p>
            <p className="text-[10px] font-medium uppercase tracking-[0.18em] text-white/45">Creator operations</p>
          </div>
        </div>

        <div className="relative max-w-md">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-3 py-1 text-[11px] font-medium text-white/70">
            <Sparkles className="h-3 w-3 text-brand-300" />
            Amazon Creator Connections
          </span>
          <h1 className="mt-5 text-[34px] font-semibold leading-[1.15] tracking-tight text-white">
            Every creator conversation, one calm workspace.
          </h1>
          <p className="mt-4 text-sm leading-relaxed text-white/60">
            Review inbound messages, approve replies and move sample requests to Seller Central without
            losing track of a single creator.
          </p>

          <ul className="mt-8 space-y-3">
            {HIGHLIGHTS.map((item) => (
              <li key={item} className="flex items-center gap-2.5 text-[13px] text-white/75">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-brand-300" strokeWidth={2} />
                {item}
              </li>
            ))}
          </ul>
        </div>

        <div className="relative flex items-center gap-2 text-[11px] text-white/40">
          <ShieldCheck className="h-3.5 w-3.5" />
          Secure sign-in
        </div>
      </div>

      {/* Form panel */}
      <div className="flex w-full items-center justify-center px-5 py-10 lg:w-[48%]">
        <div className="w-full max-w-[380px]">
          <div className="mb-8 flex items-center gap-2.5 lg:hidden">
            <BrandMark className="h-9 w-9 text-brand-600" />
            <div>
              <p className="text-sm font-semibold text-ink">ACC Automation</p>
              <p className="text-[10px] font-medium uppercase tracking-[0.16em] text-ink-soft">
                Creator operations
              </p>
            </div>
          </div>

          <h2 className="text-[26px] font-semibold tracking-tight text-ink">Welcome back</h2>
          <p className="mt-1.5 text-sm text-ink-muted">
            Sign in to review creator messages and sample requests.
          </p>

          <form onSubmit={handleSubmit} className="mt-7 space-y-4" noValidate>
            {error && (
              <div
                role="alert"
                className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium leading-relaxed text-rose-700"
              >
                {error}
              </div>
            )}

            <Field label="Work email" htmlFor="email">
              <Input
                id="email"
                name="email"
                type="email"
                autoComplete="email"
                placeholder="you@company.com"
                icon={Mail}
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                invalid={Boolean(error)}
                disabled={submitting}
              />
            </Field>

            <Field label="Password" htmlFor="password">
              <PasswordInput
                id="password"
                name="password"
                autoComplete="current-password"
                placeholder="Enter your password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                invalid={Boolean(error)}
                disabled={submitting}
              />
            </Field>

            <Button type="submit" className="w-full" size="lg" loading={submitting}>
              {submitting ? 'Signing in...' : 'Sign in'}
              {!submitting && <ArrowRight className="h-4 w-4" />}
            </Button>
          </form>

          {(import.meta.env.DEV || import.meta.env.VITE_SHOW_DEMO_CREDENTIALS === 'true') && (
            <div className="mt-6 rounded-xl border border-line bg-surface p-3.5">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-ink">
                <Lock className="h-3 w-3 text-ink-soft" />
                Demo workspace
              </div>
              <p className="mt-1 text-[11px] leading-relaxed text-ink-muted">
                Owner: <span className="font-medium text-ink">owner@accautomation.dev</span> Â·{' '}
                <span className="font-mono text-[10px] text-ink">ACCAutomation!2026</span>
              </p>
              <p className="mt-1 text-[10px] leading-relaxed text-ink-soft">
                Team member: manager@accautomation.dev Â· same password (read + action, no settings).
              </p>
            </div>
          )}

          {import.meta.env.DEV && (
            <p className="mt-6 text-center text-[11px] leading-relaxed text-ink-soft">
              New here?{' '}
              <Link to="/signup" className="font-semibold text-brand-600 hover:text-brand-700">
                Create an account
              </Link>
            </p>
          )}

          <p className="mt-3 text-center text-[11px] leading-relaxed text-ink-soft">
            Protected by httpOnly session cookies. Access is limited to the seller and authorised team
            members.
          </p>
        </div>
      </div>
    </div>
  );
}
