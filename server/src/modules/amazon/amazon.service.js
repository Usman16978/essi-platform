import { config } from '../../config/env.js';
import { logger } from '../../config/logger.js';
import { ActivityLog, AmazonConnection, Product } from '../../db/models/index.js';
import { ApiError } from '../../utils/ApiError.js';
import { containsPattern } from '../../utils/text.js';
import { ACTIVITY_ACTIONS } from '../../domain/constants.js';
import { recordActivity } from '../activity/activity.service.js';
import { getAmazonAdapter } from './adapter.factory.js';
import { ingestAdapterMessages } from './ingest.service.js';
import { clearSessionState, hasSessionState, readSessionState, writeSessionState } from './browser/session.js';
import { parseSessionInput, summariseState } from './browser/session-state.js';
import {
  applyCookiesToInteractive,
  closeInteractiveSession,
  getInteractiveStatus,
  hydrateLiveWindow,
  persistLiveSession,
  saveInteractiveSession,
  startInteractiveSession,
  verifyState,
} from './browser/interactive.js';
import { setInboxRuntimeConfig, getInboxRuntimeConfig } from './browser/runtime-config.js';
import { findChromeExecutable } from './browser/chrome-process.js';
import { hasLiveBrowser } from './browser/live.js';
export async function getAmazonStatus() {
  const connection = await AmazonConnection.findOne({ isActive: true }).lean();

  let health = null;
  let healthError = null;
  try {
    health = await getAmazonAdapter().healthCheck();
  } catch (error) {
    healthError = error.message;
  }

  return {
    adapter: config.amazon.adapter,
    isMock: config.amazon.adapter === 'mock',
    browserAvailable: config.amazon.adapter === 'browser' ? Boolean(await findChromeExecutable()) : false,
    readOnly: config.amazon.readOnly,
    liveOrders: config.amazon.liveOrders,
    connection,
    health,
    healthError,
    automation: {
      // Dashboard-controlled sync (the old env switch is only a fallback).
      enabled: Boolean(connection?.autoSync) || config.amazon.automationEnabled,
      autoSync: Boolean(connection?.autoSync),
      syncIntervalMinutes: connection?.syncIntervalMinutes ?? 5,
      pollCron: config.amazon.messagePollCron,
    },
  };
}

export async function connectAccount(payload, req) {
  const adapter = getAmazonAdapter();

  if (payload.mode && payload.mode !== adapter.mode) {
    throw ApiError.conflict(
      `The API is configured for the "${adapter.mode}" adapter, not "${payload.mode}". Change AMAZON_ADAPTER first.`,
      { code: 'ADAPTER_MODE_MISMATCH' },
    );
  }

  const health = await adapter.healthCheck();
  const now = new Date();

  let connection = await AmazonConnection.findOne({
    marketplace: payload.marketplace,
    isActive: true,
  });

  if (!connection) {
    connection = new AmazonConnection({
      marketplace: payload.marketplace,
      label: payload.label ?? 'Seller Central (sub-user)',
      mode: adapter.mode,
      status: 'connected',
      isActive: true,
      sellerId: payload.sellerId,
      capabilities: adapter.capabilities,
      connectedBy: req.user?._id,
      connectedAt: now,
      healthChecks: [],
    });
  }

  connection.mode = adapter.mode;
  connection.status = 'connected';
  connection.lastHealthCheckAt = now;
  connection.lastError = undefined;
  connection.connectedBy = req.user?._id;
  connection.connectedAt = connection.connectedAt ?? now;
  connection.healthChecks = [
    ...connection.healthChecks,
    { at: now, ok: health.ok, latencyMs: health.latencyMs, detail: health.detail },
  ].slice(-20);

  await connection.save();

  await recordActivity({
    action: ACTIVITY_ACTIONS.AMAZON_CONNECTED,
    entity: { type: 'amazon_connection', id: connection._id },
    summary: `Amazon connection configured for ${connection.marketplace} using the ${adapter.mode} adapter`,
    metadata: { simulated: adapter.isMock },
    req,
  });

  return connection.toJSON();
}

export async function disconnectAccount(req) {
  const connection = await AmazonConnection.findOne({ isActive: true });
  if (!connection) throw ApiError.notFound('There is no active Amazon connection.');

  connection.isActive = false;
  connection.status = 'disconnected';
  await connection.save();

  await recordActivity({
    action: ACTIVITY_ACTIONS.AMAZON_DISCONNECTED,
    entity: { type: 'amazon_connection', id: connection._id },
    summary: 'Amazon connection disconnected',
    severity: 'warning',
    req,
  });

  return { disconnected: true };
}

