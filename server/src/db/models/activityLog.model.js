import mongoose from 'mongoose';
import { baseSchemaOptions } from './modelOptions.js';

const activityLogSchema = new mongoose.Schema(
  {
    actor: {
      type: { type: String, enum: ['user', 'system', 'adapter'], default: 'system' },
      userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
      name: { type: String, trim: true, maxlength: 160 },
      ip: { type: String, trim: true, maxlength: 80 },
      userAgent: { type: String, trim: true, maxlength: 400 },
    },
    action: { type: String, required: true, trim: true, maxlength: 80 },
    entity: {
      type: { type: String, trim: true, maxlength: 60 },
      id: { type: mongoose.Schema.Types.ObjectId },
    },
    summary: { type: String, trim: true, maxlength: 500 },
    severity: { type: String, enum: ['info', 'warning', 'critical'], default: 'info' },
    metadata: { type: mongoose.Schema.Types.Mixed },
  },
  baseSchemaOptions,
);

activityLogSchema.index({ createdAt: -1 });
activityLogSchema.index({ 'entity.type': 1, 'entity.id': 1, createdAt: -1 });
activityLogSchema.index({ action: 1, createdAt: -1 });

export const ActivityLog = mongoose.model('ActivityLog', activityLogSchema);
