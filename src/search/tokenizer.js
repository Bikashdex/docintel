/**
 * Text analysis shared by indexing and querying. Keeping one analyser for both
 * sides is what guarantees that the index and the query speak the same language.
 */

const STOPWORDS = new Set([
  // English function words
  'a', 'about', 'above', 'after', 'again', 'against', 'all', 'am', 'an', 'and',
  'any', 'are', 'as', 'at', 'be', 'because', 'been', 'before', 'being', 'below',
  'between', 'both', 'but', 'by', 'can', 'could', 'did', 'do', 'does', 'doing',
  'down', 'during', 'each', 'few', 'for', 'from', 'further', 'had', 'has',
  'have', 'having', 'he', 'her', 'here', 'hers', 'herself', 'him', 'himself',
  'his', 'how', 'i', 'if', 'in', 'into', 'is', 'it', 'its', 'itself', 'just',
  'me', 'more', 'most', 'my', 'myself', 'no', 'nor', 'not', 'now', 'of', 'off',
  'on', 'once', 'only', 'or', 'other', 'our', 'ours', 'ourselves', 'out', 'over',
  'own', 'same', 'she', 'should', 'so', 'some', 'such', 'than', 'that', 'the',
  'their', 'theirs', 'them', 'themselves', 'then', 'there', 'these', 'they',
  'this', 'those', 'through', 'to', 'too', 'under', 'until', 'up', 'very',
  'was', 'we', 'were', 'what', 'when', 'where', 'which', 'while', 'who', 'whom',
  'whose', 'why', 'will', 'with', 'would', 'you', 'your', 'yours', 'yourself',
  'yourselves',
  // Question / request framing that carries no retrieval signal
  'explain', 'find', 'give', 'info', 'information', 'looking', 'please', 'show',
  'tell', 'want', 'need', 'know', 'get', 'regarding', 'related', 'something',
  'anything', 'help', 'able', 'make', 'making', 'made',
]);

const MIN_TOKEN_LENGTH = 2;
const MAX_TOKEN_LENGTH = 40;

const DOUBLE_CONSONANT_END = /([b-df-hj-np-tv-z])\1$/;
const KEEP_DOUBLE = /(ll|ss|zz)$/;

export function normalizeText(text) {
  return String(text ?? '')
    .normalize('NFKD')
    .replace(/\p{M}+/gu, '')
    .toLowerCase();
}

/** Lowercased raw words without stopword/stem processing. Used for suggestions. */
export function splitWords(text) {
  return normalizeText(text).split(/[^\p{L}\p{N}]+/u).filter(Boolean);
}

export function isStopword(word) {
  return STOPWORDS.has(word);
}

export function isSearchableWord(word) {
  return (
    word.length >= MIN_TOKEN_LENGTH &&
    word.length <= MAX_TOKEN_LENGTH &&
    !STOPWORDS.has(word)
  );
}

/**
 * Deliberately conservative rule-based stemmer. It merges the plural/gerund/past
 * forms that dominate technical writing (indexes/index, searching/search,
 * designed/design) while avoiding aggressive Porter-style reductions that would
 * create false matches on short words such as "string" or "thing".
 */
export function stem(word) {
  if (word.length < 4) return word;

  let value = word;

  if (/ies$/.test(value)) {
    return `${value.slice(0, -3)}y`; // queries -> query
  }

  if (/(ches|shes|sses|xes|zes)$/.test(value)) {
    value = value.slice(0, -2); // indexes -> index, batches -> batch
  } else if (/s$/.test(value) && !/(ss|us|is)$/.test(value) && value.length > 4) {
    value = value.slice(0, -1); // databases -> database
  }

  if (value.endsWith('ing') && value.length > 5) {
    const base = value.slice(0, -3);
    if (base.length >= 4) return collapseDoubledConsonant(base); // searching -> search
  }

  if (value.endsWith('ed') && value.length > 4) {
    const base = value.slice(0, -2);
    if (base.length >= 3) return collapseDoubledConsonant(base); // designed -> design
  }

  return value;
}

function collapseDoubledConsonant(value) {
  if (KEEP_DOUBLE.test(value)) return value; // fall/fill/pass keep their pair
  return DOUBLE_CONSONANT_END.test(value) ? value.slice(0, -1) : value;
}

/** Full analysis pipeline used for both document fields and queries. */
export function tokenize(text) {
  const tokens = [];
  for (const word of splitWords(text)) {
    if (!isSearchableWord(word)) continue;
    tokens.push(stem(word));
  }
  return tokens;
}
