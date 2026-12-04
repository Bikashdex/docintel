import test from 'node:test';
import assert from 'node:assert/strict';
import {
  tokenize,
  stem,
  splitWords,
  isStopword,
  isSearchableWord,
} from '../src/search/tokenizer.js';
import { expandTerm } from '../src/search/expansions.js';

test('tokenize lowercases, removes stopwords and short tokens', () => {
  assert.deepEqual(tokenize('The database is a great database'), [
    'database',
    'great',
    'database',
  ]);
});

test('tokenize strips diacritics and punctuation', () => {
  assert.deepEqual(splitWords('Café, résumé and naïve!'), ['cafe', 'resume', 'and', 'naive']);
  assert.deepEqual(tokenize('Café résumé'), ['cafe', 'resume']);
});

test('stopword detection', () => {
  assert.equal(isStopword('about'), true);
  assert.equal(isStopword('database'), false);
  assert.equal(isSearchableWord('a'), false);
  assert.equal(isSearchableWord('database'), true);
});

test('stemmer handles common plural and gerund forms', () => {
  assert.equal(stem('databases'), 'database');
  assert.equal(stem('indexes'), 'index');
  assert.equal(stem('queries'), 'query');
  assert.equal(stem('classes'), 'class');
  assert.equal(stem('searching'), 'search');
  assert.equal(stem('designed'), 'design');
  assert.equal(stem('running'), 'run');
});

test('stemmer avoids over-stemming short words', () => {
  assert.equal(stem('string'), 'string');
  assert.equal(stem('thing'), 'thing');
  assert.equal(stem('analysis'), 'analysis');
  assert.equal(stem('status'), 'status');
  assert.equal(stem('is'), 'is');
});

test('thesaurus expands related terms with a lower weight', () => {
  const expansions = expandTerm('db');
  const terms = expansions.map((entry) => entry.term);

  assert.ok(terms.includes('database'));
  assert.ok(terms.includes('sql'));
  assert.ok(!terms.includes('db'));
  for (const entry of expansions) {
    assert.ok(entry.weight > 0 && entry.weight < 1);
  }
});

test('thesaurus expands abbreviations into component terms', () => {
  const terms = expandTerm('ml').map((entry) => entry.term);
  assert.ok(terms.includes('machine'));
  assert.ok(terms.includes('learn'));
});
