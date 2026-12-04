import { randomUUID } from 'node:crypto';
import { HttpError } from '../errors.js';
import { validateDocumentPayload } from '../middleware/validation.js';

/**
 * Coordinates persistence (SQLite) and the in-memory search index so that both
 * stay consistent on every write. All operations are synchronous because
 * better-sqlite3 is synchronous; this also removes any interleaving risk
 * between the database write and the index update.
 */
export function createDocumentsService({ repository, index }) {
  function ensureNameIsAvailable(name, excludedId = null) {
    const existing = repository.getByName(name);
    if (existing && existing.id !== excludedId) {
      throw HttpError.conflict(
        'DUPLICATE_DOCUMENT',
        `A document named "${existing.name}" already exists.`,
        [{ field: 'name', message: 'Name must be unique.', existingId: existing.id }],
      );
    }
  }

  function getByIdOrThrow(id) {
    const document = repository.getById(id);
    if (!document) {
      throw HttpError.notFound(
        'DOCUMENT_NOT_FOUND',
        `No document exists with id "${id}".`,
      );
    }
    return document;
  }

  return {
    getById(id) {
      return getByIdOrThrow(id);
    },

    list(params) {
      return {
        items: repository.list(params),
        total: repository.count(params.category),
      };
    },

    count(category) {
      return repository.count(category);
    },

    categories() {
      return repository.categories();
    },

    create(payload) {
      const cleaned = validateDocumentPayload(payload);
      ensureNameIsAvailable(cleaned.name);

      const now = new Date().toISOString();
      const document = repository.create({
        id: randomUUID(),
        ...cleaned,
        createdAt: now,
        updatedAt: now,
      });

      index.add(document);
      return document;
    },

    replace(id, payload) {
      const existing = getByIdOrThrow(id);
      const cleaned = validateDocumentPayload(payload);
      ensureNameIsAvailable(cleaned.name, id);

      const updated = repository.update(id, {
        ...cleaned,
        updatedAt: new Date().toISOString(),
      });

      index.add(updated ?? existing);
      return updated;
    },

    patch(id, payload) {
      const existing = getByIdOrThrow(id);
      const cleaned = validateDocumentPayload(payload, { partial: true });

      const name = cleaned.name ?? existing.name;
      ensureNameIsAvailable(name, id);

      const updated = repository.update(id, {
        name,
        category: cleaned.category ?? existing.category,
        description: cleaned.description ?? existing.description,
        content: cleaned.content ?? existing.content,
        updatedAt: new Date().toISOString(),
      });

      index.add(updated);
      return updated;
    },

    remove(id) {
      const existing = getByIdOrThrow(id);
      repository.remove(id);
      index.remove(id);
      return existing;
    },
  };
}
