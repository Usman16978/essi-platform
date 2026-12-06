import { createApp } from './app.js';
import { config } from './config/env.js';
import { logger } from './config/logger.js';
import { connectDatabase, disconnectDatabase } from './config/db.js';
import { seedDatabase, clearDemoContent, ensureAdminUser, seedTemplatesOnly } from './db/seed/index.js';
import { ActivityLog } from './db/models/index.js';
import { startAutomationScheduler, stopAutomationScheduler } from './modules/automation/scheduler.js';
import { loadAmazonRuntimeConfig, ensureConnection } from './modules/amazon/amazon.service.js';
import { hasSessionState } from './modules/amazon/browser/session.js';

async function main() {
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

  const app = createApp();
  startAutomationScheduler();
  const server = app.listen(config.port, () => {
    logger.info(`API listening on http://localhost:${config.port} (${config.env})`);
    logger.info(`Amazon adapter: ${config.amazon.adapter}${config.amazon.adapter === 'mock' ? ' (simulated)' : ''}`);
  });

  const shutdown = async (signal) => {
    logger.warn(`${signal} received - shutting down`);
    stopAutomationScheduler();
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

main().catch((error) => {
  logger.error('Failed to start server', { error });
  process.exit(1);
});
