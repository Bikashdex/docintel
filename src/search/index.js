import { tokenize, splitWords, isSearchableWord } from './tokenizer.js';
import { levenshtein } from '../utils/string.js';

/**
 * Field weights control how much each part of a document contributes to a term's
 * term frequency. A hit in the title is worth four content hits; this is what
 * keeps a document *about* databases above a document that merely mentions one.
 */
export const FIELD_WEIGHTS = Object.freeze({
  name: 4,
  category: 1.5,
  description: 2,
  content: 1,
});

const PHRASE_BONUS = Object.freeze({
  name: 0.5,
  description: 0.25,
  content: 0.1,
});

/**
 * In-memory inverted index with Okapi BM25 ranking.
 *
 * Why an inverted index instead of scanning rows per query: query cost scales
 * with the number of documents that actually contain a term (postings lists)
 * instead of the total corpus size. The corpus is loaded once at startup and
 * kept in sync on every create/update/delete.
 */
export class SearchIndex {
  constructor({ k1 = 1.2, b = 0.75, fieldWeights = FIELD_WEIGHTS } = {}) {
    this.k1 = k1;
    this.b = b;
    this.fieldWeights = fieldWeights;

    /** @type {Map<string, {record: object, fieldTokens: Record<string,string[]>, terms: Set<string>, titleWords: Set<string>, weightedLength: number}>} */
    this.documents = new Map();
    /** @type {Map<string, Map<string, Record<string, number>>>} term -> docId -> per-field counts */
    this.postings = new Map();
    /** @type {Map<string, number>} term -> number of documents containing it */
    this.documentFrequency = new Map();
    /** @type {Map<string, Set<string>>} raw title word -> doc ids (for suggestions) */
    this.titleVocabulary = new Map();

    this.totalWeightedLength = 0;
  }

  get size() {
    return this.documents.size;
  }

  get termCount() {
    return this.postings.size;
  }

  has(documentId) {
    return this.documents.has(documentId);
  }

  add(document) {
    if (this.documents.has(document.id)) this.remove(document.id);

    const fieldTokens = {};
    const termCounts = new Map(); // term -> { name: n, content: m, ... }
    let weightedLength = 0;

    for (const [field, weight] of Object.entries(this.fieldWeights)) {
      const tokens = tokenize(document[field]);
      fieldTokens[field] = tokens;
      weightedLength += weight * tokens.length;
      for (const term of tokens) {
        let counts = termCounts.get(term);
        if (!counts) {
          counts = {};
          termCounts.set(term, counts);
        }
        counts[field] = (counts[field] ?? 0) + 1;
      }
    }

    for (const [term, counts] of termCounts) {
      let posting = this.postings.get(term);
      if (!posting) {
        posting = new Map();
        this.postings.set(term, posting);
      }
      posting.set(document.id, counts);
      this.documentFrequency.set(term, (this.documentFrequency.get(term) ?? 0) + 1);
    }

    const titleWords = new Set(
      splitWords(document.name).filter((word) => word.length >= 3 && isSearchableWord(word)),
    );
    for (const word of titleWords) {
      let docIds = this.titleVocabulary.get(word);
      if (!docIds) {
        docIds = new Set();
        this.titleVocabulary.set(word, docIds);
      }
      docIds.add(document.id);
    }

    this.documents.set(document.id, {
      record: document,
      fieldTokens,
      terms: new Set(termCounts.keys()),
      titleWords,
      weightedLength,
    });
    this.totalWeightedLength += weightedLength;
  }

  remove(documentId) {
    const entry = this.documents.get(documentId);
    if (!entry) return false;

    for (const term of entry.terms) {
      const posting = this.postings.get(term);
      if (!posting) continue;
      posting.delete(documentId);
      const df = (this.documentFrequency.get(term) ?? 1) - 1;
      if (df <= 0) {
        this.documentFrequency.delete(term);
        this.postings.delete(term);
      } else {
        this.documentFrequency.set(term, df);
      }
    }

    for (const word of entry.titleWords) {
      const docIds = this.titleVocabulary.get(word);
      if (!docIds) continue;
      docIds.delete(documentId);
      if (docIds.size === 0) this.titleVocabulary.delete(word);
    }

    this.documents.delete(documentId);
    this.totalWeightedLength -= entry.weightedLength;
    return true;
  }

