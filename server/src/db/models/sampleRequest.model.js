import mongoose from 'mongoose';
import { baseSchemaOptions, shippingAddressSchema } from './modelOptions.js';
import { MARKETPLACES, SAMPLE_STATUSES } from '../../domain/constants.js';

const sampleRequestSchema = new mongoose.Schema(
  {
    creator: { type: mongoose.Schema.Types.ObjectId, ref: 'Creator', required: true },
    conversation: { type: mongoose.Schema.Types.ObjectId, ref: 'Conversation' },
    message: { type: mongoose.Schema.Types.ObjectId, ref: 'Message' },

    asin: { type: String, required: true, uppercase: true, trim: true, maxlength: 20 },
    sku: { type: String, trim: true, maxlength: 80 },
    productName: { type: String, trim: true, maxlength: 300 },
    marketplace: { type: String, enum: MARKETPLACES, default: 'US' },
    quantity: { type: Number, default: 1, min: 1, max: 10 },

    shippingAddress: shippingAddressSchema,

    status: { type: String, enum: SAMPLE_STATUSES, default: 'requested' },
    /** True while the request still needs attention; drives the duplicate guard. */
    isOpen: { type: Boolean, default: true },

    inventory: {
      available: { type: Boolean },
      quantity: { type: Number, min: 0 },
      source: { type: String, enum: ['mock', 'spapi', 'manual'], default: 'mock' },
      checkedAt: { type: Date },
      error: { type: String, trim: true, maxlength: 1000 },
    },

    approval: {
      approvedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
      approvedAt: { type: Date },
      note: { type: String, trim: true, maxlength: 1000 },
    },
    rejection: {
      rejectedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
      rejectedAt: { type: Date },
      reason: { type: String, trim: true, maxlength: 1000 },
    },

    order: { type: mongoose.Schema.Types.ObjectId, ref: 'SampleOrder' },
    source: { type: String, enum: ['manual', 'message', 'api'], default: 'manual' },
    requestedAt: { type: Date, default: Date.now },
    notes: { type: String, trim: true, maxlength: 2000 },
  },
  baseSchemaOptions,
);

// One open request per creator + ASIN. Closed/rejected history is still allowed.
sampleRequestSchema.index(
  { creator: 1, asin: 1 },
  { unique: true, partialFilterExpression: { isOpen: true } },
);
sampleRequestSchema.index({ status: 1, requestedAt: -1 });
sampleRequestSchema.index({ requestedAt: -1 });

export const SampleRequest = mongoose.model('SampleRequest', sampleRequestSchema);
