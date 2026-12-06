import fs from 'node:fs';
import path from 'node:path';
import { createApp } from './app.js';
import { config } from './config/env.js';
import { logger } from './config/logger.js';
import { connectDatabase, disconnectDatabase } from './config/db.js';
import { seedDatabase, clearDemoContent, ensureAdminUser, seedTemplatesOnly } from './db/seed/index.js';
import { ActivityLog } from './db/models/index.js';
import { startAutomationScheduler, stopAutomationScheduler } from './modules/automation/scheduler.js';
import { reloadSyncSchedule, stopSyncScheduler } from './modules/automation/sync-scheduler.js';
import { loadAmazonRuntimeConfig, ensureConnection } from './modules/amazon/amazon.service.js';
import { retireLegacyProfileChrome } from './modules/amazon/browser/chrome-process.js';
import { hasSessionState } from './modules/amazon/browser/session.js';

/** Copies the encrypted cookie jar out of the old (OneDrive) data folder once. */
function migrateBrowserState() {
  const legacy = path.join(config.repoRoot, 'data', 'browser-state');
  if (path.resolve(legacy) === path.resolve(config.browser.stateDir)) return;
  if (!fs.existsSync(legacy)) return;

  try {
    fs.mkdirSync(config.browser.stateDir, { recursive: true });
    for (const name of fs.readdirSync(legacy)) {
      const destination = path.join(config.browser.stateDir, name);
      if (!fs.existsSync(destination)) {
        fs.copyFileSync(path.join(legacy, name), destination);
      }
    }
    logger.info('Cookie jar moved out of the OneDrive folder');
  } catch (error) {
    logger.warn('Could not migrate the old cookie jar', { error: error.message });
  }
}

async function main() {
  migrateBrowserState();
  const { inMemory } = await connectDatabase();

  if (config.seedOnStart) {
    if (config.isProduction || config.liveOnly) {
      // Hosted deployment: templates only, no demo workspace.
      const templates = await seedTemplatesOnly();
      logger.info('Reply templates ready', templates);
    } else {
      const result = await seedDatabase({ inMemory });
      if (result.seeded) {
        logger.info('Demo dataset loaded', result.counts);
      }
    }
  }

  const admin = await ensureAdminUser(config.auth.admin).catch((error) => {
    logger.warn('Could not create the configured login', { error: error.message });
    return null;
  });
  if (admin) {
    logger.info(`Primary login ready: ${admin.email}${admin.created ? ' (created)' : ''}`);
  }

  if (config.liveOnly) {
    // Run the demo cleanup only once per database - otherwise every restart
    // would delete the creators and messages that came from the live account.
    const clearedBefore = await ActivityLog.exists({ action: 'system.demo_cleared' });
    if (!clearedBefore) {
      await clearDemoContent();
      await ActivityLog.create({
        action: 'system.demo_cleared',
        summary: 'Demo workspace removed; dashboard now shows live data only',
        severity: 'info',
        actor: { type: 'system', name: 'bootstrap' },
      });
      logger.info('Live-only mode: demo creators and messages removed (templates kept)');
    }
  }

  // Mirror the stored per-account Creator Connections URL/brand into the adapter.
  await loadAmazonRuntimeConfig().catch((error) => {
    logger.warn('Could not load Amazon runtime settings', { error: error.message });
  });

  // A stored session means the account is linked; make sure the connection row
  // exists so Sync works without pressing "Connect account" again.
  if (await hasSessionState(config.amazon.marketplace).catch(() => false)) {
    await ensureConnection().catch((error) => {
      logger.warn('Could not create the Amazon connection row', { error: error.message });
    });
  }

  // Dashboard-controlled auto sync (interval lives in the database, not env).
  await reloadSyncSchedule().catch((error) => {
    logger.warn('Could not start the auto-sync scheduler', { error: error.message });
  });

  // Move the bot browser out of OneDrive (once): OneDrive locks the cookie
  // database and was silently invalidating the Amazon login.
  await retireLegacyProfileChrome().catch(() => false);

  const app = createApp();
  startAutomationScheduler();

  // nodemon can start the new process before Windows has released the old
  // socket; retrying avoids the "EADDRINUSE" crash that looked like a bug.
  const listen = (attemptsLeft = 8) =>
    new Promise((resolve, reject) => {
      const server = app.listen(config.port, () => resolve(server));
      server.once('error', (error) => {
        if (error.code === 'EADDRINUSE' && attemptsLeft > 0) {
          logger.warn('Port is still held by the previous process; retrying', {
            port: config.port,
            attemptsLeft,
          });
          setTimeout(() => listen(attemptsLeft - 1).then(resolve, reject), 2_000);
          return;
        }
        reject(error);
      });
    });

  const server = await listen();

  logger.info(`API listening on http://localhost:${config.port} (${config.env})`);
  logger.info(`Amazon adapter: ${config.amazon.adapter}${config.amazon.adapter === 'mock' ? ' (simulated)' : ''}`);

  const shutdown = async (signal) => {
    logger.warn(`${signal} received - shutting down`);
    stopAutomationScheduler();
    stopSyncScheduler();
    server.close(async () => {
      await disconnectDatabase();
      logger.info('Shutdown complete');
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10_000).unref();
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

process.on('unhandledRejection', (reason) => {
  const error = reason instanceof Error ? reason : new Error(String(reason));
  logger.error('Unhandled promise rejection (server kept running)', { error });
});

process.on('uncaughtException', (error) => {
  logger.error('Uncaught exception - restarting', { error });
  process.exit(1);
});

main().catch((error) => {
  logger.error('Failed to start server', { error });
  process.exit(1);
});
