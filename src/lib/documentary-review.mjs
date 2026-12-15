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

// The evidence digest is an input to the qualification, not its substitute.
// A changed source and a changed annotation must be distinguishable.
export function transitionReview(
  evidence,
  evolution,
  reviewedOn,
  method,
  transitionKinds,
) {
  const { start, end, tracks, transitions, reviewHash, qualificationHash } =
    evolution;
  const matches =
    reviewDigest({
      method,
      transitionKinds,
      reviewedOn,
      start,
      end,
      tracks,
      transitions,
      reviewHash,
    }) === qualificationHash;
  const warning =
    'Qualification à relire. La méthode, le périmètre ou les annotations ont changé depuis la revue.';
  return {
    ...evidence,
    evidenceStatus: evidence.status,
    qualification: {
      id: 'controle-des-transitions',
      version: 1,
      status: matches ? 'conforme' : 'a-relire',
    },
    status: matches ? evidence.status : 'a-relire',
    message: matches
      ? evidence.message
      : [evidence.message, warning].filter(Boolean).join(' '),
  };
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
