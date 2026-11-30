import { AmazonAdapter } from './base.adapter.js';
import { config } from '../../../config/env.js';
import { ApiError } from '../../../utils/ApiError.js';

const LWA_TOKEN_URL = 'https://api.amazon.com/auth/o2/token';
const REQUEST_TIMEOUT_MS = 15_000;

const REGION_ENDPOINTS = {
  na: 'https://sellingpartnerapi-na.amazon.com',
  eu: 'https://sellingpartnerapi-eu.amazon.com',
  fe: 'https://sellingpartnerapi-fe.amazon.com',
};

/** Marketplace IDs used by the SP-API query parameters. */
const MARKETPLACE_IDS = {
  US: 'ATVPDKIKX0DER',
  CA: 'A2EUQ1WTGCTBG2',
  MX: 'A1AM78C64UM0Y8',
  BR: 'A2Q3Y263D00KWC',
  UK: 'A1F83G8C2ARO7P',
  DE: 'A1PA6795UKMFR9',
  FR: 'A13V1IB3VIYZZH',
  IT: 'APJ6JRA9NG5V4',
  ES: 'A1RKKUPIHCS9HS',
  NL: 'A1805IZSGTT6HS',
  SE: 'A2NODRKZP88ZB9',
  PL: 'A1C3SOZRARQ6R3',
  BE: 'AMEN7PMS3EDWL',
  AU: 'A39IBJ37TRP1C6',
  JP: 'A1VC38T7YXB528',
  SG: 'A19VAU5U5O7RUS',
  AE: 'A2VIGQ35RCS4UG',
  SA: 'A17E79C6D8DWNP',
  IN: 'A21TJRUUN4KGV',
};

function capabilityUnavailable(capability) {
  return ApiError.conflict(
    `${capability} is not available through the Amazon SP-API. Keep the mock adapter or handle this step manually.`,
    { code: 'CAPABILITY_NOT_AVAILABLE', details: { capability } },
  );
}

function marketplaceIdFor(marketplace) {
  const id = MARKETPLACE_IDS[String(marketplace ?? 'US').toUpperCase()];
  if (!id) {
    throw ApiError.badRequest(`Unsupported marketplace "${marketplace}".`, {
      code: 'UNSUPPORTED_MARKETPLACE',
    });
  }
  return id;
}

/**
 * Real Amazon SP-API adapter - read-only foundation.
 *
 * Only healthCheck(), lookupProduct() and getInventory() call Amazon. The
 * Creator Connections messaging and sample-order flows have no verified SP-API
 * surface, so those methods fail with CAPABILITY_NOT_AVAILABLE instead of
 * pretending to work.
 *
 * Credentials come from environment variables and are never logged or returned
 * by the API. Tokens are cached in memory only for the lifetime of the process.
 */
export class SpApiAmazonAdapter extends AmazonAdapter {
  constructor({
    clientId = config.amazon.spapi.clientId,
    clientSecret = config.amazon.spapi.clientSecret,
    refreshToken = config.amazon.spapi.refreshToken,
    sellerId = config.amazon.spapi.sellerId,
    region = config.amazon.spapi.region,
    readOnly = config.amazon.readOnly,
    liveOrders = config.amazon.liveOrders,
  } = {}) {
    super();
    this.clientId = clientId;
    this.clientSecret = clientSecret;
    this.refreshToken = refreshToken;
    this.sellerId = sellerId;
    this.region = region;
    this.readOnly = readOnly;
    this.liveOrders = liveOrders;
    this.accessToken = null;
    this.accessTokenExpiresAt = 0;
  }

  get mode() {
    return 'spapi';
  }

  get isMock() {
    return false;
  }

  get isConfigured() {
    return Boolean(this.clientId && this.clientSecret && this.refreshToken);
  }

  get capabilities() {
    return ['catalog_lookup', 'inventory_lookup'];
  }

  get endpoint() {
    const endpoint = REGION_ENDPOINTS[this.region];
    if (!endpoint) {
      throw ApiError.internal(`Unknown SP-API region "${this.region}".`, { code: 'SPAPI_REGION_INVALID' });
    }
    return endpoint;
  }

