export class ApiError extends Error {
  /**
   * @param {number} status HTTP status code
   * @param {string} message safe, client-facing message
   * @param {object} [options]
   * @param {string} [options.code] stable machine-readable code
   * @param {unknown} [options.details] optional validation details
   */
  constructor(status, message, { code, details } = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code ?? defaultCode(status);
    this.details = details;
    this.expose = status < 500;
  }

  static badRequest(message = 'Invalid request.', options) {
    return new ApiError(400, message, options);
  }

  static unauthorized(message = 'Authentication required.', options) {
    return new ApiError(401, message, options);
  }

  static forbidden(message = 'You do not have permission to perform this action.', options) {
    return new ApiError(403, message, options);
  }

  static notFound(message = 'Resource not found.', options) {
    return new ApiError(404, message, options);
  }

  static conflict(message = 'The request conflicts with the current state.', options) {
    return new ApiError(409, message, options);
  }

  static unprocessable(message = 'Validation failed.', options) {
    return new ApiError(422, message, options);
  }

  static tooManyRequests(message = 'Too many requests. Please slow down.', options) {
    return new ApiError(429, message, options);
  }

  static internal(message = 'Something went wrong on our side.', options) {
    return new ApiError(500, message, options);
  }
}

function defaultCode(status) {
  const map = {
    400: 'BAD_REQUEST',
    401: 'UNAUTHORIZED',
    403: 'FORBIDDEN',
    404: 'NOT_FOUND',
    409: 'CONFLICT',
    422: 'VALIDATION_ERROR',
    429: 'RATE_LIMITED',
    500: 'INTERNAL_ERROR',
  };
  return map[status] ?? 'ERROR';
}
