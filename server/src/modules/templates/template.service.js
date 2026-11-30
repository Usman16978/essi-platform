import { ReplyTemplate } from '../../db/models/index.js';
import { ApiError } from '../../utils/ApiError.js';
import { containsPattern } from '../../utils/text.js';
import { ACTIVITY_ACTIONS } from '../../domain/constants.js';
import { recordActivity } from '../activity/activity.service.js';

export async function listTemplates({ active, category, search } = {}) {
  const filter = {};
  if (active !== undefined) filter.isActive = active === true || active === 'true';
  if (category) filter.category = category;
  if (search) filter.name = containsPattern(String(search));

  const templates = await ReplyTemplate.find(filter).sort({ isActive: -1, name: 1 }).lean();
  return { items: templates, total: templates.length };
}

export async function createTemplate(payload, req) {
  const existing = await ReplyTemplate.findOne({ name: payload.name }).lean();
  if (existing) throw ApiError.conflict('A template with this name already exists.', { code: 'DUPLICATE_TEMPLATE' });

  const template = await ReplyTemplate.create({
    ...payload,
    createdBy: req.user?._id,
    updatedBy: req.user?._id,
  });

  await recordActivity({
    action: ACTIVITY_ACTIONS.TEMPLATE_CREATED,
    entity: { type: 'reply_template', id: template._id },
    summary: `Template "${template.name}" created`,
    req,
  });

  return template.toJSON();
}

export async function updateTemplate(id, payload, req) {
  const template = await ReplyTemplate.findById(id);
  if (!template) throw ApiError.notFound('Template not found.');

  if (payload.name && payload.name !== template.name) {
    const duplicate = await ReplyTemplate.findOne({ name: payload.name, _id: { $ne: template._id } }).lean();
    if (duplicate) throw ApiError.conflict('Another template already uses this name.', { code: 'DUPLICATE_TEMPLATE' });
  }

  for (const field of ['name', 'description', 'content', 'category', 'stage', 'isActive']) {
    if (payload[field] !== undefined) template[field] = payload[field];
  }
  template.updatedBy = req.user?._id;

  await template.save();

  await recordActivity({
    action: ACTIVITY_ACTIONS.TEMPLATE_UPDATED,
    entity: { type: 'reply_template', id: template._id },
    summary: `Template "${template.name}" updated`,
    metadata: { isActive: template.isActive },
    req,
  });

  return template.toJSON();
}

export async function deleteTemplate(id, req) {
  const template = await ReplyTemplate.findById(id);
  if (!template) throw ApiError.notFound('Template not found.');

  if (template.isSystem && template.usageCount === 0) {
    // Seeded defaults can be removed too, but disabling is the safer path.
    template.isActive = false;
    template.updatedBy = req.user?._id;
    await template.save();

    await recordActivity({
      action: ACTIVITY_ACTIONS.TEMPLATE_UPDATED,
      entity: { type: 'reply_template', id: template._id },
      summary: `Template "${template.name}" disabled instead of deleted (starter template)`,
      req,
    });

    return { deleted: false, disabled: true };
  }

  await ReplyTemplate.deleteOne({ _id: template._id });

  await recordActivity({
    action: ACTIVITY_ACTIONS.TEMPLATE_DELETED,
    entity: { type: 'reply_template', id: template._id },
    summary: `Template "${template.name}" deleted`,
    severity: 'warning',
    req,
  });

  return { deleted: true, disabled: false };
}
