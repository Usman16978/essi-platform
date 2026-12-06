import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Boxes,
  CircleAlert,
  Database,
  KeyRound,
  Link2,
  PackageSearch,
  PlugZap,
  RefreshCw,
  Search,
  ShieldCheck,
  TriangleAlert,
  Unplug,
  Workflow,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useApiQuery } from '../hooks/useApiQuery';
import { api } from '../lib/api';
import { formatDateTime, timeAgo } from '../lib/format';
import {
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  EmptyState,
  ErrorState,
  Field,
  Input,
  Modal,
  PageHeader,
  Select,
  Skeleton,
  StatusBadge,
  TableSkeleton,
} from '../components/ui';

const MARKETPLACES = ['US', 'CA', 'MX', 'UK', 'DE', 'FR', 'IT', 'ES'];

const SEVERITY_TONES = {
  info: 'neutral',
  warning: 'warning',
  critical: 'danger',
};

const emptyForm = {
  marketplace: 'US',
  label: 'Seller Central (sub-user)',
  sellerId: '',
};

function InfoRow({ icon: Icon, label, value, tone = 'neutral' }) {
  return (
    <div className="flex items-center justify-between gap-4 border-b border-line/60 py-2.5 first:pt-0 last:border-0 last:pb-0">
      <div className="flex items-center gap-2.5">
        <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-slate-100 text-slate-500">
          <Icon className="h-3.5 w-3.5" />
        </span>
        <span className="text-xs font-medium text-ink-muted">{label}</span>
      </div>
      <span className="flex items-center gap-2 text-right text-xs font-semibold text-ink">{value}</span>
    </div>
  );
}

