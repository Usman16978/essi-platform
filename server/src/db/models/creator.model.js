import mongoose from 'mongoose';
import { baseSchemaOptions } from './modelOptions.js';
import { CREATOR_STATUSES, MARKETPLACES } from '../../domain/constants.js';

const creatorSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 200 },
    /** Amazon-side creator identifier / handle when available. */
    externalId: {
      type: String,
      trim: true,
      maxlength: 200,
      set: (value) => (value ? String(value).trim() : undefined),
    },
    handle: { type: String, trim: true, maxlength: 200 },
    email: { type: String, trim: true, lowercase: true, maxlength: 200 },
    marketplace: { type: String, enum: MARKETPLACES, default: 'US', required: true },
    status: { type: String, enum: CREATOR_STATUSES, default: 'new' },
    profileUrl: { type: String, trim: true, maxlength: 500 },
    tags: { type: [String], default: [] },
    notes: { type: String, trim: true, maxlength: 4000 },
    firstContactAt: { type: Date, default: Date.now },
    lastActivityAt: { type: Date, default: Date.now },
    /** Denormalised counters kept in sync by messaging/sample services. */
    metrics: {
      messagesIn: { type: Number, default: 0, min: 0 },
      messagesOut: { type: Number, default: 0, min: 0 },
      samplesRequested: { type: Number, default: 0, min: 0 },
      samplesOrdered: { type: Number, default: 0, min: 0 },
    },
  },
  baseSchemaOptions,
);

creatorSchema.index({ name: 'text', email: 'text', handle: 'text' });
creatorSchema.index(
  { marketplace: 1, externalId: 1 },
  { unique: true, partialFilterExpression: { externalId: { $type: 'string' } } },
);
creatorSchema.index({ status: 1, lastActivityAt: -1 });

export const Creator = mongoose.model('Creator', creatorSchema);
