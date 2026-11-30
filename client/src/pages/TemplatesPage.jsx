import { useEffect, useMemo, useState } from 'react';
import {
  FileText,
  Pencil,
  Plus,
  Power,
  Search,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useApiQuery } from '../hooks/useApiQuery';
import { api } from '../lib/api';
import { formatDateTime, statusLabel } from '../lib/format';
import {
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
  Switch,
  Textarea,
} from '../components/ui';

const CATEGORIES = [
  'initial_response',
  'address_request',
  'sample_confirmation',
  'sample_unavailable',
  'shipping_update',
  'manual_review',
  'custom',
];

const STAGES = ['initial', 'awaiting_asin', 'awaiting_address', 'sample_confirmation', 'general'];

const emptyForm = {
  name: '',
  description: '',
  content: '',
  category: 'custom',
  stage: 'general',
  isActive: true,
};

function TemplateCard({ template, canManage, canDelete, onEdit, onToggle, onDelete, busy }) {
  return (
    <Card className="flex flex-col p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <h3 className="truncate text-[13px] font-semibold text-ink">{template.name}</h3>
            {template.isSystem && <Badge tone="neutral">Starter</Badge>}
          </div>
          <p className="mt-1 line-clamp-2 text-[11px] leading-relaxed text-ink-muted">
            {template.description || 'No description.'}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Switch
            checked={template.isActive}
            disabled={!canManage || busy}
            onChange={(value) => onToggle(template, value)}
            label={`${template.isActive ? 'Disable' : 'Enable'} ${template.name}`}
          />
        </div>
      </div>

      <div className="mt-3 flex flex-wrap gap-1.5">
        <Badge tone="brand">{template.category.replaceAll('_', ' ')}</Badge>
        <Badge tone="neutral">{template.stage.replaceAll('_', ' ')}</Badge>
        <Badge tone={template.isActive ? 'success' : 'neutral'} dot>
          {template.isActive ? 'Active' : 'Disabled'}
        </Badge>
      </div>

      <pre className="mt-3 max-h-[132px] flex-1 overflow-y-auto whitespace-pre-wrap rounded-lg border border-line bg-slate-50/70 px-3 py-2.5 font-sans text-[11px] leading-relaxed text-ink-muted">
        {template.content}
      </pre>

      <div className="mt-3 flex items-center justify-between gap-2 border-t border-line/70 pt-3">
        <div className="text-[10px] leading-relaxed text-ink-soft">
          <p>Used {template.usageCount ?? 0} time{(template.usageCount ?? 0) === 1 ? '' : 's'}</p>
          <p>Updated {formatDateTime(template.updatedAt)}</p>
        </div>
        {canManage && (
          <div className="flex items-center gap-1">
            <Button variant="ghost" size="sm" onClick={() => onEdit(template)}>
              <Pencil className="h-3.5 w-3.5" />
              Edit
            </Button>
            {canDelete && (
              <Button
                variant="ghost"
                size="sm"
                className="text-rose-600 hover:bg-rose-50 hover:text-rose-700"
                onClick={() => onDelete(template)}
              >
                <Trash2 className="h-3.5 w-3.5" />
              </Button>
            )}
          </div>
        )}
      </div>
    </Card>
  );
}