export default function AmazonPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const canSync = ['owner', 'manager'].includes(user?.role);
  const isOwner = user?.role === 'owner';

  const {
    data: status,
    loading: statusLoading,
    error: statusError,
    refresh: refreshStatus,
  } = useApiQuery('/amazon/status');

  const [productSearch, setProductSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const productsPath = useMemo(() => {
    const params = new URLSearchParams({ limit: '50' });
    if (debouncedSearch) params.set('search', debouncedSearch);
    return `/amazon/products?${params.toString()}`;
  }, [debouncedSearch]);
  const {
    data: productData,
    loading: productsLoading,
    error: productsError,
    refresh: refreshProducts,
  } = useApiQuery(productsPath);

  const {
    data: logData,
    loading: logsLoading,
    error: logsError,
    refresh: refreshLogs,
  } = useApiQuery('/amazon/logs?limit=12');

  const [notice, setNotice] = useState(null);
  const [actionError, setActionError] = useState(null);
  const [busy, setBusy] = useState(null);

  const {
    data: sessionData,
  } = useApiQuery('/amazon/session');

  const [connectOpen, setConnectOpen] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [formError, setFormError] = useState(null);
  const [connecting, setConnecting] = useState(false);

  const [disconnectOpen, setDisconnectOpen] = useState(false);
  const [disconnecting, setDisconnecting] = useState(false);

  const connection = status?.connection;
  const health = status?.health;
  const products = productData?.items ?? [];
  const logs = logData?.items ?? [];

  const adapterLabel =
    status?.adapter === 'spapi'
      ? 'SP-API'
      : status?.adapter === 'browser'
        ? 'Browser automation'
        : status?.adapter === 'mock'
          ? 'Demo data'
          : 'Unknown';

  const searchProducts = () => {
    setDebouncedSearch(productSearch.trim());
  };

  const sync = async () => {
    setBusy('sync');
    setActionError(null);
    setNotice(null);
    try {
      const response = await api.post('/amazon/sync', {}, { timeout: 300_000 });
      const result = response.data.data;
      setNotice(
        result.simulated
          ? 'Sync completed on the demo dataset. No Seller Central request was made.'
          : `Sync completed. ${result.imported ?? 0} new message(s) imported from ${result.threads ?? 0} conversation(s), ${result.duplicates ?? 0} already seen.`,
      );
      await Promise.all([refreshStatus(), refreshProducts(), refreshLogs()]);
    } catch (requestError) {
      setActionError(requestError.message);
    } finally {
      setBusy(null);
    }
  };

  const openConnect = () => {
    setForm({
      marketplace: connection?.marketplace ?? 'US',
      label: connection?.label ?? 'Seller Central (sub-user)',
      sellerId: connection?.sellerId ?? '',
    });
    setFormError(null);
    setConnectOpen(true);
  };

  const submitConnect = async () => {
    setFormError(null);
    if (form.marketplace.length !== 2) {
      setFormError('Choose a marketplace.');
      return;
    }

    setConnecting(true);
    try {
      const response = await api.post('/amazon/connect', {
        marketplace: form.marketplace,
        label: form.label.trim() || undefined,
        sellerId: form.sellerId.trim() || undefined,
      });
      setConnectOpen(false);
      setNotice(
        status?.isMock
          ? 'Connection saved. Demo data is active, so no real Seller Central request was made.'
          : 'Connection saved.',
      );
      await Promise.all([refreshStatus(), refreshLogs()]);
    } catch (requestError) {
      setFormError(requestError.message);
    } finally {
      setConnecting(false);
    }
  };

  const confirmDisconnect = async () => {
    setDisconnecting(true);
    setActionError(null);
    try {
      await api.post('/amazon/disconnect', {});
      setDisconnectOpen(false);
      setNotice('Amazon connection disconnected. Automation is paused until it is reconnected.');
      await Promise.all([refreshStatus(), refreshLogs()]);
    } catch (requestError) {
      setActionError(requestError.message);
    } finally {
      setDisconnecting(false);
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Integration"
        title="Amazon Connection"
        description="Connection health, adapter mode, catalog inventory and integration history."
        actions={
          <div className="flex items-center gap-2">
            {status && (
              <Badge tone={status.isMock ? 'warning' : 'success'} dot>
                {adapterLabel}
              </Badge>
            )}
            {canSync && (
              <Button
                variant="secondary"
                size="sm"
                onClick={sync}
                loading={busy === 'sync'}
                disabled={status?.adapter === 'browser' && status?.browserAvailable === false}
                title={
                  status?.adapter === 'browser' && status?.browserAvailable === false
                    ? 'Live sync needs Chrome on this server. Run the platform on your own machine/VPS.'
                    : undefined
                }
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Sync now
              </Button>
            )}
          </div>
        }
      />

      {notice && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs text-emerald-800">
          {notice}
        </div>
      )}
      {actionError && <ErrorState title="Action failed" message={actionError} />}
      {statusError && (
        <ErrorState title="Amazon status could not be loaded" message={statusError.message} onRetry={refreshStatus} />
      )}

      <div className="grid gap-5 lg:grid-cols-[1.35fr_1fr]">
        <Card>
          <CardHeader
            title="Connection"
            subtitle="What the API is actually configured with - no assumed Amazon capabilities."
            action={
              connection ? <StatusBadge status={connection.status} /> : <Badge tone="neutral">Not connected</Badge>
            }
          />
          <CardBody className="pt-2">
            {statusLoading && !status && (
              <div className="space-y-3">
                <Skeleton className="h-9 w-full" />
                <Skeleton className="h-9 w-full" />
                <Skeleton className="h-9 w-full" />
              </div>
            )}

            {status && (
              <>
                <InfoRow
                  icon={PlugZap}
                  label="Adapter"
                  value={
                    <span className="flex items-center gap-2">
                      {adapterLabel}
                      {status.isMock && <Badge tone="warning">Simulated</Badge>}
                    </span>
                  }
                />
                <InfoRow
                  icon={Link2}
                  label="Marketplace"
                  value={connection?.marketplace ?? 'Not connected'}
                />
                <InfoRow icon={Database} label="Seller ID" value={connection?.sellerId || 'Not set'} />
                <InfoRow
                  icon={Workflow}
                  label="Last sync"
                  value={connection?.lastSyncAt ? timeAgo(connection.lastSyncAt) : 'Never'}
                />
                <InfoRow
                  icon={ShieldCheck}
                  label="Last health check"
                  value={
                    health?.ok ? (
                      <span className="flex items-center gap-2">
                        <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                        OK · {health.latencyMs} ms
                      </span>
                    ) : (
                      health?.detail ?? status.healthError ?? 'Unavailable'
                    )
                  }
                />
                <InfoRow
                  icon={Workflow}
                  label="Automation"
                  value={
                    <Badge tone={status.automation?.autoSync ? 'success' : 'warning'} dot>
                      {status.automation?.autoSync
                        ? `Every ${status.automation.syncIntervalMinutes} min`
                        : 'Manual'}
                    </Badge>
                  }
                />

                {connection?.lastError?.message && (
                  <div className="mt-3 flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2.5 text-[11px] text-rose-700">
                    <CircleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    <span>
                      <span className="font-semibold">{connection.lastError.code ?? 'Connection error'}: </span>
                      {connection.lastError.message}
                    </span>
                  </div>
                )}

                <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-line pt-3">
                  {isOwner ? (
                    <>
                      <Button size="sm" onClick={openConnect}>
                        <Link2 className="h-3.5 w-3.5" />
                        {connection ? 'Update connection' : 'Connect account'}
                      </Button>
                      {connection?.isActive && (
                        <Button
                          variant="ghost"
                          size="sm"
                          className="text-rose-600 hover:bg-rose-50 hover:text-rose-700"
                          onClick={() => {
                            setActionError(null);
                            setDisconnectOpen(true);
                          }}
                        >
                          <Unplug className="h-3.5 w-3.5" />
                          Disconnect
                        </Button>
                      )}
                    </>
                  ) : (
                    <p className="text-[11px] text-ink-soft">
                      Only the workspace owner can connect or disconnect Amazon.
                    </p>
                  )}
                </div>
              </>
            )}
          </CardBody>
        </Card>

        <div className="space-y-5">
          <Card>
            <CardHeader title="Guardrails" subtitle="How Seller Central access is handled." />
            <CardBody className="space-y-3 pt-2">
              {[
                'Credentials belong in the encrypted store or environment, never in the client or repo.',
                'No CAPTCHA, MFA or security-check bypass - a blocked challenge stops the run.',
                'A failed send or order is recorded and never reported as successful.',
              ].map((item) => (
                <div key={item} className="flex gap-2.5 text-[11px] leading-relaxed text-ink-muted">
                  <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                  {item}
                </div>
              ))}
            </CardBody>
          </Card>

          <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4">
            <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
            <div>
              <p className="text-xs font-semibold text-amber-900">
                {status?.isMock ? 'Demo data active' : 'Live adapter configuration'}
              </p>
              <p className="mt-1 text-[11px] leading-relaxed text-amber-800">
                Creator Connections messaging and sample ordering have no verified public SP-API endpoint.
                {status?.isMock
                  ? ' This build is showing demo data, so replies and orders are simulated and labelled as such.'
                  : ' Confirm each capability against your Seller Central agreement before enabling automation.'}
              </p>
            </div>
          </div>
        </div>
      </div>

      <Card>
        <CardHeader
          title="Seller Central account"
          subtitle="Sign-in and session are managed from Settings."
          action={<ShieldCheck className="h-4 w-4 text-ink-soft" />}
        />
        <CardBody className="flex flex-wrap items-center justify-between gap-3 pt-3">
          <div className="flex flex-wrap items-center gap-2">
            {sessionData?.hasSession ? (
              <Badge tone="success" dot>
                Connected · {sessionData.cookies} cookie(s)
              </Badge>
            ) : (
              <Badge tone="warning" dot>
                Not connected
              </Badge>
            )}
            <span className="text-[11px] text-ink-soft">Adapter: {adapterLabel}</span>
          </div>
          <Button variant="secondary" size="sm" onClick={() => navigate('/settings')}>
            <Link2 className="h-3.5 w-3.5" />
            Manage account link
          </Button>
        </CardBody>
      </Card>

      <Card className="overflow-hidden">
        <CardHeader
          title="Catalog and inventory"
          subtitle={`${productData?.total ?? 0} cached product(s) from the last sync.`}
          action={<Boxes className="h-4 w-4 text-ink-soft" />}
        />
        <div className="flex flex-col gap-2 border-y border-line px-5 py-3 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-soft" />
            <Input
              value={productSearch}
              onChange={(event) => setProductSearch(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') searchProducts();
              }}
              placeholder="Search by product, ASIN or SKU"
              className="pl-9"
              aria-label="Search catalog"
            />
          </div>
          <div className="flex items-center gap-2">
            <Button variant="secondary" size="sm" onClick={searchProducts}>
              Search
            </Button>
            <Button variant="ghost" size="sm" onClick={refreshProducts} loading={productsLoading && !productData}>
              <RefreshCw className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>

        {productsLoading && !productData && <TableSkeleton rows={4} columns={4} />}
        {productsError && (
          <div className="p-4">
            <ErrorState message={productsError.message} onRetry={refreshProducts} />
          </div>
        )}
        {!productsLoading && !productsError && products.length === 0 && (
          <EmptyState
            icon={PackageSearch}
            title="No catalog products"
            description="Run a sync to pull cached catalog items from the adapter."
          />
        )}

        {products.length > 0 && (
          <div className="overflow-x-auto">
            <table className="table-base">
              <thead>
                <tr>
                  <th>Product</th>
                  <th>Marketplace</th>
                  <th>Fulfilment</th>
                  <th>Available</th>
                  <th className="text-right">Last synced</th>
                </tr>
              </thead>
              <tbody>
                {products.map((product) => (
                  <tr key={product._id}>
                    <td>
                      <p className="text-[13px] font-medium text-ink">{product.name}</p>
                      <p className="font-mono text-[10px] uppercase tracking-wide text-ink-soft">
                        {product.asin}
                        {product.sku ? ` · ${product.sku}` : ''}
                      </p>
                    </td>
                    <td className="text-xs text-ink-muted">{product.marketplace}</td>
                    <td>
                      <Badge tone={product.inventory?.fulfillment === 'fba' ? 'brand' : 'neutral'}>
                        {(product.inventory?.fulfillment ?? 'unknown').toUpperCase()}
                      </Badge>
                    </td>
                    <td className="text-xs">
                      <span
                        className={
                          product.inventory?.available ? 'font-semibold text-emerald-700' : 'font-semibold text-rose-700'
                        }
                      >
                        {product.inventory?.available ? `${product.inventory.quantity ?? 0} units` : 'Out of stock'}
                      </span>
                    </td>
                    <td className="whitespace-nowrap text-right text-xs text-ink-muted">
                      {product.lastSyncedAt ? timeAgo(product.lastSyncedAt) : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card>
        <CardHeader
          title="Integration log"
          subtitle="Recent Amazon, order and warning events from the audit trail."
          action={<KeyRound className="h-4 w-4 text-ink-soft" />}
        />
        <CardBody className="pt-2">
          {logsLoading && !logData && (
            <div className="space-y-2">
              <Skeleton className="h-8 w-full" />
              <Skeleton className="h-8 w-full" />
              <Skeleton className="h-8 w-full" />
            </div>
          )}
          {logsError && <ErrorState message={logsError.message} onRetry={refreshLogs} />}
          {!logsLoading && !logsError && logs.length === 0 && (
            <p className="py-4 text-center text-xs text-ink-soft">No integration events yet.</p>
          )}
          {logs.length > 0 && (
            <ul className="divide-y divide-line/70">
              {logs.map((entry) => (
                <li key={entry._id} className="flex items-start justify-between gap-4 py-2.5 first:pt-0 last:pb-0">
                  <div className="min-w-0">
                    <p className="text-[11px] font-semibold text-ink">{entry.action}</p>
                    <p className="truncate text-[11px] text-ink-muted">{entry.summary}</p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <Badge tone={SEVERITY_TONES[entry.severity] ?? 'neutral'}>{entry.severity}</Badge>
                    <span className="whitespace-nowrap text-[10px] text-ink-soft">
                      {formatDateTime(entry.createdAt)}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </CardBody>
      </Card>

      <Modal
        open={connectOpen}
        onClose={() => setConnectOpen(false)}
        title={connection ? 'Update Amazon connection' : 'Connect Amazon account'}
        description="Use a dedicated Seller Central sub-user. Credentials are never entered, stored or returned by this screen."
        size="md"
        footer={
          <>
            <Button variant="secondary" size="sm" onClick={() => setConnectOpen(false)}>
              Cancel
            </Button>
            <Button size="sm" onClick={submitConnect} loading={connecting}>
              <Link2 className="h-3.5 w-3.5" />
              {connection ? 'Save connection' : 'Connect'}
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          {formError && (
            <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
              {formError}
            </p>
          )}
          {status?.isMock && (
            <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] leading-relaxed text-amber-800">
              The API is running with demo data. This connection is recorded for the demo; no Seller
              Central request is made.
            </p>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Marketplace" htmlFor="amazon-marketplace">
              <Select
                id="amazon-marketplace"
                value={form.marketplace}
                onChange={(event) => setForm((prev) => ({ ...prev, marketplace: event.target.value }))}
              >
                {MARKETPLACES.map((value) => (
                  <option key={value} value={value}>
                    {value}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Seller ID" htmlFor="amazon-seller-id" hint="Optional in the demo environment.">
              <Input
                id="amazon-seller-id"
                value={form.sellerId}
                onChange={(event) => setForm((prev) => ({ ...prev, sellerId: event.target.value }))}
                placeholder="A2X1EXAMPLE"
              />
            </Field>
          </div>

          <Field label="Connection label" htmlFor="amazon-label" hint="Internal name for this sub-user.">
            <Input
              id="amazon-label"
              value={form.label}
              onChange={(event) => setForm((prev) => ({ ...prev, label: event.target.value }))}
              placeholder="Seller Central (sub-user)"
            />
          </Field>
        </div>
      </Modal>

      <Modal
        open={disconnectOpen}
        onClose={() => setDisconnectOpen(false)}
        title="Disconnect Amazon"
        description="Messaging automation and sample ordering pause until a connection is restored."
        size="sm"
        footer={
          <>
            <Button variant="secondary" size="sm" onClick={() => setDisconnectOpen(false)}>
              Cancel
            </Button>
            <Button variant="danger" size="sm" onClick={confirmDisconnect} loading={disconnecting}>
              Disconnect
            </Button>
          </>
        }
      >
        <p className="text-xs leading-relaxed text-ink-muted">
          Existing drafts, samples and orders are kept. Nothing is deleted, and no message is sent or
          cancelled by disconnecting.
        </p>
      </Modal>
    </div>
  );
}
