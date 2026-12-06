import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  Clock3,
  Inbox,
  MessageSquare,
  PackageSearch,
  PlugZap,
  RefreshCw,
  ShoppingBag,
  Users,
  Zap,
} from 'lucide-react';
import { api, unwrap } from '../lib/api';
import { cn, timeAgo, truncate } from '../lib/format';
import {
  Avatar,
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  EmptyState,
  ErrorState,
  PageHeader,
  Skeleton,
  StatusBadge,
  TableSkeleton,
} from '../components/ui';

const ICON_TONES = {
  brand: 'bg-brand-50 text-brand-600 ring-brand-100',
  sky: 'bg-sky-50 text-sky-600 ring-sky-100',
  amber: 'bg-amber-50 text-amber-600 ring-amber-100',
  emerald: 'bg-emerald-50 text-emerald-600 ring-emerald-100',
  violet: 'bg-violet-50 text-violet-600 ring-violet-100',
  rose: 'bg-rose-50 text-rose-600 ring-rose-100',
};

const numberFormat = new Intl.NumberFormat('en-US');

function StatCard({ icon: Icon, label, value, note, tone = 'brand', loading, urgent = false }) {
  return (
    <Card className="p-4">
      <div className="flex items-start justify-between gap-3">
        <div className={cn('flex h-9 w-9 items-center justify-center rounded-lg ring-1 ring-inset', ICON_TONES[tone])}>
          <Icon className="h-[18px] w-[18px]" strokeWidth={1.9} aria-hidden="true" />
        </div>
        {urgent && <Badge tone="warning">Action</Badge>}
      </div>
      <p className="mt-3 text-[11px] font-semibold uppercase tracking-[0.08em] text-ink-soft">{label}</p>
      {loading ? (
        <Skeleton className="mt-2 h-8 w-16" />
      ) : (
        <p className="mt-1 text-[26px] font-semibold leading-tight tracking-tight text-ink tabular-nums">
          {numberFormat.format(value ?? 0)}
        </p>
      )}
      <p className="mt-1 text-[11px] leading-relaxed text-ink-muted">{note}</p>
    </Card>
  );
}

function KeyValueRow({ label, children, mono = false }) {
  return (
    <div className="flex items-center justify-between gap-3 border-b border-line/60 pb-2.5 last:border-0 last:pb-0">
      <span className="text-[11px] font-medium text-ink-muted">{label}</span>
      <span className={cn('text-right text-[11px] font-semibold text-ink', mono && 'font-mono text-[10px]')}>
        {children}
      </span>
    </div>
  );
}

function StatSkeletons() {
  return Array.from({ length: 6 }).map((_, index) => (
    <Card key={index} className="p-4">
      <Skeleton className="h-9 w-9 rounded-lg" />
      <Skeleton className="mt-3 h-3 w-24" />
      <Skeleton className="mt-2 h-8 w-14" />
      <Skeleton className="mt-2 h-2.5 w-28" />
    </Card>
  ));
}

