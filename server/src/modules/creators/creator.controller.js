import { z } from 'zod';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { MARKETPLACES, CREATOR_STATUSES } from '../../domain/constants.js';
import { createCreator, deleteCreator, getCreator, listCreators, updateCreator } from './creator.service.js';

const creatorBody = z.object({
  name: z.string().trim().min(1, 'Creator name is required.').max(200),
  externalId: z.string().trim().max(200).optional(),
  handle: z.string().trim().max(200).optional(),
  email: z.union([z.string().trim().email('Enter a valid email address.'), z.literal('')]).optional(),
  marketplace: z.enum(MARKETPLACES).default('US'),
  status: z.enum(CREATOR_STATUSES).optional(),
  tags: z.array(z.string().trim().max(40)).max(20).optional(),
  notes: z.string().trim().max(4000).optional(),
  profileUrl: z.string().trim().url().max(500).optional().or(z.literal('')),
});

export const createSchema = creatorBody;
export const updateSchema = creatorBody.partial();

export const list = asyncHandler(async (req, res) => {
  const result = await listCreators(req.query);
  res.json({ data: result });
});

export const detail = asyncHandler(async (req, res) => {
  const result = await getCreator(req.params.id);
  res.json({ data: result });
});

export const create = asyncHandler(async (req, res) => {
  const creator = await createCreator(req.body, req);
  res.status(201).json({ data: { creator } });
});

export const update = asyncHandler(async (req, res) => {
  const creator = await updateCreator(req.params.id, req.body, req);
  res.json({ data: { creator } });
});

export const remove = asyncHandler(async (req, res) => {
  const result = await deleteCreator(req.params.id, req);
  res.json({ data: result });
});
