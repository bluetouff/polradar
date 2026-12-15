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

export async function municipalSearch(
  query: string,
  en = false,
): Promise<SearchEntry[]> {
  const normalized = searchKey(query.replaceAll('²', '2'));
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
  if (!topics.length) return [];
  if (!text.trim()) return [];
  const words = text.trim().split(' ');
  const start = words.findIndex((word) => !connectors.has(word));
  if (start < 0) return [];
  let end = words.length - 1;
  while (connectors.has(words[end])) end--;
  directory ??= loadNames().catch((error) => {
    directory = undefined;
    throw error;
  });
  const names = await directory;
  // The longest complete name retains articles such as Le Havre or La Rochelle.
  for (let len = words.length; len >= end - start + 1; len--) {
    for (
      let i = Math.max(0, end - len + 1);
      i <= Math.min(start, words.length - len);
      i++
    ) {
      const key = words.slice(i, i + len).join(' ');
      const matches =
        names.get(key) ??
        names.get(
          key.replace(/^(au|du) /, 'le ').replace(/^(aux|des) /, 'les '),
        );
      if (!matches) continue;
      return matches.map(([code, name]) => ({
        id: 'commune-' + code,
        type: 'territoire',
        title: name + ' · ' + code,
        text: topics.map((key) => labels[key][en ? 1 : 0]).join(' · '),
        url:
          (en ? '/en/local-indicators/' : '/territoires/') + communeLink(code),
        candidate: '',
        theme: '',
        year: '',
        scope: '',
        date: '',
      }));
    }
  }
  return [];
}
