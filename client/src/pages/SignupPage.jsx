import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, Lock, Mail, ShieldCheck, User } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { Button, Field, Input, PasswordInput } from '../components/ui';
import { BrandMark } from '../components/layout/BrandMark';

/**
 * Self-service signup for the dashboard itself.
 *
 * This creates only the platform login (name, email, password). The Amazon
 * account is linked separately from Settings, so a new user can look around
 * without touching any seller account.
 */
export default function SignupPage() {
  const { signup } = useAuth();
  const navigate = useNavigate();

  const [form, setForm] = useState({ name: '', email: '', password: '' });
  const [error, setError] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  const update = (key) => (event) => setForm((current) => ({ ...current, [key]: event.target.value }));

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError(null);

    if (form.password.length < 8) {
      setError('Use at least 8 characters for the password.');
      return;
    }

    setSubmitting(true);
    try {
      await signup({
        name: form.name.trim(),
        email: form.email.trim(),
        password: form.password,
      });
      navigate('/app/overview', { replace: true });
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-canvas px-5 py-10">
      <div className="w-full max-w-[400px]">
        <div className="mb-8 flex items-center gap-2.5">
          <BrandMark className="h-9 w-9 text-brand-600" />
          <div>
            <p className="text-sm font-semibold text-ink">ACC Automation</p>
            <p className="text-[10px] font-medium uppercase tracking-[0.16em] text-ink-soft">
              Creator operations
            </p>
          </div>
        </div>

        <h1 className="text-[26px] font-semibold tracking-tight text-ink">Create your account</h1>
        <p className="mt-1.5 text-sm text-ink-muted">
          This is your dashboard login. Your Amazon account is connected separately in Settings.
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

          <Field label="Your name" htmlFor="name">
            <Input
              id="name"
              name="name"
              autoComplete="name"
              placeholder="Ali Khan"
              icon={User}
              value={form.name}
              onChange={update('name')}
              disabled={submitting}
            />
          </Field>

          <Field label="Work email" htmlFor="email">
            <Input
              id="email"
              name="email"
              type="email"
              autoComplete="email"
              placeholder="you@company.com"
              icon={Mail}
              value={form.email}
              onChange={update('email')}
              disabled={submitting}
            />
          </Field>

          <Field label="Password" htmlFor="password" hint="At least 8 characters.">
            <PasswordInput
              id="password"
              name="password"
              autoComplete="new-password"
              placeholder="Create a password"
              value={form.password}
              onChange={update('password')}
              disabled={submitting}
            />
          </Field>

          <Button type="submit" className="w-full" size="lg" loading={submitting}>
            {submitting ? 'Creating account...' : 'Create account'}
            {!submitting && <ArrowRight className="h-4 w-4" />}
          </Button>
        </form>

        <p className="mt-5 text-center text-xs text-ink-muted">
          Already have an account?{' '}
          <Link to="/login" className="font-semibold text-brand-600 hover:text-brand-700">
            Sign in
          </Link>
        </p>

        <div className="mt-8 flex items-start gap-2 rounded-xl border border-line bg-surface p-3.5">
          <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
          <p className="text-[11px] leading-relaxed text-ink-muted">
            Two separate logins by design: this dashboard account for you, and the Seller Central / Ads
            account you link later. Passwords are hashed, sessions are httpOnly cookies.
          </p>
        </div>

        <p className="mt-4 flex items-center justify-center gap-1.5 text-[11px] text-ink-soft">
          <Lock className="h-3 w-3" />
          Nothing on Amazon changes until you link an account.
        </p>
      </div>
    </div>
  );
}
