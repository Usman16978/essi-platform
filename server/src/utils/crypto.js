import crypto from 'node:crypto';
import { config } from '../config/env.js';

const ALGORITHM = 'aes-256-gcm';
const KEY_VERSION = 1;

/**
 * Encrypts a JSON-serialisable payload (credentials, cookies, session blobs)
 * using AES-256-GCM. Only the ciphertext/iv/tag are persisted.
 */
export function encryptSecret(payload) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv(ALGORITHM, config.encryptionKey, iv);
  const encrypted = Buffer.concat([cipher.update(JSON.stringify(payload), 'utf8'), cipher.final()]);

  return {
    ciphertext: encrypted.toString('base64'),
    iv: iv.toString('base64'),
    tag: cipher.getAuthTag().toString('base64'),
    keyVersion: KEY_VERSION,
    updatedAt: new Date(),
  };
}

/** Returns the decrypted payload, or throws if the blob was tampered with. */
export function decryptSecret(blob) {
  if (!blob?.ciphertext || !blob?.iv || !blob?.tag) {
    throw new Error('Encrypted payload is incomplete.');
  }

  const decipher = crypto.createDecipheriv(ALGORITHM, config.encryptionKey, Buffer.from(blob.iv, 'base64'));
  decipher.setAuthTag(Buffer.from(blob.tag, 'base64'));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(blob.ciphertext, 'base64')),
    decipher.final(),
  ]);

  return JSON.parse(decrypted.toString('utf8'));
}

export function hashToken(value) {
  return crypto.createHash('sha256').update(String(value)).digest('hex');
}

export function randomKey(prefix = 'key') {
  return `${prefix}_${crypto.randomBytes(16).toString('hex')}`;
}
