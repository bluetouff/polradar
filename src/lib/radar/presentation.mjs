import { dayDifference, radarPollTitle, recentDays } from './polls.mjs';

/** @param {string} title @param {number | undefined} count */
export function scenarioDisplayTitle(title, count) {
  if (title === 'First round · Expanded field' && count)
    return `First round · ${count} candidates`;
  return title === 'Premier tour · offre élargie' && count
    ? `Premier tour · ${count} noms proposés`
    : title;
}

/** @typedef {ReturnType<typeof import('./polls.mjs').scenarioPairs>[number]} Pair */
/** @typedef {import('../data').Poll & {surveyId: string, published: string}} Observation */

/** @param {Pair} a @param {Pair} b */
function byScenarioOrder(a, b) {
  return (
    a.aNumber - b.aNumber || a.bNumber - b.bNumber || a.id.localeCompare(b.id)
  );
}

/**
 * Keep the documented graph intact. The catalogue uses a reference star
 * for its short list and keeps other first-round pairs available to select.
 * Second-round observations are read separately, one source table per duel.
 * @param {Observation[]} observations
 * @param {Pair[]} pairs
 * @param {{surveyId: string, observations: string[], checked: string}[]} protocols
 * @param {string} reviewedThrough
 */
export function presentSurveys(
  observations,
  pairs,
  protocols,
  reviewedThrough,
) {
  const pollsBySurvey = Map.groupBy(observations, ({ surveyId }) => surveyId);
  const pairsBySurvey = Map.groupBy(pairs, ({ surveyId }) => surveyId);
  const reviewsBySurvey = Map.groupBy(
    protocols.filter(({ checked }) => checked <= reviewedThrough),
    ({ surveyId }) => surveyId,
  );

  return [...reviewsBySurvey]
    .flatMap(([id, reviews]) => {
      const polls = pollsBySurvey.get(id);
      if (!polls?.length) return [];
      const byId = new Map(polls.map((poll) => [poll.id, poll]));
      const firstRoundPairs = (pairsBySurvey.get(id) ?? [])
        .filter(
          ({ aId, bId }) =>
            byId.get(aId)?.round === 'premier' &&
            byId.get(bId)?.round === 'premier',
        )
        .sort(byScenarioOrder);
      /** @type {Map<string, number>} */
      const numbers = new Map();
      for (const { observations } of reviews)
        observations.forEach((id, index) => {
          numbers.set(id, Math.min(numbers.get(id) ?? Infinity, index + 1));
        });

      const pairedIds = new Set(
        firstRoundPairs.flatMap(({ aId, bId }) => [aId, bId]),
      );
      const options = polls
        .filter(({ id }) => pairedIds.has(id))
        .sort(
          (a, b) =>
            b.results.length - a.results.length ||
            (numbers.get(a.id) ?? Number.MAX_SAFE_INTEGER) -
              (numbers.get(b.id) ?? Number.MAX_SAFE_INTEGER) ||
            a.id.localeCompare(b.id),
        );
      const referenceId = options[0]?.id ?? null;
      const referencePairs = firstRoundPairs.filter(
        ({ aId, bId }) => aId === referenceId || bId === referenceId,
      );

      const duels = polls
        .filter(
          ({ round, results }) => round === 'second' && results.length === 2,
        )
        .sort((a, b) => a.noticePage - b.noticePage || a.id.localeCompare(b.id))
        .map((poll) => ({
          id: poll.id,
          number: numbers.get(poll.id) ?? null,
          title: radarPollTitle(poll),
          rows: poll.results,
          noIntention: poll.noIntention,
          usefulSample: poll.usefulSample,
        }));

      if (!firstRoundPairs.length && !duels.length) return [];
      const { institute, published, fieldworkEnd } = [...polls].sort(
        (a, b) =>
          b.fieldworkEnd.localeCompare(a.fieldworkEnd) ||
          b.published.localeCompare(a.published) ||
          a.id.localeCompare(b.id),
      )[0];
      return [
        {
          id,
          institute,
          published,
          end: fieldworkEnd,
          firstRoundCount: pairedIds.size,
          firstRoundPairs,
          referencePairs,
          referenceId,
          duels,
        },
      ];
    })
    .sort((a, b) => b.end.localeCompare(a.end) || a.id.localeCompare(b.id));
}

/**
 * Find the pair with the largest sum of absolute shared-score differences.
 * Scores enter in hundredths of a point. Require two published scores on
 * both sides and prefer a current 14-day window when it has eligible pairs.
 * @param {Pair[]} pairs First-round pairs only.
 * @param {string} asOf
 */
export function selectFeaturedPair(pairs, asOf) {
  const scored = pairs.flatMap((pair) => {
    const deltas = pair.results.flatMap(({ delta }) =>
      delta !== null && Number.isFinite(delta)
        ? [Math.round(Math.abs(delta) * 100)]
        : [],
    );
    const days = dayDifference(pair.end, asOf);
    return deltas.length >= 2 && days >= 0
      ? [
          {
            pair,
            recent: days < recentDays,
            score: deltas.reduce((sum, x) => sum + x, 0),
          },
        ]
      : [];
  });
  return scored.sort(
    (a, b) =>
      Number(b.recent) - Number(a.recent) ||
      b.score - a.score ||
      b.pair.end.localeCompare(a.pair.end) ||
      a.pair.surveyId.localeCompare(b.pair.surveyId) ||
      byScenarioOrder(a.pair, b.pair),
  )[0]?.pair;
}

/**
 * Reading cue in percentage points, not a significance test. This is the
 * largest of the two indicative 95% margins at p = 50% under simple random
 * sampling. Use only a documented effective base on each side.
 * @param {number | null} a
 * @param {number | null} b
 */
export function pairNoiseThreshold(a, b) {
  return a !== null &&
    b !== null &&
    Number.isInteger(a) &&
    Number.isInteger(b) &&
    a > 0 &&
    b > 0
    ? 98 / Math.sqrt(Math.min(a, b))
    : null;
}
