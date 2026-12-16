import { reviewDigest } from '../documentary-review.mjs';

// Inclure l’objet du vote, la signature et le passage. Une nouvelle consultation
// du même contenu ne suffit pas à rendre la réponse caduque.
export function empreinteDossier({
  version,
  author,
  scope,
  sources,
  states,
  votes,
  interventions,
}) {
  return reviewDigest({
    version,
    author,
    scope,
    sources,
    states,
    votes: votes.map(({ source, ...v }) => ({
      ...v,
      urlSource: source.url,
      sha256: source.sha256,
      locator: source.locator,
    })),
    interventions: interventions.map(({ source, ...r }) => ({
      ...r,
      urlSource: source.url,
      passage: source.passage,
    })),
  });
}
export function aRelire(dossier, pin, versionCourante, review) {
  return (
    dossier.version !== versionCourante ||
    review === 'a-relire' ||
    empreinteDossier(dossier) !== pin
  );
}
