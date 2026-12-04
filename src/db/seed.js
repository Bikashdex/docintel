import { randomUUID } from 'node:crypto';
import { createDocumentsRepository } from './documents.repository.js';
import { SAMPLE_DOCUMENTS } from '../data/sample-documents.js';
import { validateDocumentPayload } from '../middleware/validation.js';

/**
 * Seeds the fictional sample corpus.
 * - default: inserts only when the table is empty (idempotent, safe on startup)
 * - reset: wipes all documents first
 *
 * Seed rows pass through the same validation as API writes, so the sample data
 * can never bypass the rules the API enforces.
 */
export function seedDatabase(db, { reset = false } = {}) {
  const repository = createDocumentsRepository(db);
  const existingCount = repository.count();

  if (existingCount > 0 && !reset) {
    return { inserted: 0, skipped: true, total: existingCount, reset: false };
  }

  const insertAll = db.transaction(() => {
    if (reset) repository.deleteAll();

    for (const sample of SAMPLE_DOCUMENTS) {
      const { createdAt, updatedAt, ...fields } = sample;
      const cleaned = validateDocumentPayload(fields);
      const timestamp = createdAt ?? new Date().toISOString();

      repository.create({
        id: randomUUID(),
        ...cleaned,
        createdAt: timestamp,
        updatedAt: updatedAt ?? timestamp,
      });
    }
  });

  insertAll();

  return {
    inserted: SAMPLE_DOCUMENTS.length,
    skipped: false,
    total: SAMPLE_DOCUMENTS.length,
    reset,
  };
}
