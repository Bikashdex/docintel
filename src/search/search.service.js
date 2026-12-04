import { splitWords, isSearchableWord, stem } from './tokenizer.js';
import { expandTerm } from './expansions.js';

const QUESTION_PATTERN = /^\s*(who|what|when|where|why|how|which|whose|whom)\b/i;
const SNIPPET_RADIUS_BEFORE = 90;
const SNIPPET_RADIUS_AFTER = 150;

/**
 * Turns a free-text input into query terms:
 *  1. tokenise with the same analyser used for documents
 *  2. keep first-occurrence order (matters for phrase detection)
 *  3. expand each term with the domain thesaurus at a lower weight
 */
export function analyzeQuery(rawQuery) {
  const words = splitWords(rawQuery).filter((word) => isSearchableWord(word));

  const primary = [];
  const seen = new Set();
  for (const word of words) {
    const term = stem(word);
    if (seen.has(term)) continue;
    seen.add(term);
    primary.push({ term, surface: word });
  }

  const terms = primary.map(({ term }) => ({ term, weight: 1, primary: true }));
  const expanded = [];
  const display = new Map(primary.map(({ term, surface }) => [term, surface]));

  for (const { term } of primary) {
    for (const expansion of expandTerm(term)) {
      if (seen.has(expansion.term)) continue;
      seen.add(expansion.term);
      terms.push({ ...expansion, primary: false, from: term });
      display.set(expansion.term, expansion.term);
      expanded.push({ term: expansion.term, from: term, weight: expansion.weight });
    }
  }

  return { words: [...new Set(words)], primary, terms, expanded, display };
}

export function createSearchService({ index }) {
  function suggestFor(analysis) {
    const excludeTerms = new Set(analysis.primary.map((entry) => entry.term));
    return index.suggest(analysis.words, { excludeTerms, limit: 5 });
  }

  function toResult(hit, { analysis, topScore }) {
    const document = hit.document;
    const primaryTerms = new Set(analysis.primary.map((entry) => entry.term));

    const matchedTerms = hit.matchedTerms
      .map((term) => ({
        term: analysis.display.get(term.term) ?? term.term,
        occurrences: term.occurrences,
        fields: Object.keys(term.fields),
        primary: primaryTerms.has(term.term),
      }))
      .sort((a, b) => b.occurrences - a.occurrences);

    const primaryMatched = matchedTerms.filter((term) => term.primary);
    const { snippet, highlights } = buildSnippet(document, analysis.words);

    return {
      id: document.id,
      name: document.name,
      category: document.category,
      description: document.description,
      createdAt: document.createdAt,
      updatedAt: document.updatedAt,
      relevanceScore: round(hit.score, 4),
      relevancePercent: topScore > 0 ? Math.max(1, Math.round((hit.score / topScore) * 100)) : 0,
      matchedTermCount: primaryMatched.length,
      matchedTerms,
      phraseMatch: hit.phraseMatch,
      snippet,
      highlights,
      whyRelevant: explain(hit, { analysis, primaryMatched }),
    };
  }

  function explore(rawQuery, { limit, category }) {
    const analysis = analyzeQuery(rawQuery);
    const startedAt = performance.now();

    const { results, totalMatches } = index.search(analysis.terms, { limit, category });
    const topScore = results.length > 0 ? results[0].score : 0;
    const ranked = results.map((hit) => toResult(hit, { analysis, topScore }));

    return {
      analysis,
      ranked,
      totalMatches,
      tookMs: round(performance.now() - startedAt, 2),
    };
  }

  return {
    keywordSearch(rawQuery, { limit = 10, category = null } = {}) {
      const { analysis, ranked, totalMatches, tookMs } = explore(rawQuery, { limit, category });

      const response = {
        query: rawQuery,
        mode: 'keyword',
        interpretedTerms: analysis.primary.map((entry) => entry.surface),
        expandedTerms: analysis.expanded,
        totalMatches,
        resultCount: ranked.length,
        tookMs,
        results: ranked,
      };

      if (analysis.primary.length === 0) {
        response.note =
          'The query contains only common words. Add a specific term such as "database" or "indexing".';
      } else if (totalMatches === 0) {
        response.suggestions = suggestFor(analysis);
        response.note = buildNoResultNote(analysis, response.suggestions, category);
      }

      return response;
    },

    answerQuestion(rawQuestion, { limit = 10, category = null } = {}) {
      const intent = QUESTION_PATTERN.test(rawQuestion) ? 'informational' : 'lookup';
      const { analysis, ranked, totalMatches, tookMs } = explore(rawQuestion, { limit, category });

      const response = {
        query: rawQuestion,
        mode: 'natural-language',
        intent,
        interpreted: {
          searchTerms: analysis.primary.map((entry) => entry.surface),
          expandedTerms: analysis.expanded,
        },
        totalMatches,
        resultCount: ranked.length,
        tookMs,
        results: ranked,
      };

      if (analysis.primary.length === 0) {
        response.note =
          'The question contains no searchable terms after removing common words. Try naming the topic directly, e.g. "database indexing".';
      } else if (totalMatches === 0) {
        response.suggestions = suggestFor(analysis);
        response.note = buildNoResultNote(analysis, response.suggestions, category);
      }

      response.answer = composeAnswer({ analysis, ranked, totalMatches, category });
      return response;
    },
  };
}