/** Creates (or refreshes) the single active connection row for this deployment. */
export async function ensureConnection(marketplace = config.amazon.marketplace) {
  const market = String(marketplace ?? config.amazon.marketplace).toUpperCase();

  return AmazonConnection.findOneAndUpdate(
    { marketplace: market, isActive: true },
    {
      $setOnInsert: {
        marketplace: market,
        label: 'Seller Central (sub-user)',
        connectedAt: new Date(),
      },
      $set: {
        mode: config.amazon.adapter,
        status: 'connected',
        lastError: undefined,
        capabilities: getAmazonAdapter().capabilities ?? [],
      },
    },
    { new: true, upsert: true, setDefaultsOnInsert: true },
  );
}

export async function syncConnection(req) {
  const connection = await ensureConnection();
  const adapter = getAmazonAdapter();
  const now = new Date();

  // One click should be enough: if the sign-in window is not open but a session
  // is stored, open it (with the stored cookies) before syncing.
  if (config.amazon.adapter === 'browser' && !(await hasLiveBrowser())) {
    await startInteractiveSession(config.amazon.marketplace).catch((error) => {
      logger.warn('Could not open the sync window automatically', { error: error.message });
    });
    await new Promise((resolve) => setTimeout(resolve, 3000));
  }

  try {
    // If the window is sitting on Amazon's sign-in page, apply the saved cookie
    // jar once. A one-time cookie import then keeps working across restarts.
    if (config.amazon.adapter === 'browser') {
      await hydrateLiveWindow(config.amazon.marketplace).catch(() => null);
    }

    const health = await adapter.healthCheck();

    // A dead/expired window fails every thread read anyway; stop here with the
    // precise reason instead of making the user wait through a long sync.
    if (config.amazon.adapter === 'browser' && !health.ok) {
      throw new ApiError(409, health.detail, { code: 'SESSION_EXPIRED' });
    }

    const messages = await adapter.fetchMessages({ since: connection.lastSyncAt });

    const ingestion = await ingestAdapterMessages({
      messages,
      marketplace: connection.marketplace ?? config.amazon.marketplace,
      adapterMode: adapter.mode,
    });

    // Save the exact cookies that just worked, so a restart reopens signed in.
    await persistLiveSession(config.amazon.marketplace).catch(() => false);

    connection.status = 'connected';
    connection.lastSyncAt = now;
    connection.lastHealthCheckAt = now;
    connection.lastError = undefined;
    connection.healthChecks = [
      ...connection.healthChecks,
      { at: now, ok: health.ok, latencyMs: health.latencyMs, detail: health.detail },
    ].slice(-20);
    await connection.save();

    await recordActivity({
      action: ACTIVITY_ACTIONS.AMAZON_SYNCED,
      entity: { type: 'amazon_connection', id: connection._id },
      summary: `Sync completed - ${ingestion.inserted} new message(s) imported from ${ingestion.threads} thread(s)`,
      metadata: { simulated: adapter.isMock, fetched: messages.length, ...ingestion },
      req,
    });

    return {
      syncedAt: now,
      fetched: messages.length,
      threads: ingestion.threads,
      imported: ingestion.inserted,
      duplicates: ingestion.skipped,
      simulated: adapter.isMock,
      health,
      connection: connection.toJSON(),
    };
  } catch (error) {
    connection.status = 'error';
    connection.lastError = { code: error.code ?? 'SYNC_FAILED', message: error.message, at: now };
    connection.healthChecks = [
      ...connection.healthChecks,
      { at: now, ok: false, latencyMs: 0, detail: error.message },
    ].slice(-20);
    await connection.save();

    await recordActivity({
      action: ACTIVITY_ACTIONS.AUTOMATION_ERROR,
      entity: { type: 'amazon_connection', id: connection._id },
      summary: `Sync failed: ${error.message}`,
      severity: 'critical',
      req,
    });

    // Keep the precise "sign in again" message and status code.
    if (error.code === 'SESSION_EXPIRED') throw error;

    throw new ApiError(502, `The sync failed: ${error.message}`, { code: 'SYNC_FAILED' });
  }
}

/* --------------------------------------------------- per-account CC settings */

export async function getAmazonSettings() {
  const connection = await AmazonConnection.findOne({ isActive: true }).lean();

  return {
    marketplace: connection?.marketplace ?? config.amazon.marketplace,
    adapter: config.amazon.adapter,
    creatorConnectionsUrl: connection?.creatorConnectionsUrl ?? config.amazon.creatorConnectionsUrl ?? '',
    brandName: connection?.brandName ?? config.amazon.brandName ?? '',
    autoSync: connection?.autoSync ?? false,
    syncIntervalMinutes: connection?.syncIntervalMinutes ?? 5,
    lastSyncAt: connection?.lastSyncAt ?? null,
  };
}

