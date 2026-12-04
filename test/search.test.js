import test from 'node:test';
import assert from 'node:assert/strict';
import { SearchIndex, containsSequence } from '../src/search/index.js';
import { analyzeQuery, createSearchService } from '../src/search/search.service.js';

function makeDocument({ id, name, category = 'General', description = '', content = '' }) {
  const now = '2026-01-01T00:00:00.000Z';
  return { id, name, category, description, content, createdAt: now, updatedAt: now };
}

function primaryTerms(query) {
  return analyzeQuery(query).terms;
}

test('analyzeQuery removes question framing and keeps content words', () => {
  const analysis = analyzeQuery('Where can I find information about database design?');
  assert.deepEqual(
    analysis.primary.map((entry) => entry.surface),
    ['database', 'design'],
  );
  // Expansions are added, but never duplicate a primary term.
  const allTerms = analysis.terms.map((entry) => entry.term);
  assert.equal(new Set(allTerms).size, allTerms.length);
});

test('title and description matches outrank a single passing mention', () => {
  const index = new SearchIndex();

  index.add(
    makeDocument({
      id: 'focused',
      name: 'Vector Search Engineering',
      description: 'Designing vector indexes for fast retrieval.',
      content: 'Practical notes about embedding storage and retrieval quality.',
    }),
  );
  index.add(
    makeDocument({
      id: 'diluted',
      name: 'Miscellaneous Team Notes',
      description: 'An assortment of unrelated notes about planning and hiring.',
      content:
        'A vector search system stores embeddings and retrieves neighbours. ' +
        'This note also covers scheduling, budgets, onboarding, coffee supplies and ' +
        'many other unrelated topics that dilute the signal across a long document.',
    }),
  );

  const { results } = index.search(primaryTerms('vector search'));
  assert.equal(results[0].document.id, 'focused');
  assert.ok(results[0].score > results[1].score);
});

test('contiguous phrase bonus lifts otherwise equal documents', () => {
  const index = new SearchIndex();
  const sharedDescription = 'Neutral description with no query words at all.';

  index.add(
    makeDocument({
      id: 'phrase',
      name: 'Alpha Notes',
      description: sharedDescription,
      content: 'database design database design database design',
    }),
  );
  index.add(
    makeDocument({
      id: 'scattered',
      name: 'Bravo Notes',
      description: sharedDescription,
      content: 'design design design database database database',
    }),
  );

  const { results } = index.search(primaryTerms('database design'));
  assert.equal(results[0].document.id, 'phrase');
  assert.equal(results[0].phraseMatch, 'content');
  assert.ok(results[0].score > results[1].score);
});

test('category filter restricts candidates case-insensitively', () => {
  const index = new SearchIndex();
  index.add(makeDocument({ id: 'db', name: 'Database Handbook', category: 'Databases', description: 'All about databases.', content: 'Database indexes and storage.' }));
  index.add(makeDocument({ id: 'api', name: 'Database-backed APIs', category: 'API Design', description: 'APIs that use databases.', content: 'Database access patterns for services.' }));

  const filtered = index.search(primaryTerms('database'), { category: 'databases' });
  assert.equal(filtered.totalMatches, 1);
  assert.equal(filtered.results[0].document.id, 'db');

  const unfiltered = index.search(primaryTerms('database'));
  assert.equal(unfiltered.totalMatches, 2);
});

test('documents can be updated and removed without stale index entries', () => {
  const index = new SearchIndex();
  index.add(makeDocument({ id: 'doc', name: 'Parquet Layouts', description: 'Columnar storage notes.', content: 'Parquet files store columnar data efficiently.' }));

  assert.equal(index.search(primaryTerms('parquet')).totalMatches, 1);

  index.add(makeDocument({ id: 'doc', name: 'Avro Schemas', description: 'Row-based storage notes.', content: 'Avro files store row-oriented records.' }));

  assert.equal(index.search(primaryTerms('parquet')).totalMatches, 0);
  assert.equal(index.search(primaryTerms('avro')).totalMatches, 1);
  assert.equal(index.size, 1);

  assert.equal(index.remove('doc'), true);
  assert.equal(index.size, 0);
  assert.equal(index.termCount, 0);
  assert.equal(index.search(primaryTerms('avro')).totalMatches, 0);
});

test('suggestions correct common typos from document titles', () => {
  const index = new SearchIndex();
  index.add(makeDocument({ id: 'a', name: 'Database Design Handbook', description: 'Schema guidance.', content: 'Normalization notes.' }));

  const suggestions = index.suggest(['databse']);
  assert.ok(suggestions.includes('database'));
  assert.ok(suggestions.length <= 5);
});

test('containsSequence detects contiguous token runs', () => {
  assert.equal(containsSequence(['a', 'b', 'c'], ['b', 'c']), true);
  assert.equal(containsSequence(['a', 'b', 'c'], ['c', 'b']), false);
  assert.equal(containsSequence(['a'], []), false);
});

test('search service returns the required result fields and explanation', () => {
  const index = new SearchIndex();
  index.add(
    makeDocument({
      id: 'search-doc',
      name: 'Text Search and Ranking',
      category: 'Search',
      description: 'How inverted indexes rank documents.',
      content: 'Inverted indexes, BM25 scoring and phrase matching explained in detail.',
    }),
  );
  index.add(
    makeDocument({
      id: 'other',
      name: 'Unrelated Topic',
      category: 'Other',
      description: 'Nothing about retrieval here.',
      content: 'A document about general productivity habits and scheduling.',
    }),
  );

  const service = createSearchService({ index });
  const response = service.keywordSearch('inverted index', { limit: 10 });

  assert.equal(response.mode, 'keyword');
  assert.equal(response.resultCount, 1);
  const [result] = response.results;
  assert.equal(result.name, 'Text Search and Ranking');
  assert.equal(result.category, 'Search');
  assert.ok(result.description.length > 0);
  assert.ok(result.relevanceScore > 0);
  assert.equal(result.relevancePercent, 100);
  assert.ok(Array.isArray(result.matchedTerms));
  assert.ok(result.snippet.length > 0);
});

test('natural-language answers include reasoning and handle zero results', () => {
  const index = new SearchIndex();
  index.add(
    makeDocument({
      id: 'db',
      name: 'Relational Database Design',
      category: 'Databases',
      description: 'Normalization and keys for relational schemas.',
      content: 'Database design covers normalization, primary keys and foreign keys.',
    }),
  );

  const service = createSearchService({ index });

  const answer = service.answerQuestion('Where can I learn about database design?');
  assert.equal(answer.intent, 'informational');
  assert.equal(answer.resultCount, 1);
  assert.match(answer.answer, /Relational Database Design/);
  assert.match(answer.results[0].whyRelevant, /Matched/);

  const empty = service.answerQuestion('What about quantum canoe racing?');
  assert.equal(empty.resultCount, 0);
  assert.ok(empty.answer.length > 0);
  assert.ok(Array.isArray(empty.suggestions));
});
