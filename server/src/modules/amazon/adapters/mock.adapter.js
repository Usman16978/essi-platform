import crypto from 'node:crypto';
import { AmazonAdapter } from './base.adapter.js';

/**
 * Deterministic simulated adapter.
 *
 * Every response is clearly marked as simulated (`isMock = true`) and order
 * references are prefixed with MOCK-, so test data can never be mistaken for a
 * live Seller Central action.
 */
export class MockAmazonAdapter extends AmazonAdapter {
  get mode() {
    return 'mock';
  }

  get isMock() {
    return true;
  }

  get capabilities() {
    return ['creator_messages', 'catalog_lookup', 'inventory_lookup', 'sample_orders'];
  }

  async healthCheck() {
    return {
      ok: true,
      latencyMs: 120 + Math.round(Math.random() * 90),
      detail: 'Mock adapter handshake ok - no Amazon request was made.',
    };
  }

  async fetchMessages() {
    // The seeded dataset plays the role of the Seller Central inbox.
    return [];
  }

  async sendMessage({ body }) {
    if (!body || !body.trim()) {
      throw new Error('Reply body is empty.');
    }

    // Deterministic failure hook so the failure path can be tested on purpose.
    if (body.includes('[simulate-failure]')) {
      const error = new Error('Simulated Amazon delivery failure.');
      error.code = 'MOCK_DELIVERY_FAILED';
      throw error;
    }

    return {
      externalId: `MOCK-OUT-${crypto.randomBytes(5).toString('hex').toUpperCase()}`,
      deliveredAt: new Date(),
    };
  }

  async lookupProduct({ asin }) {
    return { asin, source: 'mock' };
  }

  async getInventory({ available = 0 } = {}) {
    return {
      available: available > 0,
      quantity: available,
      source: 'mock',
    };
  }

  async placeSampleOrder({ asin, quantity = 1 }) {
    const reference = `MOCK-ORD-${crypto.randomInt(100_000, 999_999)}`;

    return {
      orderReference: reference,
      externalOrderId: `MOCK-EXT-${reference}`,
      acceptedAt: new Date(),
      detail: `Simulated order for ${quantity} x ${asin}. No Seller Central order was placed.`,
    };
  }
}
