import { ZodError } from 'zod';
import mongoose from 'mongoose';
import { ApiError } from '../utils/ApiError.js';
import { logger } from '../config/logger.js';
import { config } from '../config/env.js';

export function notFoundHandler(req, _res, next) {
  next(ApiError.notFound(`No route matches ${req.method} ${req.originalUrl}.`, { code: 'ROUTE_NOT_FOUND' }));
}

// eslint-disable-next-line no-unused-vars
export function errorHandler(error, req, res, _next) {
  let status = 500;
  let message = 'Something went wrong on our side.';
  let code = 'INTERNAL_ERROR';
  let details;

  if (error instanceof ApiError) {
    status = error.status;
    message = error.message;
    code = error.code;
    details = error.details;
  } else if (error instanceof ZodError) {
    status = 422;
    message = 'Please check the highlighted fields.';
    code = 'VALIDATION_ERROR';
    details = error.issues.map((issue) => ({
      field: issue.path.join('.'),
      message: issue.message,
    }));
  } else if (error instanceof mongoose.Error.ValidationError) {
    status = 422;
    message = 'The record could not be saved because some fields are invalid.';
    code = 'VALIDATION_ERROR';
    details = Object.values(error.errors).map((item) => ({ field: item.path, message: item.message }));
  } else if (error instanceof mongoose.Error.CastError) {
    status = 400;
    message = `Invalid value for ${error.path}.`;
    code = 'INVALID_IDENTIFIER';
  } else if (error?.code === 11000) {
    status = 409;
    const field = Object.keys(error.keyPattern ?? {})[0] ?? 'record';
    message =
      field === 'dedupeKey'
        ? 'This message has already been imported.'
        : field === 'idempotencyKey'
          ? 'This order was already submitted.'
          : 'A record with these details already exists.';
    code = 'DUPLICATE_RECORD';
    details = error.keyValue ? [{ field, message: message }] : undefined;
  } else if (error?.type === 'entity.too.large') {
    status = 413;
    message = 'The request payload is too large.';
    code = 'PAYLOAD_TOO_LARGE';
  } else if (error?.type === 'entity.parse.failed') {
    status = 400;
    message = 'The request body is not valid JSON.';
    code = 'INVALID_JSON';
  }

  if (status >= 500 && !(error instanceof ApiError)) {
    logger.error('Unhandled request error', {
      path: req.originalUrl,
      method: req.method,
      error,
    });
  } else if (status >= 500) {
    // Expected upstream failure (adapter, sync, order) - log without a stack.
    logger.warn('Request failed', {
      path: req.originalUrl,
      method: req.method,
      code,
      message,
    });
  }

  res.status(status).json({
    error: {
      message,
      code,
      ...(details ? { details } : {}),
      ...(!config.isProduction && status >= 500 ? { debug: { message: error.message } } : {}),
    },
  });
}
