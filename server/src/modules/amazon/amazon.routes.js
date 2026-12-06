import { Router } from 'express';
import { requireAuth } from '../../middleware/requireAuth.js';
import { requireRole } from '../../middleware/requireRole.js';
import { validate } from '../../middleware/validate.js';
import { integrationLimiter } from '../../middleware/rateLimits.js';
import {
  connect,
  connectSchema,
  disconnect,
  inventory,
  logs,
  products,
  session,
  sessionBrowserClose,
  sessionBrowserImportProfile,
  sessionBrowserOpen,
  sessionBrowserSave,
  sessionBrowserStatus,
  sessionClear,
  sessionImport,
  sessionImportSchema,
  settings,
  settingsSchema,
  settingsUpdate,
  status,
  sync,
} from './amazon.controller.js';

const router = Router();

router.use(requireAuth);

router.get('/status', status);
router.get('/products', products);
router.get('/inventory', inventory);
router.get('/logs', logs);
router.post('/connect', requireRole('owner'), validate(connectSchema), connect);
router.post('/disconnect', requireRole('owner'), disconnect);
router.post('/sync', requireRole('manager'), integrationLimiter, sync);
router.get('/session', session);
router.post('/session', requireRole('owner'), validate(sessionImportSchema), sessionImport);
router.delete('/session', requireRole('owner'), sessionClear);
router.get('/session/browser', sessionBrowserStatus);
router.post('/session/browser/open', requireRole('owner'), sessionBrowserOpen);
router.post('/session/browser/save', requireRole('owner'), sessionBrowserSave);
router.post('/session/browser/close', requireRole('owner'), sessionBrowserClose);
router.post('/session/browser/import-profile', requireRole('owner'), sessionBrowserImportProfile);
router.get('/settings', settings);
router.put('/settings', requireRole('owner'), validate(settingsSchema), settingsUpdate);

export default router;
