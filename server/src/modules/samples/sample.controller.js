import { z } from 'zod';
import { asyncHandler } from '../../utils/asyncHandler.js';
import {
  approveSample,
  checkInventory,
  createSample,
  getSample,
  listSamples,
  rejectSample,
} from './sample.service.js';

const objectId = z.string().regex(/^[0-9a-fA-F]{24}$/, 'Invalid identifier.');

const addressSchema = z.object({
  recipient: z.string().trim().max(200).optional(),
  line1: z.string().trim().max(300).optional(),
  line2: z.string().trim().max(300).optional(),
  city: z.string().trim().max(120).optional(),
  state: z.string().trim().max(120).optional(),
  postalCode: z.string().trim().max(40).optional(),
  country: z.string().trim().max(2).optional(),
  phone: z.string().trim().max(40).optional(),
});

export const createSchema = z.object({
  creatorId: objectId,
  asin: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9]{10}$/, 'Enter a 10-character ASIN.')
    .transform((value) => value.toUpperCase()),
  quantity: z.coerce.number().int().min(1).max(10).default(1),
  sku: z.string().trim().max(80).optional(),
  productName: z.string().trim().max(300).optional(),
  shippingAddress: addressSchema.optional(),
  notes: z.string().trim().max(2000).optional(),
  messageId: objectId.optional(),
  conversationId: objectId.optional(),
  source: z.enum(['manual', 'message', 'api']).default('manual'),
});

export const approveSchema = z.object({
  note: z.string().trim().max(1000).optional(),
});

export const rejectSchema = z.object({
  reason: z.string().trim().min(2, 'Give a short reason for rejecting the sample.').max(1000),
});

export const list = asyncHandler(async (req, res) => {
  const result = await listSamples(req.query);
  res.json({ data: result });
});

export const detail = asyncHandler(async (req, res) => {
  const result = await getSample(req.params.id);
  res.json({ data: result });
});

export const create = asyncHandler(async (req, res) => {
  const sample = await createSample(req.body, req);
  res.status(201).json({ data: { sample } });
});

export const approve = asyncHandler(async (req, res) => {
  const result = await approveSample(req.params.id, req.body, req);
  res.json({ data: result });
});

export const reject = asyncHandler(async (req, res) => {
  const sample = await rejectSample(req.params.id, req.body, req);
  res.json({ data: { sample } });
});

export const recheckInventory = asyncHandler(async (req, res) => {
  const sample = await checkInventory(req.params.id, req);
  res.json({ data: { sample } });
});
