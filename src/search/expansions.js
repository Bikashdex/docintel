import { stem } from './tokenizer.js';

/**
 * A small, hand-curated thesaurus for the domain covered by the sample corpus.
 * Query expansion is weighted below direct matches (weight < 1) so a synonym hit
 * can never outrank a document that literally contains the query term.
 *
 * This is intentionally NOT a learned model: it is transparent, debuggable and
 * fast. A production system would replace it with embeddings (see README).
 */
const SYNONYM_GROUPS = [
  ['database', 'db', 'sql'],
  ['api', 'endpoint', 'rest'],
  ['authentication', 'auth', 'login'],
  ['authorization', 'authz', 'permission'],
  ['kubernetes', 'k8s'],
  ['javascript', 'js'],
  ['security', 'secure', 'protection'],
  ['failure', 'error', 'crash', 'outage'],
  ['configuration', 'config', 'settings'],
  ['documentation', 'docs'],
  ['deployment', 'deploy', 'release'],
  ['observability', 'monitoring', 'telemetry'],
];

// Multi-word concepts that expand into their component terms.
const MULTI_TERM_EXPANSIONS = {
  ml: ['machine', 'learning'],
  ai: ['artificial', 'intelligence'],
  llm: ['language', 'model'],
  ux: ['user', 'experience'],
};

const SYNONYM_WEIGHT = 0.5;
const MULTI_TERM_WEIGHT = 0.35;

const EXPANSIONS = new Map();

for (const group of SYNONYM_GROUPS) {
  const members = [...new Set(group.map((word) => stem(word)))];
  for (const member of members) {
    const related = members.filter((other) => other !== member);
    if (related.length === 0) continue;
    const existing = EXPANSIONS.get(member) ?? [];
    EXPANSIONS.set(member, [
      ...existing,
      ...related.map((term) => ({ term, weight: SYNONYM_WEIGHT })),
    ]);
  }
}

for (const [source, targets] of Object.entries(MULTI_TERM_EXPANSIONS)) {
  const key = stem(source);
  const existing = EXPANSIONS.get(key) ?? [];
  EXPANSIONS.set(key, [
    ...existing,
    ...targets.map((target) => ({ term: stem(target), weight: MULTI_TERM_WEIGHT })),
  ]);
}

export { SYNONYM_GROUPS, MULTI_TERM_EXPANSIONS, SYNONYM_WEIGHT, MULTI_TERM_WEIGHT };

/**
 * @param {string} term a stemmed query term
 * @returns {{term: string, weight: number}[]} related terms (never the term itself)
 */
export function expandTerm(term) {
  return EXPANSIONS.get(term) ?? [];
}
