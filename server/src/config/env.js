import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { z } from 'zod';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../../..');

// Runtime data (cookie jar, debug captures) must not live inside OneDrive:
// its sync process locks files Chrome and this app keep open.
const userDataRoot =
  process.platform === 'win32' && process.env.LOCALAPPDATA
    ? path.join(process.env.LOCALAPPDATA, 'ACC-Automation')
    : path.join(os.homedir(), '.acc-automation');

// `.env` next to the process (server/.env) wins over the repository-level file.
dotenv.config();
dotenv.config({ path: path.join(repoRoot, '.env') });

const DEV_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString('base64');

const boolFromEnv = (fallback) =>
  z
    .string()
    .optional()
    .transform((value) => (value === undefined || value === '' ? fallback : value.toLowerCase() === 'true'));

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  CLIENT_ORIGIN: z.string().default('http://localhost:5173'),
  LOG_LEVEL: z.enum(['error', 'warn', 'info', 'http', 'debug']).default('debug'),

  MONGODB_URI: z.string().trim().optional().default(''),
  SEED_ON_START: boolFromEnv(true),
  /** true = keep the dashboard on live data only (wipes demo creators/messages). */
  LIVE_ONLY: boolFromEnv(false),
  ALLOW_IN_MEMORY_DB: boolFromEnv(true),

  JWT_SECRET: z.string().optional().default(''),
  JWT_EXPIRES_IN: z.string().default('12h'),
  COOKIE_NAME: z.string().default('acc_session'),
  ALLOW_SIGNUP: boolFromEnv(false),

  /** Primary login created/updated from the environment (no signup needed). */
  ADMIN_EMAIL: z.string().trim().toLowerCase().optional().default(''),
  ADMIN_PASSWORD: z.string().optional().default(''),

  CREDENTIAL_ENCRYPTION_KEY: z.string().optional().default(''),

  AMAZON_ADAPTER: z.enum(['mock', 'spapi', 'browser']).default('browser'),
  AMAZON_READ_ONLY: boolFromEnv(true),
  AMAZON_LIVE_ORDERS: boolFromEnv(false),
  AMAZON_BROWSER_ENABLED: boolFromEnv(false),
  AMAZON_MARKETPLACE: z.string().trim().default('US'),
  AMAZON_BRAND_NAME: z.string().trim().optional().default(''),
  AMAZON_CREATOR_CONNECTIONS_URL: z.string().trim().optional().default(''),
  MESSAGE_SYNC_ENABLED: boolFromEnv(true),

  BROWSER_HEADLESS: boolFromEnv(true),
  BROWSER_CHANNEL: z.string().trim().optional().default(''),
  BROWSER_SLOWMO_MS: z.coerce.number().int().nonnegative().default(0),
  BROWSER_TIMEOUT_MS: z.coerce.number().int().positive().default(45_000),
  BROWSER_STATE_DIR: z.string().trim().optional().default(''),
  BROWSER_DEBUG_DIR: z.string().trim().optional().default(''),

  SPAPI_CLIENT_ID: z.string().trim().optional().default(''),
  SPAPI_CLIENT_SECRET: z.string().trim().optional().default(''),
  SPAPI_REFRESH_TOKEN: z.string().trim().optional().default(''),
  SPAPI_SELLER_ID: z.string().trim().optional().default(''),
  SPAPI_REGION: z.enum(['na', 'eu', 'fe']).default('na'),

  AUTOMATION_ENABLED: boolFromEnv(false),
  MESSAGE_POLL_CRON: z.string().default('*/5 * * * *'),

  /** Optional small model for drafting (any OpenAI-compatible endpoint). */
  AI_API_KEY: z.string().trim().optional().default(''),
  AI_BASE_URL: z.string().trim().default('https://api.groq.com/openai/v1'),
  AI_MODEL: z.string().trim().default('llama-3.1-8b-instant'),
  AI_TIMEOUT_MS: z.coerce.number().int().positive().default(25_000),
  /** Internal safety cap on AI drafts per day; 0 = no cap (provider limits apply). */
  AI_DAILY_LIMIT: z.coerce.number().int().nonnegative().default(0),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  const details = parsed.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`).join('\n');
  throw new Error(`Invalid environment configuration:\n${details}`);
}

const env = parsed.data;
const isProduction = env.NODE_ENV === 'production';
const isTest = env.NODE_ENV === 'test';

if (isProduction && !env.JWT_SECRET) {
  // Demo/hosted preview: a generated secret keeps the deploy working with zero
  // configuration. Sessions simply reset on redeploy. Set JWT_SECRET for real use.
  // eslint-disable-next-line no-console
  console.warn('[config] JWT_SECRET not set - generating an ephemeral secret for this process.');
}

if (isProduction && !env.MONGODB_URI && !env.ALLOW_IN_MEMORY_DB) {
  throw new Error('MONGODB_URI is required in production (or set ALLOW_IN_MEMORY_DB=true for a demo host).');
}

const jwtSecret =
  env.JWT_SECRET && env.JWT_SECRET.length >= 32
    ? env.JWT_SECRET
    : crypto
        .createHash('sha256')
        .update(`${env.ADMIN_EMAIL}|${env.ADMIN_PASSWORD}|acc-automation-fallback`)
        .digest('base64url');
const encryptionKey = (() => {
  const fallback = Buffer.from(DEV_ENCRYPTION_KEY, 'base64');
  if (!env.CREDENTIAL_ENCRYPTION_KEY) return fallback;

  const decoded = Buffer.from(env.CREDENTIAL_ENCRYPTION_KEY, 'base64');
  if (decoded.length === 32) return decoded;

  // A malformed key should never stop a demo deploy; warn and keep the stable
  // fallback so previously stored sessions stay readable.
  // eslint-disable-next-line no-console
  console.warn(
    '[config] CREDENTIAL_ENCRYPTION_KEY is not a 32-byte base64 value - using the built-in demo key.',
  );
  return fallback;
})();

export const config = Object.freeze({
  env: env.NODE_ENV,
  isProduction,
  isDevelopment: env.NODE_ENV === 'development',
  isTest,
  port: env.PORT,
  logLevel: env.LOG_LEVEL,
  repoRoot,

  mongoUri: env.MONGODB_URI,
  allowInMemoryDb: env.ALLOW_IN_MEMORY_DB,
  liveOnly: env.LIVE_ONLY,
  // Demo seeding is allowed in production only for an in-memory demo instance.
  seedOnStart: env.SEED_ON_START && (!isProduction || env.ALLOW_IN_MEMORY_DB),

  auth: {
    jwtSecret,
    jwtExpiresIn: env.JWT_EXPIRES_IN,
    cookieName: env.COOKIE_NAME,
    cookieMaxAgeMs: 12 * 60 * 60 * 1000,
    secureCookie: isProduction,
    allowSignup: env.ALLOW_SIGNUP,
    admin: {
      email: env.ADMIN_EMAIL,
      password: env.ADMIN_PASSWORD,
    },
    usedDevFallback: !env.JWT_SECRET,
  },

  encryptionKey,
  usedDevEncryptionFallback: !env.CREDENTIAL_ENCRYPTION_KEY,

  // The single-port start serves the SPA from the API's own port, so that
  // origin must always be allowed in addition to the configured ones.
  clientOrigins: [
    ...new Set([
      ...env.CLIENT_ORIGIN.split(',')
        .map((origin) => origin.trim())
        .filter(Boolean),
      `http://localhost:${env.PORT}`,
      `http://127.0.0.1:${env.PORT}`,
    ]),
  ],

  amazon: {
    adapter: env.AMAZON_ADAPTER,
    readOnly: env.AMAZON_READ_ONLY,
    liveOrders: env.AMAZON_LIVE_ORDERS,
    browserEnabled: env.AMAZON_BROWSER_ENABLED || env.AMAZON_ADAPTER === 'browser',
    marketplace: env.AMAZON_MARKETPLACE.toUpperCase(),
    brandName: env.AMAZON_BRAND_NAME,
    creatorConnectionsUrl: env.AMAZON_CREATOR_CONNECTIONS_URL || '',
    messageSyncEnabled: env.MESSAGE_SYNC_ENABLED,
    automationEnabled: env.AUTOMATION_ENABLED,
    messagePollCron: env.MESSAGE_POLL_CRON,
    spapi: {
      clientId: env.SPAPI_CLIENT_ID,
      clientSecret: env.SPAPI_CLIENT_SECRET,
      refreshToken: env.SPAPI_REFRESH_TOKEN,
      sellerId: env.SPAPI_SELLER_ID,
      region: env.SPAPI_REGION,
    },
  },

  ai: {
    apiKey: env.AI_API_KEY,
    baseUrl: env.AI_BASE_URL,
    model: env.AI_MODEL,
    timeoutMs: env.AI_TIMEOUT_MS,
    dailyLimit: env.AI_DAILY_LIMIT,
  },

  browser: {
    headless: env.BROWSER_HEADLESS,
    channel: env.BROWSER_CHANNEL || undefined,
    slowMoMs: env.BROWSER_SLOWMO_MS,
    timeoutMs: env.BROWSER_TIMEOUT_MS,
    marketplace: env.AMAZON_MARKETPLACE.toUpperCase(),
    creatorConnectionsUrl: env.AMAZON_CREATOR_CONNECTIONS_URL || undefined,
    stateDir: env.BROWSER_STATE_DIR ? path.resolve(env.BROWSER_STATE_DIR) : path.join(userDataRoot, 'browser-state'),
    debugDir: env.BROWSER_DEBUG_DIR ? path.resolve(env.BROWSER_DEBUG_DIR) : path.join(userDataRoot, 'browser-debug'),
  },
});

if (config.auth.usedDevFallback && !isProduction) {
  // eslint-disable-next-line no-console
  console.warn('[config] JWT_SECRET not set - using insecure development fallback. Set it in .env.');
}
