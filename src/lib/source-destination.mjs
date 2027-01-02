export const nfpLegislativeAgreementUrl =
  'https://lfi04.fr/wp-content/uploads/2025/03/PROGRAMME-FRONT-POPULAIRE.pdf';

export const nfpOriginal =
  'https://melenchon2027.fr/wp-content/uploads/2026/04/PROGRAMME-FRONT-POPULAIRE.pdf';
const retired = new Set([
  'https://parti-equinoxe.fr/12734-2/',
  'https://www.avecretailleau.fr/projet/mesure/refaire-de-l-ecole-un-sanctuaire-restaurer-l-autorite-et',
]);

/** @param {string | undefined} url */
export function sourceDestination(url) {
  if (!url) return url;
  const [documentUrl] = url.split('#', 1);
  if (retired.has(documentUrl)) return undefined;
  if (documentUrl === nfpOriginal)
    return nfpLegislativeAgreementUrl + url.slice(documentUrl.length);
  return url;
}
