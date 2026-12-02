import {
  allowsSearchPrefix,
  allowsSearchTypo,
  filterEntries,
  indexedSearchEntry,
  matchesSearchFilters,
  normalize,
  oneTypo,
  parseSearchQuery,
  scoreSearchRow,
} from './features.mjs';

export const compactSearchPath = 'api/recherche-compacte.bin';
export const compactSearchLimits = {
  compressed: 10 * 1024 * 1024,
  expanded: 64 * 1024 * 1024,
};
const version = 1;
const catalogueVersion = 3;

/** @typedef {import('./search').SearchEntry} SearchEntry */
/** @typedef {[string, string, string, string | [number, string], number, number, number, number, number, number]} PackedMeasure */
/** @typedef {[string, string, string, string | [number, string], string, string, string, string, string, string]} LegacyPackedMeasure */
const measureFields = new Set([
  'id',
  'type',
  'title',
  'summary',
  'text',
  'url',
  'candidate',
  'author',
  'theme',
  'year',
  'scope',
  'date',
]);

/** @param {SearchEntry[]} rows */
export function packSearchCatalogue(rows) {
  /** @type {string[]} */
  const dictionary = [];
  /** @type {Map<string, number>} */
  const ids = new Map();
  /** @param {string} value */
  function intern(value) {
    const existing = ids.get(value);
    if (existing !== undefined) return existing;
    const id = dictionary.length;
    dictionary.push(value);
    ids.set(value, id);
    return id;
  }
  return {
    version: catalogueVersion,
    dictionary,
    rows: rows.map((row) => {
      const {
        id,
        type,
        title,
        summary,
        text,
        url,
        candidate,
        author,
        theme,
        year,
        scope,
        date,
      } = row;
      if (
        type !== 'mesure' ||
        !id.startsWith('mesure-') ||
        summary === undefined ||
        author === undefined
      )
        return row;
      const slug = id.slice('mesure-'.length);
      if (
        url !== `/mesures/${slug}/` ||
        Object.keys(row).some((field) => !measureFields.has(field))
      )
        return row;
      // Canonical measures can recover their id and URL from the same slug.
      // Keep the summary once when it is also a verbatim part of the text.
      const offset = summary ? text.indexOf(summary) : -1;
      /** @type {PackedMeasure} */
      const measure = [
        slug,
        title,
        summary,
        offset < 0
          ? text
          : [
              intern(text.slice(0, offset)),
              text.slice(offset + summary.length),
            ],
        intern(candidate),
        intern(author),
        intern(theme),
        intern(year),
        intern(scope),
        intern(date),
      ];
      return measure;
    }),
  };
}

/**
 * @param {{version:number,dictionary?:string[],rows:Array<SearchEntry|PackedMeasure|LegacyPackedMeasure>}} catalogue
 * @returns {SearchEntry[]}
 */
export function unpackSearchCatalogue(catalogue) {
  const indexed = catalogue.version === catalogueVersion;
  if (
    (!indexed && catalogue.version !== 2) ||
    !Array.isArray(catalogue.rows) ||
    (indexed && !Array.isArray(catalogue.dictionary))
  )
    throw Error('Format d’index inconnu');
  /** @param {number|string} reference */
  const field = (reference) => {
    const value =
      indexed && typeof reference === 'number'
        ? catalogue.dictionary?.[reference]
        : reference;
    if (typeof value !== 'string') throw Error('Valeur d’index inconnue');
    return value;
  };
  return catalogue.rows.map((row) => {
    if (!Array.isArray(row)) return row;
    const [
      slug,
      title,
      summary,
      body,
      candidate,
      author,
      theme,
      year,
      scope,
      date,
    ] = row;
    const text =
      typeof body === 'string'
        ? body
        : indexed
          ? field(body[0]) + summary + body[1]
          : body[1].slice(0, body[0]) + summary + body[1].slice(body[0]);
    return {
      id: 'mesure-' + slug,
      type: 'mesure',
      title,
      summary,
      text,
      url: `/mesures/${slug}/`,
      candidate: field(candidate),
      author: field(author),
      theme: field(theme),
      year: field(year),
      scope: field(scope),
      date: field(date),
    };
  });
}

