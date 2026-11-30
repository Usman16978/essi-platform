import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  ClipboardList,
  PackageSearch,
  Plus,
  RefreshCw,
  Search,
  Truck,
  X,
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
  Field,
  Input,
  Modal,
  PageHeader,
  Select,
  StatusBadge,
  TableSkeleton,
  Textarea,
} from '../components/ui';

const STATUS_FILTERS = [
  { id: '', label: 'All' },
  { id: 'requested,awaiting_inventory_check,in_stock,awaiting_approval', label: 'Needs action' },
  { id: 'awaiting_inventory_check', label: 'Inventory check' },
  { id: 'in_stock', label: 'In stock' },
  { id: 'out_of_stock', label: 'Out of stock' },
  { id: 'approved,order_pending', label: 'Order pending' },
  { id: 'ordered,shipped', label: 'In fulfilment' },
  { id: 'completed', label: 'Completed' },
  { id: 'rejected,failed', label: 'Closed' },
];

const APPROVABLE = ['requested', 'awaiting_inventory_check', 'in_stock', 'awaiting_approval'];
const REJECTABLE = [...APPROVABLE, 'approved', 'order_pending'];

const emptyForm = {
  creatorId: '',
  asin: '',
  quantity: 1,
  sku: '',
  productName: '',
  recipient: '',
  line1: '',
  line2: '',
  city: '',
  state: '',
  postalCode: '',
  country: 'US',
  phone: '',
  notes: '',
};

function addressLines(address) {
  if (!address?.line1) return null;
  return [
    address.recipient,
    address.line1,
    address.line2,
    [address.city, address.state, address.postalCode].filter(Boolean).join(', '),
    address.country,
  ].filter(Boolean);
}

