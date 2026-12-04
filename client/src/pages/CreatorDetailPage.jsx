import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowUpRight,
  Building2,
  CalendarDays,
  Mail,
  MapPin,
  MessageSquare,
  PackageSearch,
  ShoppingBag,
  UserRound,
} from 'lucide-react';
import { useApiQuery } from '../hooks/useApiQuery';
import { api } from '../lib/api';
import { formatDateTime, timeAgo, truncate } from '../lib/format';
import {
  Avatar,
  Badge,
  Card,
  CardBody,
  CardHeader,
  EmptyState,
  ErrorState,
  PageHeader,
  Skeleton,
  StatusBadge,
} from '../components/ui';

function Stat({ label, value }) {
  return (
    <div className="rounded-xl border border-line bg-surface px-4 py-3">
      <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-ink-soft">{label}</p>
      <p className="mt-1 text-xl font-semibold tabular-nums text-ink">{value}</p>
    </div>
  );
}

function DetailRow({ icon: Icon, label, value }) {
  return (
    <div className="flex items-start gap-2.5 border-b border-line/60 py-2.5 first:pt-0 last:border-0 last:pb-0">
      <Icon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-ink-soft" />
      <div className="min-w-0">
        <p className="text-[10px] font-semibold uppercase tracking-[0.1em] text-ink-soft">{label}</p>
        <p className="mt-0.5 break-words text-xs text-ink">{value || '—'}</p>
      </div>
    </div>
  );
}

