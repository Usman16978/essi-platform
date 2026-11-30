import { useNavigate } from 'react-router-dom';
import { Check, Clock3, LogOut, Monitor, Moon, ShieldCheck, Sun, Users } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { Avatar, Badge, Button, Card, CardBody, CardHeader, PageHeader } from '../components/ui';
import AmazonAccountCard from '../components/AmazonAccountCard';
import { cn, formatDateTime } from '../lib/format';

const THEME_OPTIONS = [
  { id: 'light', label: 'Light', icon: Sun, hint: 'Bright surfaces' },
  { id: 'dark', label: 'Dark', icon: Moon, hint: 'Low light' },
  { id: 'system', label: 'Match system', icon: Monitor, hint: 'Follows your device' },
];

function ReadOnlyField({ label, value }) {
  return (
    <div>
      <p className="field-label">{label}</p>
      <div className="rounded-lg border border-line bg-slate-50/60 px-3 py-2 text-sm text-ink">{value || '—'}</div>
    </div>
  );
}

export default function SettingsPage() {
  const { user, logout } = useAuth();
  const { theme, setTheme } = useTheme();
  const navigate = useNavigate();

  const handleLogout = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Workspace"
        title="Settings"
        description="Two separate things live here: your dashboard login, and the Amazon account the platform works on. They are never the same credentials."
        actions={
          <Badge tone={user?.role === 'owner' ? 'brand' : 'neutral'}>
            {user?.role === 'owner' ? 'Account owner' : `${user?.role ?? 'member'} access`}
          </Badge>
        }
      />

      <AmazonAccountCard />

      <Card>
        <CardHeader title="Appearance" subtitle="Theme is saved on this device and applied instantly." />
        <CardBody className="pt-3">
          <div className="grid gap-2 sm:grid-cols-3">
            {THEME_OPTIONS.map((option) => {
              const Icon = option.icon;
              const active = theme === option.id;

              return (
                <button
                  key={option.id}
                  type="button"
                  onClick={() => setTheme(option.id)}
                  aria-pressed={active}
                  className={cn(
                    'flex items-start gap-3 rounded-xl border p-3 text-left transition',
                    active
                      ? 'border-brand-400 bg-brand-50 ring-1 ring-brand-200'
                      : 'border-line bg-surface hover:border-brand-200',
                  )}
                >
                  <span
                    className={cn(
                      'mt-0.5 flex h-8 w-8 items-center justify-center rounded-lg',
                      active ? 'bg-brand-100 text-brand-700' : 'bg-subtle text-ink-soft',
                    )}
                  >
                    <Icon className="h-4 w-4" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1.5 text-xs font-semibold text-ink">
                      {option.label}
                      {active && <Check className="h-3.5 w-3.5 text-brand-600" />}
                    </span>
                    <span className="mt-0.5 block text-[11px] text-ink-muted">{option.hint}</span>
                  </span>
                </button>
              );
            })}
          </div>
        </CardBody>
      </Card>

      <div className="grid gap-5 lg:grid-cols-[1.35fr_1fr]">
        <div className="space-y-5">
          <Card>
            <CardHeader title="Your account" subtitle="Profile details are managed by the workspace owner." />
            <CardBody className="space-y-4">
              <div className="flex items-center gap-3.5">
                <Avatar name={user?.name ?? ''} size="lg" />
                <div>
                  <p className="text-sm font-semibold text-ink">{user?.name}</p>
                  <p className="text-xs text-ink-muted">{user?.email}</p>
                </div>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <ReadOnlyField label="Full name" value={user?.name} />
                <ReadOnlyField label="Email" value={user?.email} />
                <ReadOnlyField label="Access level" value={user?.role} />
                <ReadOnlyField
                  label="Last sign-in"
                  value={user?.lastLoginAt ? formatDateTime(user.lastLoginAt) : 'This session'}
                />
              </div>
              <div className="flex flex-wrap items-center gap-2 border-t border-line pt-4">
                <Button variant="secondary" size="sm" onClick={handleLogout}>
                  <LogOut className="h-3.5 w-3.5" />
                  Sign out
                </Button>
                <p className="text-[11px] text-ink-soft">
                  <Clock3 className="mr-1 inline h-3 w-3" />
                  Sessions expire after 12 hours of inactivity.
                </p>
              </div>
            </CardBody>
          </Card>

          <Card>
            <CardHeader
              title="Security"
              subtitle="Session and credential controls."
              action={<ShieldCheck className="h-4 w-4 text-ink-soft" />}
            />
            <CardBody className="space-y-3 pt-3">
              {[
                { label: 'Password hashing', value: 'bcrypt, cost 12' },
                { label: 'Session storage', value: 'httpOnly, SameSite=Lax cookie' },
                { label: 'Credential storage', value: 'AES-256-GCM encrypted at rest' },
                { label: 'Audit trail', value: 'Every approval, send and order attempt' },
              ].map((item) => (
                <div
                  key={item.label}
                  className="flex items-center justify-between gap-4 border-b border-line/60 pb-2.5 last:border-0 last:pb-0"
                >
                  <span className="text-[11px] font-medium text-ink-muted">{item.label}</span>
                  <span className="text-right text-[11px] font-semibold text-ink">{item.value}</span>
                </div>
              ))}
            </CardBody>
          </Card>
        </div>

        <div className="space-y-5">
          <Card>
            <CardHeader title="Team access" subtitle="Owner, manager and read-only roles." action={<Users className="h-4 w-4 text-ink-soft" />} />
            <CardBody className="pt-3">
              <div className="space-y-2">
                <div className="flex items-center justify-between rounded-lg border border-line bg-slate-50/60 px-3 py-2">
                  <span className="text-[11px] font-medium text-ink">Owner</span>
                  <span className="text-[11px] text-ink-muted">Full access + settings</span>
                </div>
                <div className="flex items-center justify-between rounded-lg border border-line bg-slate-50/60 px-3 py-2">
                  <span className="text-[11px] font-medium text-ink">Manager</span>
                  <span className="text-[11px] text-ink-muted">Approve, send, order</span>
                </div>
                <div className="flex items-center justify-between rounded-lg border border-line bg-slate-50/60 px-3 py-2">
                  <span className="text-[11px] font-medium text-ink">Viewer</span>
                  <span className="text-[11px] text-ink-muted">Read only</span>
                </div>
              </div>
            </CardBody>
          </Card>
        </div>
      </div>
    </div>
  );
}
