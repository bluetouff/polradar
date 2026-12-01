import { normalize } from './features.mjs';
import lexicon from '../../mcp/lexique-recherche.json';

const openers = new Set(lexicon.questions.debuts.split(' '));
for (const opener of [
  'qui',
  'ou',
  'quand',
  'pourquoi',
  'combien',
  'comparer',
  'compare',
  'comparez',
  'verifier',
  'verifiez',
  'simuler',
  'simulez',
  'expliquer',
  'expliquez',
  'donne',
  'donnez',
  'indique',
  'indiquez',
  'precise',
  'precisez',
])
  openers.add(opener);

export function isDocumentaryQuestion(query: string) {
  const input = normalize(query);
  if (/^(?:biographie|parcours) (?:de |du |d['’])\S/u.test(input)) return true;
  if (input.includes('?')) return true;
  return input.split(/[.!] +/u).some((sentence) => {
    const start = sentence.match(/^(?:(?:a|de|dans|pour|sur) )?([a-z]+)/u)?.[1];
    return Boolean(start && openers.has(start) && /[\s'’]/u.test(sentence));
  });
}

export function documentaryKeywords(query: string) {
  const text = normalize(query);
  const qualified = text.match(
    /^(?:que (?:proposent|prevoient) les (?:candidats|candidatures|partis) (?:sur|pour|en matiere de)|comparer les propositions (?:relatives (?:au|aux|a)|sur))\s+(.+?)\s*\??$/u,
  );
  return qualified
    ? qualified[1].replace(/^(?:le|la|les|du|des)\s+|^l['’]/u, '')
    : query;
}
