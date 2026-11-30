import { config } from '../../config/env.js';
import { ApiError } from '../../utils/ApiError.js';
import { BrowserAmazonAdapter } from './adapters/browser.adapter.js';
import { MockAmazonAdapter } from './adapters/mock.adapter.js';
import { SpApiAmazonAdapter } from './adapters/spapi.adapter.js';

/**
 * Adapter factory.
 *
 * `mock` is deterministic demo data. `spapi` is the read-only SP-API
 * foundation (catalog + inventory only). `browser` drives Creator Connections
 * through a dedicated Seller Central sub-user session created with
 * `npm run amazon:login`, and only places orders when AMAZON_LIVE_ORDERS=true.
 */
let adapterInstance = null;

export function getAmazonAdapter() {
  if (adapterInstance) return adapterInstance;

  switch (config.amazon.adapter) {
    case 'mock':
      adapterInstance = new MockAmazonAdapter();
      return adapterInstance;
    case 'spapi':
      adapterInstance = new SpApiAmazonAdapter();
      return adapterInstance;
    case 'browser':
      adapterInstance = new BrowserAmazonAdapter();
      return adapterInstance;
    default:
      throw ApiError.internal('Unknown Amazon adapter mode.');
  }
}
