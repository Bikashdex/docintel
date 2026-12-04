import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { openDatabase } from '../src/db/connection.js';
import { seedDatabase } from '../src/db/seed.js';
import { createApp } from '../src/app.js';

let db;
let server;
let baseUrl;

before(async () => {
  db = openDatabase(':memory:');
  seedDatabase(db);

  const app = createApp({
    db,
    config: { logRequests: false, publicDir: 'test/no-such-public-dir' },
    logger: { log() {}, error() {} },
  });

  await new Promise((resolve, reject) => {
    server = app.listen(0, '127.0.0.1', resolve);
    server.once('error', reject);
  });
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
  db.close();
});

async function request(method, path, { body, headers } = {}) {
  const hasJsonBody = body !== undefined;
  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      ...(hasJsonBody ? { 'Content-Type': 'application/json' } : {}),
      ...headers,
    },
    body: hasJsonBody && typeof body !== 'string' ? JSON.stringify(body) : body,
  });

  const data = response.status === 204 ? null : await response.json().catch(() => null);
  return { response, data };
}

const validPayload = {
  name: 'Columnar Storage Deep Dive',
  category: 'Data Engineering',
  description: 'Compression and encoding strategies for columnar formats.',
  content: 'Parquet and ORC store columns with dictionary and run-length encoding.',
};

/* ---------- Read-only behaviour ---------- */

test('health endpoint reports document and index state', async () => {
  const { response, data } = await request('GET', '/api/health');

  assert.equal(response.status, 200);
  assert.equal(data.status, 'ok');
  assert.equal(data.documentCount, 15);
  assert.ok(data.indexTerms > 0);
  assert.ok(response.headers.get('x-request-id'));
  assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
});

test('document listing supports pagination and categories', async () => {
  const page = await request('GET', '/api/documents?limit=5');
  assert.equal(page.response.status, 200);
  assert.equal(page.data.items.length, 5);
  assert.equal(page.data.pagination.total, 15);
  assert.equal(page.data.pagination.hasMore, true);

  const categories = await request('GET', '/api/categories');
  assert.equal(categories.response.status, 200);
  const databases = categories.data.categories.find((entry) => entry.name === 'Databases');
  assert.equal(databases.documentCount, 2);
});

test('keyword search ranks the most relevant document first', async () => {
  const { response, data } = await request('GET', '/api/documents/search?q=database');

  assert.equal(response.status, 200);
  assert.equal(data.mode, 'keyword');
  assert.ok(data.totalMatches >= 2);
  assert.equal(data.results[0].name, 'Relational Database Design Fundamentals');
  assert.equal(data.results[0].relevancePercent, 100);

  for (let index = 0; index < data.results.length; index += 1) {
    const result = data.results[index];
    assert.ok(result.name.length > 0);
    assert.ok(result.category.length > 0);
    assert.ok(result.description.length > 0);
    assert.ok(result.relevanceScore > 0);
    if (index > 0) {
      assert.ok(data.results[index - 1].relevanceScore >= result.relevanceScore);
    }
  }
});

test('a distinctive term returns exactly one document', async () => {
  const { data } = await request('GET', '/api/documents/search?q=kubernetes');

  assert.equal(data.totalMatches, 1);
  assert.equal(data.results[0].name, 'Introduction to Kubernetes');
});

test('an unknown topic returns an empty result with guidance', async () => {
  const { response, data } = await request('GET', '/api/documents/search?q=quantum%20canoe');

  assert.equal(response.status, 200);
  assert.equal(data.totalMatches, 0);
  assert.equal(data.resultCount, 0);
  assert.ok(Array.isArray(data.suggestions));
  assert.match(data.note, /No documents matched/);
});

test('typos produce did-you-mean suggestions', async () => {
  const { data } = await request('GET', '/api/documents/search?q=databse');

  assert.equal(data.totalMatches, 0);
  assert.ok(data.suggestions.includes('database'));
});

test('category filter narrows search results case-insensitively', async () => {
  const { data } = await request(
    'GET',
    '/api/documents/search?q=database&category=databases',
  );

  assert.ok(data.totalMatches >= 1);
  for (const result of data.results) {
    assert.equal(result.category, 'Databases');
  }
});

test('search input is validated', async () => {
  const missing = await request('GET', '/api/documents/search');
  assert.equal(missing.response.status, 400);
  assert.equal(missing.data.error.code, 'EMPTY_QUERY');

  const whitespace = await request('GET', '/api/documents/search?q=%20%20');
  assert.equal(whitespace.response.status, 400);
  assert.equal(whitespace.data.error.code, 'EMPTY_QUERY');

  const tooShort = await request('GET', '/api/documents/search?q=a');
  assert.equal(tooShort.response.status, 400);
  assert.equal(tooShort.data.error.code, 'QUERY_TOO_SHORT');

  const stopwordsOnly = await request('GET', '/api/documents/search?q=the%20and%20of');
  assert.equal(stopwordsOnly.response.status, 200);
  assert.equal(stopwordsOnly.data.resultCount, 0);
  assert.ok(stopwordsOnly.data.note);

  const badLimit = await request('GET', '/api/documents/search?q=database&limit=0');
  assert.equal(badLimit.response.status, 400);
  assert.equal(badLimit.data.error.code, 'INVALID_PARAMETER');
});

