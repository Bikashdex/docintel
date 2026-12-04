import express from 'express';

export function createMetaRouter({ documentsService, index, startedAt }) {
  const router = express.Router();

  router.get('/health', (req, res) => {
    res.json({
      status: 'ok',
      timestamp: new Date().toISOString(),
      uptimeSeconds: Math.round((Date.now() - startedAt) / 1000),
      documentCount: documentsService.count(),
      indexTerms: index.termCount,
    });
  });

  router.get('/categories', (req, res) => {
    res.json({ categories: documentsService.categories() });
  });

  return router;
}
