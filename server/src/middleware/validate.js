import { ApiError } from '../utils/ApiError.js';

/**
 * Validates and replaces req[source] with the parsed value.
 * Keeps controllers free of ad-hoc validation.
 */
export const validate = (schema, source = 'body') => (req, _res, next) => {
  const result = schema.safeParse(req[source]);

  if (!result.success) {
    const details = result.error.issues.map((issue) => ({
      field: issue.path.join('.') || source,
      message: issue.message,
    }));
    return next(ApiError.unprocessable('Please check the highlighted fields.', { code: 'VALIDATION_ERROR', details }));
  }

  req[source] = result.data;
  return next();
};
