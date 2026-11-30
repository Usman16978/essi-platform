/**
 * Small in-process store for per-account browser settings.
 *
 * Creator Connections lives at a different URL for different seller accounts, so
 * the exact entry point is stored on the connection and mirrored here. The
 * adapter reads this synchronously without touching the database on every page
 * action (services keep it in sync).
 */

const runtime = {
  creatorConnectionsUrl: null,
  brandName: null,
};

export function setInboxRuntimeConfig({ creatorConnectionsUrl, brandName } = {}) {
  runtime.creatorConnectionsUrl = creatorConnectionsUrl?.trim() || null;
  runtime.brandName = brandName?.trim() || null;
}

export function getInboxRuntimeConfig() {
  return { ...runtime };
}