test('natural-language endpoint retrieves, ranks and explains', async () => {
  const { response, data } = await request('POST', '/api/search/query', {
    body: { query: 'Where can I find information about database design?' },
  });

  assert.equal(response.status, 200);
  assert.equal(data.mode, 'natural-language');
  assert.equal(data.intent, 'informational');
  assert.equal(data.results[0].name, 'Relational Database Design Fundamentals');
  assert.match(data.answer, /Relational Database Design Fundamentals/);
  assert.match(data.results[0].whyRelevant, /Matched/);
  assert.ok(data.results[0].snippet.length > 0);
  assert.ok(data.interpreted.searchTerms.length > 0);
});

test('natural-language payload is validated', async () => {
  const missingQuery = await request('POST', '/api/search/query', { body: {} });
  assert.equal(missingQuery.response.status, 400);
  assert.equal(missingQuery.data.error.code, 'EMPTY_QUERY');

  const unknownField = await request('POST', '/api/search/query', {
    body: { query: 'database', unexpected: true },
  });
  assert.equal(unknownField.response.status, 400);
  assert.equal(unknownField.data.error.code, 'VALIDATION_ERROR');

  const notAnObject = await request('POST', '/api/search/query', { body: [] });
  assert.equal(notAnObject.response.status, 400);
  assert.equal(notAnObject.data.error.code, 'INVALID_BODY');
});

test('malformed JSON is reported as a client error', async () => {
  const { response, data } = await request('POST', '/api/search/query', {
    body: '{ "query": "database", ',
  });

  assert.equal(response.status, 400);
  assert.equal(data.error.code, 'INVALID_JSON');
});

test('unknown routes return a JSON 404', async () => {
  const { response, data } = await request('GET', '/api/does-not-exist');

  assert.equal(response.status, 404);
  assert.equal(data.error.code, 'ROUTE_NOT_FOUND');
});

test('assignment shorthand routes are supported', async () => {
  const search = await request('GET', '/documents/search?q=kubernetes');
  assert.equal(search.response.status, 200);
  assert.equal(search.data.results[0].name, 'Introduction to Kubernetes');

  const question = await request('POST', '/search/query', {
    body: { query: 'How do I secure an API?' },
  });
  assert.equal(question.response.status, 200);
  assert.equal(question.data.mode, 'natural-language');
});

/* ---------- Write behaviour ---------- */

test('document validation rejects missing and unknown fields', async () => {
  const empty = await request('POST', '/api/documents', { body: {} });
  assert.equal(empty.response.status, 400);
  assert.equal(empty.data.error.code, 'VALIDATION_ERROR');
  assert.equal(empty.data.error.details.length, 4);

  const unknown = await request('POST', '/api/documents', {
    body: { ...validPayload, owner: 'me' },
  });
  assert.equal(unknown.response.status, 400);
  assert.ok(unknown.data.error.details.some((detail) => detail.field === 'owner'));
});

test('document ids are validated before lookup', async () => {
  const malformed = await request('GET', '/api/documents/not-a-uuid');
  assert.equal(malformed.response.status, 400);
  assert.equal(malformed.data.error.code, 'INVALID_DOCUMENT_ID');

  const missing = await request('GET', '/api/documents/00000000-0000-4000-8000-000000000000');
  assert.equal(missing.response.status, 404);
  assert.equal(missing.data.error.code, 'DOCUMENT_NOT_FOUND');
});

test('partial updates require at least one field', async () => {
  const list = await request('GET', '/api/documents?limit=1');
  const id = list.data.items[0].id;

  const emptyPatch = await request('PATCH', `/api/documents/${id}`, { body: {} });
  assert.equal(emptyPatch.response.status, 400);
  assert.equal(emptyPatch.data.error.code, 'EMPTY_UPDATE');
});

test('full CRUD lifecycle keeps the search index in sync', async () => {
  const created = await request('POST', '/api/documents', { body: validPayload });
  assert.equal(created.response.status, 201);

  const id = created.data.id;
  assert.equal(created.data.name, validPayload.name);
  assert.match(
    created.response.headers.get('location'),
    new RegExp(`/api/documents/${id}$`),
  );

  const fetched = await request('GET', `/api/documents/${id}`);
  assert.equal(fetched.response.status, 200);
  assert.equal(fetched.data.content, validPayload.content);

  const searchable = await request('GET', '/api/documents/search?q=parquet');
  assert.equal(searchable.data.results[0].id, id);

  const patched = await request('PATCH', `/api/documents/${id}`, {
    body: { description: 'Updated description of columnar encodings.' },
  });
  assert.equal(patched.response.status, 200);
  assert.equal(patched.data.description, 'Updated description of columnar encodings.');
  assert.equal(patched.data.content, validPayload.content);

  const replaced = await request('PUT', `/api/documents/${id}`, {
    body: {
      ...validPayload,
      name: 'Columnar Storage Field Guide',
      description: 'A replacement version focused on encoding efficiency.',
      content: 'Dictionary encoding and run-length encoding reduce storage for repeated values.',
    },
  });
  assert.equal(replaced.response.status, 200);
  assert.equal(replaced.data.name, 'Columnar Storage Field Guide');

  const duplicate = await request('POST', '/api/documents', {
    body: { ...validPayload, name: 'columnar storage field guide' },
  });
  assert.equal(duplicate.response.status, 409);
  assert.equal(duplicate.data.error.code, 'DUPLICATE_DOCUMENT');
  assert.equal(duplicate.data.error.details[0].field, 'name');

  const removed = await request('DELETE', `/api/documents/${id}`);
  assert.equal(removed.response.status, 204);

  const missing = await request('GET', `/api/documents/${id}`);
  assert.equal(missing.response.status, 404);

  const stale = await request('GET', '/api/documents/search?q=parquet');
  assert.equal(stale.data.totalMatches, 0);
});
