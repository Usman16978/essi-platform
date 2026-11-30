import { z } from 'zod';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { ORDER_STATUSES } from '../../domain/constants.js';
import {
  approveOrder,
  changeOrderStatus,
  executeOrder,
  getOrder,
  listOrders,
  recordManualOrder,
} from './order.service.js';

export const approveSchema = z.object({
  note: z.string().trim().max(1000).optional(),
});

export const recordSchema = z.object({
  orderReference: z.string().trim().min(1).max(120),
  externalOrderId: z.string().trim().max(120).optional(),
  note: z.string().trim().max(1000).optional(),
});

export const statusSchema = z.object({
  status: z.enum(ORDER_STATUSES),
  note: z.string().trim().max(1000).optional(),
});

export const list = asyncHandler(async (req, res) => {
  const result = await listOrders(req.query);
  res.json({ data: result });
});

export const detail = asyncHandler(async (req, res) => {
  const result = await getOrder(req.params.id);
  res.json({ data: result });
});

export const approve = asyncHandler(async (req, res) => {
  const order = await approveOrder(req.params.id, req.body, req);
  res.json({ data: { order } });
});

export const execute = asyncHandler(async (req, res) => {
  const result = await executeOrder(req.params.id, req);
  res.json({ data: result });
});

export const updateStatus = asyncHandler(async (req, res) => {
  const order = await changeOrderStatus(req.params.id, req.body, req);
  res.json({ data: { order } });
});

export const record = asyncHandler(async (req, res) => {
  const order = await recordManualOrder(req.params.id, req.body, req);
  res.json({ data: { order } });
});
