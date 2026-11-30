import mongoose from 'mongoose';
import { baseSchemaOptions } from './modelOptions.js';
import { MARKETPLACES } from '../../domain/constants.js';

const productSchema = new mongoose.Schema(
  {
    asin: { type: String, required: true, uppercase: true, trim: true, maxlength: 20 },
    sku: { type: String, trim: true, maxlength: 80 },
    name: { type: String, trim: true, maxlength: 300 },
    brand: { type: String, trim: true, maxlength: 160 },
    marketplace: { type: String, enum: MARKETPLACES, default: 'US' },
    imageUrl: { type: String, trim: true, maxlength: 1000 },
    price: {
      amount: { type: Number, min: 0 },
      currency: { type: String, trim: true, uppercase: true, maxlength: 3, default: 'USD' },
    },
    status: { type: String, enum: ['active', 'inactive', 'unknown'], default: 'unknown' },
    inventory: {
      fulfillment: { type: String, enum: ['fba', 'merchant', 'unknown'], default: 'unknown' },
      available: { type: Number, default: 0, min: 0 },
      inbound: { type: Number, default: 0, min: 0 },
      reserved: { type: Number, default: 0, min: 0 },
      source: { type: String, enum: ['mock', 'spapi', 'manual'], default: 'mock' },
      lastSyncedAt: { type: Date },
      error: { type: String, trim: true, maxlength: 1000 },
    },
    lastSyncedAt: { type: Date },
  },
  baseSchemaOptions,
);

productSchema.index({ marketplace: 1, asin: 1 }, { unique: true });
productSchema.index({ marketplace: 1, sku: 1 });
productSchema.index({ name: 'text', brand: 'text' });

export const Product = mongoose.model('Product', productSchema);
