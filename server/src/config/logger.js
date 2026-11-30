import { config } from './env.js';

const LEVELS = { error: 0, warn: 1, info: 2, http: 3, debug: 4 };
const COLORS = { error: '\x1b[31m', warn: '\x1b[33m', info: '\x1b[36m', http: '\x1b[35m', debug: '\x1b[90m' };
const RESET = '\x1b[0m';

const REDACTED_KEYS = /pass(word)?|secret|token|cookie|authorization|credential|mfa|otp/i;

function redact(value, depth = 0) {
  if (value === null || value === undefined || depth > 4) return value;
  if (value instanceof Error) return { name: value.name, message: value.message };
  if (Array.isArray(value)) return value.slice(0, 20).map((item) => redact(item, depth + 1));
  if (typeof value === 'object') {
    const out = {};
    for (const [key, item] of Object.entries(value)) {
      out[key] = REDACTED_KEYS.test(key) ? '[redacted]' : redact(item, depth + 1);
    }
    return out;
  }
  return value;
}

function write(level, scope, message, meta) {
  if (LEVELS[level] > LEVELS[config.logLevel]) return;

  const timestamp = new Date().toISOString();
  const payload = meta === undefined ? '' : ` ${JSON.stringify(redact(meta))}`;
  const line = `${timestamp} ${level.toUpperCase().padEnd(5)} [${scope}] ${message}${payload}`;

  if (config.isProduction) {
    process.stdout.write(`${JSON.stringify({ timestamp, level, scope, message, ...(meta ? { meta: redact(meta) } : {}) })}\n`);
    return;
  }

  const color = COLORS[level] ?? '';
  // eslint-disable-next-line no-console
  console.log(`${color}${line}${RESET}`);
}

export function createLogger(scope = 'app') {
  return {
    error: (message, meta) => write('error', scope, message, meta),
    warn: (message, meta) => write('warn', scope, message, meta),
    info: (message, meta) => write('info', scope, message, meta),
    http: (message, meta) => write('http', scope, message, meta),
    debug: (message, meta) => write('debug', scope, message, meta),
    child: (childScope) => createLogger(`${scope}:${childScope}`),
  };
}

export const logger = createLogger('app');
