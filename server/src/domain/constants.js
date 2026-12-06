/**
 * Single source of truth for domain enums.
 * Models, services and the client label maps all derive from these values.
 */

export const ROLES = ['owner', 'manager', 'viewer'];

export const CREATOR_STATUSES = ['new', 'active', 'awaiting_reply', 'sampled', 'paused', 'blocked'];

export const MESSAGE_DIRECTIONS = ['inbound', 'outbound'];

/** Triage status carried by the inbound message that still needs a decision. */
export const MESSAGE_STATUSES = [
  'new',
  'processing',
  'draft_ready',
  'awaiting_approval',
  'approved',
  'sent',
  'failed',
  'rejected',
  // Older inbound bubbles in a thread that were read but need no separate reply.
  'handled',
];

/** Inbound messages that still need seller attention. */
export const PENDING_REPLY_STATUSES = ['new', 'processing', 'draft_ready'];
export const AWAITING_APPROVAL_STATUSES = ['awaiting_approval'];

export const CONVERSATION_STAGES = [
  'new',
  'awaiting_asin',
  'awaiting_address',
  'sample_confirmed',
  'closed',
];

export const TEMPLATE_CATEGORIES = [
  'initial_response',
  'address_request',
  'asin_request',
  'sample_confirmation',
  'sample_unavailable',
  'shipping_update',
  'manual_review',
  'custom',
];

export const SAMPLE_STATUSES = [
  'requested',
  'awaiting_inventory_check',
  'in_stock',
  'out_of_stock',
  'awaiting_approval',
  'approved',
  'rejected',
  'order_pending',
  'ordered',
  'shipped',
  'completed',
  'failed',
];

/** Sample statuses that still need a decision or an action. */
export const OPEN_SAMPLE_STATUSES = [
  'requested',
  'awaiting_inventory_check',
  'in_stock',
  'out_of_stock',
  'awaiting_approval',
  'approved',
  'order_pending',
];

export const ORDER_STATUSES = [
  'draft',
  'awaiting_approval',
  'approved',
  'executing',
  'ordered',
  'shipped',
  'completed',
  'failed',
  'cancelled',
];

export const FULFILLED_ORDER_STATUSES = ['ordered', 'shipped', 'completed'];

export const MARKETPLACES = [
  'US',
  'CA',
  'MX',
  'UK',
  'DE',
  'FR',
  'IT',
  'ES',
  'NL',
  'SE',
  'PL',
  'BE',
  'AU',
  'JP',
  'SG',
  'AE',
  'SA',
  'IN',
  'BR',
  'TR',
];

export const ADAPTER_MODES = ['mock', 'spapi', 'browser'];

export const CONNECTION_STATUSES = ['disconnected', 'connected', 'degraded', 'error'];

export const ACTIVITY_ACTIONS = {
  AUTH_LOGIN: 'auth.login',
  AUTH_LOGOUT: 'auth.logout',
  AUTH_FAILED: 'auth.login_failed',
  MESSAGE_RECEIVED: 'message.received',
  MESSAGE_CLASSIFIED: 'message.classified',
  MESSAGE_DRAFTED: 'message.draft_created',
  MESSAGE_EDITED: 'message.draft_edited',
  MESSAGE_APPROVED: 'message.approved',
  MESSAGE_REJECTED: 'message.rejected',
  MESSAGE_SENT: 'message.sent',
  MESSAGE_SEND_FAILED: 'message.send_failed',
  TEMPLATE_CREATED: 'template.created',
  TEMPLATE_UPDATED: 'template.updated',
  TEMPLATE_DELETED: 'template.deleted',
  SAMPLE_CREATED: 'sample.requested',
  SAMPLE_INVENTORY_CHECKED: 'sample.inventory_checked',
  SAMPLE_APPROVED: 'sample.approved',
  SAMPLE_REJECTED: 'sample.rejected',
  SAMPLE_STATUS_CHANGED: 'sample.status_changed',
  ORDER_PREPARED: 'order.prepared',
  ORDER_APPROVED: 'order.approved',
  ORDER_EXECUTED: 'order.executed',
  ORDER_FAILED: 'order.failed',
  AMAZON_CONNECTED: 'amazon.connected',
  AMAZON_DISCONNECTED: 'amazon.disconnected',
  AMAZON_SYNCED: 'amazon.synced',
  AMAZON_SESSION_IMPORTED: 'amazon.session_imported',
  AMAZON_SESSION_CLEARED: 'amazon.session_cleared',
  CREATOR_UPDATED: 'creator.updated',
  AUTOMATION_RUN: 'automation.run',
  AUTOMATION_ERROR: 'automation.error',
  SEED_LOADED: 'system.seed_loaded',
};