export default function TemplatesPage() {
  const { user } = useAuth();
  const canManage = ['owner', 'manager'].includes(user?.role);
  const canDelete = user?.role === 'owner';

  const [search, setSearch] = useState('');
  const [debounced, setDebounced] = useState('');
  const [category, setCategory] = useState('');
  const [activeOnly, setActiveOnly] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState(null);

  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [busyId, setBusyId] = useState(null);
  const [notice, setNotice] = useState(null);
  const [actionError, setActionError] = useState(null);

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(search.trim()), 300);
    return () => clearTimeout(timer);
  }, [search]);

  const path = useMemo(() => {
    const params = new URLSearchParams();
    if (debounced) params.set('search', debounced);
    if (category) params.set('category', category);
    if (activeOnly) params.set('active', 'true');
    const query = params.toString();
    return `/templates${query ? `?${query}` : ''}`;
  }, [debounced, category, activeOnly]);

  const { data, loading, error, refresh } = useApiQuery(path);
  const templates = data?.items ?? [];

  const openCreate = () => {
    setEditing(null);
    setForm(emptyForm);
    setFormError(null);
    setModalOpen(true);
  };

  const openEdit = (template) => {
    setEditing(template);
    setForm({
      name: template.name,
      description: template.description ?? '',
      content: template.content,
      category: template.category,
      stage: template.stage,
      isActive: template.isActive,
    });
    setFormError(null);
    setModalOpen(true);
  };

  const submit = async () => {
    setFormError(null);
    if (form.name.trim().length < 2) {
      setFormError('Give the template a name.');
      return;
    }
    if (form.content.trim().length < 2) {
      setFormError('The reply body cannot be empty.');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        name: form.name.trim(),
        description: form.description.trim() || undefined,
        content: form.content.trim(),
        category: form.category,
        stage: form.stage,
        isActive: form.isActive,
      };

      if (editing) {
        await api.put(`/templates/${editing._id}`, payload);
        setNotice(`Template "${payload.name}" updated.`);
      } else {
        await api.post('/templates', payload);
        setNotice(`Template "${payload.name}" created.`);
      }

      setModalOpen(false);
      refresh();
    } catch (requestError) {
      setFormError(requestError.message);
    } finally {
      setSaving(false);
    }
  };

  const toggle = async (template, value) => {
    setBusyId(template._id);
    setActionError(null);
    try {
      await api.put(`/templates/${template._id}`, { isActive: value });
      setNotice(`Template "${template.name}" ${value ? 'enabled' : 'disabled'}.`);
      refresh();
    } catch (requestError) {
      setActionError(requestError.message);
    } finally {
      setBusyId(null);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setActionError(null);
    try {
      const response = await api.delete(`/templates/${deleteTarget._id}`);
      const result = response.data.data;
      setNotice(
        result.disabled
          ? `"${deleteTarget.name}" is a starter template, so it was disabled instead of deleted.`
          : `Template "${deleteTarget.name}" deleted.`,
      );
      setDeleteTarget(null);
      refresh();
    } catch (requestError) {
      setActionError(requestError.message);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Knowledge base"
        title="Reply Templates"
        description="Deterministic replies used to prepare drafts. Nothing is sent without approval."
        actions={
          canManage ? (
            <Button size="sm" onClick={openCreate}>
              <Plus className="h-3.5 w-3.5" />
              New template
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
      {error && <ErrorState title="Templates could not be loaded" message={error.message} onRetry={refresh} />}

      <Card className="flex flex-col gap-3 p-3 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-soft" />
          <Input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search templates"
            className="pl-9"
            aria-label="Search templates"
          />
        </div>
        <div className="flex items-center gap-3">
          <Select
            value={category}
            onChange={(event) => setCategory(event.target.value)}
            aria-label="Filter by category"
            className="w-[190px]"
          >
            <option value="">All categories</option>
            {CATEGORIES.map((value) => (
              <option key={value} value={value}>
                {value.replaceAll('_', ' ')}
              </option>
            ))}
          </Select>
          <label className="flex items-center gap-2 text-[11px] font-medium text-ink-muted">
            <Switch checked={activeOnly} onChange={setActiveOnly} label="Show active only" />
            Active only
          </label>
        </div>
      </Card>

      {loading && !data && (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 6 }).map((_, index) => (
            <Card key={index} className="p-4">
              <Skeleton className="h-4 w-40" />
              <Skeleton className="mt-2 h-2.5 w-56" />
              <Skeleton className="mt-4 h-16 w-full" />
              <Skeleton className="mt-3 h-3 w-32" />
            </Card>
          ))}
        </div>
      )}

      {!loading && templates.length === 0 && (
        <Card>
          <EmptyState
            icon={FileText}
            title={debounced || category || activeOnly ? 'No templates match these filters' : 'No templates yet'}
            description={
              debounced || category || activeOnly
                ? 'Try a different search or clear the filters.'
                : 'Templates are the knowledge base for every suggested reply.'
            }
            action={
              canManage ? (
                <Button size="sm" variant="secondary" onClick={openCreate}>
                  Create the first template
                </Button>
              ) : null
            }
          />
        </Card>
      )}

      {templates.length > 0 && (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {templates.map((template) => (
            <TemplateCard
              key={template._id}
              template={template}
              canManage={canManage}
              canDelete={canDelete}
              busy={busyId === template._id}
              onEdit={openEdit}
              onToggle={toggle}
              onDelete={setDeleteTarget}
            />
          ))}
        </div>
      )}

      <Card className="flex items-start gap-3 p-4">
        <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-600">
          <Sparkles className="h-4 w-4" />
        </span>
        <div>
          <p className="text-xs font-semibold text-ink">How classification picks a template</p>
          <p className="mt-1 max-w-3xl text-[11px] leading-relaxed text-ink-muted">
            Inbound messages pass through explicit keyword rules (ASIN present, address present, shipping
            question, content shared, collaboration inquiry). The matched rule selects the most-used active
            template in its category. Anything unmatched is flagged for manual review and uses the
            manual-review template - it is never guessed at or auto-sent.
          </p>
        </div>
      </Card>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit template' : 'New template'}
        description="Templates are plain text. Keep them short and specific to a conversation stage."
        size="lg"
        footer={
          <>
            <Button variant="secondary" size="sm" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button size="sm" onClick={submit} loading={saving}>
              {editing ? 'Save changes' : 'Create template'}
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

          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Template name" htmlFor="template-name">
              <Input
                id="template-name"
                value={form.name}
                onChange={(event) => setForm((prev) => ({ ...prev, name: event.target.value }))}
                placeholder="Initial Response"
              />
            </Field>
            <Field label="Category" htmlFor="template-category">
              <Select
                id="template-category"
                value={form.category}
                onChange={(event) => setForm((prev) => ({ ...prev, category: event.target.value }))}
              >
                {CATEGORIES.map((value) => (
                  <option key={value} value={value}>
                    {value.replaceAll('_', ' ')}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Conversation stage" htmlFor="template-stage">
              <Select
                id="template-stage"
                value={form.stage}
                onChange={(event) => setForm((prev) => ({ ...prev, stage: event.target.value }))}
              >
                {STAGES.map((value) => (
                  <option key={value} value={value}>
                    {value.replaceAll('_', ' ')}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Status" htmlFor="template-active">
              <div className="flex h-[38px] items-center gap-2.5 rounded-lg border border-line px-3">
                <Switch
                  checked={form.isActive}
                  onChange={(value) => setForm((prev) => ({ ...prev, isActive: value }))}
                  label="Template active"
                />
                <span className="text-xs text-ink-muted">{form.isActive ? 'Active' : 'Disabled'}</span>
              </div>
            </Field>
          </div>

          <Field label="Description" htmlFor="template-description" hint="Optional. Helps the team choose.">
            <Input
              id="template-description"
              value={form.description}
              onChange={(event) => setForm((prev) => ({ ...prev, description: event.target.value }))}
              placeholder="First reply to a new creator conversation."
            />
          </Field>

          <Field
            label="Reply body"
            htmlFor="template-content"
            hint="Plain text. Line breaks are preserved when the draft is prepared."
          >
            <Textarea
              id="template-content"
              value={form.content}
              onChange={(event) => setForm((prev) => ({ ...prev, content: event.target.value }))}
              rows={7}
              placeholder={'Thanks for reaching out.\nPlease send one product ASIN and your full shipping address.'}
            />
          </Field>
        </div>
      </Modal>

      <Modal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="Delete template"
        description="Starter templates are disabled rather than deleted so the knowledge base stays complete."
        size="sm"
        footer={
          <>
            <Button variant="secondary" size="sm" onClick={() => setDeleteTarget(null)}>
              Cancel
            </Button>
            <Button variant="danger" size="sm" onClick={confirmDelete} loading={deleting}>
              Delete template
            </Button>
          </>
        }
      >
        <p className="text-xs leading-relaxed text-ink-muted">
          Remove <span className="font-semibold text-ink">{deleteTarget?.name}</span>? Existing messages keep
          their prepared drafts; the template simply stops being offered.
        </p>
      </Modal>

      <p className="text-[11px] text-ink-soft">
        Showing {templates.length} template{templates.length === 1 ? '' : 's'} · {statusLabel(category || 'custom')}
      </p>
    </div>
  );
}
