import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronRight, Search, UserPlus, Users } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useApiQuery } from '../hooks/useApiQuery';
import { api } from '../lib/api';
import { timeAgo } from '../lib/format';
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
  Skeleton,
  StatusBadge,
  TableSkeleton,
  Textarea,
} from '../components/ui';

const MARKETPLACES = ['US', 'CA', 'MX', 'UK', 'DE', 'FR', 'IT', 'ES', 'AU', 'JP'];
const CREATOR_STATUSES = ['new', 'active', 'awaiting_reply', 'sampled', 'paused', 'blocked'];

const emptyForm = {
  name: '',
  handle: '',
  email: '',
  marketplace: 'US',
  status: 'new',
  tags: '',
  notes: '',
};

export default function CreatorsPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const canManage = ['owner', 'manager'].includes(user?.role);

  const [search, setSearch] = useState('');
  const [debounced, setDebounced] = useState('');
  const [status, setStatus] = useState('');
  const [marketplace, setMarketplace] = useState('');
  const [page, setPage] = useState(1);

  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState(null);

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(search.trim()), 300);
    return () => clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    setPage(1);
  }, [debounced, status, marketplace]);

  const path = useMemo(() => {
    const params = new URLSearchParams({ page: String(page), limit: '15' });
    if (debounced) params.set('search', debounced);
    if (status) params.set('status', status);
    if (marketplace) params.set('marketplace', marketplace);
    return `/creators?${params.toString()}`;
  }, [page, debounced, status, marketplace]);

  const { data, loading, error, refresh } = useApiQuery(path);

  const items = data?.items ?? [];
  const pagination = data?.pagination;

  const handleCreate = async (event) => {
    event.preventDefault();
    setFormError(null);
    if (!form.name.trim()) {
      setFormError('Creator name is required.');
      return;
    }

    setSaving(true);
    try {
      await api.post('/creators', {
        name: form.name.trim(),
        handle: form.handle.trim() || undefined,
        email: form.email.trim() || undefined,
        marketplace: form.marketplace,
        status: form.status,
        tags: form.tags
          .split(',')
          .map((tag) => tag.trim())
          .filter(Boolean),
        notes: form.notes.trim() || undefined,
      });
      setModalOpen(false);
      setForm(emptyForm);
      refresh();
    } catch (requestError) {
      setFormError(requestError.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Workspace"
        title="Creators"
        description="One record per creator, with their conversation, samples and order history."
        actions={
          canManage ? (
            <Button size="sm" onClick={() => setModalOpen(true)}>
              <UserPlus className="h-3.5 w-3.5" />
              Add creator
            </Button>
          ) : null
        }
      />

      <Card>
        <div className="flex flex-col gap-3 border-b border-line px-4 py-3 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-soft" />
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search creators by name, handle or email"
              className="pl-9"
              aria-label="Search creators"
            />
          </div>
          <div className="flex gap-2">
            <Select
              value={status}
              onChange={(event) => setStatus(event.target.value)}
              aria-label="Filter by status"
              className="w-[150px]"
            >
              <option value="">All statuses</option>
              {CREATOR_STATUSES.map((value) => (
                <option key={value} value={value}>
                  {value.replaceAll('_', ' ')}
                </option>
              ))}
            </Select>
            <Select
              value={marketplace}
              onChange={(event) => setMarketplace(event.target.value)}
              aria-label="Filter by marketplace"
              className="w-[130px]"
            >
              <option value="">All markets</option>
              {MARKETPLACES.map((value) => (
                <option key={value} value={value}>
                  {value}
                </option>
              ))}
            </Select>
          </div>
        </div>

        {error && (
          <div className="p-4">
            <ErrorState message={error.message} onRetry={refresh} />
          </div>
        )}

        {!error && loading && <TableSkeleton rows={6} columns={5} />}

        {!error && !loading && items.length === 0 && (
          <EmptyState
            icon={Users}
            title={debounced || status || marketplace ? 'No creators match these filters' : 'No creators yet'}
            description={
              debounced || status || marketplace
                ? 'Try a different search or clear the filters.'
                : 'Creators are added automatically when messages arrive, or you can add one manually.'
            }
            action={
              canManage && !debounced ? (
                <Button size="sm" variant="secondary" onClick={() => setModalOpen(true)}>
                  Add creator
                </Button>
              ) : null
            }
          />
        )}

        {!error && !loading && items.length > 0 && (
          <div className="overflow-x-auto">
            <table className="table-base">
              <thead>
                <tr>
                  <th>Creator</th>
                  <th>Marketplace</th>
                  <th>Status</th>
                  <th>Samples</th>
                  <th>Last activity</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {items.map((creator) => (
                  <tr
                    key={creator._id}
                    onClick={() => navigate(`/app/creators/${creator._id}`)}
                    className="cursor-pointer transition hover:bg-slate-50/70"
                  >
                    <td>
                      <div className="flex items-center gap-2.5">
                        <Avatar name={creator.name} size="sm" />
                        <div className="min-w-0">
                          <p className="truncate text-[13px] font-medium text-ink">{creator.name}</p>
                          <p className="truncate text-[11px] text-ink-soft">
                            {creator.handle || creator.email || 'No contact details'}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td>
                      <Badge tone="neutral">{creator.marketplace}</Badge>
                    </td>
                    <td>
                      <StatusBadge status={creator.status} />
                    </td>
                    <td className="text-xs text-ink-muted">
                      {creator.metrics?.samplesRequested ?? 0} requested · {creator.metrics?.samplesOrdered ?? 0}{' '}
                      ordered
                    </td>
                    <td className="whitespace-nowrap text-xs text-ink-muted">{timeAgo(creator.lastActivityAt)}</td>
                    <td className="text-right">
                      <ChevronRight className="ml-auto h-4 w-4 text-ink-soft" />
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

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Add creator"
        description="Use this when a conversation starts outside Amazon and you need the record in the workspace."
        footer={
          <>
            <Button variant="secondary" size="sm" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button size="sm" onClick={handleCreate} loading={saving}>
              Add creator
            </Button>
          </>
        }
      >
        <form onSubmit={handleCreate} className="space-y-3">
          {formError && (
            <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">{formError}</p>
          )}
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Name" htmlFor="creator-name">
              <Input
                id="creator-name"
                value={form.name}
                onChange={(event) => setForm((prev) => ({ ...prev, name: event.target.value }))}
                placeholder="Creator name"
                required
              />
            </Field>
            <Field label="Handle" htmlFor="creator-handle">
              <Input
                id="creator-handle"
                value={form.handle}
                onChange={(event) => setForm((prev) => ({ ...prev, handle: event.target.value }))}
                placeholder="@handle"
              />
            </Field>
            <Field label="Email" htmlFor="creator-email">
              <Input
                id="creator-email"
                type="email"
                value={form.email}
                onChange={(event) => setForm((prev) => ({ ...prev, email: event.target.value }))}
                placeholder="creator@email.com"
              />
            </Field>
            <Field label="Marketplace" htmlFor="creator-marketplace">
              <Select
                id="creator-marketplace"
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
            <Field label="Status" htmlFor="creator-status">
              <Select
                id="creator-status"
                value={form.status}
                onChange={(event) => setForm((prev) => ({ ...prev, status: event.target.value }))}
              >
                {CREATOR_STATUSES.map((value) => (
                  <option key={value} value={value}>
                    {value.replaceAll('_', ' ')}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Tags" htmlFor="creator-tags" hint="Comma separated">
              <Input
                id="creator-tags"
                value={form.tags}
                onChange={(event) => setForm((prev) => ({ ...prev, tags: event.target.value }))}
                placeholder="top-creator, kitchen"
              />
            </Field>
          </div>
          <Field label="Notes" htmlFor="creator-notes">
            <Textarea
              id="creator-notes"
              value={form.notes}
              onChange={(event) => setForm((prev) => ({ ...prev, notes: event.target.value }))}
              className="min-h-[80px]"
              placeholder="Anything the team should know about this creator."
            />
          </Field>
        </form>
      </Modal>
    </div>
  );
}
