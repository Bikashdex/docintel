import express from 'express';
import { parseQuestionPayload } from '../middleware/validation.js';

export function createSearchRouter({ searchService }) {
  const router = express.Router();

  router.post('/query', (req, res) => {
    const { query, limit, category } = parseQuestionPayload(req.body);
    res.json(searchService.answerQuestion(query, { limit, category }));
  });

  return router;
}
