import mongoose from 'mongoose';
import { baseSchemaOptions } from './modelOptions.js';
import { TEMPLATE_CATEGORIES } from '../../domain/constants.js';

const replyTemplateSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, unique: true, trim: true, maxlength: 160 },
    description: { type: String, trim: true, maxlength: 500 },
    content: { type: String, required: true, trim: true, maxlength: 10_000 },
    category: { type: String, enum: TEMPLATE_CATEGORIES, default: 'custom' },
    /** Conversation stage this template is appropriate for. */
    stage: {
      type: String,
      enum: ['initial', 'awaiting_asin', 'awaiting_address', 'sample_confirmation', 'general'],
      default: 'general',
    },
    isActive: { type: Boolean, default: true },
    /** Seeded defaults can be edited or disabled but are marked for clarity. */
    isSystem: { type: Boolean, default: false },
    usageCount: { type: Number, default: 0, min: 0 },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  baseSchemaOptions,
);

replyTemplateSchema.index({ isActive: 1, category: 1 });

export const ReplyTemplate = mongoose.model('ReplyTemplate', replyTemplateSchema);
