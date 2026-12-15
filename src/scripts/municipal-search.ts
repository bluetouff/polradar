import { oneTypo } from '../lib/features.mjs';
import terms from '../../mcp/municipal-terms.json';
import {
  communeCode,
  communeDataPath,
  communeLink,
  searchKey,
  updateCommuneIndex,
} from '../lib/communes.mjs';

import type { SearchEntry } from '../lib/search';

const connectors = new Set(terms.connectors.split(' '));
const labels = {
  median: ['Niveau de vie médian', 'Median living standard'],
  poverty: ['Taux de pauvreté', 'Poverty rate'],
  unemployment: ['Chômage au recensement', 'Census unemployment rate'],
  price: ['Prix de vente médian au m²', 'Median sale price per m²'],
  debt: ['Dette par habitant', 'Debt per resident'],
  revenue: [
    'Produits de fonctionnement par habitant',
    'Operating revenue per resident',
  ],
  expenses: [
    'Charges de fonctionnement par habitant',
    'Operating expenses per resident',
  ],
  accounts: ['Finances communales', 'Municipal finances'],
};
type Topic = keyof typeof labels;
const qualifiers: Partial<Record<Topic, string[]>> = terms.qualifiers;
const phrases = Object.entries(terms.topics) as [Topic, string[]][];
type Directory = Map<string, [string, string][]>;
let directory: Promise<Directory> | undefined;
async function loadNames() {
  const response = await fetch(communeDataPath + 'index.json', {
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    redirect: 'error',
  });
  if (!response.ok) throw Error('Annuaire indisponible');
  const { default: changes } =
    await import('../data/territoires/annuaire.json');
  const names: Directory = new Map();
  for (const entry of updateCommuneIndex(await response.json(), changes)) {
    const [code, name] = entry;
    const key = searchKey(name);
    if (!communeCode.test(code)) continue;
    names.set(code.toLowerCase(), [entry]);
    names.set(key, [...(names.get(key) ?? []), entry]);
  }
  return names;
}

// Use the same one-edit budget as the service. Codes, dates and short words
// are never corrected. Exact place names take precedence over suggestions.
const longWord = /^[a-z]{6,32}$/;
const qualifier =
  /^(?:0[1-9]|[1-8][0-9]|9[0-5]|2[ab]|9[78][0-9]|(?:[0-9]{2}|2[ab])[0-9]{3})$/;
const vocabulary = new Set([
  ...connectors,
  ...[...Object.values(terms.topics), ...Object.values(terms.qualifiers)]
    .flat()
    .flatMap((phrase) => phrase.split(' ')),
]);
const longTerms = [...vocabulary].filter((token) => longWord.test(token));

function correctedVocabulary(normalized: string) {
  const words = normalized.split(' ');
  if (words.length > 24) return;
  let changed = false;
  for (const [i, word] of words.entries()) {
    if (!longWord.test(word) || vocabulary.has(word)) continue;
    const near = longTerms.filter((v) => oneTypo(word, v));
    if (!near.length) continue;
    if (changed || near.length !== 1) return;
    words[i] = near[0];
    changed = true;
  }
  if (changed) return words.join(' ');
}

function nearbyPlaces(key: string, names: Directory) {
  const hits = new Map<string, [string, string]>();
  if (key.length > 96) return [];
  const words = key.split(' ');
  for (let pos = 0; pos < words.length; pos++) {
    const word = words[pos];
    if (vocabulary.has(word) || !longWord.test(word)) continue;
    const tryWord = (replacement: string) => {
      words[pos] = replacement;
      const found = names.get(words.join(' '));
      if (found) for (const e of found) hits.set(e[0], e);
    };
    for (let i = 0; i <= word.length; i++) {
      const prefix = word.slice(0, i),
        suffix = word.slice(i + 1);
      if (i + 1 < word.length && word[i] !== word[i + 1])
        tryWord(prefix + word[i + 1] + word[i] + word.slice(i + 2));
      if (i < word.length && word.length > 6) tryWord(prefix + suffix);
      for (const letter of 'abcdefghijklmnopqrstuvwxyz') {
        if (i < word.length && letter !== word[i])
          tryWord(prefix + letter + suffix);
        if (word.length < 32) tryWord(prefix + letter + word.slice(i));
      }
    }
    words[pos] = word;
  }
  return [...hits.values()].sort(([a], [b]) => a.localeCompare(b));
}

function parseTopics(normalized: string) {
  const topics: Topic[] = [];
  let text = ' ' + normalized + ' ';
  for (const [key, aliases] of phrases) {
    for (const alias of aliases) {
      const token = ' ' + alias + ' ';
      if (!text.includes(token)) continue;
      if (!topics.includes(key)) topics.push(key);
      text = text.replaceAll(token, ' ');
    }
    if (topics.includes(key)) {
      for (const phrase of qualifiers[key] ?? [])
        text = text.replaceAll(' ' + phrase + ' ', ' ');
    }
  }
  if (!topics.length || !text.trim()) return;
  return { topics, words: text.trim().split(' ') };
}

function resolvePlace(tokens: string[], names: Directory, fuzzy = false) {
  let words = tokens;
  const start = words.findIndex((word) => !connectors.has(word));
  if (start < 0) return [];
  let end = words.length - 1;
  while (connectors.has(words[end])) end--;
  let filter = '';
  if (end > start && qualifier.test(words[end])) {
    filter = words[end].toUpperCase();
    end--;
    while (
      end >= start &&
      ['department', 'departement', 'code', 'insee'].includes(words[end])
    )
      end--;
    if (end < start) return [];
    words = words.slice(0, end + 1);
  }
  for (let len = words.length; len >= end - start + 1; len--) {
    for (
      let i = Math.max(0, end - len + 1);
      i <= Math.min(start, words.length - len);
      i++
    ) {
      const key = words.slice(i, i + len).join(' ');
      const expanded = key
        .replace(/^(au|du) /, 'le ')
        .replace(/^(aux|des) /, 'les ');
      const hits =
        names.get(key) ??
        names.get(expanded) ??
        (fuzzy ? nearbyPlaces(expanded, names) : []);
      if (hits.length) return hits.filter(([code]) => code.startsWith(filter));
    }
  }
  return [];
}

export async function municipalSearch(
  query: string,
  en = false,
): Promise<SearchEntry[]> {
  const normalized = searchKey(query.replaceAll('²', '2'));
  const exact = parseTopics(normalized);
  const fixed = correctedVocabulary(normalized);
  const corrected = fixed ? parseTopics(fixed) : undefined;
  if (!exact?.topics.length && !corrected?.topics.length) return [];
  directory ??= loadNames().catch((error) => {
    directory = undefined;
    throw error;
  });
  const names = await directory;
  for (const [parsed, fuzzy] of [
    [exact, false],
    [corrected, false],
    [exact, true],
  ] as const) {
    if (!parsed || (fuzzy && parsed.words.length > 12)) continue;
    const matches = resolvePlace(parsed.words, names, fuzzy);
    if (!matches.length) continue;
    const topics = parsed.topics;
    return matches.map(([code, name]) => ({
      id: 'commune-' + code,
      type: 'territoire',
      title: name + ' · ' + code,
      text: topics.map((key) => labels[key][en ? 1 : 0]).join(' · '),
      url: (en ? '/en/local-indicators/' : '/territoires/') + communeLink(code),
      candidate: '',
      theme: '',
      year: '',
      scope: '',
      date: '',
    }));
  }
  return [];
}
