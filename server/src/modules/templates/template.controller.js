import { z } from 'zod';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { TEMPLATE_CATEGORIES } from '../../domain/constants.js';
import { createTemplate, deleteTemplate, listTemplates, updateTemplate } from './template.service.js';

const templateBody = z.object({
  name: z.string().trim().min(2, 'Template name is required.').max(160),
  description: z.string().trim().max(500).optional(),
  content: z.string().trim().min(2, 'Template content is required.').max(10_000),
  category: z.enum(TEMPLATE_CATEGORIES).default('custom'),
  stage: z.enum(['initial', 'awaiting_asin', 'awaiting_address', 'sample_confirmation', 'general']).default('general'),
  isActive: z.boolean().default(true),
});

export const createSchema = templateBody;
export const updateSchema = templateBody.partial();

export const list = asyncHandler(async (req, res) => {
  const result = await listTemplates({
    active: req.query.active,
    category: req.query.category,
    search: req.query.search,
  });
  res.json({ data: result });
});

export const create = asyncHandler(async (req, res) => {
  const template = await createTemplate(req.body, req);
  res.status(201).json({ data: { template } });
});

export const update = asyncHandler(async (req, res) => {
  const template = await updateTemplate(req.params.id, req.body, req);
  res.json({ data: { template } });
});

export const remove = asyncHandler(async (req, res) => {
  const result = await deleteTemplate(req.params.id, req);
  res.json({ data: result });
});