  /**
   * @param {{term: string, weight: number, primary: boolean}[]} queryTerms
   * @param {{limit?: number, category?: string|null}} options
   */
  search(queryTerms, { limit = 10, category = null } = {}) {
    const totalDocuments = this.documents.size;
    const emptyResult = { results: [], totalMatches: 0 };
    if (totalDocuments === 0) return emptyResult;

    const merged = mergeQueryTerms(queryTerms);
    if (merged.size === 0) return emptyResult;

    const averageLength = this.totalWeightedLength / totalDocuments;
    if (averageLength <= 0) return emptyResult;

    const normalizedCategory = category ? category.toLowerCase() : null;
    const scored = new Map();
    const idfByTerm = new Map();

    for (const [term, spec] of merged) {
      const posting = this.postings.get(term);
      const df = this.documentFrequency.get(term) ?? 0;
      if (!posting || df === 0) continue;

      // Lucene-style BM25 idf: always positive, smooth for very common terms.
      const idf = Math.log(1 + (totalDocuments - df + 0.5) / (df + 0.5));
      idfByTerm.set(term, idf);

      for (const [documentId, fieldCounts] of posting) {
        const entry = this.documents.get(documentId);
        if (!entry) continue;
        if (normalizedCategory && entry.record.category.toLowerCase() !== normalizedCategory) {
          continue;
        }

        let weightedTf = 0;
        const matchedFields = {};
        let occurrences = 0;

        for (const [field, count] of Object.entries(fieldCounts)) {
          weightedTf += (this.fieldWeights[field] ?? 1) * count;
          matchedFields[field] = count;
          occurrences += count;
        }

        const lengthNorm = this.b * (entry.weightedLength / averageLength);
        const denominator = weightedTf + this.k1 * (1 - this.b + lengthNorm);
        const contribution = (spec.weight * idf * (weightedTf * (this.k1 + 1))) / denominator;

        let result = scored.get(documentId);
        if (!result) {
          result = { documentId, score: 0, matchedTerms: [], phraseMatch: null };
          scored.set(documentId, result);
        }
        result.score += contribution;
        result.matchedTerms.push({
          term,
          weight: spec.weight,
          occurrences,
          fields: matchedFields,
        });
      }
    }

    if (scored.size === 0) return emptyResult;

    // Contiguous-phrase bonus: the whole multi-term query appearing verbatim is
    // strong evidence of topical relevance that bag-of-words BM25 cannot see.
    const primaryTerms = [...merged.entries()]
      .filter(([, spec]) => spec.primary)
      .map(([term]) => term);
    const primaryIdfSum = primaryTerms.reduce((sum, term) => sum + (idfByTerm.get(term) ?? 0), 0);

    if (primaryTerms.length > 1 && primaryIdfSum > 0) {
      for (const result of scored.values()) {
        const entry = this.documents.get(result.documentId);
        for (const [field, bonus] of Object.entries(PHRASE_BONUS)) {
          if (containsSequence(entry.fieldTokens[field], primaryTerms)) {
            result.score += bonus * primaryIdfSum;
            result.phraseMatch = field;
            break;
          }
        }
      }
    }

    const ranked = [...scored.values()].sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      const updatedA = this.documents.get(a.documentId).record.updatedAt;
      const updatedB = this.documents.get(b.documentId).record.updatedAt;
      if (updatedA !== updatedB) return updatedB.localeCompare(updatedA);
      return this.documents
        .get(a.documentId)
        .record.name.localeCompare(this.documents.get(b.documentId).record.name);
    });

    return {
      totalMatches: ranked.length,
      results: ranked.slice(0, limit).map((result) => ({
        ...result,
        document: this.documents.get(result.documentId).record,
      })),
    };
  }

  /**
   * "Did you mean" candidates from document titles, using edit distance with a
   * prefix-completion fallback ("datab" -> "database").
   */
  suggest(words, { excludeTerms = new Set(), limit = 5 } = {}) {
    const candidates = new Map(); // word -> {distance, documentCount}

    for (const rawWord of words) {
      if (rawWord.length < 3) continue;
      const maxDistance = rawWord.length <= 4 ? 1 : 2;

      for (const [word, docIds] of this.titleVocabulary) {
        if (word === rawWord) continue;
        if (excludeTerms.has(word)) continue;

        let distance = levenshtein(rawWord, word);
        if (distance > maxDistance) {
          if (rawWord.length >= 4 && word.startsWith(rawWord)) {
            distance = 1; // treat prefix completion as a close match
          } else {
            continue;
          }
        }

        const existing = candidates.get(word);
        if (!existing || distance < existing.distance) {
          candidates.set(word, { distance, documentCount: docIds.size });
        }
      }
    }

    return [...candidates.entries()]
      .sort((a, b) => {
        if (a[1].distance !== b[1].distance) return a[1].distance - b[1].distance;
        if (b[1].documentCount !== a[1].documentCount) {
          return b[1].documentCount - a[1].documentCount;
        }
        return a[0].localeCompare(b[0]);
      })
      .slice(0, limit)
      .map(([word]) => word);
  }
}

function mergeQueryTerms(queryTerms) {
  const merged = new Map();
  for (const { term, weight, primary } of queryTerms) {
    if (!term) continue;
    const existing = merged.get(term);
    if (!existing) {
      merged.set(term, { weight, primary: Boolean(primary) });
    } else {
      existing.weight = Math.max(existing.weight, weight);
      existing.primary = existing.primary || Boolean(primary);
    }
  }
  return merged;
}

export function containsSequence(haystack, needle) {
  if (needle.length === 0 || needle.length > haystack.length) return false;
  outer: for (let start = 0; start <= haystack.length - needle.length; start += 1) {
    for (let offset = 0; offset < needle.length; offset += 1) {
      if (haystack[start + offset] !== needle[offset]) continue outer;
    }
    return true;
  }
  return false;
}
