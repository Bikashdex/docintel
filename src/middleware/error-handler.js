import { HttpError } from '../errors.js';

export function notFoundHandler(req, res, next) {
  next(
    HttpError.notFound(
      'ROUTE_NOT_FOUND',
      `Route ${req.method} ${req.path} does not exist. See GET /api/health for service status.`,
    ),
  );
}

/**
 * Central error handler: every failure leaves the API as a predictable JSON
 * envelope instead of an HTML stack trace or a hung connection.
 */
export function errorHandler(logger = console) {
  // eslint-disable-next-line no-unused-vars -- Express identifies handlers by arity
  return (error, req, res, next) => {
    if (res.headersSent) return undefined;

    if (error instanceof HttpError) {
      return res.status(error.status).json({
        error: {
          code: error.code,
          message: error.message,
          ...(error.details !== undefined && { details: error.details }),
          requestId: req.id,
        },
      });
    }

    if (error?.type === 'entity.parse.failed') {
      return res.status(400).json({
        error: {
          code: 'INVALID_JSON',
          message: 'Request body is not valid JSON.',
          requestId: req.id,
        },
      });
    }

    if (error?.type === 'entity.too.large') {
      return res.status(413).json({
        error: {
          code: 'PAYLOAD_TOO_LARGE',
          message: 'Request body exceeds the 256 KB limit.',
          requestId: req.id,
        },
      });
    }

    if (error?.type === 'charset.unsupported') {
      return res.status(415).json({
        error: {
          code: 'UNSUPPORTED_MEDIA_TYPE',
          message: 'Request body must use UTF-8 encoding.',
          requestId: req.id,
        },
      });
    }

    if (error?.code === 'SQLITE_CONSTRAINT_UNIQUE' || error?.code === 'SQLITE_CONSTRAINT_PRIMARYKEY') {
      return res.status(409).json({
        error: {
          code: 'DUPLICATE_DOCUMENT',
          message: 'A document with this name already exists.',
          requestId: req.id,
        },
      });
    }

    if (typeof error?.code === 'string' && error.code.startsWith('SQLITE_')) {
      logger.error(`[${req.id}] Database error:`, error);
      return res.status(500).json({
        error: {
          code: 'DATABASE_ERROR',
          message: 'The database could not complete the request. Please retry.',
          requestId: req.id,
        },
      });
    }

    logger.error(`[${req.id}] Unhandled error:`, error);
    return res.status(500).json({
      error: {
        code: 'INTERNAL_ERROR',
        message: 'An unexpected error occurred.',
        requestId: req.id,
      },
    });
  };
}
