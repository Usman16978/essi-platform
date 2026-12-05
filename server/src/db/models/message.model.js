import mongoose from 'mongoose';
import { baseSchemaOptions } from './modelOptions.js';
import { MESSAGE_DIRECTIONS, MESSAGE_STATUSES } from '../../domain/constants.js';

const classificationSchema = new mongoose.Schema(
  {
    intent: { type: String, trim: true, maxlength: 80 },
    matchedRule: { type: String, trim: true, maxlength: 120 },
    confidence: { type: Number, min: 0, max: 1 },
    requiresManualReview: { type: Boolean, default: false },
    reason: { type: String, trim: true, maxlength: 500 },
  },
  { _id: false },
);

const draftSchema = new mongoose.Schema(
  {
    body: { type: String, trim: true, maxlength: 10_000 },
    templateId: { type: mongoose.Schema.Types.ObjectId, ref: 'ReplyTemplate' },
    /** template = knowledge base, ai = small model draft, manual = written by a seller. */
    source: { type: String, enum: ['template', 'ai', 'manual'], default: 'template' },
    intent: { type: String, trim: true, maxlength: 80 },
    requiresManualReview: { type: Boolean, default: false },
    reviewReason: { type: String, trim: true, maxlength: 500 },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    editedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    createdAt: { type: Date, default: Date.now },
    updatedAt: { type: Date, default: Date.now },
  },
  { _id: false },
);

const messageSchema = new mongoose.Schema(
  {
    conversation: { type: mongoose.Schema.Types.ObjectId, ref: 'Conversation', required: true },
    creator: { type: mongoose.Schema.Types.ObjectId, ref: 'Creator', required: true },
    direction: { type: String, enum: MESSAGE_DIRECTIONS, required: true },
    body: { type: String, required: true, trim: true, maxlength: 20_000 },
    subject: { type: String, trim: true, maxlength: 300 },
    marketplace: { type: String, default: 'US' },

    /** Amazon-side message id when the adapter provides one. */
    externalId: { type: String, trim: true },
    /** Unique per (creator + external id + body hash); blocks duplicate ingestion. */
    dedupeKey: { type: String, required: true, unique: true },

    status: { type: String, enum: MESSAGE_STATUSES, default: 'new' },
    classification: { type: classificationSchema, default: () => ({}) },
    draft: { type: draftSchema, default: undefined },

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

    occurredAt: { type: Date, default: Date.now },
    processedAt: { type: Date },
    sentAt: { type: Date },
    sendError: {
      code: { type: String, trim: true },
      message: { type: String, trim: true, maxlength: 2000 },
      at: { type: Date },
    },

    inReplyTo: { type: mongoose.Schema.Types.ObjectId, ref: 'Message' },
    /** Which adapter produced / delivered the message (mock is always labelled). */
    adapter: { type: String, enum: ['mock', 'spapi', 'browser', 'manual'], default: 'mock' },
    attachments: [
      {
        type: { type: String, trim: true, maxlength: 60 },
        url: { type: String, trim: true, maxlength: 1000 },
      },
    ],
  },
  baseSchemaOptions,
);

messageSchema.index({ conversation: 1, occurredAt: -1 });
messageSchema.index({ creator: 1, occurredAt: -1 });
messageSchema.index({ status: 1, occurredAt: -1 });
messageSchema.index({ direction: 1, occurredAt: -1 });

export const Message = mongoose.model('Message', messageSchema);
