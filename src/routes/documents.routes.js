import express from 'express';
import {
  parseDocumentId,
  parseListParams,
  parseSearchParams,
} from '../middleware/validation.js';

export function createDocumentsRouter({ documentsService, searchService }) {
  const router = express.Router();

  router.get('/', (req, res) => {
    const { limit, offset, category } = parseListParams(req.query);
    const { items, total } = documentsService.list({ limit, offset, category });

    res.json({
      items,
      pagination: {
        limit,
        offset,
        total,
        hasMore: offset + items.length < total,
      },
      filters: { category },
    });
  });

  router.get('/search', (req, res) => {
    const { q, limit, category } = parseSearchParams(req.query);
    res.json(searchService.keywordSearch(q, { limit, category }));
  });

  router.get('/:id', (req, res) => {
    const id = parseDocumentId(req.params.id);
    res.json(documentsService.getById(id));
  });

  router.post('/', (req, res) => {
    const document = documentsService.create(req.body);
    res
      .status(201)
      .location(`${req.baseUrl}/${document.id}`)
      .json(document);
  });

  router.put('/:id', (req, res) => {
    const id = parseDocumentId(req.params.id);
    res.json(documentsService.replace(id, req.body));
  });

  router.patch('/:id', (req, res) => {
    const id = parseDocumentId(req.params.id);
    res.json(documentsService.patch(id, req.body));
  });

  router.delete('/:id', (req, res) => {
    const id = parseDocumentId(req.params.id);
    documentsService.remove(id);
    res.status(204).end();
  });

  return router;
}
