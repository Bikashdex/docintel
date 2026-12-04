/**
 * Application-level HTTP error. The error handler middleware serialises these
 * into a stable JSON envelope: { error: { code, message, details? } }.
 */
export class HttpError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
    this.code = code;
    if (details !== undefined) this.details = details;
  }

  static badRequest(code, message, details) {
    return new HttpError(400, code, message, details);
  }

  static notFound(code, message) {
    return new HttpError(404, code, message);
  }

  static conflict(code, message, details) {
    return new HttpError(409, code, message, details);
  }

  static unprocessable(code, message, details) {
    return new HttpError(422, code, message, details);
  }
}
