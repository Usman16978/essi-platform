import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import helmet from 'helmet';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import { config } from './config/env.js';
import { logger } from './config/logger.js';
import apiRoutes from './routes/index.js';
import { ApiError } from './utils/ApiError.js';
import { apiLimiter } from './middleware/rateLimits.js';
import { sameOriginGuard } from './middleware/sameOrigin.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';

export function createApp() {
  const app = express();

  if (config.isProduction) {
    app.set('trust proxy', 1);
  }

  app.disable('x-powered-by');
  app.use(
    helmet({
      // The API serves JSON only; the SPA is hosted separately.
      contentSecurityPolicy: false,
      crossOriginResourcePolicy: { policy: 'same-site' },
    }),
  );
  app.use(
    cors({
      origin(origin, callback) {
        if (!origin || config.clientOrigins.includes(origin)) return callback(null, true);
        return callback(
          ApiError.forbidden('This origin is not allowed to call the API.', { code: 'ORIGIN_NOT_ALLOWED' }),
        );
      },
      credentials: true,
    }),
  );
  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());
  app.use(sameOriginGuard);

  app.use((req, res, next) => {
    const startedAt = process.hrtime.bigint();
    res.on('finish', () => {
      if (req.originalUrl === '/api/health') return;
      const durationMs = Number(process.hrtime.bigint() - startedAt) / 1e6;
      logger.http(`${req.method} ${req.originalUrl} ${res.statusCode} ${durationMs.toFixed(1)}ms`, {
        ip: req.ip,
      });
    });
    next();
  });

  // Dashboard data changes constantly (sync state, session status, drafts).
  // Cached 304s were making the UI show yesterday's "not connected" answer.
  app.use('/api', (req, res, next) => {
    res.set('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.set('Pragma', 'no-cache');
    res.set('Expires', '0');
    // Ignore conditional headers so Express never answers with a cached 304.
    delete req.headers['if-none-match'];
    delete req.headers['if-modified-since'];
    next();
  });

  app.use('/api', apiLimiter, apiRoutes);

  // Single-service deployment (Render): serve the built dashboard from the same
  // origin when `client/dist` exists, and let client-side routes fall back to
  // index.html. API routes are mounted above, so they are never swallowed.
  const here = path.dirname(fileURLToPath(import.meta.url));
  const clientDist = path.resolve(here, '../../client/dist');
  const indexFile = path.join(clientDist, 'index.html');

  if (fs.existsSync(indexFile)) {
    logger.info(`Serving dashboard from ${clientDist}`);
    app.use(express.static(clientDist, { index: false, maxAge: '1h' }));
    app.get(/^\/(?!api).*/, (req, res, next) => {
      if (req.method !== 'GET') return next();
      return res.sendFile(indexFile);
    });
  }

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