export default function OverviewPage() {
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [status, setStatus] = useState('loading');
  const [error, setError] = useState(null);

  const load = useCallback(async () => {
    setStatus((current) => (current === 'ready' || current === 'refreshing' ? 'refreshing' : 'loading'));
    try {
      const response = await api.get('/overview');
      setData(unwrap(response));
      setError(null);
      setStatus('ready');
    } catch (requestError) {
      setError(requestError);
      setStatus((current) => (current === 'refreshing' ? 'ready' : 'error'));
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const stats = data?.stats;
  const isLoading = status === 'loading';
  const isRefreshing = status === 'refreshing';

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Today"
        title="Overview"
        description="Creator conversations, approval queue and sample operations in one place."
        actions={
          <>
            <span className="hidden items-center gap-1.5 text-[11px] text-ink-soft sm:inline-flex">
              <Clock3 className="h-3.5 w-3.5" />
              {data ? `Updated ${timeAgo(data.generatedAt)}` : 'Loading workspace'}
            </span>
            <Button variant="secondary" size="sm" onClick={load} loading={isRefreshing || isLoading}>
              {!isRefreshing && !isLoading && <RefreshCw className="h-3.5 w-3.5" />}
              Refresh
            </Button>
          </>
        }
      />

      {status === 'error' && (
        <ErrorState
          title="The overview could not be loaded"
          message={error?.message}
          onRetry={load}
        />
      )}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        {isLoading ? (
          <StatSkeletons />
        ) : (
          <>
            <Link to="/app/creators" className="block transition hover:opacity-90">
              <StatCard icon={Users} label="Creators" value={stats?.totalCreators} note={`${stats?.newCreatorsToday ?? 0} added today`} tone="brand" />
            </Link>
            <Link to="/app/messages" className="block transition hover:opacity-90">
              <StatCard icon={Inbox} label="Incoming" value={stats?.totalInbound} note={`${stats?.inboundToday ?? 0} received today`} tone="sky" />
            </Link>
            <Link to="/app/messages" className="block transition hover:opacity-90">
              <StatCard icon={MessageSquare} label="Pending replies" value={stats?.pendingReplies} note="Waiting for a prepared draft" tone="violet" urgent={(stats?.pendingReplies ?? 0) > 0} />
            </Link>
            <Link to="/app/messages?status=awaiting_approval" className="block transition hover:opacity-90">
              <StatCard icon={AlertTriangle} label="Awaiting approval" value={stats?.awaitingApproval} note="Replies ready for your sign-off" tone="amber" urgent={(stats?.awaitingApproval ?? 0) > 0} />
            </Link>
            <Link to="/app/samples" className="block transition hover:opacity-90">
              <StatCard icon={PackageSearch} label="Sample requests" value={stats?.pendingSamples} note="Open requests in the pipeline" tone="rose" />
            </Link>
            <Link to="/app/sample-orders" className="block transition hover:opacity-90">
              <StatCard icon={ShoppingBag} label="Samples ordered" value={stats?.samplesOrdered} note="Fulfilled through Seller Central" tone="emerald" />
            </Link>
          </>
        )}
      </div>

      <div className="grid gap-5 xl:grid-cols-3">
        <Card className="overflow-hidden xl:col-span-2">
          <CardHeader
            title="Recent messages"
            subtitle="Newest inbound creator messages across all marketplaces."
            action={
              <Badge tone="neutral">
                {stats ? `${numberFormat.format(stats.totalInbound)} total` : '—'}
              </Badge>
            }
          />
          {isLoading ? (
            <TableSkeleton rows={6} columns={4} />
          ) : data?.recentMessages?.length ? (
            <div className="overflow-x-auto">
              <table className="table-base">
                <thead>
                  <tr>
                    <th>Creator</th>
                    <th>Message</th>
                    <th>Received</th>
                    <th className="text-right">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {data.recentMessages.map((message) => (
                    <tr
                      key={message._id}
                      onClick={() => navigate(`/app/messages?creator=${message.creator?._id ?? ''}`)}
                      className="cursor-pointer transition hover:bg-slate-50/60"
                    >
                      <td>
                        <div className="flex items-center gap-2.5">
                          <Avatar name={message.creator?.name ?? ''} size="sm" />
                          <div className="min-w-0">
                            <p className="truncate text-[13px] font-medium text-ink">
                              {message.creator?.name ?? 'Unknown creator'}
                            </p>
                            <p className="text-[11px] text-ink-soft">{message.marketplace} marketplace</p>
                          </div>
                        </div>
                      </td>
                      <td className="max-w-[380px]">
                        <p className="truncate text-xs text-ink-muted">{truncate(message.body, 110)}</p>
                        {message.draft?.requiresManualReview && (
                          <span className="mt-1 inline-flex items-center gap-1 text-[10px] font-medium text-amber-600">
                            <AlertTriangle className="h-3 w-3" />
                            Manual review
                          </span>
                        )}
                      </td>
                      <td className="whitespace-nowrap text-xs text-ink-muted">
                        {timeAgo(message.occurredAt)}
                      </td>
                      <td className="text-right">
                        <StatusBadge status={message.status} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <EmptyState
              icon={Inbox}
              title="No creator messages yet"
              description="Once the Amazon adapter is connected, new Creator Connections messages will appear here."
            />
          )}
        </Card>

        <div className="space-y-5">
          <Card>
            <CardHeader
              title="Needs your decision"
              subtitle="Approvals and flagged messages."
              action={<AlertTriangle className="h-4 w-4 text-amber-500" />}
            />
            <CardBody className="pt-2">
              {isLoading ? (
                <div className="space-y-3">
                  <Skeleton className="h-12 w-full" />
                  <Skeleton className="h-12 w-full" />
                  <Skeleton className="h-12 w-full" />
                </div>
              ) : data?.needsAttention?.length ? (
                <ul className="divide-y divide-line/70">
                  {data.needsAttention.map((item) => (
                    <li key={item.id} className="flex gap-2.5 py-3 first:pt-0 last:pb-0">
                      <Avatar name={item.creator} size="sm" />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <p className="truncate text-xs font-semibold text-ink">{item.creator}</p>
                          <StatusBadge status={item.status} dot={false} />
                        </div>
                        <p className="mt-0.5 line-clamp-2 text-[11px] leading-relaxed text-ink-muted">
                          {item.reviewReason ?? truncate(item.preview, 90)}
                        </p>
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="py-6 text-center text-xs text-ink-soft">
                  Nothing is waiting on you right now.
                </p>
              )}
            </CardBody>
          </Card>

          <Card>
            <CardHeader
              title="Automation"
              subtitle="Background pipeline status."
              action={
                <Badge tone={data?.automation?.autoSync ? 'success' : 'neutral'} dot>
                  {data?.automation?.autoSync
                    ? `Every ${data.automation.syncIntervalMinutes} min`
                    : 'Paused'}
                </Badge>
              }
            />
            <CardBody className="space-y-2.5 pt-3">
              <KeyValueRow label="Amazon adapter">
                {data?.automation?.isMock === false ? (
                  <span className="text-emerald-700">Live</span>
                ) : (
                  <span className="text-amber-700">Demo data</span>
                )}
              </KeyValueRow>
              <KeyValueRow label="Sync schedule" mono>
                {data?.automation?.autoSync
                  ? `Every ${data.automation.syncIntervalMinutes} minute(s)`
                  : 'Manual'}
              </KeyValueRow>
              <KeyValueRow label="Connection">
                {data?.connection ? (
                  <span className="inline-flex items-center gap-1.5">
                    <span
                      className={cn(
                        'h-1.5 w-1.5 rounded-full',
                        data.connection.status === 'connected'
                          ? 'bg-emerald-500'
                          : data.connection.status === 'degraded'
                            ? 'bg-amber-500'
                            : 'bg-rose-500',
                      )}
                    />
                    {data.connection.marketplace} · {data.connection.status}
                  </span>
                ) : (
                  <span className="text-ink-soft">Not configured</span>
                )}
              </KeyValueRow>
              <KeyValueRow label="Last sync">
                {data?.connection?.lastSyncAt ? timeAgo(data.connection.lastSyncAt) : 'Never'}
              </KeyValueRow>
              {data?.automation?.isMock !== false && (
                <div className="mt-3 flex gap-2 rounded-lg bg-amber-50 p-2.5 text-[10px] leading-relaxed text-amber-800">
                  <Zap className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  Demo data is active. Link your Seller Central account in Settings to read real messages.
                </div>
              )}
              <Link
                to="/app/settings"
                className="inline-flex items-center gap-1 pt-1 text-[11px] font-semibold text-brand-600 hover:text-brand-700"
              >
                <PlugZap className="h-3.5 w-3.5" />
                Manage account
                <ArrowRight className="h-3 w-3" />
              </Link>
            </CardBody>
          </Card>
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card className="overflow-hidden">
          <CardHeader
            title="Sample activity"
            subtitle="Latest sample requests and their inventory state."
          />
          {isLoading ? (
            <TableSkeleton rows={4} columns={3} />
          ) : data?.recentSamples?.length ? (
            <div className="overflow-x-auto">
              <table className="table-base">
                <thead>
                  <tr>
                    <th>Product</th>
                    <th>Creator</th>
                    <th className="text-right">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {data.recentSamples.map((sample) => (
                    <tr key={sample._id} className="transition hover:bg-slate-50/60">
                      <td>
                        <p className="text-[13px] font-medium text-ink">{sample.productName ?? 'Unmatched ASIN'}</p>
                        <p className="mt-0.5 font-mono text-[10px] uppercase tracking-wide text-ink-soft">
                          {sample.asin}
                        </p>
                      </td>
                      <td className="text-xs text-ink-muted">{sample.creator?.name ?? '—'}</td>
                      <td className="text-right">
                        <StatusBadge status={sample.status} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <EmptyState
              icon={PackageSearch}
              title="No sample requests yet"
              description="Requests will appear here once creators share an ASIN and shipping address."
            />
          )}
        </Card>

        <Card className="overflow-hidden">
          <CardHeader title="Sample orders" subtitle="Seller Central sample orders and confirmations." />
          {isLoading ? (
            <TableSkeleton rows={4} columns={3} />
          ) : data?.recentOrders?.length ? (
            <div className="overflow-x-auto">
              <table className="table-base">
                <thead>
                  <tr>
                    <th>Order</th>
                    <th>Creator</th>
                    <th className="text-right">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {data.recentOrders.map((order) => (
                    <tr key={order._id} className="transition hover:bg-slate-50/60">
                      <td>
                        <p className="font-mono text-[11px] font-medium text-ink">
                          {order.orderReference ?? 'Prepared'}
                        </p>
                        <p className="mt-0.5 text-[10px] uppercase tracking-wide text-ink-soft">
                          {order.asin} · {order.isMock ? 'Mock' : 'Live'}
                        </p>
                      </td>
                      <td className="text-xs text-ink-muted">{order.creator?.name ?? '—'}</td>
                      <td className="text-right">
                        <StatusBadge status={order.status} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <EmptyState
              icon={ShoppingBag}
              title="No sample orders yet"
              description="Approved sample requests become orders here, with their order reference."
            />
          )}
        </Card>
      </div>
    </div>
  );
}
