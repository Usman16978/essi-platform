import { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Check,
  CircleAlert,
  ClipboardCheck,
  RefreshCw,
  Search,
  ShieldCheck,
  ShoppingBag,
  Truck,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useApiQuery } from '../hooks/useApiQuery';
import { api } from '../lib/api';
import { cn, formatDateTime, timeAgo } from '../lib/format';
import {
  Avatar,
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  Modal,
  PageHeader,
  StatusBadge,
  TableSkeleton,
  Input,
  Field,
} from '../components/ui';

const STATUS_FILTERS = [
  { id: '', label: 'All' },
  { id: 'awaiting_approval', label: 'Awaiting approval' },
  { id: 'approved', label: 'Approved' },
  { id: 'ordered', label: 'Ordered' },
  { id: 'shipped,completed', label: 'Fulfilled' },
  { id: 'failed', label: 'Failed' },
];

const MANUAL_TRANSITIONS = {
  ordered: [
    { status: 'shipped', label: 'Mark shipped', icon: Truck },
    { status: 'completed', label: 'Mark completed', icon: Check },
  ],
  shipped: [{ status: 'completed', label: 'Mark completed', icon: Check }],
};

export default function SampleOrdersPage() {
  const { user } = useAuth();
  const canAct = ['owner', 'manager'].includes(user?.role);

  const [statusFilter, setStatusFilter] = useState('');
  const [search, setSearch] = useState('');
  const [debounced, setDebounced] = useState('');
  const [page, setPage] = useState(1);

  const [selected, setSelected] = useState(null);
  const [detailPath, setDetailPath] = useState(null);
  const [busy, setBusy] = useState(null);
  const [notice, setNotice] = useState(null);
  const [actionError, setActionError] = useState(null);

  const [executeOpen, setExecuteOpen] = useState(false);
  const [executing, setExecuting] = useState(false);

  const [recordOpen, setRecordOpen] = useState(false);
  const [recordReference, setRecordReference] = useState('');
  const [recording, setRecording] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(search.trim()), 300);
    return () => clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    setPage(1);
  }, [statusFilter, debounced]);

  const listPath = useMemo(() => {
    const params = new URLSearchParams({ page: String(page), limit: '15' });
    if (statusFilter) params.set('status', statusFilter);
    if (debounced) params.set('search', debounced);
    return `/sample-orders?${params.toString()}`;
  }, [page, statusFilter, debounced]);

  const { data, loading, error, refresh } = useApiQuery(listPath);
  const {
    data: detail,
    loading: detailLoading,
    error: detailError,
    refresh: refreshDetail,
  } = useApiQuery(detailPath, { enabled: Boolean(detailPath) });

  const items = data?.items ?? [];
  const pagination = data?.pagination;
  const order = detail?.order;
  const sample = detail?.sample;

  const openDetail = (id) => {
    setSelected(id);
    setDetailPath(`/sample-orders/${id}`);
    setNotice(null);
    setActionError(null);
  };

  const closeDetail = () => {
    setSelected(null);
    setDetailPath(null);
  };

  const runAction = async (key, action, message) => {
    setBusy(key);
    setActionError(null);
    setNotice(null);
    try {
      const response = await action();
      setNotice(typeof message === 'function' ? message(response) : message);
      await Promise.all([refresh(), detailPath ? refreshDetail() : Promise.resolve()]);
    } catch (requestError) {
      setActionError(requestError.message);
    } finally {
      setBusy(null);
    }
  };

  const approve = () =>
    runAction(
      'approve',
      () => api.post(`/sample-orders/${selected}/approve`, { note: 'Approved in the dashboard.' }),
      'Order approved. Execution is a separate step.',
    );

  const execute = async () => {
    setExecuting(true);
    setActionError(null);
    setNotice(null);
    try {
      const response = await api.post(`/sample-orders/${selected}/execute`, {});
      const payload = response.data.data;
      setExecuteOpen(false);
      setNotice(
        payload.simulated
          ? `Order submitted (demo data). Reference ${payload.order.orderReference}.`
          : `Order submitted. Reference ${payload.order.orderReference}.`,
      );
      await Promise.all([refresh(), refreshDetail()]);
    } catch (requestError) {
      setActionError(requestError.message);
    } finally {
      setExecuting(false);
    }
  };

  const changeStatus = (status) =>
    runAction(
      'status',
      () => api.post(`/sample-orders/${selected}/status`, { status }),
      `Order marked ${status}.`,
    );

  const recordOrder = async () => {
    setRecording(true);
    setActionError(null);
    setNotice(null);
    try {
      const response = await api.post(`/sample-orders/${selected}/record`, {
        orderReference: recordReference.trim(),
        note: 'Placed manually in Seller Central.',
      });
      setRecordOpen(false);
      setRecordReference('');
      setNotice(`Order recorded with reference ${response.data.data.order.orderReference}.`);
      await Promise.all([refresh(), refreshDetail()]);
    } catch (requestError) {
      setActionError(requestError.message);
    } finally {
      setRecording(false);
    }
  };

  const transitions = MANUAL_TRANSITIONS[order?.status] ?? [];

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Operations"
        title="Sample Orders"
        description="Prepared orders move through two explicit gates: seller approval, then execution."
        actions={
          <Button variant="secondary" size="sm" onClick={refresh} loading={loading && !data}>
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </Button>
        }
      />

      {notice && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs text-emerald-800">
          {notice}
        </div>
      )}
      {actionError && <ErrorState title="Action failed" message={actionError} />}
      {error && <ErrorState title="Sample orders could not be loaded" message={error.message} onRetry={refresh} />}

      <Card className="overflow-hidden">
        <div className="flex flex-col gap-3 border-b border-line px-4 py-3">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-soft" />
              <input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search by reference, ASIN or product"
                aria-label="Search sample orders"
                className="input pl-9"
              />
            </div>
            {data?.orderedCount > 0 && <Badge tone="success">{data.orderedCount} fulfilled</Badge>}
          </div>
          <div className="flex gap-1 overflow-x-auto pb-0.5">
            {STATUS_FILTERS.map((filter) => (
              <button
                key={filter.id || 'all'}
                type="button"
                onClick={() => setStatusFilter(filter.id)}
                className={cn(
                  'shrink-0 rounded-full px-2.5 py-1 text-[11px] font-medium transition',
                  statusFilter === filter.id
                    ? 'bg-ink text-white'
                    : 'bg-slate-100 text-ink-muted hover:bg-slate-200',
                )}
              >
                {filter.label}
              </button>
            ))}
          </div>
        </div>

        {loading && !data && <TableSkeleton rows={6} columns={5} />}

        {!loading && items.length === 0 && (
          <EmptyState
            icon={ShoppingBag}
            title={statusFilter || debounced ? 'No orders match these filters' : 'No sample orders yet'}
            description={
              statusFilter || debounced
                ? 'Try a different status or clear the search.'
                : 'Approving a sample request prepares the first order here.'
            }
          />
        )}

        {items.length > 0 && (
          <div className="overflow-x-auto">
            <table className="table-base">
              <thead>
                <tr>
                  <th>Order</th>
                  <th>Creator</th>
                  <th>Adapter</th>
                  <th>Prepared</th>
                  <th className="text-right">Status</th>
                </tr>
              </thead>
              <tbody>
                {items.map((item) => (
                  <tr
                    key={item._id}
                    onClick={() => openDetail(item._id)}
                    className="cursor-pointer transition hover:bg-slate-50/70"
                  >
                    <td>
                      <p className="font-mono text-[11px] font-semibold text-ink">
                        {item.orderReference ?? 'Awaiting execution'}
                      </p>
                      <p className="mt-0.5 text-[10px] uppercase tracking-wide text-ink-soft">
                        {item.productName ?? item.asin} · {item.quantity ?? 1} unit
                      </p>
                    </td>
                    <td>
                      <div className="flex items-center gap-2">
                        <Avatar name={item.creator?.name ?? ''} size="sm" />
                        <div className="min-w-0">
                          <p className="truncate text-xs font-medium text-ink">{item.creator?.name ?? '—'}</p>
                          <p className="text-[10px] font-mono text-ink-soft">{item.asin}</p>
                        </div>
                      </div>
                    </td>
                    <td>
                      <Badge tone={item.isMock ? 'violet' : 'success'}>
                        {item.isMock ? 'Mock' : item.adapterMode ?? 'live'}
                      </Badge>
                    </td>
                    <td className="whitespace-nowrap text-xs text-ink-muted">{timeAgo(item.createdAt)}</td>
                    <td className="text-right">
                      <StatusBadge status={item.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {pagination && pagination.total > 0 && (
          <div className="flex items-center justify-between border-t border-line px-4 py-3 text-xs text-ink-muted">
            <span>
              Showing {(pagination.page - 1) * pagination.limit + 1}–
              {Math.min(pagination.page * pagination.limit, pagination.total)} of {pagination.total}
            </span>
            <div className="flex gap-2">
              <Button
                variant="secondary"
                size="sm"
                disabled={pagination.page <= 1}
                onClick={() => setPage((value) => Math.max(1, value - 1))}
              >
                Previous
              </Button>
              <Button
                variant="secondary"
                size="sm"
                disabled={!pagination.hasMore}
                onClick={() => setPage((value) => value + 1)}
              >
                Next
              </Button>
            </div>
          </div>
        )}
      </Card>

      <Card className="flex items-start gap-3 p-4">
        <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-amber-50 text-amber-600">
          <ShieldCheck className="h-4 w-4" />
        </span>
        <div>
          <p className="text-xs font-semibold text-ink">Why approval and execution are separate</p>
          <p className="mt-1 max-w-3xl text-[11px] leading-relaxed text-ink-muted">
            Creator Connections has no verified public ordering API. The order is prepared from an approved
            sample request, a seller approves it, and execution is a second explicit action. In this
            environment the adapter is simulated, so every reference is prefixed MOCK- and flagged in the
            table. Failures are recorded against the order and never marked as ordered.
          </p>
        </div>
      </Card>

      {/* Detail */}
      <Modal
        open={Boolean(selected)}
        onClose={closeDetail}
        title={order?.orderReference ?? 'Prepared order'}
        description={order ? `${order.asin}${order.sku ? ` · ${order.sku}` : ''}` : 'Loading order'}
        size="lg"
        footer={
          order && canAct ? (
            <>
              {transitions.map((transition) => (
                <Button
                  key={transition.status}
                  variant="secondary"
                  size="sm"
                  onClick={() => changeStatus(transition.status)}
                  loading={busy === 'status'}
                >
                  <transition.icon className="h-3.5 w-3.5" />
                  {transition.label}
                </Button>
              ))}
              {order.status === 'awaiting_approval' && (
                <Button size="sm" onClick={approve} loading={busy === 'approve'}>
                  <ClipboardCheck className="h-3.5 w-3.5" />
                  Approve order
                </Button>
              )}
              {(order.status === 'approved' || order.status === 'failed') && (
                <Button
                  size="sm"
                  onClick={() => {
                    setActionError(null);
                    setExecuteOpen(true);
                  }}
                >
                  <ArrowRight className="h-3.5 w-3.5" />
                  {order.status === 'failed' ? 'Retry execution' : 'Execute order'}
                </Button>
              )}
              {['awaiting_approval', 'approved', 'failed'].includes(order.status) && (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    setActionError(null);
                    setRecordReference('');
                    setRecordOpen(true);
                  }}
                >
                  <ShoppingBag className="h-3.5 w-3.5" />
                  Record placed order
                </Button>
              )}
            </>
          ) : null
        }
      >
        {detailLoading && !detail && <p className="py-8 text-center text-xs text-ink-soft">Loading order…</p>}
        {detailError && <ErrorState message={detailError.message} onRetry={refreshDetail} />}

        {order && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge status={order.status} />
              <Badge tone={order.isMock ? 'violet' : 'success'}>{order.isMock ? 'Simulated order' : 'Live order'}</Badge>
              <Badge tone="neutral">{order.marketplace}</Badge>
              {order.attempts > 0 && <Badge tone="neutral">{order.attempts} attempt(s)</Badge>}
            </div>

            {order.error?.message && (
              <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2.5 text-[11px] text-rose-700">
                <CircleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>
                  <span className="font-semibold">{order.error.code ?? 'Execution failed'}: </span>
                  {order.error.message}
                </span>
              </div>
            )}

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-xl border border-line p-3.5">
                <p className="text-[10px] font-semibold uppercase tracking-[0.1em] text-ink-soft">Order</p>
                <div className="mt-2 space-y-1 text-[11px] text-ink-muted">
                  <p className="text-xs font-semibold text-ink">{order.productName ?? 'Unmatched ASIN'}</p>
                  <p className="font-mono text-[10px] uppercase">{order.asin}</p>
                  {order.sku && <p>SKU {order.sku}</p>}
                  <p>Quantity {order.quantity}</p>
                  <p>Reference {order.orderReference ?? '—'}</p>
                </div>
              </div>

              <div className="rounded-xl border border-line p-3.5">
                <p className="text-[10px] font-semibold uppercase tracking-[0.1em] text-ink-soft">Ship to</p>
                {order.shippingAddress?.line1 ? (
                  <div className="mt-1.5 space-y-0.5 text-[11px] leading-relaxed text-ink-muted">
                    <p className="font-medium text-ink">{order.shippingAddress.recipient || order.creator?.name}</p>
                    <p>{order.shippingAddress.line1}</p>
                    {order.shippingAddress.line2 && <p>{order.shippingAddress.line2}</p>}
                    <p>
                      {[order.shippingAddress.city, order.shippingAddress.state, order.shippingAddress.postalCode]
                        .filter(Boolean)
                        .join(', ')}
                    </p>
                    <p>{order.shippingAddress.country}</p>
                  </div>
                ) : (
                  <p className="mt-2 text-[11px] text-amber-700">No address on the order.</p>
                )}
              </div>
            </div>

            <div className="rounded-xl border border-line p-3.5">
              <p className="text-[10px] font-semibold uppercase tracking-[0.1em] text-ink-soft">Timeline</p>
              <ol className="mt-2 space-y-2.5">
                {(order.timeline ?? []).map((entry, index) => (
                  <li key={`${entry.status}-${index}`} className="flex gap-2.5">
                    <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-brand-500" />
                    <div className="min-w-0">
                      <p className="text-[11px] font-semibold text-ink">{entry.status.replaceAll('_', ' ')}</p>
                      {entry.note && <p className="text-[11px] leading-relaxed text-ink-muted">{entry.note}</p>}
                      <p className="text-[10px] text-ink-soft">{formatDateTime(entry.at)}</p>
                    </div>
                  </li>
                ))}
                {!order.timeline?.length && <p className="text-[11px] text-ink-soft">No timeline entries.</p>}
              </ol>
            </div>

            {sample && (
              <p className="text-[10px] text-ink-soft">
                Linked sample request {sample.asin} · status {sample.status.replaceAll('_', ' ')}
              </p>
            )}
          </div>
        )}
      </Modal>

      {/* Execute confirmation */}
      <Modal
        open={executeOpen}
        onClose={() => setExecuteOpen(false)}
        title="Execute this sample order"
        description="Execution hands the order to the Amazon adapter. In this environment the adapter is simulated."
        size="sm"
        footer={
          <>
            <Button variant="secondary" size="sm" onClick={() => setExecuteOpen(false)}>
              Cancel
            </Button>
            <Button size="sm" onClick={execute} loading={executing}>
              Execute order
            </Button>
          </>
        }
      >
        <div className="space-y-3 text-xs leading-relaxed text-ink-muted">
          <p>
            Order <span className="font-mono text-[11px] text-ink">{order?.asins ?? order?.asin}</span> for{' '}
            <span className="font-semibold text-ink">{order?.creator?.name}</span> will be submitted once.
            Duplicate submissions are blocked by an idempotency key.
          </p>
          <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-[11px] text-amber-800">
            The mock adapter returns a MOCK- reference. No real Seller Central order is placed, and this
            cannot mark the sample as ordered unless the adapter accepts it.
          </div>
        </div>
      </Modal>

      {/* Record an order placed by hand in Seller Central */}
      <Modal
        open={recordOpen}
        onClose={() => setRecordOpen(false)}
        title="Record a placed sample order"
        description="Use this when the order was created manually in Seller Central."
        size="sm"
        footer={
          <>
            <Button variant="secondary" size="sm" onClick={() => setRecordOpen(false)}>
              Cancel
            </Button>
            <Button size="sm" onClick={recordOrder} loading={recording} disabled={!recordReference.trim()}>
              Save reference
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <p className="text-xs leading-relaxed text-ink-muted">
            Paste the Amazon order ID so the sample and the creator record stay in sync. This marks the
            order as placed without submitting anything to Amazon.
          </p>
          <Field label="Amazon order ID">
            <Input
              value={recordReference}
              onChange={(event) => setRecordReference(event.target.value)}
              placeholder="123-4567890-1234567"
              autoFocus
            />
          </Field>
        </div>
      </Modal>
    </div>
  );
}
