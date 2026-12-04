# DocIntel — Document Intelligence & Search

A small, complete document management and retrieval system built for the Fracaso Smart Tech
technical assignment. It stores documents in SQLite, exposes a CRUD + search REST API, ranks
results with a hand-written **BM25** engine, answers natural-language questions with
**explainable relevance reasoning**, and ships a zero-build browser UI.

Everything here is original work: 15 fictional documents, no proprietary data, no scaffolding
generators.

**Stack:** Node.js 20+ · Express · SQLite (`better-sqlite3`) · vanilla JS UI · `node:test`

---

## Table of contents

1. [Quick start](#quick-start)
2. [How the requirements are covered](#how-the-requirements-are-covered)
3. [Technology choices and why](#technology-choices-and-why)
4. [Architecture](#architecture)
5. [Database design](#database-design)
6. [API reference](#api-reference)
7. [Search and ranking](#search-and-ranking)
8. [Natural-language query handling](#natural-language-query-handling)
9. [Sample data and designed scenarios](#sample-data-and-designed-scenarios)
10. [Error handling and edge cases](#error-handling-and-edge-cases)
11. [Testing](#testing)
12. [Assumptions](#assumptions)
13. [Known limitations](#known-limitations)
14. [What I would improve with more time](#what-i-would-improve-with-more-time)
15. [Three-minute walkthrough](#three-minute-walkthrough)

---

## Quick start

**Prerequisites:** Node.js **20 or newer** (tested on Node 25.1) and npm. No database server,
Docker or build step is required.

```bash
npm install
npm start
```

Open **http://localhost:3000**.

On first start the server creates `data/docintel.sqlite` and auto-seeds the 15 sample documents.
The UI offers keyword search, natural-language questions, ranked results, a document viewer and a
full document manager.

### Commands

| Command | What it does |
| --- | --- |
| `npm start` | Start the server (auto-seeds an empty database) |
| `npm run dev` | Start with `node --watch` (restarts on file changes) |
| `npm run seed` | Insert sample data only if the database is empty |
| `npm run seed:reset` | Wipe all documents and reseed the sample corpus |
| `npm test` | Run the full test suite (33 tests) |
| `npm run test:coverage` | Run tests with Node's built-in coverage report |

### Configuration

All configuration is optional environment variables:

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `3000` | HTTP port (`0` picks a free port) |
| `DB_FILE` | `data/docintel.sqlite` | SQLite file path (relative to project root) |
| `AUTO_SEED` | `true` | Seed sample data when the database is empty |
| `LOG_REQUESTS` | `true` | One structured line per request on stdout |
| `NODE_ENV` | `development` | Environment label |

> Windows note: `set PORT=4000` (CMD) or `$env:PORT=4000` (PowerShell) before `npm start`.

---

## How the requirements are covered

| Requirement | Implementation |
| --- | --- |
| 1. Document management (DB + CRUD) | SQLite `documents` table; full CRUD API; create/edit/delete in the UI |
| 2. Search API with ranking | `GET /api/documents/search?q=…` — BM25 over a field-weighted inverted index, relevance scores + explanations |
| 3. Natural-language query API | `POST /api/search/query` — question framing stripped, thesaurus expansion, ranked results, per-result “why relevant”, answer summary and suggestions |
| 4. Simple user interface | `public/` — keyword/question modes, ranked cards with score bars and highlights, document viewer, document manager |
| 5. Sample data (10–15 docs) | 15 fictional documents across 10 categories, shaped for single-hit, multi-hit and zero-hit queries |
| 6. Error handling | Typed error envelope with stable codes; validation, duplicates, invalid IDs, malformed JSON, DB failures, 404s, timeouts on the client |
| 7. Documentation | This README |

---

## Technology choices and why

**Node.js + Express (JavaScript, ESM, no build step).** The task is HTTP + JSON; Node keeps the
runtime single-language and the Express router makes the API structure explicit. I deliberately
avoided TypeScript/a framework scaffold: a reviewer can read every line without build tooling,
and there is no transpiled code between the repository and what runs. JSDoc-style comments cover
the non-obvious parts.

**SQLite via `better-sqlite3`.** The assignment allows any database; SQLite removes operational
setup (no server, no credentials) while still giving real relational constraints, transactions
and indexes. `better-sqlite3` is synchronous, fast and exposes prepared statements; its
synchronous nature also removes write/index interleaving risk (see below). A file-based database
also makes the project trivially runnable on a reviewer's machine.

**Hand-written BM25 inverted index in memory.** The brief explicitly asks for a *defined*
relevance approach rather than “documents containing the word”. SQLite FTS5 would have been the
easy route, but the interesting work — field weighting, phrase bonuses, explanations, tunable
parameters — belongs in application code here. The index is loaded from SQLite at startup and
kept in sync on every write, so SQLite remains the source of truth while queries stay fast.

**Vanilla HTML/CSS/JS UI.** React would add a toolchain for five screens. Vanilla ES modules are
enough for the scope, load instantly, and keep the focus on API and ranking quality.

**`node:test` + built-in `fetch` for tests.** No test framework dependency. The integration tests
mount the real Express app on an ephemeral port against an in-memory database, so they exercise
routing, validation and ranking exactly as a client would.

**Trade-off accepted:** an in-memory index is per-process. That is ideal for this scope (a single
node, small corpus) but would need shared storage or SQLite FTS5 if the API were scaled
horizontally — noted under [limitations](#known-limitations).

---

## Architecture

```
Browser (public/index.html + app.js + styles.css)
        │  fetch JSON
        ▼
Express app  (src/app.js)
 ├─ middleware        request id · security headers · logging · JSON parsing
 ├─ routes            /api/documents · /api/search · /api (health, categories)
 ├─ services
 │   ├─ documents.service   validates writes, keeps SQLite + index consistent
 │   └─ search.service      query analysis → ranking → explanations/snippets/suggestions
 ├─ search
 │   ├─ tokenizer           normalization · stopwords · conservative stemming
 │   ├─ expansions          curated domain thesaurus (query-side)
 │   └─ index               inverted index + BM25 + phrase bonus + suggestions
 └─ db
     ├─ connection         schema creation / pragmas / schema version
     ├─ documents.repository  prepared statements, row mapping
     └─ seed               idempotent sample data
```

**Request flows**

- *Search:* route → `search.service` → tokenize/expand → `SearchIndex.search` (postings lists →
  BM25 scores → phrase bonus → sort) → response with scores, matched terms, snippet, explanation.
- *Write:* route → `documents.service` → validation → SQLite transaction → in-memory index update
  → response. If SQLite rejects a write, the index is never touched; because both steps are
  synchronous in one event-loop turn there is no window where they disagree.
- *Startup:* open SQLite, apply idempotent schema, seed if empty, build the index from all rows,
  start listening, and shut down gracefully on SIGINT/SIGTERM.

### Project structure

```
src/
  app.js                     Express app factory (dependency-injected database)
  server.js                  process entry: config, seed, listen, graceful shutdown
  config.js                  environment parsing
  errors.js                  HttpError with status + stable code
  db/
    connection.js            open DB, pragmas, schema, schema version
    documents.repository.js  prepared statements + row mapping
    seed.js                  idempotent/reset seeding, uses real validation
  data/sample-documents.js   15 fictional documents
  search/
    tokenizer.js             normalization, stopwords, stemmer
    expansions.js            curated synonym groups + abbreviations
    index.js                 inverted index, BM25, phrase bonus, suggestions
    search.service.js        analysis, ranking orchestration, snippets, explanations
  services/documents.service.js
  middleware/
    validation.js            payload + query validation/normalization
    error-handler.js         JSON error envelope, SQLite error mapping
    request.js               request id, security headers, request logging
  routes/
    documents.routes.js      CRUD + keyword search
    search.routes.js         natural-language endpoint
    meta.routes.js           health + categories
public/                      zero-build UI
scripts/seed.js              CLI seeding
test/                        unit + integration tests
```

---

## Database design

```sql
CREATE TABLE IF NOT EXISTS documents (
  id          TEXT PRIMARY KEY,          -- UUID v4
  name        TEXT NOT NULL COLLATE NOCASE UNIQUE,
  category    TEXT NOT NULL,
  description TEXT NOT NULL,
  content     TEXT NOT NULL,
  created_at  TEXT NOT NULL,             -- ISO 8601 UTC
  updated_at  TEXT NOT NULL
);

CREATE INDEX idx_documents_category   ON documents (category COLLATE NOCASE);
CREATE INDEX idx_documents_updated_at ON documents (updated_at DESC);
```

**Decisions**

- **UUID primary key** — IDs are safe to expose in URLs and do not leak insertion order.
- **Unique, case-insensitive name** — document titles are the human identifier; “Report” and
  “report” would be confusing duplicates. Enforced in SQLite *and* pre-checked for a friendly
  409 error. The UI treats the name as the natural key.
- **Timestamps as ISO-8601 UTC strings** — sortable lexicographically, readable in JSON, no
  timezone ambiguity. `created_at` is immutable; `updated_at` changes on every write.
- **Free-form category** — the assignment treats category as a label, not a taxonomy. A separate
  categories table would add joins without behaviour. Category filtering is case-insensitive and
  indexed.
- **Description vs content separated** — the description is curated metadata used for cards and
  the result payload; content is the full text indexed for retrieval.
- **No soft deletes / versioning** — out of scope, and the assignment asks for basic CRUD.
- **Schema versioning hook** — `PRAGMA user_version` is set to 1 and checked on startup, so a
  future migration can refuse to run against a newer schema.

SQLite runs in WAL mode with a 5-second busy timeout and foreign keys enabled (for future
related tables). All multi-row seeding runs inside a transaction.

The in-memory search index is derived state: it is rebuilt from SQLite on each start and updated
synchronously on create/replace/patch/delete. No search state is persisted, so a crash cannot
leave the index half-written; at worst it is rebuilt on restart.

---

## API reference

Base URL: `http://localhost:3000`. Canonical routes are under `/api`; the assignment's shorthand
paths (`/documents/...`, `/search/query`) also work — the same routers are mounted at both.

All responses are JSON. Every response carries an `X-Request-Id` header; error bodies repeat it.

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/api/health` | Service status, uptime, document count, index term count |
| `GET` | `/api/categories` | Categories with document counts |
| `GET` | `/api/documents?limit=&offset=&category=` | Paginated list, newest updates first |
| `GET` | `/api/documents/:id` | Single document |
| `POST` | `/api/documents` | Create (201 + `Location`) |
| `PUT` | `/api/documents/:id` | Full replace |
| `PATCH` | `/api/documents/:id` | Partial update |
| `DELETE` | `/api/documents/:id` | Delete (204) |
| `GET` | `/api/documents/search?q=&category=&limit=` | Ranked keyword search |
| `POST` | `/api/search/query` | Natural-language question |

### Error envelope

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "One or more fields are invalid.",
    "details": [
      { "field": "name", "message": "Must be at least 3 characters." }
    ],
    "requestId": "req_1a2b3c4d"
  }
}
```

`details` is always an array of `{ field, message }`, which lets the UI highlight fields directly.

### Create a document

```bash
curl -X POST http://localhost:3000/api/documents \
  -H "Content-Type: application/json" \
  -d '{
    "name": "Vector Databases Explained",
    "category": "Databases",
    "description": "An overview of vector storage and nearest-neighbour retrieval.",
    "content": "Vector databases store high-dimensional embeddings and support approximate nearest-neighbour search."
  }'
```

```json
{
  "id": "7b5bc706-8ea2-4604-864d-44992c2e712a",
  "name": "Vector Databases Explained",
  "category": "Databases",
  "description": "An overview of vector storage and nearest-neighbour retrieval.",
  "content": "Vector databases store high-dimensional embeddings and support approximate nearest-neighbour search.",
  "createdAt": "2026-12-03T06:20:31.114Z",
  "updatedAt": "2026-12-03T06:20:31.114Z"
}
```

Fields are validated and normalized: whitespace is collapsed in `name`/`category`/`description`,
content is trimmed but keeps line breaks, control characters are rejected, and unknown fields
return `400` instead of being silently ignored.

### Keyword search

```bash
curl "http://localhost:3000/api/documents/search?q=database"
```

Abridged response (second result removed):

```json
{
  "query": "database",
  "mode": "keyword",
  "interpretedTerms": ["database"],
  "expandedTerms": [
    { "term": "db", "from": "database", "weight": 0.5 },
    { "term": "sql", "from": "database", "weight": 0.5 }
  ],
  "totalMatches": 5,
  "resultCount": 5,
  "tookMs": 0.4,
  "results": [
    {
      "id": "0322b46b-f109-484f-8f4a-6823503f4f98",
      "name": "Relational Database Design Fundamentals",
      "category": "Databases",
      "description": "A practical guide to database design: normalization, keys, relationships and when to denormalize.",
      "relevanceScore": 2.1097,
      "relevancePercent": 100,
      "matchedTermCount": 1,
      "matchedTerms": [
        {
          "term": "database",
          "occurrences": 6,
          "fields": ["name", "category", "description", "content"],
          "primary": true
        }
      ],
      "phraseMatch": null,
      "snippet": "…Good database design starts with understanding the data and the questions it must answer…",
      "highlights": ["database"],
      "whyRelevant": "Matched 1 of 1 search term. \"database\" appears 6 times in the title, category, description and content.",
      "createdAt": "2025-06-12T09:15:00.000Z",
      "updatedAt": "2025-09-02T14:20:00.000Z"
    }
  ]
}
```

Document IDs are generated on seed, so they differ between fresh databases; the examples below
show the shape of the response, not fixed IDs.

`relevanceScore` is the raw BM25 score (tunable, comparable within one corpus). `relevancePercent`
is normalized against the top result for display. Both are returned so a client can choose.

### Natural-language question

```bash
curl -X POST http://localhost:3000/api/search/query \
  -H "Content-Type: application/json" \
  -d '{"query": "Where can I find information about database design?"}'
```

Abridged response:

```json
{
  "query": "Where can I find information about database design?",
  "mode": "natural-language",
  "intent": "informational",
  "interpreted": {
    "searchTerms": ["database", "design"],
    "expandedTerms": [
      { "term": "db", "from": "database", "weight": 0.5 },
      { "term": "sql", "from": "database", "weight": 0.5 }
    ]
  },
  "answer": "Found 6 documents matching your question. The best match is \"Relational Database Design Fundamentals\" (Databases), covering \"database\" and \"design\". The complete phrase appears in the title.",
  "totalMatches": 6,
  "resultCount": 6,
  "tookMs": 1.1,
  "results": [
    {
      "name": "Relational Database Design Fundamentals",
      "category": "Databases",
      "relevanceScore": 5.2222,
      "relevancePercent": 100,
      "whyRelevant": "Matched 2 of 2 search terms. \"database\" appears 6 times in the title, category, description and content. The complete multi-word phrase appears in the title.",
      "phraseMatch": "name",
      "snippet": "…",
      "highlights": ["database", "design"]
    }
  ]
}
```

The response contains everything needed to understand *why* a document is relevant: the
interpreted terms, expansions, per-term occurrence counts and fields, phrase evidence, a
highlighted snippet, and a human answer.

Request bodies may also include `limit` (1–50) and `category`.

### Status codes used

`200` OK · `201` Created · `204` No Content · `400` validation/format errors ·
`404` unknown resource or route · `409` duplicate name · `413` payload > 256 KB ·
`415` non-UTF-8 body · `500` unexpected/database failure.

---

## Search and ranking

### Pipeline

```
raw text → normalize (NFKD, lowercase, strip accents)
        → split on non-alphanumerics (Unicode-aware)
        → drop tokens < 2 chars and stopwords
        → conservative stemming
        → [queries only] thesaurus expansion at lower weight
        → inverted-index lookup → BM25 scoring → phrase bonus → sort
```

The **same analyser** processes documents and queries; otherwise index terms and query terms
would never meet.

### Analysis details

- **Stopwords** (≈130 words) cover English function words plus question/request framing
  (`where`, `how`, `information`, `find`, `show`, `make`, …) so “Where can I find information
  about database design?” reduces to `database, design`.
- **Stemming** is intentionally conservative and rule-based: plurals (`databases → database`,
  `queries → query`, `indexes → index`), gerunds (`searching → search`) and past tense
  (`designed → design`), with guards so short words are not mangled (`string`, `thing`,
  `analysis`, `status`). It is weaker than Porter/Snowball — by design: fewer false matches,
  and the thesaurus covers common variants.
- **Thesaurus** (hand-curated, transparent): `db/database/sql`, `api/endpoint/rest`,
  `auth/authentication/login`, `k8s/kubernetes`, `js/javascript`, `failure/error/crash/outage`,
  and abbreviations expanded into components (`ml → machine + learning`, `ai → artificial +
  intelligence`, `llm → language + model`). Expansions carry weight `0.5` (or `0.35` for
  multi-word) so a synonym hit can never outrank a literal match.

### BM25 scoring

For query terms `t` with weight `wₜ`:

```
idf(t)  = ln(1 + (N − df(t) + 0.5) / (df(t) + 0.5))
tf_w    = Σ_fields  fieldWeight(f) × occurrences(t, f)
|d|     = Σ_fields  fieldWeight(f) × tokens(f)
score   = Σ_t  wₜ · idf(t) · ( tf_w · (k1 + 1) ) / ( tf_w + k1 · (1 − b + b · |d| / avg|d|) )
```

- `N` = documents, `df(t)` = documents containing the term, `avg|d|` = mean weighted length.
- `k1 = 1.2` (term-frequency saturation), `b = 0.75` (length normalization) — standard defaults;
  both are constructor parameters so they can be tuned/AB-tested.
- **Field weights:** name 4 · category 1.5 · description 2 · content 1. A title hit is worth four
  content hits, which is what separates a document *about* databases from a document that
  mentions databases once.
- **Contiguous-phrase bonus:** if the whole multi-word query appears verbatim, add
  `0.5 × Σ idf` (title), `0.27`-scale in description, `0.1` in content. Bag-of-words misses the
  difference between “database design” as a phrase and the same words scattered across a page.
- **Tie-breakers:** score, then most recently updated, then name — deterministic output.
- Complexity: indexing is O(tokens). A query visits only the postings lists of its terms, so cost
  scales with matches rather than corpus size.

Why BM25 rather than plain keyword matching or TF-IDF: it is still simple enough to defend line
by line, but it handles term-frequency saturation and document length, which produce visibly
better ordering on this corpus (`database` → the database design document at 100%, the indexing
document at 75%, passing mentions at ~50%).

### Worked example

Query `database design` (6 matches):

| Rank | Document | BM25 | Percent | Evidence |
| --- | --- | --- | --- | --- |
| 1 | Relational Database Design Fundamentals | 5.2222 | 100% | both terms, phrase in title, 6× database |
| 2 | Query Optimization and Indexing Strategies | 3.2470 | 62% | both terms, phrase in content |
| 3 | REST API Design Guidelines | 2.9897 | 57% | both terms, design ×2 |
| 4 | Data Modeling for Event Streams | 2.7094 | 52% | both terms |
| 5 | React Component Patterns | 1.0848 | 21% | design only |
| 6 | CI/CD Pipeline Blueprint | 1.0782 | 21% | database only |

### Did-you-mean

When a query returns nothing, the index suggests corrections from a vocabulary built from
document titles, using Levenshtein distance (≤1 for short words, ≤2 otherwise) with prefix
completion (`datab → database`). Suggestions are returned in `suggestions[]`; the UI renders them
as clickable chips. Example: `databse` → **database**.

### Explanations

Every hit includes `matchedTerms` (term, occurrence count, fields, whether it was a primary
query term), `phraseMatch`, a `snippet` with `highlights`, and `whyRelevant` prose. These are
generated from the same data used for scoring — no separate explanation model to drift.

---

## Natural-language query handling

The NL endpoint is a deterministic pipeline, not a generative model (the brief allows this, and
it keeps results explainable and free of hallucinations):

1. **Intent** — leading question word (`where/what/how/why/when/which/who`) → `informational`,
   otherwise `lookup`. Returned in the response and shown in the UI.
2. **Query understanding** — lowercase/normalize, strip question framing and stopwords, stem,
   detect quoted-free phrases implicitly through order, expand via the thesaurus.
3. **Retrieval + ranking** — identical BM25 engine used by keyword search.
4. **Explanation** — a result summary (“Found N documents… best match is …”), and per-result
   reasoning (terms matched, where they occur, phrase evidence).
5. **Fallback** — no terms → guidance; no matches → did-you-mean suggestions; no documents in the
   selected category → category-aware message.

Examples verified by tests and manual runs:

| Question | Interpreted terms | Top result |
| --- | --- | --- |
| Where can I find information about database design? | database, design | Relational Database Design Fundamentals |
| How does search relevance ranking work? | search, relevance, ranking, work | Text Search and Relevance Ranking |
| How do I make slow database queries faster? | slow, database, queries, faster | Query Optimization and Indexing Strategies |
| Which document covers kubernetes deployment? | document, covers, kubernetes, deployment | Introduction to Kubernetes / CI/CD Pipeline |
| What about quantum canoe racing? | quantum, canoe, racing | none (explicit no-result answer) |

---

## Sample data and designed scenarios

15 fictional documents across 10 categories (Databases, API Design, Security, Cloud
Infrastructure, Machine Learning, Frontend, DevOps, Data Engineering, Documentation, Search).
Created/updated dates span 2025–2026. See [src/data/sample-documents.js](src/data/sample-documents.js).

The corpus was deliberately shaped so the ranking engine can be evaluated in different
situations:

| Scenario | Query | Observed behaviour |
| --- | --- | --- |
| One highly relevant document | `kubernetes` | 1 match — Introduction to Kubernetes (100%) |
| One dominant + weaker matches | `database` | 5 matches; design doc 100%, indexing doc 75%, passing mentions ~50% |
| Multiple genuinely relevant | `api security` | Securing Public APIs 100%, REST API Design Guidelines 93%, incidental 10% |
| Phrase sensitivity | `database design` | 6 matches, phrase hit in title wins at 100% |
| Term in both categories | `machine learning` | Model Evaluation 100%, Feature Engineering 52% |
| Multi-term ranking | `deployment rollback` | CI/CD Pipeline Blueprint 100%, others 17% |
| No meaningful result | `quantum canoe` | 0 matches, empty suggestions, friendly note |
| Typo recovery | `databse` | 0 matches, suggests `database` |
| NL question | “Where can I find information about database design?” | answered, 6 results, explanation |
| NL with no answer | “quantum canoe racing” | explicit no-result answer + interpreted terms |

Documents intentionally contain overlapping vocabulary (e.g. the CI/CD guide mentions database
migrations; the API guide mentions database-backed endpoints) so ranking, not mere presence,
decides the order.

---

## Error handling and edge cases

| Case | Behaviour |
| --- | --- |
| Missing/empty `q` | `400 EMPTY_QUERY` |
| 1-character query | `400 QUERY_TOO_SHORT` |
| Query > 300 chars (keyword) / 500 (question) | `400 QUERY_TOO_LONG` |
| Query of only stopwords (“the and of”) | `200` with 0 results and a helpful note |
| No matching documents | `200` with empty results, `suggestions[]`, explanatory note |
| Malformed document ID | `400 INVALID_DOCUMENT_ID` (format is checked before lookup) |
| Unknown document ID | `404 DOCUMENT_NOT_FOUND` |
| Missing required fields | `400 VALIDATION_ERROR` with per-field `details[]` |
| Unknown/typo’d field | `400` (rejected, not ignored) |
| Partial update with no fields | `400 EMPTY_UPDATE` |
| Duplicate name (case-insensitive) | `409 DUPLICATE_DOCUMENT` (pre-check + DB unique constraint) |
| Invalid JSON body | `400 INVALID_JSON` |
| Body > 256 KB | `413 PAYLOAD_TOO_LARGE` |
| Non-UTF-8 charset | `415 UNSUPPORTED_MEDIA_TYPE` |
| Unknown route | `404 ROUTE_NOT_FOUND` (JSON, not HTML) |
| SQLite failure | `500 DATABASE_ERROR` (details logged with request id, not leaked) |
| Any unhandled error | `500 INTERNAL_ERROR` + request id; stack only in server logs |
| Client network/API failure | UI shows an error panel with the message and request reference |

Field rules: name 3–120 chars (unique), category 2–50, description 10–600, content 20–20,000.
Strings are trimmed and normalized; control characters (except line breaks/tabs in content) are
rejected. Errors never terminate the process: the API returns a typed JSON envelope, and the UI
keeps working.

---

## Testing

```bash
npm test               # 33 tests, all passing
npm run test:coverage  # includes Node's coverage summary
```

Result on Node 25.1: **33 passing, 0 failing**; coverage ≈ **92.5% lines, 83.5% branches,
93.9% functions**.

| File | Focus |
| --- | --- |
| `test/tokenizer.test.js` | stopwords, diacritics, stemming, thesaurus weights |
| `test/search.test.js` | title weighting, phrase bonus, category filter, add/update/remove index consistency, suggestions, explanation fields, NL zero-result handling |
| `test/api.test.js` | health, pagination, ranking order, single/zero/typo scenarios, query validation, NL endpoint, NL validation, malformed JSON, unknown routes, aliases, field validation, invalid IDs, empty PATCH, full CRUD lifecycle with index-sync assertions |

The API tests boot the real Express app on `127.0.0.1:0` against an in-memory SQLite database, so
they use the same routing, middleware and ranking code as production — not mocks.

---

## Assumptions

- The application runs on a trusted local machine; authentication, authorization and multi-tenancy
  are explicitly out of scope per the assignment.
- A single Node process owns the database and index. Scaling out would require moving the index or
  using SQLite FTS5; the current design is correct for one process.
- Document names are user-facing identifiers and must be unique (case-insensitive); categories are
  free-form labels.
- Content is plain text; HTML/Markdown are indexed as text and displayed as text (no rendering, no
  XSS surface).
- Language support targets English/Latin-script text. The tokenizer is Unicode-aware but stopword
  lists, stemming and thesaurus are English.
- Times are stored and returned as UTC ISO-8601 strings.
- “Relevance percent” is relative to the best result in the same query; the raw BM25 score is also
  returned for cross-query comparisons within a corpus.
- The sample data is fictional and contains no proprietary information.

---

## Known limitations

- **Semantics are lexical.** Synonyms come from a curated map, not embeddings; paraphrases outside
  the map are missed. No semantic similarity or vector search (optional in the brief).
- **Stemmer is heuristic**, not a full linguistic stemmer. Aggressive variants (e.g. “optimize” vs
  “optimization”) rely on shared roots or the thesaurus.
- **Single-word thesaurus entries only** (plus abbreviations expanded to components); no multi-word
  synonym phrases (“high availability” → “HA”).
- **Phrase detection** checks contiguous stems for the complete query only; partial proximity
  scoring is not implemented.
- **In-memory index** is rebuilt at startup (O(corpus)) and lives in one process; memory grows with
  unique terms and postings.
- **No search-result pagination** beyond the `limit` parameter (max 50); list pagination exists for
  the document library.
- **Suggestions** are drawn from title vocabulary only; a misspelled word that appears solely in
  content will not be suggested.
- **No stemming of CJK** or languages without whitespace segmentation.
- **No document versioning, soft delete, attachments, tags, or full-text highlighting offsets**
  (the UI re-derives highlight positions from the returned terms).
- **No rate limiting or auth** (out of scope); security headers and input limits are applied.
- **SQLite single-writer** semantics; writes serialize within the process.
- The UI is intentionally compact — no rich-text editor, bulk actions or drag-and-drop.

---

## What I would improve with more time

1. **Hybrid semantic search** — embed title+description+content with a small sentence-transformer,
   store vectors in `sqlite-vec`/pgvector/Qdrant, and fuse BM25 + vector results with Reciprocal
   Rank Fusion. That would cover paraphrases the thesaurus misses.
2. **LLM-assisted query understanding** — rewrite questions into structured filters + terms, with
   citations from the retrieved documents; keep deterministic ranking as a guardrail.
3. **Learn-to-rank / tuning harness** — a labelled query set with nDCG@5 and MRR, plus grid search
   over `k1`, `b`, field weights and phrase bonuses rather than guessed defaults.
4. **Persistent index** — SQLite FTS5 as the index store (removes startup rebuild and the
   per-process limitation) while keeping custom reranking on top.
5. **Pagination + caching** — cursor pagination for search, ETag/short-TTL cache for repeated
   queries.
6. **Operational hardening** — structured JSON logs, metrics, tracing, rate limiting, health/readiness
   probes, graceful degradation when the database is locked.
7. **Richer document model** — tags, versions, soft delete, markdown rendering, attachments with
   text extraction.
8. **Testing depth** — property-based tests for the tokenizer, load tests for search latency,
   Playwright end-to-end coverage of the UI.
9. **Accessibility and UX polish** — screen-reader testing, keyboard shortcuts, saved searches.

---

## Three-minute walkthrough

1. `npm install && npm start` → open http://localhost:3000. The footer shows the live index size.
2. Keyword tab → “database design” → note the ranked cards, score bars, BM25 values, term chips and
   phrase-match badge; open the top document.
3. Switch to “Ask a question” → “Where can I find information about database design?” → read the
   answer panel and per-result “why relevant” explanations.
4. Try “quantum canoe” → empty state with a helpful note; try “databse” → did-you-mean chip.
5. Documents tab → filter by category, create a document, edit it, open it, delete it; then search
   for its unique term to confirm the index stays in sync (and that it disappears after deletion).
6. Run `npm test` → 33 passing tests, including API-level error cases and ranking assertions.

### Implementation notes for the technical round

- **Why BM25 and not FTS5?** The brief asks for a defined ranking approach; BM25 in application code
  makes field weights, phrase bonuses and explanations first-class, and is small enough to audit.
  FTS5 is the natural next step for persistence/scale.
- **Why the index is in memory.** SQLite stays the source of truth; the index is derived, rebuilt
  at startup and updated synchronously on every write, so consistency is trivial to reason about.
- **Why `details` is an array.** One error shape for all field-level failures lets the client map
  errors to inputs without special cases (validation and duplicates share it).
- **What I’d defend in review.** Conservative stemming (precision over recall), curated synonym
  weights < 1 (synonyms cannot beat literal matches), phrase bonus scaled by idf (rare phrases
  matter more), deterministic tie-breaking, and validation shared by API and seed data.

---

## Repository notes

- No secrets, no external services, no telemetry.
- `data/` and `node_modules/` are gitignored. The database file is created on first run.
- Sample content is fictional and written for this assignment.
- Code is MIT licensed; see [LICENSE](LICENSE).
