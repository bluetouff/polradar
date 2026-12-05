import { normalize } from './features.mjs';

export function documentaryKeywords(query: string) {
  const text = normalize(query);
  const qualified = text.match(
    /^(?:que (?:proposent|prevoient) les (?:candidats|candidatures|partis) (?:sur|pour|en matiere de)|comparer les propositions (?:relatives (?:au|aux|a)|sur))\s+(.+?)\s*\??$/u,
  );
  return qualified
    ? qualified[1].replace(/^(?:le|la|les|du|des)\s+|^l['’]/u, '')
    : query;
}
