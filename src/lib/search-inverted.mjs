import {
  allowsSearchPrefix,
  allowsSearchTypo,
  filterEntries,
  searchIndexTerms,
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
const catalogueVersion = 6;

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

// V5 shares words with slugs. The most frequent codes use two UTF-8 bytes.
// Reserve the entire range, including the escape itself, even in literal text.
const wordPattern = /[a-zA-Z\u00c0-\u01ff]{3,}/g;
const escapeWordCode = '\u0200';
const firstWordCode = 0x0201;
const maxWords = 0x2000 - firstWordCode;

// V6 uses A…Z as positions in the measure title. A literal slug is lowercase,
// so "AC-2027" reads as the first and third words, then the literal "2027".
// Keep this independent of search tokenisation: older editions must stay readable.
const maxSlugLength = 512;
/** @param {string} title */
function slugWords(title) {
  return (
    title
      .replace(/[^ a-zA-Z0-9À-ÿŒœŸ\u0300-\u036f'’]+/g, ' ')
      .normalize('NFD')
      .toLowerCase()
      .replace(/[\u0300-\u036f'’]/g, '')
      .replace(/œ/g, 'oe')
      .match(/[a-z0-9]+/g)
      ?.slice(0, 26) ?? []
  );
}

/** @param {string} slug @param {string} title */
function packSlug(slug, title) {
  const words = slugWords(title);
  return slug
    .split('-')
    .map((term) => {
      const position = words.indexOf(term);
      return position < 0 ? term : String.fromCharCode(65 + position);
    })
    .join('-')
    .replace(/([A-Z])-(?=[A-Z])/g, '$1');
}

/** @param {string} code @param {string} title */
function unpackSlug(code, title) {
  if (!/^(?:[a-z0-9]+|[A-Z]+)(?:-(?:[a-z0-9]+|[A-Z]+))*$/.test(code))
    throw Error('Identifiant de mesure invalide');
  if (!/[A-Z]/.test(code)) return code;
  const words = slugWords(title);
  const parts = code.match(/[a-z0-9]+|[A-Z]/g) ?? [];
  let length = parts.length - 1;
  for (let i = 0; i < parts.length; i++) {
    const token = parts[i];
    const position = token.charCodeAt(0) - 65;
    const word = position >= 0 && position < 26 ? words[position] : token;
    if (!word) throw Error('Référence au titre inconnue');
    length += word.length;
    if (length > maxSlugLength) throw Error('Identifiant de mesure trop long');
    parts[i] = word;
  }
  return parts.join('-');
}

/** @param {string[]} values */
function frequentWords(values) {
  /** @type {Map<string, number>} */
  const counts = new Map();
  for (const value of values)
    for (const [word] of value.matchAll(wordPattern))
      counts.set(word, (counts.get(word) ?? 0) + 1);
  return [...counts]
    .filter(([, n]) => n > 1)
    .sort((a, b) => b[1] - a[1])
    .slice(0, maxWords)
    .map(([word]) => word);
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
      slug.length > maxSlugLength ||
      !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) ||
      Object.keys(row).some((field) => !measureFields.has(field))
    )
      return row;
    // Canonical measures can recover their id and URL from the same slug.
    // Keep the summary once when it is also a verbatim part of the text.
    const offset = summary ? text.indexOf(summary) : -1;
    measures.slugs.push(packSlug(slug, title));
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
  measures.words = frequentWords(
    measures.titles.concat(measures.summaries, measures.slugs),
  );
  const codes = new Map(
    measures.words.map((word, i) => [
      word,
      String.fromCharCode(firstWordCode + i),
    ]),
  );
  /** @param {string} value */
  const encode = (value) =>
    value.replace(/[\u0200-\u1fff]|[a-zA-Z\u00c0-\u01ff]{3,}/g, (word) =>
      word.length === 1 ? escapeWordCode + word : (codes.get(word) ?? word),
    );
  measures.slugs = measures.slugs.map(encode);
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
  const positional = catalogue.version === catalogueVersion;
  const shared = positional || catalogue.version === 5;
  const columnar = shared || catalogue.version === 4;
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
      columns.words.length > (shared ? maxWords : 4096) ||
      columns.titles.length !== columns.slugs.length ||
      columns.summaries.length !== columns.slugs.length)
  )
    throw Error('Colonnes d’index incohérentes');
  const codes = shared
    ? /\u0200[\u0200-\u1fff]|[\u0200-\u1fff]/g
    : /\uf000[\ue000-\uf000]|[\ue000-\uefff]/g;
  const base = shared ? firstWordCode : 0xe000;
  /** @param {string} value @param {number} [limit] */
  const decode = (value, limit = Infinity) => {
    if (typeof value !== 'string') throw Error('Texte d’index inconnu');
    let length = value.length;
    if (length > limit) throw Error('Identifiant de mesure trop long');
    return value.replace(codes, (code) => {
      if (code.length === 2) return code[1];
      const word = columns?.words[code.charCodeAt(0) - base];
      if (typeof word !== 'string') throw Error('Mot d’index inconnu');
      length += word.length - 1;
      if (length > limit) throw Error('Identifiant de mesure trop long');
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
    const [storedSlug, title, summary, ...fields] =
      columns && columnar
        ? [
            shared
              ? decode(
                  columns.slugs[measureIndex],
                  positional ? maxSlugLength : Infinity,
                )
              : columns.slugs[measureIndex],
            decode(columns.titles[measureIndex]),
            decode(columns.summaries[measureIndex++]),
            .../** @type {ColumnMeasure} */ (row),
          ]
        : /** @type {PackedMeasure | LegacyPackedMeasure} */ (row);
    const slug = positional ? unpackSlug(storedSlug, title) : storedSlug;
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
  /** @type {string[]} */
  const headings = [];
  const terms = new Map();
  // Post title words first. The last row id is also a duplicate guard,
  // so a repeated term never needs a second Set or a lookup in the title.
  function post(word, id, inTitle) {
    let term = terms.get(word);
    if (!term) {
      term = { previous: -1, deltas: [] };
      terms.set(word, term);
    }
    // Lower bit records an exact match in the title. Upper bits are row deltas.
    if (term.previous === id) return;
    term.deltas.push((id - term.previous) * 2 + inTitle);
    term.previous = id;
  }
  rows.forEach((row, id) => {
    const { title, body, heading } = searchIndexTerms(row);
    headings.push(heading);
    for (const word of title) post(word, id, 1);
    for (const word of body) post(word, id, 0);
  });
  const words = [...terms.keys()].sort();
  return {
    version,
    rows,
    words,
    headings,
    deltas: words.map((word) => terms.get(word).deltas),
  };
}

/** @param {ReturnType<typeof buildCompactSearch>} index */
export function readCompactSearch({
  version: format,
  rows,
  words,
  deltas,
  headings: prepared,
}) {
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
  // Version 1 archives do not include the worker’s precomputed headings.
  const headings = prepared ?? rows.map((row) => normalize(row.title));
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
