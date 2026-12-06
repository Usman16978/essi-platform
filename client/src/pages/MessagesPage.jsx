import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  ExternalLink,
  Inbox,
  MessageSquare,
  RefreshCw,
  Search,
  Send,
  Sparkles,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useApiQuery } from '../hooks/useApiQuery';
import { api } from '../lib/api';
import { cn, timeAgo, truncate } from '../lib/format';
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
  Textarea,
} from '../components/ui';

const FILTERS = [
  { id: 'all', label: 'All', params: {} },
  { id: 'pending', label: 'Pending', params: { status: 'new,processing,draft_ready' } },
  { id: 'approval', label: 'Awaiting approval', params: { status: 'awaiting_approval' } },
  { id: 'review', label: 'Manual review', params: { needsReview: 'true' } },
  { id: 'sent', label: 'Sent', params: { status: 'sent' } },
];

const EDITABLE = ['new', 'processing', 'draft_ready', 'awaiting_approval', 'failed', 'rejected'];

export default function MessagesPage() {
  const { user } = useAuth();
  const canAct = ['owner', 'manager'].includes(user?.role);

  const [searchParams, setSearchParams] = useSearchParams();
  const creatorParam = searchParams.get('creator');

  const [selectedId, setSelectedId] = useState(creatorParam);
  const [filterId, setFilterId] = useState('all');
  const [search, setSearch] = useState('');
  const [debounced, setDebounced] = useState('');
  const [activeId, setActiveId] = useState(null);

  const [draftBody, setDraftBody] = useState('');
  const [templateId, setTemplateId] = useState('');
  const [busy, setBusy] = useState(null);
  const [actionError, setActionError] = useState(null);
  const [notice, setNotice] = useState(null);

  const [rejectOpen, setRejectOpen] = useState(false);
  const [rejectReason, setRejectReason] = useState('');
  const [rejecting, setRejecting] = useState(false);

  useEffect(() => {
    if (creatorParam) setSelectedId(creatorParam);
  }, [creatorParam]);

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(search.trim()), 300);
    return () => clearTimeout(timer);
  }, [search]);

  const activeFilter = FILTERS.find((filter) => filter.id === filterId) ?? FILTERS[0];

  const listPath = useMemo(() => {
    const params = new URLSearchParams({ limit: '60' });
    Object.entries(activeFilter.params).forEach(([key, value]) => params.set(key, value));
    if (debounced) params.set('search', debounced);
    return `/messages?${params.toString()}`;
  }, [activeFilter, debounced]);

  const { data: inbox, loading, error, refresh } = useApiQuery(listPath);
  const {
    data: convo,
    loading: convoLoading,
    error: convoError,
    refresh: refreshConvo,
  } = useApiQuery(selectedId ? `/conversations/${selectedId}` : null, { enabled: Boolean(selectedId) });

  const threads = useMemo(() => {
    const map = new Map();
    for (const message of inbox?.items ?? []) {
      const key = message.creator?._id ?? message._id;
      if (!map.has(key)) map.set(key, message);
    }
    return [...map.values()];
  }, [inbox]);

  const inboundMessages = useMemo(
    () => (convo?.messages ?? []).filter((message) => message.direction === 'inbound'),
    [convo],
  );

  // One reply per conversation: the draft always belongs to the newest bubble,
  // even when the user clicks an older message to read it.
  const replyTarget = useMemo(() => {
    if (!inboundMessages.length) return null;
    const withDraft = [...inboundMessages].reverse().find((message) => message.draft?.body);
    if (withDraft) return withDraft;
    return (
      [...inboundMessages]
        .reverse()
        .find((message) => !['sent', 'handled', 'rejected'].includes(message.status)) ??
      inboundMessages[inboundMessages.length - 1]
    );
  }, [inboundMessages]);

  const active = replyTarget;

  useEffect(() => {
    setActiveId(null);
  }, [selectedId]);

  useEffect(() => {
    setDraftBody(active?.draft?.body ?? '');
    const draftTemplate = active?.draft?.templateId;
    setTemplateId(typeof draftTemplate === 'string' ? draftTemplate : draftTemplate?._id ?? '');
    setActionError(null);
    setNotice(null);
  }, [active?._id, active?.draft?.updatedAt]);

  const selectCreator = (id) => {
    setSelectedId(id);
    setSearchParams({ creator: id }, { replace: true });
  };

  const clearSelection = () => {
    setSelectedId(null);
    setSearchParams({}, { replace: true });
  };

  const runAction = async (key, action, successMessage) => {
    setBusy(key);
    setActionError(null);
    setNotice(null);
    try {
      const result = await action();
      setNotice(typeof successMessage === 'function' ? successMessage(result) : successMessage);
      await Promise.all([refresh(), selectedId ? refreshConvo() : Promise.resolve()]);
    } catch (requestError) {
      setActionError(requestError.message);
    } finally {
      setBusy(null);
    }
  };

  const generateDraft = (submitForApproval = false) =>
    runAction(
      'generate',
      () => api.post(`/messages/${active._id}/draft`, { submitForApproval }),
      submitForApproval ? 'Suggested reply prepared for approval.' : 'Suggested reply prepared.',
    );

  const saveDraft = (submitForApproval) => {
    if (!draftBody.trim()) {
      setActionError('Write a reply or pick a template first.');
      return;
    }
    runAction(
      submitForApproval ? 'submit' : 'save',
      () =>
        api.post(`/messages/${active._id}/draft`, {
          body: draftBody,
          templateId: templateId || undefined,
          submitForApproval,
        }),
      submitForApproval ? 'Draft submitted for approval.' : 'Draft saved.',
    );
  };

  const approve = () =>
    runAction('approve', () => api.post(`/messages/${active._id}/approve`, {}), 'Reply approved. It is ready to send.');

  const send = () =>
    runAction(
      'send',
      () => api.post(`/messages/${active._id}/send`, {}),
      (response) =>
        response.data.data.simulated
          ? 'Reply sent (demo data).'
          : 'Reply sent.',
    );

  const confirmReject = async () => {
    if (rejectReason.trim().length < 2) return;
    setRejecting(true);
    try {
      await api.post(`/messages/${active._id}/reject`, { reason: rejectReason.trim() });
      setRejectOpen(false);
      setRejectReason('');
      setNotice('Message marked as rejected.');
      await Promise.all([refresh(), refreshConvo()]);
    } catch (requestError) {
      setActionError(requestError.message);
    } finally {
      setRejecting(false);
    }
  };

  const applyTemplate = (value) => {
    setTemplateId(value);
    const template = convo?.templates?.find((item) => item._id === value);
    if (template) setDraftBody(template.content);
  };

  const runTriage = async () => {
    setBusy('triage');
    setActionError(null);
    setNotice(null);
    try {
      const response = await api.post('/automation/run', {}, { timeout: 300_000 });
      const result = response.data.data;
      if (result.skipped) {
        setNotice(result.reason);
      } else {
        setNotice(
          `Triage pass finished: ${result.drafted} draft(s) prepared` +
            (result.manualReview ? `, ${result.manualReview} flagged for manual review` : '') +
            (result.failed ? `, ${result.failed} failed` : '') +
            '. Nothing was sent.',
        );
      }
      await Promise.all([refresh(), selectedId ? refreshConvo() : Promise.resolve()]);
    } catch (requestError) {
      setActionError(requestError.message);
    } finally {
      setBusy(null);
    }
  };

  const draftsOnly = active?.draft?.body;

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Workspace"
        title="Messages"
        description="Read the conversation, review the prepared reply, then approve before anything is sent."
        actions={
          <div className="flex items-center gap-2">
            {canAct && (
              <Button
                variant="ghost"
                size="sm"
                onClick={runTriage}
                loading={busy === 'triage'}
                title="Prepare drafts for new inbound messages. Never sends."
              >
                <Sparkles className="h-3.5 w-3.5" />
                Run triage
              </Button>
            )}
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                refresh();
                if (selectedId) refreshConvo();
              }}
              loading={loading && !inbox}
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Refresh
            </Button>
          </div>
        }
      />

      {notice && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs text-emerald-800">
          {notice}
        </div>
      )}
      {actionError && <ErrorState title="Action failed" message={actionError} />}
      {error && <ErrorState title="The inbox could not be loaded" message={error.message} onRetry={refresh} />}

      <div className="grid gap-4 lg:grid-cols-[360px_minmax(0,1fr)] lg:items-start">
        {/* Inbox list */}
        <Card className={cn('overflow-hidden', selectedId && 'hidden lg:block')}>
          <div className="border-b border-line px-4 py-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-ink">Inbox</h2>
              {inbox?.pendingCount > 0 && (
                <Badge tone="warning">{inbox.pendingCount} pending</Badge>
              )}
            </div>
            <div className="relative mt-2.5">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-soft" />
              <Input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search messages"
                className="pl-9"
                aria-label="Search messages"
              />
            </div>
            <div className="mt-2.5 flex gap-1 overflow-x-auto pb-0.5">
              {FILTERS.map((filter) => (
                <button
                  key={filter.id}
                  type="button"
                  onClick={() => setFilterId(filter.id)}
                  className={cn(
                    'shrink-0 rounded-full px-2.5 py-1 text-[11px] font-medium transition',
                    filterId === filter.id
                      ? 'bg-ink text-white'
                      : 'bg-slate-100 text-ink-muted hover:bg-slate-200',
                  )}
                >
                  {filter.label}
                </button>
              ))}
            </div>
          </div>

          <div className="max-h-[calc(100vh-320px)] divide-y divide-line/70 overflow-y-auto">
            {loading && !inbox && (
              <div className="space-y-3 p-4">
                {Array.from({ length: 6 }).map((_, index) => (
                  <div key={index} className="flex gap-3">
                    <Skeleton className="h-8 w-8 rounded-full" />
                    <div className="flex-1 space-y-1.5">
                      <Skeleton className="h-3 w-28" />
                      <Skeleton className="h-2.5 w-44" />
                    </div>
                  </div>
                ))}
              </div>
            )}

            {!loading && threads.length === 0 && (
              <EmptyState
                icon={Inbox}
                title="No conversations here"
                description="Adjust the filter or wait for the next creator message."
              />
            )}

            {threads.map((thread) => {
              const isActive = thread.creator?._id === selectedId;
              const needsReview = thread.draft?.requiresManualReview;

              return (
                <button
                  key={thread._id}
                  type="button"
                  onClick={() => selectCreator(thread.creator?._id)}
                  className={cn(
                    'flex w-full gap-2.5 px-4 py-3 text-left transition',
                    isActive ? 'bg-brand-50/70' : 'hover:bg-slate-50',
                  )}
                >
                  <Avatar name={thread.creator?.name ?? ''} size="sm" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <p className="truncate text-[12px] font-semibold text-ink">
                        {thread.creator?.name ?? 'Unknown creator'}
                      </p>
                      <span className="shrink-0 text-[10px] text-ink-soft">{timeAgo(thread.occurredAt)}</span>
                    </div>
                    <p className="mt-0.5 line-clamp-2 text-[11px] leading-relaxed text-ink-muted">
                      {truncate(thread.body, 110)}
                    </p>
                    <div className="mt-1.5 flex items-center gap-1.5">
                      <StatusBadge status={thread.status} dot={false} />
                      {needsReview && (
                        <span className="inline-flex items-center gap-1 text-[10px] font-medium text-amber-600">
                          <AlertTriangle className="h-2.5 w-2.5" />
                          Review
                        </span>
                      )}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </Card>

        {/* Conversation */}
        <Card className={cn('flex min-h-[520px] flex-col overflow-hidden', !selectedId && 'hidden lg:flex')}>
          {!selectedId && (
            <EmptyState
              className="flex-1 justify-center"
              icon={MessageSquare}
              title="Select a conversation"
              description="Pick a creator on the left to read the thread and review the prepared reply."
            />
          )}

          {selectedId && convoError && (
            <div className="p-4">
              <ErrorState message={convoError.message} onRetry={refreshConvo} />
            </div>
          )}

          {selectedId && convoLoading && !convo && (
            <div className="space-y-4 p-5">
              <Skeleton className="h-10 w-48" />
              <Skeleton className="h-20 w-3/4" />
              <Skeleton className="ml-auto h-16 w-2/3" />
              <Skeleton className="h-20 w-3/4" />
            </div>
          )}

          {convo && (
            <>
              <div className="flex items-start justify-between gap-3 border-b border-line px-4 py-3.5">
                <div className="flex items-start gap-2.5">
                  <button
                    type="button"
                    onClick={clearSelection}
                    className="mt-1 rounded-md p-0.5 text-ink-muted hover:bg-slate-100 lg:hidden"
                    aria-label="Back to inbox"
                  >
                    <ArrowLeft className="h-4 w-4" />
                  </button>
                  <Avatar name={convo.creator?.name ?? ''} />
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-sm font-semibold text-ink">{convo.creator?.name}</h2>
                      <Badge tone="neutral">{convo.creator?.marketplace}</Badge>
                      {convo.conversation?.stage && (
                        <Badge tone="brand">{convo.conversation.stage.replaceAll('_', ' ')}</Badge>
                      )}
                    </div>
                    <p className="mt-0.5 text-[11px] text-ink-muted">
                      {convo.creator?.handle || 'No handle'} · {convo.conversation?.messageCount ?? 0} messages
                    </p>
                  </div>
                </div>
                <Link
                  to={`/app/creators/${convo.creator?._id}`}
                  className="hidden h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-medium text-ink-muted transition hover:bg-slate-100 hover:text-ink sm:inline-flex"
                >
                  Profile
                  <ExternalLink className="h-3 w-3" />
                </Link>
              </div>

              <div className="max-h-[42vh] min-h-[200px] flex-1 space-y-3 overflow-y-auto bg-slate-50/40 px-4 py-4">
                {(convo.messages ?? []).map((message) => {
                  const isOutbound = message.direction === 'outbound';
                  const isSelected = active?._id === message._id;

                  return (
                    <div key={message._id} className={cn('flex', isOutbound ? 'justify-end' : 'justify-start')}>
                      <div className={cn('max-w-[85%]', isOutbound ? 'items-end' : 'items-start')}>
                        <button
                          type="button"
                          disabled={isOutbound}
                          onClick={() => {
                            if (!isOutbound) setActiveId(replyTarget?._id ?? null);
                          }}
                          className={cn(
                            'block w-full rounded-2xl px-3.5 py-2.5 text-left text-xs leading-relaxed transition',
                            isOutbound
                              ? 'bg-brand-600 text-white'
                              : 'border border-line bg-surface text-ink hover:border-brand-200',
                            !isOutbound && isSelected && 'border-brand-300 ring-2 ring-brand-500/15',
                          )}
                        >
                          <span className="whitespace-pre-line">{message.body}</span>
                        </button>
                        <div
                          className={cn(
                            'mt-1 flex items-center gap-1.5',
                            isOutbound ? 'justify-end' : 'justify-start',
                          )}
                        >
                          <span className="text-[10px] text-ink-soft">{timeAgo(message.occurredAt)}</span>
                          {!isOutbound && <StatusBadge status={message.status} dot={false} />}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="border-t border-line bg-surface px-4 py-4">
                {!active && (
                  <p className="py-4 text-center text-xs text-ink-soft">This conversation has no inbound messages yet.</p>
                )}

                {active && (
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <h3 className="text-xs font-semibold text-ink">Reply</h3>
                        <StatusBadge status={active.status} />
                      </div>
                      <span className="text-[10px] text-ink-soft">
                        Received {timeAgo(active.occurredAt)}
                      </span>
                    </div>

                    {active.status === 'sent' ? (
                      <div className="rounded-lg border border-emerald-200 bg-emerald-50/60 px-3 py-2.5 text-[11px] text-emerald-800">
                        Reply delivered {active.sentAt ? timeAgo(active.sentAt) : ''} through the Amazon adapter.
                      </div>
                    ) : active.status === 'rejected' ? (
                      <div className="space-y-2">
                        <div className="rounded-lg border border-line bg-slate-50 px-3 py-2.5 text-[11px] text-ink-muted">
                          Rejected{active.rejection?.reason ? `: ${active.rejection.reason}` : '.'}
                        </div>
                        {canAct && (
                          <Button size="sm" variant="secondary" onClick={() => generateDraft(false)} loading={busy === 'generate'}>
                            <Sparkles className="h-3.5 w-3.5" />
                            Prepare a new draft
                          </Button>
                        )}
                      </div>
                    ) : (
                      <>
                        {active.draft?.requiresManualReview && active.status !== 'approved' && (
                          <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-800">
                            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                            <span>
                              Manual review needed
                              {active.draft?.reviewReason ? `: ${active.draft.reviewReason}` : '.'}
                            </span>
                          </div>
                        )}

                        {!draftsOnly ? (
                          <div className="flex flex-col gap-2 rounded-xl border border-dashed border-line bg-slate-50/60 px-4 py-5 text-center">
                            <p className="text-xs font-medium text-ink">No reply prepared yet</p>
                            <p className="mx-auto max-w-sm text-[11px] leading-relaxed text-ink-muted">
                              Generate a suggested reply from the knowledge base, or write one manually.
                            </p>
                            <div className="mt-1 flex flex-wrap items-center justify-center gap-2">
                              <Button size="sm" onClick={() => generateDraft(false)} loading={busy === 'generate'} disabled={!canAct}>
                                <Sparkles className="h-3.5 w-3.5" />
                                Prepare suggested reply
                              </Button>
                              {canAct && (
                                <Button size="sm" variant="secondary" onClick={() => setDraftBody(' ')}>
                                  Write manually
                                </Button>
                              )}
                            </div>
                          </div>
                        ) : (
                          <div className="space-y-2.5">
                            {canAct && active.status !== 'approved' && (
                              <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                                <Select
                                  value={templateId}
                                  onChange={(event) => applyTemplate(event.target.value)}
                                  aria-label="Reply template"
                                  className="sm:max-w-[260px]"
                                >
                                  <option value="">Custom reply</option>
                                  {(convo.templates ?? []).map((template) => (
                                    <option key={template._id} value={template._id}>
                                      {template.name}
                                    </option>
                                  ))}
                                </Select>
                                <span className="text-[10px] text-ink-soft">
                                  {active.draft?.source === 'manual'
                                    ? 'Written by a team member'
                                    : active.draft?.source === 'ai'
                                      ? 'Drafted from the whole conversation'
                                      : 'From the knowledge base'}
                                </span>
                              </div>
                            )}

                            <Textarea
                              value={active.status === 'approved' ? active.draft.body : draftBody}
                              onChange={(event) => setDraftBody(event.target.value)}
                              disabled={!canAct || active.status === 'approved'}
                              rows={4}
                              placeholder="Write your reply..."
                              aria-label="Reply body"
                            />

                            {canAct && (
                              <div className="flex flex-wrap items-center gap-2">
                                {active.status === 'approved' ? (
                                  <>
                                    <Button size="sm" onClick={send} loading={busy === 'send'}>
                                      <Send className="h-3.5 w-3.5" />
                                      Send reply
                                    </Button>
                                    <Button
                                      size="sm"
                                      variant="secondary"
                                      onClick={() => saveDraft(false)}
                                      loading={busy === 'save'}
                                    >
                                      Edit reply
                                    </Button>
                                    <span className="text-[10px] text-ink-soft">
                                      Approved {active.approval?.approvedAt ? timeAgo(active.approval.approvedAt) : ''}
                                    </span>
                                  </>
                                ) : (
                                  <>
                                    <Button
                                      size="sm"
                                      onClick={approve}
                                      loading={busy === 'approve'}
                                      disabled={!draftBody.trim()}
                                    >
                                      <Check className="h-3.5 w-3.5" />
                                      Approve reply
                                    </Button>
                                    <Button
                                      size="sm"
                                      variant="secondary"
                                      onClick={() => saveDraft(false)}
                                      loading={busy === 'save'}
                                    >
                                      Save draft
                                    </Button>
                                    <Button
                                      size="sm"
                                      variant="secondary"
                                      onClick={() => saveDraft(true)}
                                      loading={busy === 'submit'}
                                    >
                                      Submit for approval
                                    </Button>
                                    <Button
                                      size="sm"
                                      variant="ghost"
                                      onClick={() => {
                                        setRejectReason('');
                                        setRejectOpen(true);
                                      }}
                                    >
                                      <X className="h-3.5 w-3.5" />
                                      Reject
                                    </Button>
                                  </>
                                )}
                              </div>
                            )}

                            {!canAct && (
                              <p className="text-[10px] text-ink-soft">
                                Your role is read-only. An owner or manager can action this reply.
                              </p>
                            )}
                          </div>
                        )}
                      </>
                    )}
                  </div>
                )}
              </div>
            </>
          )}
        </Card>
      </div>

      <Modal
        open={rejectOpen}
        onClose={() => setRejectOpen(false)}
        title="Reject this reply"
        description="The message stays in the conversation but will not be sent. The reason is recorded in the audit log."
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
              Reject reply
            </Button>
          </>
        }
      >
        <Field label="Reason" htmlFor="reject-reason" hint="At least 2 characters.">
          <Textarea
            id="reject-reason"
            value={rejectReason}
            onChange={(event) => setRejectReason(event.target.value)}
            placeholder="For example: creator already received a sample this quarter."
            className="min-h-[90px]"
          />
        </Field>
      </Modal>
    </div>
  );
}
