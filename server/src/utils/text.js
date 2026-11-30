export function normalizeEmail(value) {
  return String(value ?? '').trim().toLowerCase();
}

/** Escapes a user supplied string before using it inside a RegExp. */
export function escapeRegExp(value) {
  return String(value ?? '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Builds a case-insensitive "contains" RegExp from plain text input. */
export function containsPattern(value) {
  return new RegExp(escapeRegExp(value.trim()), 'i');
}

/** Stable hash used for message dedupe keys and order idempotency keys. */
export function stableKey(parts) {
  return parts
    .filter((part) => part !== null && part !== undefined && part !== '')
    .map((part) => String(part).trim().toLowerCase())
    .join('|');
}
