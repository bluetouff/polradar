import {
  allowsSearchPrefix,
  allowsSearchTypo,
  filterEntries,
  indexedSearchEntry,
  matchesSearchFilters,
  matchingCohorts,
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
const catalogueVersion = 4;

/** @typedef {import('./search').SearchEntry} SearchEntry */
/** @typedef {[string, string, string, string | [number, string], number, number, number, number, number, number]} PackedMeasure */
/** @typedef {[string, string, string, string | [number, string], string, string, string, string, string, string]} LegacyPackedMeasure */
/** @typedef {[string | [number, string], number, number, number, number, number, number, number[]?]} ColumnMeasure */
/** @typedef {{slugs:string[],titles:string[],summaries:string[],words:string[]}} MeasureColumns */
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
  'themes',
  'year',
  'scope',
  'date',
]);

// Gzip's window cannot reuse words far apart in the catalogue. Intern
// frequent words in the two prose columns, retaining their spelling and case.
const wordPattern = /[\p{L}]{4,}/gu;
const firstWordCode = 0xe000;
const maxWords = 4096;
const escapeWordCode = '\uf000';

/** @param {string[]} values */
function frequentWords(values) {
  /** @type {Map<string, number>} */
  const counts = new Map();
  for (const value of values)
    for (const [word] of value.matchAll(wordPattern))
      counts.set(word, (counts.get(word) ?? 0) + 1);
  return [...counts]
    .map(([word, count]) => ({
      word,
      saving: (word.length - 3) * (count - 1) - 4,
    }))
    .filter(({ saving }) => saving > 0)
    .sort((a, b) => b.saving - a.saving)
    .slice(0, maxWords)
    .map(({ word }) => word);
}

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
  /** @type {MeasureColumns} */
  const measures = { slugs: [], titles: [], summaries: [], words: [] };
  const packedRows = rows.map((row) => {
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
      themes,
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
    measures.slugs.push(slug);
    measures.titles.push(title);
    measures.summaries.push(summary);
    /** @type {ColumnMeasure} */
    const measure = [
      offset < 0
        ? text
        : [intern(text.slice(0, offset)), text.slice(offset + summary.length)],
      intern(candidate),
      intern(author),
      intern(theme),
      intern(year),
      intern(scope),
      intern(date),
    ];
    if (themes !== undefined) measure.push(themes.map(intern));
    return measure;
  });
  measures.words = frequentWords(measures.titles.concat(measures.summaries));
  const codes = new Map(
    measures.words.map((word, i) => [
      word,
      String.fromCharCode(firstWordCode + i),
    ]),
  );
  /** @param {string} value */
  const encode = (value) =>
    value.replace(/[\ue000-\uf000]|[\p{L}]{4,}/gu, (word) =>
      word.charCodeAt(0) >= firstWordCode && word.charCodeAt(0) <= 0xf000
        ? escapeWordCode + word
        : (codes.get(word) ?? word),
    );
  measures.titles = measures.titles.map(encode);
  measures.summaries = measures.summaries.map(encode);
  return {
    version: catalogueVersion,
    dictionary,
    rows: packedRows,
    measures,
  };
}

/**
 * @param {{version:number,dictionary?:string[],rows:Array<SearchEntry|PackedMeasure|LegacyPackedMeasure|ColumnMeasure>,measures?:MeasureColumns}} catalogue
 * @returns {SearchEntry[]}
 */
export function unpackSearchCatalogue(catalogue) {
  const columnar = catalogue.version === catalogueVersion;
  const indexed = columnar || catalogue.version === 3;
  if (
    (!indexed && catalogue.version !== 2) ||
    !Array.isArray(catalogue.rows) ||
    (indexed && !Array.isArray(catalogue.dictionary))
  )
    throw Error('Format d’index inconnu');
  const columns = catalogue.measures;
  if (
    columnar &&
    (!columns ||
      !Array.isArray(columns.slugs) ||
      !Array.isArray(columns.titles) ||
      !Array.isArray(columns.summaries) ||
      !Array.isArray(columns.words) ||
      columns.words.length > maxWords ||
      columns.titles.length !== columns.slugs.length ||
      columns.summaries.length !== columns.slugs.length)
  )
    throw Error('Colonnes d’index incohérentes');
  /** @param {string} value */
  const decode = (value) => {
    if (typeof value !== 'string') throw Error('Texte d’index inconnu');
    return value.replace(/\uf000[\ue000-\uf000]|[\ue000-\uefff]/gu, (code) => {
      if (code.length === 2) return code[1];
      const word = columns?.words[code.charCodeAt(0) - firstWordCode];
      if (typeof word !== 'string') throw Error('Mot d’index inconnu');
      return word;
    });
  };
  /** @param {number|string} reference */
  const field = (reference) => {
    const value =
      indexed && typeof reference === 'number'
        ? catalogue.dictionary?.[reference]
        : reference;
    if (typeof value !== 'string') throw Error('Valeur d’index inconnue');
    return value;
  };
  let measureIndex = 0;
  const rows = catalogue.rows.map((row) => {
    if (!Array.isArray(row)) return row;
    const [slug, title, summary, ...fields] =
      columns && columnar
        ? [
            columns.slugs[measureIndex],
            decode(columns.titles[measureIndex]),
            decode(columns.summaries[measureIndex++]),
            .../** @type {ColumnMeasure} */ (row),
          ]
        : /** @type {PackedMeasure | LegacyPackedMeasure} */ (row);
    const [body, candidate, author, theme, year, scope, date, themes] =
      /** @type {[string | [number, string], ...Array<string|number|number[]>]} */ (
        fields
      );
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
      ...(Array.isArray(themes) ? { themes: themes.map(field) } : {}),
      year: field(year),
      scope: field(scope),
      date: field(date),
    };
  });
  if (columnar && measureIndex !== columns?.slugs.length)
    throw Error('Nombre de mesures incohérent');
  return rows;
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
  const cohorts = rows.filter((entry) => entry.birthFrom);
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
    const { input, query, tokens, literal, birth } = parseSearchQuery(
      filters.q,
    );
    if (!input || literal) return filterEntries(rows, filters);
    if (birth) {
      const matching = matchingCohorts(cohorts, filters, birth);
      if (matching.length) return matching;
    }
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
