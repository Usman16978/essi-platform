import mongoose from 'mongoose';
import { config } from './env.js';
import { logger } from './logger.js';

let memoryServer = null;

/**
 * Connects Mongoose to MongoDB.
 *
 * Production always uses MONGODB_URI. Development can fall back to an in-memory
 * MongoDB so the demo runs without a local install; that data is wiped on restart.
 */
export async function connectDatabase() {
  mongoose.set('strictQuery', true);

  let uri = config.mongoUri;
  let inMemory = false;

  if (!uri) {
    if (config.isProduction && !config.allowInMemoryDb) {
      throw new Error('MONGODB_URI is required in production.');
    }

    const { MongoMemoryServer } = await import('mongodb-memory-server');
    memoryServer = await MongoMemoryServer.create({ instance: { dbName: 'acc_automation' } });
    uri = memoryServer.getUri('acc_automation');
    inMemory = true;
    logger.warn('MONGODB_URI empty - started in-memory MongoDB (development only, data resets on restart)');
  }

  await mongoose.connect(uri, {
    serverSelectionTimeoutMS: 15_000,
    maxPoolSize: 10,
  });

  const { name, host } = mongoose.connection;
  logger.info(`MongoDB connected: ${name} @ ${host}${inMemory ? ' (in-memory)' : ''}`);

  return { inMemory };
}

export async function disconnectDatabase() {
  await mongoose.connection.close();
  if (memoryServer) {
    await memoryServer.stop();
    memoryServer = null;
  }
}

export function databaseState() {
  const states = ['disconnected', 'connected', 'connecting', 'disconnecting'];
  return states[mongoose.connection.readyState] ?? 'unknown';
}
