import { z } from 'zod';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { logger } from '../../config/logger.js';
import { runAutomationPass } from '../automation/automation.service.js';
import { reloadSyncSchedule } from '../automation/sync-scheduler.js';
import { ADAPTER_MODES, MARKETPLACES } from '../../domain/constants.js';
import {
  clearBrowserSession,
  closeSessionBrowser,
  connectAccount,
  disconnectAccount,
  getAmazonSettings,
  getAmazonStatus,
  getBrowserSession,
  getInventory,
  getSessionBrowserStatus,
  importBrowserSession,
  importChromeProfileSession,
  listIntegrationLogs,
  listProducts,
  openSessionBrowser,
  saveSessionBrowser,
  syncConnection,
  updateAmazonSettings,
} from './amazon.service.js';

export const connectSchema = z.object({
  marketplace: z.enum(MARKETPLACES).default('US'),
  label: z.string().trim().max(120).optional(),
  sellerId: z.string().trim().max(80).optional(),
  mode: z.enum(ADAPTER_MODES).optional(),
});

export const sessionImportSchema = z.object({
  marketplace: z.enum(MARKETPLACES).default('US'),
  /** Raw storageState JSON or a cookie-array export, pasted or uploaded as text. */
  payload: z.union([z.string().min(2).max(500_000), z.record(z.any()), z.array(z.any())]),
});

export const settingsSchema = z.object({
  creatorConnectionsUrl: z.string().trim().max(1000).optional().or(z.literal('')),
  brandName: z.string().trim().max(120).optional().or(z.literal('')),
  autoSync: z.boolean().optional(),
  syncIntervalMinutes: z.coerce.number().int().min(1).max(1440).optional(),
});

export const status = asyncHandler(async (_req, res) => {
  const result = await getAmazonStatus();
  res.json({ data: result });
});

export const connect = asyncHandler(async (req, res) => {
  const connection = await connectAccount(req.body, req);
  res.json({ data: { connection } });
});

export const disconnect = asyncHandler(async (req, res) => {
  const result = await disconnectAccount(req);
  res.json({ data: result });
});

export const sync = asyncHandler(async (req, res) => {
  const result = await syncConnection(req);

  // Right after new messages land, prepare their reply drafts so the dashboard
  // opens with something to review. Drafting never approves or sends.
  let drafting = null;
  try {
    drafting = await runAutomationPass({ trigger: 'manual', skipSync: true });
  } catch {
    drafting = null;
  }

  res.json({ data: { ...result, drafting } });
});

export const products = asyncHandler(async (req, res) => {
  const result = await listProducts(req.query);
  res.json({ data: result });
});

export const inventory = asyncHandler(async (req, res) => {
  const result = await getInventory({ asin: req.query.asin, marketplace: req.query.marketplace });
  res.json({ data: result });
});

export const logs = asyncHandler(async (req, res) => {
  const result = await listIntegrationLogs(req.query.limit);
  res.json({ data: result });
});

export const session = asyncHandler(async (req, res) => {
  const result = await getBrowserSession(req.query.marketplace);
  res.json({ data: result });
});

export const sessionImport = asyncHandler(async (req, res) => {
  const result = await importBrowserSession(req.body, req);
  res.json({ data: result });
});

export const sessionClear = asyncHandler(async (req, res) => {
  const result = await clearBrowserSession(req.body?.marketplace, req);
  res.json({ data: result });
});

export const sessionBrowserStatus = asyncHandler(async (_req, res) => {
  res.json({ data: getSessionBrowserStatus() });
});

export const sessionBrowserOpen = asyncHandler(async (req, res) => {
  const result = await openSessionBrowser(req.body ?? {}, req);
  res.json({ data: result });
});

export const sessionBrowserSave = asyncHandler(async (req, res) => {
  const result = await saveSessionBrowser(req.body ?? {}, req);
  res.json({ data: result });
});

export const sessionBrowserClose = asyncHandler(async (req, res) => {
  const result = await closeSessionBrowser(req);
  res.json({ data: result });
});

export const sessionBrowserImportProfile = asyncHandler(async (req, res) => {
  const result = await importChromeProfileSession(req);
  res.json({ data: result });
});

export const settings = asyncHandler(async (_req, res) => {
  res.json({ data: await getAmazonSettings() });
});

export const settingsUpdate = asyncHandler(async (req, res) => {
  const settings = await updateAmazonSettings(req.body, req);

  // Apply a changed interval immediately; no server restart or env edit.
  await reloadSyncSchedule().catch((error) => {
    logger.warn('Could not apply the new auto-sync interval', { error: error.message });
  });

  res.json({ data: settings });
});