  async healthCheck() {
    const startedAt = Date.now();
    const token = await this.#getAccessToken({ force: true });
    const payload = await this.#request('/sellers/v1/marketplaceParticipations', {
      token,
      query: {},
    });
    const marketplaces = payload?.payload ?? [];

    return {
      ok: true,
      latencyMs: Date.now() - startedAt,
      detail: `SP-API token accepted - ${marketplaces.length} marketplace participation(s) on the account.`,
    };
  }

  async lookupProduct({ asin, marketplace = 'US' } = {}) {
    if (!asin) {
      throw ApiError.badRequest('An ASIN is required for a catalog lookup.', { code: 'ASIN_REQUIRED' });
    }

    const marketplaceId = marketplaceIdFor(marketplace);
    const payload = await this.#request(
      `/catalog/2022-04-01/items/${encodeURIComponent(String(asin).toUpperCase())}`,
      {
        query: {
          marketplaceIds: marketplaceId,
          includedData: 'summaries,productTypes',
        },
      },
    );

    const summary = payload?.summaries?.find((item) => item.marketplaceId === marketplaceId) ?? payload?.summaries?.[0];

    return {
      asin: payload?.asin ?? String(asin).toUpperCase(),
      marketplace,
      title: summary?.itemName ?? null,
      brand: summary?.brand ?? null,
      productType: payload?.productTypes?.[0]?.productType ?? null,
      source: 'spapi',
    };
  }

  async getInventory({ sellerSku, sku, asin, marketplace = 'US' } = {}) {
    const resolvedSku = sellerSku ?? sku;
    if (!resolvedSku) {
      throw ApiError.badRequest(
        'A seller SKU is required for an SP-API inventory lookup. FBA inventory is queried per seller SKU.',
        { code: 'SKU_REQUIRED' },
      );
    }

    const marketplaceId = marketplaceIdFor(marketplace);
    const payload = await this.#request('/fba/inventory/v1/summaries', {
      query: {
        details: 'true',
        granularityType: 'Marketplace',
        granularityId: marketplaceId,
        marketplaceIds: marketplaceId,
        sellerSkus: String(resolvedSku),
      },
    });

    const summaries = payload?.payload?.inventorySummaries ?? [];
    const summary = summaries.find((item) => item.sellerSku === resolvedSku) ?? summaries[0];
    const quantity = summary?.inventoryDetails?.fulfillableQuantity ?? summary?.totalQuantity ?? 0;

    return {
      available: quantity > 0,
      quantity,
      sellerSku: resolvedSku,
      asin: summary?.asin ?? (asin ? String(asin).toUpperCase() : null),
      marketplace,
      source: 'spapi',
    };
  }

  async fetchMessages() {
    throw capabilityUnavailable('Creator Connections message syncing');
  }

  async sendMessage() {
    throw capabilityUnavailable('Creator Connections replies');
  }

  async placeSampleOrder() {
    throw capabilityUnavailable('Sample ordering');
  }

  async #getAccessToken({ force = false } = {}) {
    if (!this.isConfigured) {
      throw ApiError.conflict(
        'SP-API credentials are incomplete. Set SPAPI_CLIENT_ID, SPAPI_CLIENT_SECRET and SPAPI_REFRESH_TOKEN, or keep AMAZON_ADAPTER=mock.',
        { code: 'SPAPI_NOT_CONFIGURED' },
      );
    }

    if (!force && this.accessToken && Date.now() < this.accessTokenExpiresAt) {
      return this.accessToken;
    }

    const body = new URLSearchParams({
      grant_type: 'refresh_token',
      refresh_token: this.refreshToken,
      client_id: this.clientId,
      client_secret: this.clientSecret,
    });

    let response;
    try {
      response = await fetch(LWA_TOKEN_URL, {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded;charset=UTF-8' },
        body,
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch (error) {
      throw new ApiError(502, `Could not reach Amazon's token service: ${error.message}`, {
        code: 'SPAPI_UNREACHABLE',
      });
    }

    const payload = await safeJson(response);

    if (!response.ok || !payload?.access_token) {
      const reason = payload?.error_description ?? payload?.error ?? `HTTP ${response.status}`;
      throw new ApiError(502, `Amazon rejected the SP-API credentials: ${reason}`, {
        code: 'SPAPI_AUTH_FAILED',
      });
    }

    this.accessToken = payload.access_token;
    const expiresInMs = Number(payload.expires_in ?? 3600) * 1000;
    // Refresh a minute before expiry so an in-flight request never uses a dead token.
    this.accessTokenExpiresAt = Date.now() + Math.max(expiresInMs - 60_000, 30_000);

    return this.accessToken;
  }

  async #request(path, { query = {}, token, method = 'GET' } = {}) {
    const accessToken = token ?? (await this.#getAccessToken());
    const url = new URL(`${this.endpoint}${path}`);
    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined && value !== null && value !== '') {
        url.searchParams.set(key, value);
      }
    }

    let response;
    try {
      response = await fetch(url, {
        method,
        headers: {
          accept: 'application/json',
          'x-amz-access-token': accessToken,
        },
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch (error) {
      throw new ApiError(502, `Could not reach Amazon SP-API: ${error.message}`, {
        code: 'SPAPI_UNREACHABLE',
      });
    }

    const payload = await safeJson(response);

    if (!response.ok) {
      if (response.status === 429) {
        throw ApiError.tooManyRequests('Amazon SP-API rate limit reached. Retry after a short pause.', {
          code: 'SPAPI_RATE_LIMITED',
        });
      }

      if (response.status === 401) {
        // Drop the cached token so the next attempt performs a fresh LWA exchange.
        this.accessToken = null;
        this.accessTokenExpiresAt = 0;
      }

      const upstream = payload?.errors?.[0]?.message ?? payload?.message ?? `HTTP ${response.status}`;
      throw new ApiError(502, `Amazon SP-API request failed: ${upstream}`, {
        code: response.status === 401 || response.status === 403 ? 'SPAPI_FORBIDDEN' : 'SPAPI_REQUEST_FAILED',
        details: { upstreamStatus: response.status },
      });
    }

    return payload;
  }
}

async function safeJson(response) {
  const text = await response.text();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return { message: text.slice(0, 300) };
  }
}
