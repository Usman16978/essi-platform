import clsx from 'clsx';

export const cn = (...values) => clsx(values);

const STATUS_LABELS = {
  // messages
  new: 'New',
  processing: 'Processing',
  draft_ready: 'Draft ready',
  awaiting_approval: 'Awaiting approval',
  approved: 'Approved',
  sent: 'Sent',
  failed: 'Failed',
  rejected: 'Rejected',
  handled: 'Read',
  // creators
  active: 'Active',
  awaiting_reply: 'Awaiting reply',
  sampled: 'Sampled',
  paused: 'Paused',
  blocked: 'Blocked',
  // samples
  requested: 'Requested',
  awaiting_inventory_check: 'Inventory check',
  in_stock: 'In stock',
  out_of_stock: 'Out of stock',
  order_pending: 'Order pending',
  ordered: 'Ordered',
  shipped: 'Shipped',
  completed: 'Completed',
  // orders / connections
  draft: 'Draft',
  executing: 'Executing',
  cancelled: 'Cancelled',
  connected: 'Connected',
  disconnected: 'Disconnected',
  degraded: 'Degraded',
  error: 'Error',
  open: 'Open',
  closed: 'Closed',
};

const STATUS_TONES = {
  new: 'info',
  processing: 'violet',
  draft_ready: 'warning',
  awaiting_approval: 'warning',
  approved: 'success',
  sent: 'success',
  failed: 'danger',
  rejected: 'neutral',
  handled: 'neutral',
  active: 'success',
  awaiting_reply: 'warning',
  sampled: 'info',
  paused: 'neutral',
  blocked: 'danger',
  requested: 'info',
  awaiting_inventory_check: 'violet',
  in_stock: 'success',
  out_of_stock: 'danger',
  order_pending: 'warning',
  ordered: 'info',
  shipped: 'info',
  completed: 'success',
  draft: 'neutral',
  executing: 'violet',
  cancelled: 'neutral',
  connected: 'success',
  disconnected: 'neutral',
  degraded: 'warning',
  error: 'danger',
  open: 'info',
  closed: 'neutral',
};

export const statusLabel = (status) =>
  STATUS_LABELS[status] ?? String(status ?? '').replaceAll('_', ' ');

export const statusTone = (status) => STATUS_TONES[status] ?? 'neutral';

export function initials(name = '') {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');
}

const AVATAR_TONES = [
  'bg-brand-100 text-brand-700',
  'bg-emerald-100 text-emerald-700',
  'bg-amber-100 text-amber-700',
  'bg-sky-100 text-sky-700',
  'bg-rose-100 text-rose-700',
  'bg-violet-100 text-violet-700',
];

export function avatarTone(seed = '') {
  const total = [...seed].reduce((sum, char) => sum + char.charCodeAt(0), 0);
  return AVATAR_TONES[total % AVATAR_TONES.length];
}

const relative = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });
const absolute = new Intl.DateTimeFormat('en', {
  month: 'short',
  day: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
});
const dateOnly = new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric', year: 'numeric' });

export function timeAgo(value) {
  if (!value) return '-';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '-';

  const diffSeconds = Math.round((date.getTime() - Date.now()) / 1000);
  const abs = Math.abs(diffSeconds);

  if (abs < 60) return 'just now';
  if (abs < 3600) return relative.format(Math.round(diffSeconds / 60), 'minute');
  if (abs < 86_400) return relative.format(Math.round(diffSeconds / 3600), 'hour');
  if (abs < 604_800) return relative.format(Math.round(diffSeconds / 86_400), 'day');
  return dateOnly.format(date);
}

export function formatDateTime(value) {
  if (!value) return '-';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '-' : absolute.format(date);
}

export function maskEmail(email = '') {
  const [name, domain] = email.split('@');
  if (!domain) return email;
  const visible = name.slice(0, 2);
  return `${visible}${'*'.repeat(Math.max(name.length - 2, 2))}@${domain}`;
}

export const truncate = (value = '', length = 120) =>
  value.length > length ? `${value.slice(0, length).trimEnd()}...` : value;
