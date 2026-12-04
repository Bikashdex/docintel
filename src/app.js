import path from 'node:path';
import express from 'express';
import { PROJECT_ROOT } from './config.js';
import { createDocumentsRepository } from './db/documents.repository.js';
import { SearchIndex } from './search/index.js';
import { createDocumentsService } from './services/documents.service.js';
import { createSearchService } from './search/search.service.js';
import { createDocumentsRouter } from './routes/documents.routes.js';
import { createSearchRouter } from './routes/search.routes.js';
import { createMetaRouter } from './routes/meta.routes.js';
import {
  requestContext,
  securityHeaders,
  requestLogger,
} from './middleware/request.js';
import { errorHandler, notFoundHandler } from './middleware/error-handler.js';

/**
 * Builds the Express application from an open database handle. Kept as a factory
 * so tests can mount the same app on an in-memory database on an ephemeral port.
 */
export function createApp({ db, config = {}, logger = console }) {
  const startedAt = Date.now();

  const repository = createDocumentsRepository(db);
  const index = new SearchIndex();
  for (const document of repository.all()) {
    index.add(document);
  }

  const documentsService = createDocumentsService({ repository, index });
  const searchService = createSearchService({ index });

  const app = express();
  app.disable('x-powered-by');

  app.locals.repository = repository;
  app.locals.index = index;
  app.locals.documentsService = documentsService;

  app.use(requestContext);
  app.use(securityHeaders);
  if (config.logRequests !== false) {
    app.use(requestLogger(logger));
  }
  app.use(express.json({ limit: '256kb' }));
  app.use(
    express.static(config.publicDir ?? path.join(PROJECT_ROOT, 'public'), {
      etag: true,
      maxAge: 0,
    }),
  );

  const documentsRouter = createDocumentsRouter({ documentsService, searchService });
  const searchRouter = createSearchRouter({ searchService });
  const metaRouter = createMetaRouter({ documentsService, index, startedAt });

  app.use('/api/documents', documentsRouter);
  app.use('/api/search', searchRouter);
  app.use('/api', metaRouter);

  // Convenience aliases so the assignment's shorthand paths work verbatim:
  // GET /documents/search?q=database, POST /search/query, /documents/:id, ...
  app.use('/documents', documentsRouter);
  app.use('/search', searchRouter);

  app.use(notFoundHandler);
  app.use(errorHandler(logger));

  return app;
}