export async function updateAmazonSettings(
  { creatorConnectionsUrl, brandName, autoSync, syncIntervalMinutes },
  req,
) {
  const connection = await AmazonConnection.findOne({ isActive: true });
  if (!connection) {
    throw ApiError.conflict('Link the Seller Central account before saving Creator Connections settings.', {
      code: 'NOT_CONNECTED',
    });
  }

  connection.creatorConnectionsUrl = creatorConnectionsUrl?.trim() || undefined;
  connection.brandName = brandName?.trim() || undefined;

  if (autoSync !== undefined) {
    connection.autoSync = Boolean(autoSync);
  }

  if (syncIntervalMinutes !== undefined) {
    const minutes = Number(syncIntervalMinutes);
    if (Number.isFinite(minutes)) {
      connection.syncIntervalMinutes = Math.min(1_440, Math.max(1, Math.round(minutes)));
    }
  }

  await connection.save();

  setInboxRuntimeConfig({
    creatorConnectionsUrl: connection.creatorConnectionsUrl,
    brandName: connection.brandName,
  });

  await recordActivity({
    action: ACTIVITY_ACTIONS.AMAZON_CONNECTED,
    entity: { type: 'amazon_connection', id: connection._id },
    summary: 'Creator Connections settings updated',
    metadata: {
      creatorConnectionsUrl: connection.creatorConnectionsUrl,
      brandName: connection.brandName,
      autoSync: connection.autoSync,
      syncIntervalMinutes: connection.syncIntervalMinutes,
    },
    req,
  });

  return getAmazonSettings();
}

/** Mirrors the stored settings into the adapter's in-process config. */
export async function loadAmazonRuntimeConfig() {
  const connection = await AmazonConnection.findOne({ isActive: true }).lean();
  setInboxRuntimeConfig({
    creatorConnectionsUrl: connection?.creatorConnectionsUrl,
    brandName: connection?.brandName,
  });
}

/* ------------------------------------------------------ browser session (UI) */

export async function getBrowserSession(marketplace = config.amazon.marketplace) {
  const market = String(marketplace ?? config.amazon.marketplace).toUpperCase();
  const hasSession = await hasSessionState(market);

  if (!hasSession) {
    return { marketplace: market, hasSession: false, cookies: 0, domains: [], expiresAt: null };
  }

  const state = await readSessionState(market);
  return { marketplace: market, hasSession: true, ...summariseState(state) };
}

export async function importBrowserSession({ marketplace, payload }, req) {
  assertLiveAdapter();
  const market = String(marketplace ?? config.amazon.marketplace).toUpperCase();

  let state;
  try {
    state = parseSessionInput(payload, market);
  } catch (error) {
    throw ApiError.badRequest(`That cookie data could not be read: ${error.message}`, {
      code: 'SESSION_INVALID',
    });
  }

  if (!state.cookies?.length) {
    throw ApiError.badRequest('That export contained no cookies.', { code: 'SESSION_INVALID' });
  }

  // The Ads console cannot be validated from a replayed cookie jar in a fresh
  // browser, so its session is checked in the live window instead of headless.
  const configuredUrl =
    getInboxRuntimeConfig().creatorConnectionsUrl ||
    config.browser.creatorConnectionsUrl ||
    config.amazon.creatorConnectionsUrl ||
    '';
  const isAdsConsole = /advertising\.amazon\.com/i.test(String(configuredUrl));

  let verified = { ok: true, creatorConnections: 'unknown' };
  if (!isAdsConsole) {
    verified = await verifyState(state, market);
    if (!verified.ok) {
      throw ApiError.badRequest(verified.reason, { code: 'NOT_SIGNED_IN' });
    }
  }

  await writeSessionState(market, state);

  // Keep an already-open sign-in window in sync with the imported cookies.
  const appliedToBrowser = await applyCookiesToInteractive(state.cookies, market);

  // Keep the stored connection aligned with the active adapter so a sync works
  // straight after the cookies are imported (created if it does not exist yet).
  await ensureConnection(market);

  await recordActivity({
    action: ACTIVITY_ACTIONS.AMAZON_SESSION_IMPORTED,
    entity: { type: 'amazon_connection' },
    summary: `Seller Central session imported for ${market} (${state.cookies.length} cookie(s))`,
    metadata: { marketplace: market, cookies: state.cookies.length, creatorConnections: verified.creatorConnections },
    req,
  });

  return {
    marketplace: market,
    hasSession: true,
    ...summariseState(state),
    creatorConnections: verified.creatorConnections ?? 'unknown',
    appliedToBrowser,
  };
}

export async function clearBrowserSession(marketplace, req) {
  const market = String(marketplace ?? config.amazon.marketplace).toUpperCase();
  const removed = await clearSessionState(market);

  await recordActivity({
    action: ACTIVITY_ACTIONS.AMAZON_SESSION_CLEARED,
    entity: { type: 'amazon_connection' },
    summary: removed
      ? `Seller Central session cleared for ${market}`
      : `No Seller Central session to clear for ${market}`,
    severity: 'warning',
    metadata: { marketplace: market, removed },
    req,
  });

  return { marketplace: market, hasSession: false, removed };
}