/** @param {SearchEntry[]} rows */
export function buildCompactSearch(rows) {
  const terms = new Map();
  rows.forEach((row, id) => {
    // The postings supersede per-row word sets, so the Worker can release them.
    const { title, words } = indexedSearchEntry(row, false);
    for (const word of words) {
      let term = terms.get(word);
      if (!term) {
        term = { previous: -1, deltas: [] };
        terms.set(word, term);
      }
      // Lower bit records an exact match in the title. Upper bits are row deltas.
      term.deltas.push((id - term.previous) * 2 + Number(title.has(word)));
      term.previous = id;
    }
  });
  const words = [...terms.keys()].sort();
  return {
    version,
    rows,
    words,
    deltas: words.map((word) => terms.get(word).deltas),
  };
}

/** @param {ReturnType<typeof buildCompactSearch>} index */
export function readCompactSearch({ version: format, rows, words, deltas }) {
  if (
    format !== version ||
    !Array.isArray(rows) ||
    !Array.isArray(words) ||
    !Array.isArray(deltas) ||
    words.length !== deltas.length
  ) {
    throw Error('Format d’index inconnu');
  }
  const headings = rows.map((row) => normalize(row.title));
  const exact = new Map(words.map((word, i) => [word, i]));
  const typoWords = words
    .map((word, index) => ({ word, index }))
    .filter(({ word }) => allowsSearchTypo(word));
  function enumerate(postings, apply) {
    let id = -1;
    for (const delta of postings) {
      id += delta >>> 1;
      apply(id, delta & 1);
    }
  }
  function firstPrefix(prefix) {
    let from = 0;
    let to = words.length;
    while (from < to) {
      const middle = (from + to) >>> 1;
      if (words[middle] < prefix) from = middle + 1;
      else to = middle;
    }
    return from;
  }
  return function select(filters) {
    const { input, query, tokens, literal } = parseSearchQuery(filters.q);
    if (!input || literal) return filterEntries(rows, filters);
    const matched = new Uint16Array(rows.length);
    const title = new Uint16Array(rows.length);
    const whole = new Uint16Array(rows.length);
    const seen = new Uint16Array(rows.length);
    for (const [token, word] of tokens.entries()) {
      const marker = token + 1;
      const wordIndex = exact.get(word);
      if (wordIndex !== undefined)
        enumerate(deltas[wordIndex], (id, inTitle) => {
          seen[id] = marker;
          matched[id]++;
          whole[id]++;
          title[id] += inTitle;
        });
      if (allowsSearchPrefix(word)) {
        for (let i = firstPrefix(word); words[i]?.startsWith(word); i++) {
          if (i === wordIndex) continue;
          enumerate(deltas[i], (id) => {
            if (seen[id] !== marker) {
              seen[id] = marker;
              matched[id]++;
            }
          });
        }
      }
    }
    const results = [];
    for (const [id, row] of rows.entries()) {
      if (matched[id] !== tokens.length || !matchesSearchFilters(row, filters))
        continue;
      results.push({
        row,
        score: scoreSearchRow(
          row.type,
          headings[id],
          query,
          tokens.length,
          title[id],
          whole[id],
          true,
        ),
      });
    }
    if (results.length)
      return results
        .sort((first, second) => second.score - first.score)
        .map(({ row }) => row);
    if (/\d/.test(query)) return [];
    // Include every row the reference engine could correct, in the original
    // order, so spelling ambiguity and the candidate-name exception are kept.
    const near = new Uint16Array(rows.length);
    for (const word of tokens.filter(allowsSearchTypo)) {
      for (const other of typoWords) {
        if (!oneTypo(word, other.word)) continue;
        enumerate(deltas[other.index], (id) => {
          if (matched[id] === tokens.length - 1) near[id] = 1;
        });
      }
    }
    return filterEntries(
      rows.filter((row, id) => near[id] || row.type === 'candidat'),
      filters,
    );
  };
}
