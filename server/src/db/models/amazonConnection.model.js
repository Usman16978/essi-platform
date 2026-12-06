import mongoose from 'mongoose';
import { baseSchemaOptions } from './modelOptions.js';
import { ADAPTER_MODES, CONNECTION_STATUSES, MARKETPLACES } from '../../domain/constants.js';

const amazonConnectionSchema = new mongoose.Schema(
  {
    label: { type: String, trim: true, maxlength: 120, default: 'Seller Central' },
    marketplace: { type: String, enum: MARKETPLACES, required: true },
    mode: { type: String, enum: ADAPTER_MODES, default: 'mock' },
    status: { type: String, enum: CONNECTION_STATUSES, default: 'disconnected' },
    isActive: { type: Boolean, default: true },

    sellerId: { type: String, trim: true, maxlength: 80 },
    /** Creator Connections entry point for this account (URL differs per seller). */
    creatorConnectionsUrl: { type: String, trim: true, maxlength: 1000 },
    /** Brand to open inside Creator Connections when the account has several. */
    brandName: { type: String, trim: true, maxlength: 120 },
    /** AES-256-GCM blob; never returned by the API and never logged. */
    credentials: {
      ciphertext: { type: String, select: false },
      iv: { type: String, select: false },
      tag: { type: String, select: false },
      keyVersion: { type: Number },
      updatedAt: { type: Date },
    },
    capabilities: { type: [String], default: [] },

    lastSyncAt: { type: Date },
    lastHealthCheckAt: { type: Date },
    lastError: {
      code: { type: String, trim: true, maxlength: 80 },
      message: { type: String, trim: true, maxlength: 2000 },
      at: { type: Date },
    },
    healthChecks: {
      type: [
        {
          at: { type: Date, default: Date.now },
          ok: { type: Boolean },
          latencyMs: { type: Number, min: 0 },
          detail: { type: String, trim: true, maxlength: 500 },
        },
      ],
      default: [],
      validate: [(value) => value.length <= 20, 'Keep at most 20 health checks on a connection.'],
    },
    connectedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    connectedAt: { type: Date },
    /** UI-controlled background sync (no env edit needed). */
    autoSync: { type: Boolean, default: false },
    syncIntervalMinutes: { type: Number, default: 5, min: 1, max: 1440 },
  },
  baseSchemaOptions,
);

// Only one active connection per marketplace.
amazonConnectionSchema.index(
  { marketplace: 1 },
  { unique: true, partialFilterExpression: { isActive: true } },
);

export const AmazonConnection = mongoose.model('AmazonConnection', amazonConnectionSchema);
