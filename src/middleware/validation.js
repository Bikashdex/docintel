import { HttpError } from '../errors.js';

const CONTROL_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const FIELD_RULES = {
  name: { minLength: 3, maxLength: 120, multiline: false },
  category: { minLength: 2, maxLength: 50, multiline: false },
  description: { minLength: 10, maxLength: 600, multiline: false },
  content: { minLength: 20, maxLength: 20_000, multiline: true },
};

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function collapseWhitespace(value) {
  return value.replace(/\s+/g, ' ');
}

/**
 * Validates and normalises a document payload.
 * - full writes (POST/PUT) require all four fields
 * - partial writes (PATCH) require at least one known field
 * Unknown fields are rejected so typos surface as errors instead of being ignored.
 */
export function validateDocumentPayload(body, { partial = false } = {}) {
  if (!isPlainObject(body)) {
    throw HttpError.badRequest(
      'INVALID_BODY',
      'Request body must be a JSON object with document fields.',
    );
  }

  const errors = [];

  for (const key of Object.keys(body)) {
    if (!Object.hasOwn(FIELD_RULES, key)) {
      errors.push({ field: key, message: 'Unknown field. Allowed fields: name, category, description, content.' });
    }
  }

  const cleaned = {};

  for (const [field, rule] of Object.entries(FIELD_RULES)) {
    const raw = body[field];

    if (raw === undefined) {
      if (!partial) errors.push({ field, message: 'Field is required.' });
      continue;
    }

    if (typeof raw !== 'string') {
      errors.push({ field, message: 'Must be a string.' });
      continue;
    }

    const value = rule.multiline
      ? raw.trim()
      : collapseWhitespace(raw.trim());

    if (value.length < rule.minLength) {
      errors.push({ field, message: `Must be at least ${rule.minLength} characters.` });
    } else if (value.length > rule.maxLength) {
      errors.push({ field, message: `Must be at most ${rule.maxLength} characters.` });
    } else if (CONTROL_CHARS.test(value)) {
      errors.push({ field, message: 'Contains unsupported control characters.' });
    } else {
      cleaned[field] = value;
    }
  }

  if (errors.length > 0) {
    throw HttpError.badRequest(
      'VALIDATION_ERROR',
      'One or more fields are invalid.',
      errors,
    );
  }

  if (partial && Object.keys(cleaned).length === 0) {
    throw HttpError.badRequest(
      'EMPTY_UPDATE',
      'Provide at least one field to update: name, category, description or content.',
    );
  }

  return cleaned;
}

export function parseDocumentId(id) {
  if (typeof id !== 'string' || !UUID_PATTERN.test(id)) {
    throw HttpError.badRequest(
      'INVALID_DOCUMENT_ID',
      'Document id must be a UUID (for example: 3f4c1e6a-2b1d-4c8e-9a7f-0d2b6c5e1f3a).',
    );
  }
  return id;
}

function parseInteger(value, { field, fallback, min, max }) {
  if (value === undefined || value === null || value === '') return fallback;
  const text = typeof value === 'number' ? String(value) : value;
  if (typeof text !== 'string' || !/^\d+$/.test(text.trim())) {
    throw HttpError.badRequest('INVALID_PARAMETER', `"${field}" must be a non-negative integer.`, [
      { field, message: 'Must be a non-negative integer.' },
    ]);
  }
  const parsed = Number.parseInt(text, 10);
  if (parsed < min || parsed > max) {
    throw HttpError.badRequest(
      'INVALID_PARAMETER',
      `"${field}" must be between ${min} and ${max}.`,
      [{ field, message: `Must be between ${min} and ${max}.` }],
    );
  }
  return parsed;
}

function parseCategory(value) {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string') {
    throw HttpError.badRequest('INVALID_PARAMETER', '"category" must be a single string value.', [
      { field: 'category', message: 'Must be a single string value.' },
    ]);
  }
  const trimmed = collapseWhitespace(value.trim());
  if (trimmed === '') return null;
  if (trimmed.length > FIELD_RULES.category.maxLength) {
    throw HttpError.badRequest(
      'INVALID_PARAMETER',
      `"category" must be at most ${FIELD_RULES.category.maxLength} characters.`,
    );
  }
  return trimmed;
}

function parseQueryText(value, { maxLength, field = 'q' }) {
  if (value === undefined || value === null) {
    throw HttpError.badRequest('EMPTY_QUERY', `"${field}" is required.`);
  }
  if (typeof value !== 'string') {
    throw HttpError.badRequest('INVALID_PARAMETER', `"${field}" must be a string.`);
  }
  const text = collapseWhitespace(value.trim());
  if (text === '') {
    throw HttpError.badRequest('EMPTY_QUERY', `"${field}" must not be empty.`);
  }
  if (text.length < 2) {
    throw HttpError.badRequest('QUERY_TOO_SHORT', 'Query must be at least 2 characters long.');
  }
  if (text.length > maxLength) {
    throw HttpError.badRequest('QUERY_TOO_LONG', `Query must be at most ${maxLength} characters long.`);
  }
  return text;
}

export function parseListParams(query = {}) {
  return {
    limit: parseInteger(query.limit, { field: 'limit', fallback: 20, min: 1, max: 100 }),
    offset: parseInteger(query.offset, { field: 'offset', fallback: 0, min: 0, max: 100_000 }),
    category: parseCategory(query.category),
  };
}

export function parseSearchParams(query = {}) {
  return {
    q: parseQueryText(query.q, { maxLength: 300 }),
    limit: parseInteger(query.limit, { field: 'limit', fallback: 10, min: 1, max: 50 }),
    category: parseCategory(query.category),
  };
}

export function parseQuestionPayload(body) {
  if (!isPlainObject(body)) {
    throw HttpError.badRequest(
      'INVALID_BODY',
      'Request body must be a JSON object: { "query": "..." }',
    );
  }

  const allowed = new Set(['query', 'limit', 'category']);
  const unknown = Object.keys(body).filter((key) => !allowed.has(key));
  if (unknown.length > 0) {
    throw HttpError.badRequest('VALIDATION_ERROR', 'Request contains unknown fields.', [
      ...unknown.map((field) => ({ field, message: 'Unknown field. Allowed fields: query, limit, category.' })),
    ]);
  }

  return {
    query: parseQueryText(body.query, { maxLength: 500, field: 'query' }),
    limit: parseInteger(body.limit, { field: 'limit', fallback: 10, min: 1, max: 50 }),
    category: parseCategory(body.category),
  };
}
