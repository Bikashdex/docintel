import { HttpError } from '../errors.js';

export function requestContext(req, res, next) {
  const incoming = req.get('x-request-id');
  const id =
    typeof incoming === 'string' && /^[A-Za-z0-9-]{8,64}$/.test(incoming)
      ? incoming
      : `req_${Math.random().toString(36).slice(2, 10)}`;
  req.id = id;
  res.set('X-Request-Id', id);
  next();
}

export function securityHeaders(req, res, next) {
  res.set({
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'no-referrer',
    'Content-Security-Policy':
      "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
  });
  next();
}

export function requestLogger(logger = console) {
  return (req, res, next) => {
    const startedAt = process.hrtime.bigint();
    res.on('finish', () => {
      const durationMs = Number(process.hrtime.bigint() - startedAt) / 1e6;
      logger.log(
        `${req.method} ${req.originalUrl} ${res.statusCode} ${durationMs.toFixed(1)}ms [${req.id}]`,
      );
    });
    next();
  };
}
