import { createHash } from 'node:crypto';

// A locator belongs to a version, not just to the linked PDF.
export const passageKey = ({ version, id, url, passage }) =>
  JSON.stringify([version, id, url, passage]);

export function qualifiesEvidence(primary, facet, proof, links) {
  if (
    proof.author !== primary.author ||
    proof.scope !== primary.scope ||
    !proof.passage?.trim()
  )
    return false;
  if (proof.version === primary.version) return true;
  return links.some(
    (link) =>
      link.kind === 'complement' &&
      link.from === primary.version &&
      link.to === proof.version &&
      link.source === proof.id &&
      link.passage === proof.passage &&
      link.facets.includes(facet),
  );
}

// Ignore property order, never list order or source metadata. No runtime network.
export function reviewDigest(value) {
  return createHash('sha256')
    .update(
      JSON.stringify(value, (_, v) =>
        v && typeof v === 'object' && !Array.isArray(v)
          ? Object.fromEntries(
              Object.keys(v)
                .sort()
                .map((key) => [key, v[key]]),
            )
          : v,
      ),
    )
    .digest('hex');
}

export function reviewStatus(expected, records, versions) {
  const stale =
    versions.some((v) => v.reviewed !== v.current) ||
    reviewDigest(records) !== expected;
  return {
    id: 'controle-des-pieces',
    version: 1,
    status: stale ? 'a-relire' : 'conforme',
    versions,
    message: stale
      ? 'Revue à refaire. Une pièce ou une version a changé depuis la relecture. Le résultat décrit la version relue.'
      : null,
  };
}
