/**
 * Contract every Amazon adapter must implement.
 *
 * Milestone 1 ships a mock adapter only. A real adapter (approved SP-API
 * capability or an isolated Seller Central browser service) must implement the
 * same methods so domain services never learn which transport is in use.
 */
export class AmazonAdapter {
  /** @returns {'mock'|'spapi'|'browser'|'manual'} */
  get mode() {
    throw new Error('Adapter must expose a mode.');
  }

  /** True when the adapter fabricates results instead of calling Amazon. */
  get isMock() {
    return false;
  }

  /** Capabilities this adapter can actually perform. */
  get capabilities() {
    return [];
  }

  /** @returns {Promise<{ok: boolean, latencyMs: number, detail: string}>} */
  async healthCheck() {
    throw new Error('healthCheck() is not implemented.');
  }

  /**
   * Fetch creator conversations that are newer than `since`.
   * @returns {Promise<Array<{externalId: string, creatorName: string, body: string, occurredAt: Date}>>}
   */
  async fetchMessages() {
    throw new Error('fetchMessages() is not implemented.');
  }

  /**
   * Deliver an approved reply.
   * @returns {Promise<{externalId: string, deliveredAt: Date}>}
   */
  async sendMessage() {
    throw new Error('sendMessage() is not implemented.');
  }

  /** @returns {Promise<object|null>} catalog record for an ASIN */
  async lookupProduct() {
    throw new Error('lookupProduct() is not implemented.');
  }

  /** @returns {Promise<{available: boolean, quantity: number, source: string}>} */
  async getInventory() {
    throw new Error('getInventory() is not implemented.');
  }

  /**
   * Place a sample order after explicit seller approval.
   * @returns {Promise<{orderReference: string, externalOrderId: string, acceptedAt: Date}>}
   */
  async placeSampleOrder() {
    throw new Error('placeSampleOrder() is not implemented.');
  }
}