export default function SamplesPage() {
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

  const [createOpen, setCreateOpen] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState(null);
  const [creatorSearch, setCreatorSearch] = useState('');
  const [rejectOpen, setRejectOpen] = useState(false);
  const [rejectReason, setRejectReason] = useState('');
  const [rejecting, setRejecting] = useState(false);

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
    return `/samples?${params.toString()}`;
  }, [page, statusFilter, debounced]);

  const { data, loading, error, refresh } = useApiQuery(listPath);
  const {
    data: detail,
    loading: detailLoading,
    error: detailError,
    refresh: refreshDetail,
  } = useApiQuery(detailPath, { enabled: Boolean(detailPath) });

  const creatorsPath = useMemo(() => {
    if (!createOpen) return null;
    const params = new URLSearchParams({ limit: '100' });
    if (creatorSearch.trim()) params.set('search', creatorSearch.trim());
    return `/creators?${params.toString()}`;
  }, [createOpen, creatorSearch]);

  const { data: creators } = useApiQuery(creatorsPath, { enabled: createOpen });

  const items = data?.items ?? [];
  const pagination = data?.pagination;
  const sample = detail?.sample;
  const order = detail?.order;
  const product = detail?.product;

  const openDetail = (id) => {
    setSelected(id);
    setDetailPath(`/samples/${id}`);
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

  const approveSample = () =>
    runAction(
      'approve',
      () => api.post(`/samples/${selected}/approve`, {}),
      'Sample approved. A sample order is now prepared and awaiting order approval.',
    );

  const checkInventory = () =>
    runAction(
      'inventory',
      () => api.post(`/samples/${selected}/check-inventory`, {}),
      'Inventory re-checked through the Amazon adapter.',
    );

  const confirmReject = async () => {
    if (rejectReason.trim().length < 2) return;
    setRejecting(true);
    setActionError(null);
    try {
      await api.post(`/samples/${selected}/reject`, { reason: rejectReason.trim() });
      setRejectOpen(false);
      setRejectReason('');
      setNotice('Sample request rejected.');
      await Promise.all([refresh(), refreshDetail()]);
    } catch (requestError) {
      setActionError(requestError.message);
    } finally {
      setRejecting(false);
    }
  };

  const submitCreate = async () => {
    setFormError(null);
    if (!form.creatorId) {
      setFormError('Select the creator who requested the sample.');
      return;
    }
    if (!/^[A-Za-z0-9]{10}$/.test(form.asin.trim())) {
      setFormError('Enter a 10-character Amazon ASIN.');
      return;
    }

    setSaving(true);
    try {
      await api.post('/samples', {
        creatorId: form.creatorId,
        asin: form.asin.trim().toUpperCase(),
        quantity: Number(form.quantity) || 1,
        sku: form.sku.trim() || undefined,
        productName: form.productName.trim() || undefined,
        notes: form.notes.trim() || undefined,
        shippingAddress:
          form.line1.trim() || form.city.trim() || form.postalCode.trim()
            ? {
                recipient: form.recipient.trim() || undefined,
                line1: form.line1.trim() || undefined,
                line2: form.line2.trim() || undefined,
                city: form.city.trim() || undefined,
                state: form.state.trim() || undefined,
                postalCode: form.postalCode.trim() || undefined,
                country: form.country.trim().toUpperCase() || undefined,
                phone: form.phone.trim() || undefined,
              }
            : undefined,
      });
      setCreateOpen(false);
      setForm(emptyForm);
      setNotice('Sample request recorded and inventory checked.');
      refresh();
    } catch (requestError) {
      setFormError(requestError.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Operations"
        title="Sample Requests"
        description="Capture the ASIN and address, check stock, then approve the request into an order."
        actions={
          canAct ? (
            <Button size="sm" onClick={() => setCreateOpen(true)}>
              <Plus className="h-3.5 w-3.5" />
              Record request
            </Button>
          ) : null
        }
      />

      {notice && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs text-emerald-800">
          {notice}
        </div>
      )}
      {actionError && <ErrorState title="Action failed" message={actionError} />}
      {error && <ErrorState title="Sample requests could not be loaded" message={error.message} onRetry={refresh} />}

      <Card className="overflow-hidden">
        <div className="flex flex-col gap-3 border-b border-line px-4 py-3">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-soft" />
              <Input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search by product, ASIN or SKU"
                className="pl-9"
                aria-label="Search sample requests"
              />
            </div>
            <div className="flex items-center gap-2">
              {data?.openCount > 0 && <Badge tone="warning">{data.openCount} open</Badge>}
              <Button variant="secondary" size="sm" onClick={refresh} loading={loading && !data}>
                <RefreshCw className="h-3.5 w-3.5" />
                Refresh
              </Button>
            </div>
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

        {loading && !data && <TableSkeleton rows={7} columns={5} />}

        {!loading && items.length === 0 && (
          <EmptyState
            icon={PackageSearch}
            title={statusFilter || debounced ? 'No requests match these filters' : 'No sample requests yet'}
            description={
              statusFilter || debounced
                ? 'Try a different status or clear the search.'
                : 'Record a request manually, or let the message triage flow create one.'
            }
          />
        )}

        {items.length > 0 && (
          <div className="overflow-x-auto">
            <table className="table-base">
              <thead>
                <tr>
                  <th>Product</th>
                  <th>Creator</th>
                  <th>Inventory</th>
                  <th>Requested</th>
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
                      <p className="text-[13px] font-medium text-ink">{item.productName ?? 'Unmatched ASIN'}</p>
                      <p className="font-mono text-[10px] uppercase tracking-wide text-ink-soft">
                        {item.asin}
                        {item.sku ? ` · ${item.sku}` : ''}
                      </p>
                    </td>
                    <td>
                      <div className="flex items-center gap-2">
                        <Avatar name={item.creator?.name ?? ''} size="sm" />
                        <div className="min-w-0">
                          <p className="truncate text-xs font-medium text-ink">{item.creator?.name ?? '—'}</p>
                          <p className="text-[10px] text-ink-soft">{item.marketplace}</p>
                        </div>
                      </div>
                    </td>
                    <td className="text-xs text-ink-muted">
                      {item.inventory?.available === true
                        ? `${item.inventory.quantity ?? 0} available`
                        : item.inventory?.available === false
                          ? 'Out of stock'
                          : 'Not checked'}
                    </td>
                    <td className="whitespace-nowrap text-xs text-ink-muted">{timeAgo(item.requestedAt)}</td>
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

      {/* Detail modal */}
      <Modal
        open={Boolean(selected)}
        onClose={closeDetail}
        title={sample?.productName ?? 'Sample request'}
        description={sample ? `${sample.asin}${sample.sku ? ` · ${sample.sku}` : ''}` : 'Loading request'}
        size="lg"
        footer={
          sample && canAct ? (
            <>
              {REJECTABLE.includes(sample.status) && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setRejectReason('');
                    setRejectOpen(true);
                  }}
                >
                  <X className="h-3.5 w-3.5" />
                  Reject
                </Button>
              )}
              {sample.isOpen && (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={checkInventory}
                  loading={busy === 'inventory'}
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Check inventory
                </Button>
              )}
              {APPROVABLE.includes(sample.status) && (
                <Button size="sm" onClick={approveSample} loading={busy === 'approve'}>
                  <Check className="h-3.5 w-3.5" />
                  Approve sample
                </Button>
              )}
            </>
          ) : null
        }
      >
        {detailLoading && !detail && <p className="py-8 text-center text-xs text-ink-soft">Loading request…</p>}
        {detailError && <ErrorState message={detailError.message} onRetry={refreshDetail} />}

        {sample && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge status={sample.status} />
              <Badge tone="neutral">{sample.marketplace}</Badge>
              {sample.isOpen ? <Badge tone="warning">Open</Badge> : <Badge tone="success">Closed</Badge>}
              {order?.isMock && <Badge tone="violet">Mock order</Badge>}
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="rounded-xl border border-line p-3.5">
                <p className="text-[10px] font-semibold uppercase tracking-[0.1em] text-ink-soft">Creator</p>
                <div className="mt-2 flex items-center gap-2">
                  <Avatar name={sample.creator?.name ?? ''} />
                  <div>
                    <p className="text-xs font-semibold text-ink">{sample.creator?.name}</p>
                    <p className="text-[11px] text-ink-muted">{sample.creator?.handle || sample.creator?.email || '—'}</p>
                  </div>
                </div>
              </div>

              <div className="rounded-xl border border-line p-3.5">
                <p className="text-[10px] font-semibold uppercase tracking-[0.1em] text-ink-soft">Inventory</p>
                {sample.inventory?.available === undefined ? (
                  <p className="mt-2 text-xs text-ink-muted">Not checked yet.</p>
                ) : (
                  <div className="mt-2 space-y-1 text-[11px] text-ink-muted">
                    <p className="text-xs font-semibold text-ink">
                      {sample.inventory.available ? `${sample.inventory.quantity ?? 0} available` : 'Out of stock'}
                    </p>
                    <p>Source: {sample.inventory.source}</p>
                    {sample.inventory.checkedAt && <p>Checked {timeAgo(sample.inventory.checkedAt)}</p>}
                    {product && <p>FBA {product.inventory?.fulfillment?.toUpperCase() ?? 'unknown'}</p>}
                  </div>
                )}
              </div>
            </div>

            <div className="rounded-xl border border-line p-3.5">
              <p className="text-[10px] font-semibold uppercase tracking-[0.1em] text-ink-soft">Shipping address</p>
              {addressLines(sample.shippingAddress) ? (
                <div className="mt-1.5 space-y-0.5 text-[11px] leading-relaxed text-ink-muted">
                  {addressLines(sample.shippingAddress).map((line) => (
                    <p key={line}>{line}</p>
                  ))}
                  {sample.shippingAddress.phone && <p>{sample.shippingAddress.phone}</p>}
                </div>
              ) : (
                <p className="mt-1.5 flex items-center gap-1.5 text-[11px] text-amber-700">
                  <AlertTriangle className="h-3 w-3" />
                  No complete address yet. Approval requires street, city, postal code and country.
                </p>
              )}
            </div>

            {order && (
              <div className="rounded-xl border border-brand-100 bg-brand-50/50 p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-[10px] font-semibold uppercase tracking-[0.1em] text-brand-700">
                    Prepared order
                  </p>
                  <StatusBadge status={order.status} />
                </div>
                <div className="mt-1.5 space-y-0.5 text-[11px] text-brand-900/80">
                  <p className="font-mono">{order.orderReference ?? 'Awaiting execution'}</p>
                  <p>Prepared {timeAgo(order.createdAt)}</p>
                  {order.executedAt && <p>Executed {formatDateTime(order.executedAt)}</p>}
                  {order.error?.message && <p className="text-rose-700">{order.error.message}</p>}
                </div>
                <p className="mt-2 text-[10px] text-brand-800/70">
                  Order approval and execution happen on the Sample Orders page - two explicit steps.
                </p>
              </div>
            )}

            {sample.notes && (
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-[0.1em] text-ink-soft">Notes</p>
                <p className="mt-1 whitespace-pre-line text-[11px] leading-relaxed text-ink-muted">{sample.notes}</p>
              </div>
            )}

            <div className="grid gap-2 border-t border-line pt-3 text-[10px] text-ink-soft sm:grid-cols-2">
              <p>Requested {formatDateTime(sample.requestedAt)}</p>
              <p>Source: {sample.source}</p>
              {sample.approval?.approvedAt && <p>Approved {formatDateTime(sample.approval.approvedAt)}</p>}
              {sample.rejection?.reason && <p className="text-rose-700">Rejected: {sample.rejection.reason}</p>}
            </div>
          </div>
        )}
      </Modal>

      {/* Reject modal */}
      <Modal
        open={rejectOpen}
        onClose={() => setRejectOpen(false)}
        title="Reject sample request"
        description="The creator is not notified automatically. The reason is recorded in the audit log."
        size="sm"
        footer={
          <>
            <Button variant="secondary" size="sm" onClick={() => setRejectOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              size="sm"
              onClick={confirmReject}
              loading={rejecting}
              disabled={rejectReason.trim().length < 2}
            >
              Reject sample
            </Button>
          </>
        }
      >
        <Field label="Reason" htmlFor="sample-reject-reason" hint="At least 2 characters.">
          <Textarea
            id="sample-reject-reason"
            value={rejectReason}
            onChange={(event) => setRejectReason(event.target.value)}
            placeholder="For example: product is out of stock until next month."
            className="min-h-[90px]"
          />
        </Field>
      </Modal>

      {/* Create modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Record sample request"
        description="Use this when a creator shared an ASIN and address outside the automated flow."
        size="lg"
        footer={
          <>
            <Button variant="secondary" size="sm" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button size="sm" onClick={submitCreate} loading={saving}>
              <ClipboardList className="h-3.5 w-3.5" />
              Record request
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          {formError && (
            <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
              {formError}
            </p>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Creator" htmlFor="sample-creator">
              <Select
                id="sample-creator"
                value={form.creatorId}
                onChange={(event) => setForm((prev) => ({ ...prev, creatorId: event.target.value }))}
              >
                <option value="">Select a creator</option>
                {(creators?.items ?? []).map((creator) => (
                  <option key={creator._id} value={creator._id}>
                    {creator.name} ({creator.marketplace})
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Find creator" htmlFor="sample-creator-search" hint="Filters the list above.">
              <Input
                id="sample-creator-search"
                value={creatorSearch}
                onChange={(event) => setCreatorSearch(event.target.value)}
                placeholder="Search by name"
              />
            </Field>
            <Field label="ASIN" htmlFor="sample-asin">
              <Input
                id="sample-asin"
                value={form.asin}
                onChange={(event) => setForm((prev) => ({ ...prev, asin: event.target.value.toUpperCase() }))}
                placeholder="B0CHX1W1XY"
                maxLength={10}
                className="font-mono uppercase"
              />
            </Field>
            <Field label="Quantity" htmlFor="sample-quantity">
              <Input
                id="sample-quantity"
                type="number"
                min={1}
                max={10}
                value={form.quantity}
                onChange={(event) => setForm((prev) => ({ ...prev, quantity: event.target.value }))}
              />
            </Field>
            <Field label="SKU" htmlFor="sample-sku" hint="Optional, filled from the catalog when matched.">
              <Input
                id="sample-sku"
                value={form.sku}
                onChange={(event) => setForm((prev) => ({ ...prev, sku: event.target.value }))}
                placeholder="EXQ-KETTLE-01"
              />
            </Field>
            <Field label="Product name" htmlFor="sample-product">
              <Input
                id="sample-product"
                value={form.productName}
                onChange={(event) => setForm((prev) => ({ ...prev, productName: event.target.value }))}
                placeholder="Aurora Ceramic Pour-Over Kettle"
              />
            </Field>
          </div>

          <div className="rounded-xl border border-line p-3.5">
            <div className="mb-3 flex items-center gap-1.5">
              <Truck className="h-3.5 w-3.5 text-ink-soft" />
              <p className="text-[11px] font-semibold text-ink">Shipping address</p>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Recipient" htmlFor="sample-recipient">
                <Input
                  id="sample-recipient"
                  value={form.recipient}
                  onChange={(event) => setForm((prev) => ({ ...prev, recipient: event.target.value }))}
                  placeholder="Creator name"
                />
              </Field>
              <Field label="Street" htmlFor="sample-line1">
                <Input
                  id="sample-line1"
                  value={form.line1}
                  onChange={(event) => setForm((prev) => ({ ...prev, line1: event.target.value }))}
                  placeholder="412 Alder Street"
                />
              </Field>
              <Field label="Line 2" htmlFor="sample-line2">
                <Input
                  id="sample-line2"
                  value={form.line2}
                  onChange={(event) => setForm((prev) => ({ ...prev, line2: event.target.value }))}
                  placeholder="Apt 3"
                />
              </Field>
              <Field label="City" htmlFor="sample-city">
                <Input
                  id="sample-city"
                  value={form.city}
                  onChange={(event) => setForm((prev) => ({ ...prev, city: event.target.value }))}
                  placeholder="Austin"
                />
              </Field>
              <Field label="State / region" htmlFor="sample-state">
                <Input
                  id="sample-state"
                  value={form.state}
                  onChange={(event) => setForm((prev) => ({ ...prev, state: event.target.value }))}
                  placeholder="TX"
                />
              </Field>
              <Field label="Postal code" htmlFor="sample-postal">
                <Input
                  id="sample-postal"
                  value={form.postalCode}
                  onChange={(event) => setForm((prev) => ({ ...prev, postalCode: event.target.value }))}
                  placeholder="78701"
                />
              </Field>
              <Field label="Country" htmlFor="sample-country" hint="Two-letter code.">
                <Input
                  id="sample-country"
                  value={form.country}
                  onChange={(event) => setForm((prev) => ({ ...prev, country: event.target.value.toUpperCase() }))}
                  placeholder="US"
                  maxLength={2}
                  className="uppercase"
                />
              </Field>
              <Field label="Phone" htmlFor="sample-phone" hint="Optional, needed by some carriers.">
                <Input
                  id="sample-phone"
                  value={form.phone}
                  onChange={(event) => setForm((prev) => ({ ...prev, phone: event.target.value }))}
                  placeholder="+1 512 555 0134"
                />
              </Field>
            </div>
          </div>

          <Field label="Notes" htmlFor="sample-notes" hint="Optional internal note.">
            <Textarea
              id="sample-notes"
              value={form.notes}
              onChange={(event) => setForm((prev) => ({ ...prev, notes: event.target.value }))}
              className="min-h-[70px]"
              placeholder="Anything the team should know before shipping."
            />
          </Field>
        </div>
      </Modal>
    </div>
  );
}