function explain(hit, { analysis, primaryMatched }) {
  if (analysis.primary.length === 0) return '';

  const parts = [
    `Matched ${primaryMatched.length} of ${analysis.primary.length} search term${
      analysis.primary.length === 1 ? '' : 's'
    }.`,
  ];

  if (primaryMatched.length > 0) {
    const strongest = primaryMatched[0];
    parts.push(
      `"${strongest.term}" appears ${strongest.occurrences} time${
        strongest.occurrences === 1 ? '' : 's'
      } in the ${formatFields(strongest.fields)}.`,
    );
  } else {
    const related = hit.matchedTerms[0];
    if (related) {
      parts.push(
        `The document has no direct occurrence of the query terms, but contains the related term "${
          analysis.display.get(related.term) ?? related.term
        }".`,
      );
    }
  }

  if (hit.phraseMatch) {
    const field = hit.phraseMatch === 'name' ? 'title' : hit.phraseMatch;
    parts.push(`The complete multi-word phrase appears in the ${field}.`);
  }

  return parts.join(' ');
}

function formatFields(fields) {
  const names = fields.map((field) => (field === 'name' ? 'title' : field));
  if (names.length === 1) return names[0];
  if (names.length === 2) return `${names[0]} and ${names[1]}`;
  return `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
}

function buildSnippet(document, words) {
  const surfaces = [...new Set(words)].filter((word) => word.length >= 2);

  for (const field of [document.content, document.description]) {
    const lowerField = field.toLowerCase();
    let firstIndex = -1;

    for (const word of surfaces) {
      const index = lowerField.indexOf(word);
      if (index !== -1 && (firstIndex === -1 || index < firstIndex)) {
        firstIndex = index;
      }
    }

    if (firstIndex === -1) continue;

    const start = Math.max(0, firstIndex - SNIPPET_RADIUS_BEFORE);
    const end = Math.min(field.length, firstIndex + SNIPPET_RADIUS_AFTER);
    let snippet = field.slice(start, end);

    if (start > 0) {
      const boundary = snippet.indexOf(' ');
      if (boundary !== -1) snippet = snippet.slice(boundary + 1);
    }
    if (end < field.length) {
      const boundary = snippet.lastIndexOf(' ');
      if (boundary !== -1) snippet = snippet.slice(0, boundary);
    }

    const prefix = start > 0 ? '…' : '';
    const suffix = end < field.length ? '…' : '';
    const text = `${prefix}${snippet.trim()}${suffix}`;
    const lowerText = text.toLowerCase();

    return {
      snippet: text,
      highlights: surfaces.filter((word) => lowerText.includes(word)),
    };
  }

  const fallback = truncate(document.description, 180);
  return { snippet: fallback, highlights: [] };
}

function buildNoResultNote(analysis, suggestions, category) {
  const terms = analysis.primary.map((entry) => `"${entry.surface}"`).join(', ');
  let note = `No documents matched ${terms}`;
  if (category) note += ` in category "${category}"`;
  note += '.';
  if (suggestions.length > 0) {
    note += ` Did you mean: ${suggestions.join(', ')}?`;
  } else {
    note += ' Try broader or different keywords.';
  }
  return note;
}

function composeAnswer({ analysis, ranked, totalMatches, category }) {
  if (analysis.primary.length === 0) {
    return 'I could not extract searchable terms from that question. Try naming the topic directly, for example "database indexing" or "API security".';
  }

  if (totalMatches === 0) {
    const terms = analysis.primary.map((entry) => `"${entry.surface}"`).join(', ');
    let answer = `I could not find any document that matches ${terms}`;
    if (category) answer += ` in the "${category}" category`;
    return `${answer}.`;
  }

  const top = ranked[0];
  const shown = ranked.length < totalMatches ? ` The top ${ranked.length} are shown.` : '';
  const fields = top.phraseMatch ? ` The complete phrase appears in the ${
    top.phraseMatch === 'name' ? 'title' : top.phraseMatch
  }.` : '';

  return `Found ${totalMatches} document${totalMatches === 1 ? '' : 's'} matching your question. The best match is "${
    top.name
  }" (${top.category}), covering ${listTerms(top.matchedTerms)}.${fields}${shown}`;
}

function listTerms(terms) {
  const names = terms.slice(0, 4).map((term) => `"${term.term}"`);
  if (names.length === 1) return names[0];
  return `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
}

function truncate(text, maxLength) {
  if (text.length <= maxLength) return text;
  const cut = text.slice(0, maxLength);
  const boundary = cut.lastIndexOf(' ');
  return `${(boundary > 0 ? cut.slice(0, boundary) : cut).trim()}…`;
}

function round(value, decimals) {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}
