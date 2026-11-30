import mongoose from 'mongoose';
import { baseSchemaOptions, shippingAddressSchema } from './modelOptions.js';
import { MARKETPLACES, ORDER_STATUSES } from '../../domain/constants.js';

const timelineEntrySchema = new mongoose.Schema(
  {
    status: { type: String, trim: true, maxlength: 40 },
    at: { type: Date, default: Date.now },
    note: { type: String, trim: true, maxlength: 1000 },
    actor: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { _id: false },
);

const sampleOrderSchema = new mongoose.Schema(
  {
    sampleRequest: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'SampleRequest',
      required: true,
      unique: true,
    },
    creator: { type: mongoose.Schema.Types.ObjectId, ref: 'Creator', required: true },

    asin: { type: String, required: true, uppercase: true, trim: true, maxlength: 20 },
    sku: { type: String, trim: true, maxlength: 80 },
    productName: { type: String, trim: true, maxlength: 300 },
    quantity: { type: Number, default: 1, min: 1, max: 10 },
    marketplace: { type: String, enum: MARKETPLACES, default: 'US' },
    shippingAddress: shippingAddressSchema,

    status: { type: String, enum: ORDER_STATUSES, default: 'awaiting_approval' },
    /** Unique key so a double click can never submit the same order twice. */
    idempotencyKey: { type: String, required: true, unique: true },
    orderReference: { type: String, trim: true, maxlength: 120 },
    externalOrderId: { type: String, trim: true, maxlength: 120 },
    /** True only when the adapter simulated the order; never mixed with real orders. */
    isMock: { type: Boolean, default: true },
    adapterMode: { type: String, enum: ['mock', 'spapi', 'browser', 'manual'], default: 'mock' },

    approvedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    approvedAt: { type: Date },
    executedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    executedAt: { type: Date },

    attempts: { type: Number, default: 0, min: 0 },
    lastAttemptAt: { type: Date },
    error: {
      code: { type: String, trim: true, maxlength: 80 },
      message: { type: String, trim: true, maxlength: 2000 },
      at: { type: Date },
    },
    timeline: { type: [timelineEntrySchema], default: [] },
  },
  baseSchemaOptions,
);

sampleOrderSchema.index({ status: 1, createdAt: -1 });
sampleOrderSchema.index({ creator: 1, createdAt: -1 });

export const SampleOrder = mongoose.model('SampleOrder', sampleOrderSchema);
