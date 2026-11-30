import { z } from 'zod';
import { asyncHandler } from '../../utils/asyncHandler.js';
import {
  approveMessage,
  getConversation,
  getMessageDetail,
  listMessages,
  prepareDraft,
  rejectMessage,
  sendApprovedMessage,
} from './message.service.js';

const objectId = z.string().regex(/^[0-9a-fA-F]{24}$/, 'Invalid identifier.');

export const draftSchema = z.object({
  body: z.string().trim().max(10_000).optional(),
  templateId: objectId.optional(),
  submitForApproval: z.boolean().optional().default(false),
});

export const approveSchema = z.object({
  note: z.string().trim().max(1000).optional(),
});

export const rejectSchema = z.object({
  reason: z.string().trim().min(2, 'Give a short reason for rejecting the reply.').max(1000),
});

export const list = asyncHandler(async (req, res) => {
  const result = await listMessages(req.query);
  res.json({ data: result });
});

export const detail = asyncHandler(async (req, res) => {
  const result = await getMessageDetail(req.params.id);
  res.json({ data: result });
});

export const conversation = asyncHandler(async (req, res) => {
  const result = await getConversation(req.params.creatorId);
  res.json({ data: result });
});

export const draft = asyncHandler(async (req, res) => {
  const message = await prepareDraft(req.params.id, req.body, req);
  res.json({ data: { message } });
});

export const approve = asyncHandler(async (req, res) => {
  const message = await approveMessage(req.params.id, req.body, req);
  res.json({ data: { message } });
});

export const reject = asyncHandler(async (req, res) => {
  const message = await rejectMessage(req.params.id, req.body, req);
  res.json({ data: { message } });
});

export const send = asyncHandler(async (req, res) => {
  const result = await sendApprovedMessage(req.params.id, req);
  res.json({ data: result });
});