/** Demo previews cannot touch Amazon, so the linking controls fail fast here. */
function assertLiveAdapter() {
  if (config.amazon.adapter === 'mock') {
    throw ApiError.conflict(
      'This is a demo preview — it runs on sample data and cannot open Amazon. In the delivered build the account is connected the same way, on your own server.',
      { code: 'DEMO_PREVIEW' },
    );
  }
}

/** Launches the visible Chrome window used for a one-time sign-in. */
export async function openSessionBrowser({ marketplace } = {}, req) {
  assertLiveAdapter();
  const status = await startInteractiveSession(marketplace);

  await recordActivity({
    action: ACTIVITY_ACTIONS.AMAZON_SESSION_IMPORTED,
    entity: { type: 'amazon_connection' },
    summary: `Seller Central browser opened for sign-in (${status.marketplace})`,
    severity: 'info',
    metadata: { marketplace: status.marketplace, step: 'browser_opened' },
    req,
  });

  return status;
}

export async function saveSessionBrowser({ marketplace } = {}, req) {
  assertLiveAdapter();
  const result = await saveInteractiveSession(marketplace);
  await ensureConnection(result.marketplace);

  await recordActivity({
    action: ACTIVITY_ACTIONS.AMAZON_SESSION_IMPORTED,
    entity: { type: 'amazon_connection' },
    summary: `Seller Central session saved from the browser (${result.cookies} cookie(s))`,
    metadata: {
      marketplace: result.marketplace,
      cookies: result.cookies,
      creatorConnections: result.creatorConnections,
    },
    req,
  });

  return result;
}

export async function closeSessionBrowser(req) {  const result = await closeInteractiveSession();

  await recordActivity({
    action: ACTIVITY_ACTIONS.AMAZON_SESSION_CLEARED,
    entity: { type: 'amazon_connection' },
    summary: result.closed ? 'Seller Central browser closed' : 'No sign-in browser was open',
    metadata: { ...result },
    req,
  });

  return result;
}

export function getSessionBrowserStatus() {
  return getInteractiveStatus();
}

/** Copies the signed-in state out of the user's real Chrome profile. */
export async function importChromeProfileSession(req) {
  const { importChromeProfile } = await import('./browser/chrome-profile-import.js');
  const result = await importChromeProfile();

  const connection = await AmazonConnection.findOne({ isActive: true });
  if (connection) {
    connection.mode = config.amazon.adapter;
    connection.status = 'connected';
    connection.lastError = undefined;
    await connection.save();
  }

  await recordActivity({
    action: ACTIVITY_ACTIONS.AMAZON_SESSION_IMPORTED,
    entity: { type: 'amazon_connection' },
    summary: `Chrome profile copied (${result.copied} file(s)) - the bot now uses your existing session`,
    metadata: result,
    req,
  });

  return result;
}

/** Used by the background pass: syncs only when a connection is configured. */
export async function syncConnectionIfActive(req) {  const connection = await AmazonConnection.findOne({ isActive: true });
  if (!connection) return null;
  return syncConnection(req);
}

export async function listProducts(query = {}) {  const filter = {};
  if (query.marketplace) filter.marketplace = query.marketplace;
  if (query.search) {
    const pattern = containsPattern(String(query.search));
    filter.$or = [{ name: pattern }, { asin: pattern }, { sku: pattern }];
  }

  const [items, total] = await Promise.all([
    Product.find(filter).sort({ name: 1 }).limit(Math.min(Number(query.limit) || 50, 200)).lean(),
    Product.countDocuments(filter),
  ]);

  return { items, total };
}

export async function getInventory({ asin, marketplace = 'US' } = {}) {
  if (!asin) throw ApiError.badRequest('An ASIN is required.');

  const product = await Product.findOne({
    asin: String(asin).toUpperCase(),
    marketplace,
  }).lean();

  if (!product) throw ApiError.notFound('No cached product found for that ASIN.');

  return {
    asin: product.asin,
    sku: product.sku,
    productName: product.name,
    marketplace: product.marketplace,
    inventory: product.inventory,
    lastSyncedAt: product.lastSyncedAt,
  };
}

export async function listIntegrationLogs(limit = 40) {
  const items = await ActivityLog.find({
    $or: [
      { action: { $regex: '^(amazon|order|sample)\\.' } },
      { severity: { $in: ['warning', 'critical'] } },
    ],
  })
    .sort({ createdAt: -1 })
    .limit(Math.min(Number(limit) || 40, 100))
    .lean();

  return { items };
}