export default function CreatorDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { data, loading, error, refresh } = useApiQuery(`/creators/${id}`);

  if (loading && !data) {
    return (
      <div className="space-y-5">
        <Skeleton className="h-4 w-28" />
        <Skeleton className="h-28 w-full rounded-2xl" />
        <div className="grid gap-5 lg:grid-cols-3">
          <Skeleton className="h-64 rounded-2xl lg:col-span-2" />
          <Skeleton className="h-64 rounded-2xl" />
        </div>
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="space-y-4">
        <Link to="/app/creators" className="inline-flex items-center gap-1 text-xs font-medium text-ink-muted">
          <ArrowLeft className="h-3.5 w-3.5" /> Back to creators
        </Link>
        <ErrorState title="This creator could not be loaded" message={error.message} onRetry={refresh} />
      </div>
    );
  }

  const { creator, messages = [], samples = [], orders = [] } = data ?? {};
  const recentMessages = messages.slice(-6).reverse();
  const requestedAsins = [...new Set(samples.map((sample) => sample.asin))];
  const latestAddress = samples.find((sample) => sample.shippingAddress?.line1)?.shippingAddress;

  return (
    <div className="space-y-5">
      <Link
        to="/app/creators"
        className="inline-flex items-center gap-1 text-xs font-medium text-ink-muted hover:text-ink"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        Back to creators
      </Link>

      <Card className="p-5">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex items-start gap-3.5">
            <Avatar name={creator?.name ?? ''} size="lg" />
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-xl font-semibold tracking-tight text-ink">{creator?.name}</h1>
                <StatusBadge status={creator?.status} />
                <Badge tone="neutral">{creator?.marketplace}</Badge>
              </div>
              <p className="mt-1 text-xs text-ink-muted">
                {creator?.handle || 'No handle'} · {creator?.email || 'No email on file'}
              </p>
              {creator?.tags?.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {creator.tags.map((tag) => (
                    <span
                      key={tag}
                      className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-ink-muted"
                    >
                      {tag}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>
          <div className="flex flex-col items-stretch gap-2 self-start sm:flex-row">
            <button
              type="button"
              onClick={() => navigate(`/app/messages?creator=${creator?._id}`)}
              className="inline-flex items-center gap-2 rounded-lg bg-brand-600 px-3.5 py-2 text-xs font-medium text-white shadow-sm transition hover:bg-brand-700"
            >
              <MessageSquare className="h-3.5 w-3.5" />
              Open conversation
            </button>
            <button
              type="button"
              onClick={async () => {
                if (!window.confirm(`Delete ${creator?.name} and this whole conversation history?`)) return;
                await api.delete(`/creators/${creator?._id}`);
                navigate('/app/creators');
              }}
              className="inline-flex items-center gap-2 rounded-lg border border-rose-200 px-3 py-2 text-xs font-medium text-rose-600 transition hover:bg-rose-50"
            >
              Delete
            </button>
          </div>
        </div>

        <div className="mt-5 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          <Stat label="Messages in" value={creator?.metrics?.messagesIn ?? 0} />
          <Stat label="Replies sent" value={creator?.metrics?.messagesOut ?? 0} />
          <Stat label="Samples requested" value={creator?.metrics?.samplesRequested ?? 0} />
          <Stat label="Samples ordered" value={creator?.metrics?.samplesOrdered ?? 0} />
        </div>
      </Card>

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          <Card>
            <CardHeader
              title="Conversation"
              subtitle="Most recent messages in this thread."
              action={
                <button
                  type="button"
                  onClick={() => navigate(`/app/messages?creator=${creator?._id}`)}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-brand-600 hover:text-brand-700"
                >
                  View all
                  <ArrowUpRight className="h-3 w-3" />
                </button>
              }
            />
            {recentMessages.length === 0 ? (
              <EmptyState
                icon={MessageSquare}
                title="No messages in this thread yet"
                description="Inbound creator messages will appear here once the Amazon adapter syncs them."
              />
            ) : (
              <CardBody className="space-y-3">
                {recentMessages.map((message) => (
                  <div
                    key={message._id}
                    className={`flex gap-2.5 rounded-xl border px-3 py-2.5 ${
                      message.direction === 'outbound'
                        ? 'border-brand-100 bg-brand-50/50'
                        : 'border-line bg-surface'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] font-semibold uppercase tracking-[0.1em] text-ink-soft">
                          {message.direction === 'outbound' ? 'You' : creator?.name}
                        </span>
                        <span className="text-[10px] text-ink-soft">{timeAgo(message.occurredAt)}</span>
                      </div>
                      <p className="mt-1 text-xs leading-relaxed text-ink-muted">{truncate(message.body, 220)}</p>
                    </div>
                  </div>
                ))}
              </CardBody>
            )}
          </Card>

          <Card className="overflow-hidden">
            <CardHeader title="Sample requests" subtitle="Every product this creator has asked to sample." />
            {samples.length === 0 ? (
              <EmptyState icon={PackageSearch} title="No sample requests" description="Nothing requested yet." />
            ) : (
              <div className="overflow-x-auto">
                <table className="table-base">
                  <thead>
                    <tr>
                      <th>Product</th>
                      <th>Requested</th>
                      <th className="text-right">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {samples.map((sample) => (
                      <tr key={sample._id}>
                        <td>
                          <p className="text-[13px] font-medium text-ink">{sample.productName ?? 'Unmatched ASIN'}</p>
                          <p className="font-mono text-[10px] uppercase text-ink-soft">{sample.asin}</p>
                        </td>
                        <td className="whitespace-nowrap text-xs text-ink-muted">
                          {timeAgo(sample.requestedAt)}
                        </td>
                        <td className="text-right">
                          <StatusBadge status={sample.status} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          <Card className="overflow-hidden">
            <CardHeader title="Sample orders" subtitle="Orders prepared and executed for this creator." />
            {orders.length === 0 ? (
              <EmptyState icon={ShoppingBag} title="No sample orders" description="Approved samples become orders here." />
            ) : (
              <div className="overflow-x-auto">
                <table className="table-base">
                  <thead>
                    <tr>
                      <th>Reference</th>
                      <th>Placed</th>
                      <th className="text-right">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {orders.map((order) => (
                      <tr key={order._id}>
                        <td>
                          <p className="font-mono text-[11px] font-medium text-ink">
                            {order.orderReference ?? 'Prepared'}
                          </p>
                          <p className="text-[10px] uppercase tracking-wide text-ink-soft">
                            {order.asin} {order.isMock ? '· Mock' : ''}
                          </p>
                        </td>
                        <td className="whitespace-nowrap text-xs text-ink-muted">
                          {order.executedAt ? timeAgo(order.executedAt) : 'Not executed'}
                        </td>
                        <td className="text-right">
                          <StatusBadge status={order.status} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>

        <div className="space-y-5">
          <Card>
            <CardHeader title="Details" subtitle="Contact and lifecycle information." />
            <CardBody className="pt-2">
              <DetailRow icon={UserRound} label="Handle" value={creator?.handle} />
              <DetailRow icon={Mail} label="Email" value={creator?.email} />
              <DetailRow icon={Building2} label="Marketplace" value={creator?.marketplace} />
              <DetailRow
                icon={CalendarDays}
                label="First contact"
                value={creator?.firstContactAt ? formatDateTime(creator.firstContactAt) : '—'}
              />
              <DetailRow
                icon={CalendarDays}
                label="Last activity"
                value={creator?.lastActivityAt ? formatDateTime(creator.lastActivityAt) : '—'}
              />
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Requested ASINs" subtitle="Pulled from sample history." />
            <CardBody className="pt-3">
              {requestedAsins.length === 0 ? (
                <p className="text-xs text-ink-soft">No ASINs recorded yet.</p>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {requestedAsins.map((asin) => (
                    <span
                      key={asin}
                      className="rounded-md border border-line bg-slate-50 px-2 py-1 font-mono text-[10px] font-medium text-ink-muted"
                    >
                      {asin}
                    </span>
                  ))}
                </div>
              )}
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Shipping address" subtitle="Most recent address on file." />
            <CardBody className="pt-3">
              {latestAddress ? (
                <div className="flex gap-2.5 text-xs leading-relaxed text-ink-muted">
                  <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-ink-soft" />
                  <div>
                    <p className="font-medium text-ink">{latestAddress.recipient || creator?.name}</p>
                    <p>{latestAddress.line1}</p>
                    {latestAddress.line2 && <p>{latestAddress.line2}</p>}
                    <p>
                      {[latestAddress.city, latestAddress.state, latestAddress.postalCode]
                        .filter(Boolean)
                        .join(', ')}
                    </p>
                    <p>{latestAddress.country}</p>
                  </div>
                </div>
              ) : (
                <p className="text-xs text-ink-soft">No shipping address provided yet.</p>
              )}
            </CardBody>
          </Card>

          {creator?.notes && (
            <Card>
              <CardHeader title="Internal notes" />
              <CardBody className="pt-3">
                <p className="whitespace-pre-line text-xs leading-relaxed text-ink-muted">{creator.notes}</p>
              </CardBody>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
