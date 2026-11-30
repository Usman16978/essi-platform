import mongoose from 'mongoose';
import { baseSchemaOptions } from './modelOptions.js';
import { CONVERSATION_STAGES } from '../../domain/constants.js';

const conversationSchema = new mongoose.Schema(
  {
    creator: { type: mongoose.Schema.Types.ObjectId, ref: 'Creator', required: true, unique: true },
    marketplace: { type: String, default: 'US' },
    subject: { type: String, trim: true, maxlength: 300 },
    /** Seller Central thread deep link, needed to send an approved reply. */
    threadUrl: { type: String, trim: true, maxlength: 1000 },
    stage: { type: String, enum: CONVERSATION_STAGES, default: 'new' },
    status: { type: String, enum: ['open', 'closed'], default: 'open' },
    lastMessageAt: { type: Date, default: Date.now },
    lastMessagePreview: { type: String, trim: true, maxlength: 300 },
    lastInboundAt: { type: Date },
    unreadCount: { type: Number, default: 0, min: 0 },
    messageCount: { type: Number, default: 0, min: 0 },
  },
  baseSchemaOptions,
);

conversationSchema.index({ lastMessageAt: -1 });
conversationSchema.index({ status: 1, lastMessageAt: -1 });

export const Conversation = mongoose.model('Conversation', conversationSchema);
