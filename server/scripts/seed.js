import { connectDatabase, disconnectDatabase } from '../src/config/db.js';
import { DEMO_ACCOUNT, seedDatabase } from '../src/db/seed/index.js';
import { logger } from '../src/config/logger.js';

const reset = process.argv.includes('--reset');

try {
  await connectDatabase();
  const result = await seedDatabase({ reset });

  if (!result.seeded) {
    logger.warn('Database already contains users - nothing seeded. Re-run with --reset to wipe and reseed.');
  } else {
    logger.info('Seed finished', result.counts);
    logger.info(`Demo sign-in: ${DEMO_ACCOUNT.email} / ${DEMO_ACCOUNT.password}`);
  }
} catch (error) {
  logger.error('Seed failed', { error });
  process.exitCode = 1;
} finally {
  await disconnectDatabase();
  process.exit(process.exitCode ?? 0);
}
