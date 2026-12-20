import { createHash } from 'node:crypto';
import { comparePollWaves } from '../features.mjs';
import { shiftDay } from './time.mjs';
import { personId } from './exploration.mjs';
export { canonicalInstitute } from './institute.mjs';
import { canonicalInstitute } from './institute.mjs';
import reviews from '../../data/radar-poll-equivalences.json' with { type: 'json' };

/** @typedef {import('../data').Poll} Poll */
/** @typedef {Poll['results'][number]} Result */
/** @typedef {Poll & {surveyId: string, published: string, question: Extract<NonNullable<Poll['question']>, {status: 'verifiee'}>}} ReviewedPoll */

export const methodVersion = 'radar-v2';
export const recentDays = 14;
export const referenceDays = 30;
const toleranceDays = 7;

export const dayDifference = (from, to) =>
  (Date.parse(to) - Date.parse(from)) / 86_400_000;

export const digest = (data) =>
  createHash('sha256').update(JSON.stringify(data)).digest('hex');

export const stableId = (kind, data) => kind + '-' + digest(data).slice(0, 24);

const typography = (value) =>
  value.normalize('NFC').trim().replace(/\s+/gu, ' ');
/** @param {ReviewedPoll} poll */
const questionScope = (poll, base = poll.question.base) => [
  poll.round,
  poll.questionKey,
  typography(poll.population),
  typography(poll.method),
  typography(base),
  poll.question.equivalence
    ? ['reviewed', poll.question.equivalence.key]
    : ['exact', typography(poll.question.wording)],
];
/** @param {ReviewedPoll} poll */
const lineup = (poll) => poll.results.map(({ id }) => id).sort();
/** @param {Poll} poll */
export const radarPollTitle = (poll) => poll.radarTitle ?? poll.scenario;
/** @param {ReviewedPoll} poll */
const documentedScope = (poll, ids = lineup(poll)) => [
  ...questionScope(poll),
  ids,
  // An alliance or option can be part of the documented scenario label.
  typography(poll.scenario),
];

export function scopeFingerprint(poll) {
  return digest([
    ...documentedScope(poll),
    poll.noticeSource,
    poll.noticePage,
    poll.question.sourceId,
    poll.question.page,
  ]);
}

const equivalences = new Map(
  reviews.flatMap((review) =>
    review.observations.map(({ id, scope, configuration }) => [
      id,
      { ...review, scope, configuration },
    ]),
  ),
);

export function validateScopeReviews(polls) {
  const byId = new Map(polls.map((poll) => [poll.id, poll]));
  if (
    equivalences.size !==
    reviews.reduce((count, row) => count + row.observations.length, 0)
  )
    throw Error('Observation attestée plusieurs fois');
  for (const [id, review] of equivalences) {
    const poll = byId.get(id);
    if (
      poll?.question?.status !== 'verifiee' ||
      review.scope !== scopeFingerprint(poll)
    )
      throw Error('Périmètre Radar à relire : ' + id);
  }
}

function reviewedScope(poll, reviewedThrough) {
  const review = equivalences.get(poll.id);
  return review &&
    review.checked <= reviewedThrough &&
    review.scope === scopeFingerprint(poll)
    ? review
    : null;
}

function seriesScope(poll, reviewedThrough, ids = lineup(poll)) {
  const review = reviewedScope(poll, reviewedThrough);
  return review
    ? [
        'atteste',
        review.population,
        review.method,
        review.base,
        poll.round,
        poll.questionKey,
        review.configuration,
        ids,
      ]
    : documentedScope(poll, ids);
}

// Reuse the reviewed series contract. Canonicalise aliases only for this
// additional grouping, never the existing fingerprints or historical IDs.
export function leadScope(poll, reviewedThrough) {
  const ids = poll.results.map(({ id }) => personId(id)).sort();
  const keys = seriesScope(poll, reviewedThrough, ids);
  const reviewed = keys[0] === 'atteste';
  return {
    leadScope: digest(keys),
    leadBasis: reviewed
      ? 'attestation'
      : poll.question.equivalence
        ? 'equivalence'
        : 'exact',
  };
}

/** @param {Poll} poll */
function admission(poll, asOf, reviewedThrough) {
  if (!poll.published) return 'publication-inconnue';
  if (poll.published > asOf) return 'publication-apres-arret';
  if (poll.question?.status !== 'verifiee') return 'question-a-relire';
  if (poll.question.checked > reviewedThrough) return 'relecture-apres-arret';
  if (
    !poll.surveyId ||
    !poll.fieldworkStart ||
    !poll.fieldworkEnd ||
    poll.fieldworkStart > poll.fieldworkEnd ||
    poll.fieldworkEnd > poll.published
  )
    return 'terrain-incomplet';
  if (
    ![
      poll.question.base,
      poll.question.wording,
      poll.population,
      poll.method,
    ].every(
      (value) =>
        value.trim() &&
        !/^(?:inconnu[e]?|non (?:précisé[e]?|documenté[e]?|renseigné[e]?))\b/iu.test(
          value,
        ),
    ) ||
    new Set(poll.results.map(({ id }) => id)).size !== poll.results.length
  )
    return 'perimetre-incomplet';
  return null;
}

/** @param {Result | undefined} result */
function exact(result) {
  if (!result || result.percentage === null || result.below !== undefined)
    return null;
  const bp = Math.round(result.percentage * 100);
  if (Math.abs(bp / 100 - result.percentage) > Number.EPSILON)
    throw Error('Précision de sondage supérieure au point de base');
  return bp;
}

/** @param {number[]} values Values in basis points. */
export function distribution(values) {
  const count = values.length;
  if (count < 3)
    return {
      count,
      median: null,
      min: null,
      max: null,
      amplitude: null,
      iqr: null,
    };
  const sorted = [...values].sort((a, b) => a - b);
  const quantile = (probability) => {
    const index = (count - 1) * probability;
    const left = Math.floor(index);
    return (
      sorted[left] +
      (index - left) * (sorted[Math.min(left + 1, count - 1)] - sorted[left])
    );
  };
  return {
    count,
    median: quantile(0.5) / 100,
    min: sorted[0] / 100,
    max: sorted[count - 1] / 100,
    amplitude: (sorted[count - 1] - sorted[0]) / 100,
    iqr: count >= 5 ? (quantile(0.75) - quantile(0.25)) / 100 : null,
  };
}

/** @param {ReviewedPoll[]} rows */
function latestTerrains(rows) {
  const terrains = new Set();
  const institutes = new Set();
  return [...rows]
    .sort((a, b) => comparePollWaves(b, a))
    .filter((row) => {
      const institute = canonicalInstitute(row.institute);
      if (terrains.has(row.surveyId) || institutes.has(institute)) return false;
      terrains.add(row.surveyId);
      institutes.add(institute);
      return true;
    });
}

/** @typedef {Pick<Poll, 'institute' | 'surveyId' | 'fieldworkStart' | 'fieldworkEnd' | 'method'>} Wave */
/** @param {Wave} a @param {Wave} b */
export function distinctWaves(a, b) {
  return (
    canonicalInstitute(a.institute) === canonicalInstitute(b.institute) &&
    !!a.surveyId &&
    !!b.surveyId &&
    a.surveyId !== b.surveyId &&
    !!a.fieldworkEnd &&
    !!b.fieldworkStart &&
    a.fieldworkEnd < b.fieldworkStart &&
    !/\b(?:rolling|vagues? glissantes?|panel longitudinal|mêmes répondants|échantillon (?:commun|réinterrogé))\b/iu.test(
      a.method + ' ' + b.method,
    )
  );
}

/** @param {{poll: ReviewedPoll, bp: number}} row */
function measurement({ poll, bp }) {
  return {
    observationId: poll.id,
    institute: poll.institute,
    value: bp / 100,
    end: poll.fieldworkEnd,
  };
}

/** @param {ReviewedPoll[]} rows @param {Result} candidate */
function numericMeasures(rows, candidate) {
  return rows.flatMap((poll) => {
    const bp = exact(poll.results.find(({ id }) => id === candidate.id));
    return bp === null ? [] : [{ poll, bp }];
  });
}

/** @param {ReviewedPoll[]} rows @param {Result} candidate */
function seriesPoint(rows, candidate, asOf, reviewedThrough) {
  const available = rows.filter(
    (poll) =>
      poll.published <= asOf && poll.question.checked <= reviewedThrough,
  );
  const numerics = numericMeasures(available, candidate);
  const latest = latestTerrains(
    available.filter(
      (poll) =>
        dayDifference(poll.fieldworkEnd, asOf) >= 0 &&
        dayDifference(poll.fieldworkEnd, asOf) < recentDays,
    ),
  );
  const points =
    /** @type {{observationId:string,institute:string,value:number,end:string}[]} */ ([]);
  const pairs =
    /** @type {{institute:string,previousId:string,observationId:string,previous:number,current:number,days:number,delta:number,deltaBp:number,belowResolution:boolean}[]} */ ([]);
  for (const poll of latest) {
    const b = numerics.find((row) => row.poll === poll);
    if (!b) continue;
    const previous = numerics
      .filter(
        ({ poll: a }) =>
          distinctWaves(a, poll) &&
          Math.abs(
            dayDifference(a.fieldworkEnd, poll.fieldworkEnd) - referenceDays,
          ) <= toleranceDays,
      )
      .sort(
        (a, b) =>
          Math.abs(
            dayDifference(a.poll.fieldworkEnd, poll.fieldworkEnd) -
              referenceDays,
          ) -
            Math.abs(
              dayDifference(b.poll.fieldworkEnd, poll.fieldworkEnd) -
                referenceDays,
            ) ||
          b.poll.fieldworkEnd.localeCompare(a.poll.fieldworkEnd) ||
          a.poll.id.localeCompare(b.poll.id),
      )[0];
    points.push({
      observationId: poll.id,
      institute: poll.institute,
      value: b.bp / 100,
      end: poll.fieldworkEnd,
    });
    if (previous) {
      const deltaBp = b.bp - previous.bp;
      pairs.push({
        institute: poll.institute,
        previousId: previous.poll.id,
        observationId: poll.id,
        previous: previous.bp / 100,
        current: b.bp / 100,
        days: dayDifference(previous.poll.fieldworkEnd, poll.fieldworkEnd),
        delta: deltaBp / 100,
        deltaBp,
        belowResolution:
          deltaBp !== 0 &&
          Math.abs(deltaBp) <
            Math.max(
              previous.poll.rounding === 'unite' ? 100 : 0,
              poll.rounding === 'unite' ? 100 : 0,
            ),
      });
    }
  }
  return {
    observations: numerics
      .filter(
        ({ poll }) =>
          dayDifference(poll.fieldworkEnd, asOf) <
          recentDays + referenceDays + toleranceDays,
      )
      .map(measurement)
      .sort(
        (a, b) =>
          b.end.localeCompare(a.end) ||
          a.observationId.localeCompare(b.observationId),
      ),
    dispersion: {
      ...distribution(points.map(({ value }) => Math.round(value * 100))),
      points,
    },
    variation: {
      ...distribution(pairs.map(({ deltaBp }) => deltaBp)),
      up: pairs.filter(({ deltaBp }) => deltaBp > 0).length,
      equal: pairs.filter(({ deltaBp }) => deltaBp === 0).length,
      down: pairs.filter(({ deltaBp }) => deltaBp < 0).length,
      pairs,
    },
  };
}

/** @param {Map<string, ReviewedPoll[]>} scopes */
function documentedHistory(scopes, reviewedThrough) {
  return [...scopes].flatMap(([scopeId, rows]) => {
    const byInstitute = Object.groupBy(
      rows.filter((poll) => reviewedScope(poll, reviewedThrough)),
      (poll) => canonicalInstitute(poll.institute),
    );
    return Object.entries(byInstitute).flatMap(([institute, waves]) => {
      if (waves.length < 2) return [];
      const independent = /** @type {ReviewedPoll[]} */ ([]);
      for (const poll of waves.toReversed()) {
        const next = independent.at(-1);
        if (!next || distinctWaves(poll, next)) independent.push(poll);
      }
      if (independent.length < 2) return [];
      const latest = independent[0];
      const scopeAttestation = [
        ...new Set(
          independent.flatMap(
            (poll) => reviewedScope(poll, reviewedThrough)?.evidence ?? [],
          ),
        ),
      ];
      return latest.results.flatMap((candidate) => {
        const observations = numericMeasures(independent, candidate).map(
          measurement,
        );
        if (observations.length < 2) return [];
        const id = stableId('serie-historique', [
          scopeId,
          institute,
          candidate.id,
        ]);
        return [
          {
            id,
            url: '/radar/suivre/' + candidate.id + '/#' + id,
            scopeId,
            candidateId: candidate.id,
            name: candidate.name,
            title: candidate.name + ' · ' + radarPollTitle(latest),
            scenario: latest.scenario,
            round: latest.round,
            referenceObservationId: latest.id,
            base: latest.question.base,
            population: latest.population,
            method: latest.method,
            institute: latest.institute,
            scopeAttestation,
            observations,
          },
        ];
      });
    });
  });
}

/** @template {Poll} P @param {P[]} polls @param {string} asOf */
export function analysedPolls(polls, asOf, reviewedThrough = asOf) {
  const exclusions = Object.create(null);
  const reviewed = /** @type {ReviewedPoll[]} */ ([]);
  const publicPolls = polls.filter(
    (poll) => poll.published && poll.published <= asOf,
  );
  for (const poll of polls) {
    const reason = admission(poll, asOf, reviewedThrough);
    if (reason) exclusions[reason] = (exclusions[reason] ?? 0) + 1;
    else reviewed.push(/** @type {ReviewedPoll} */ (poll));
  }
  /** @type {Map<string, ReviewedPoll[]>} */
  const unique = new Map();
  for (const poll of reviewed.sort(comparePollWaves)) {
    const key = JSON.stringify([
      poll.surveyId,
      seriesScope(poll, reviewedThrough),
    ]);
    const copies = unique.get(key) ?? [];
    copies.push(poll);
    unique.set(key, copies);
  }
  const observations = [...unique.values()]
    .flatMap((copies) => {
      const last = copies.at(-1);
      if (!last) return [];
      const samePublication = copies.filter(
        (poll) => poll.published === last.published,
      );
      const values = new Set(
        samePublication.map((poll) =>
          digest([...poll.results].sort((a, b) => a.id.localeCompare(b.id))),
        ),
      );
      if (values.size > 1) {
        exclusions['reprises-contradictoires'] =
          (exclusions['reprises-contradictoires'] ?? 0) + copies.length;
        return [];
      }
      if (copies.length > 1)
        exclusions['reprises-meme-terrain'] =
          (exclusions['reprises-meme-terrain'] ?? 0) + copies.length - 1;
      return [last];
    })
    .sort(comparePollWaves);
  const scopes = /** @type {Map<string, ReviewedPoll[]>} */ (new Map());
  for (const poll of observations) {
    const key = stableId('configuration', seriesScope(poll, reviewedThrough));
    if (!scopes.has(key)) scopes.set(key, []);
    scopes.get(key).push(poll);
  }
  const series = [...scopes]
    .flatMap(([scopeId, rows]) => {
      const latest = rows.at(-1);
      const attested = reviewedScope(latest, reviewedThrough);
      const anchoredScope = (poll) =>
        stableId('configuration', ['observation', poll.id]);
      const stableScope = attested ? scopeId : anchoredScope(rows[0]);
      // Keep individual observations of current configurations, even if a
      // calculation requires more institutes. Older scopes remain in the polls.
      if (dayDifference(latest.fieldworkEnd, asOf) >= recentDays) return [];
      return latest.results.map((candidate) => ({
        id: stableId('serie', [stableScope, candidate.id]),
        scopeId: stableScope,
        legacyIds: [
          ...new Set(
            rows.flatMap((poll) => [
              stableId('serie', [
                stableId('configuration', documentedScope(poll)),
                candidate.id,
              ]),
              stableId('serie', [anchoredScope(poll), candidate.id]),
            ]),
          ),
        ].filter((id) => id !== stableId('serie', [stableScope, candidate.id])),
        scopeAttestation: attested ? attested.evidence : [],
        candidateId: candidate.id,
        name: candidate.name,
        title: candidate.name + ' · ' + radarPollTitle(latest),
        scenario: latest.scenario,
        round: latest.round,
        base: latest.question.base,
        population: latest.population,
        method: latest.method,
        referenceObservationId: latest.id,
        exactObservations: rows.filter(
          (poll) =>
            exact(poll.results.find(({ id }) => id === candidate.id)) !== null,
        ).length,
        asOf,
        history: [-35, -28, -21, -14, -7, 0].map((days) => {
          const date = shiftDay(asOf, days);
          const reviewDate = days === 0 ? reviewedThrough : date;
          const point = seriesPoint(
            rows,
            candidate,
            date,
            reviewDate,
          ).variation;
          return { date, median: point.median, institutes: point.count };
        }),
        ...seriesPoint(rows, candidate, asOf, reviewedThrough),
      }));
    })
    .sort(
      (a, b) =>
        a.name.localeCompare(b.name, 'fr') ||
        a.scenario.localeCompare(b.scenario, 'fr') ||
        a.id.localeCompare(b.id),
    );
  const canonicalIds = new Set(series.map(({ id }) => id));
  const observedById = new Map(observations.map((poll) => [poll.id, poll]));
  for (const row of [...series].sort((a, b) =>
    comparePollWaves(
      observedById.get(b.referenceObservationId),
      observedById.get(a.referenceObservationId),
    ),
  )) {
    row.legacyIds = row.legacyIds.filter((id) => {
      if (canonicalIds.has(id)) return false;
      canonicalIds.add(id);
      return true;
    });
  }
  return {
    coverage: {
      total: polls.length,
      public: publicPolls.length,
      reviewed: observations.length,
      exclusions,
    },
    publicPolls,
    observations,
    series,
    historicalSeries: documentedHistory(scopes, reviewedThrough),
  };
}

function documentedBase(poll, baseWithSample) {
  if (!baseWithSample) return poll.question.base;
  const text = typography(poll.question.base);
  const match =
    /^(Suffrages exprimés parmi les inscrits certains d’aller voter)\. La notice indique (\d[\d ]*) personnes dans cette base\.$/u.exec(
      text,
    );
  return match && Number(match[2].replaceAll(' ', '')) === poll.usefulSample
    ? match[1]
    : null;
}

/** @param {ReviewedPoll} a @param {ReviewedPoll} b */
export function scenarioDifference(
  a,
  b,
  baseWithSample = false,
  reviewedThrough = '',
) {
  const baseA = documentedBase(a, baseWithSample),
    baseB = documentedBase(b, baseWithSample);
  const reviewedA = reviewedScope(a, reviewedThrough);
  const reviewedB = reviewedScope(b, reviewedThrough);
  const sameReviewedScope =
    reviewedA &&
    reviewedB &&
    a.round === b.round &&
    a.questionKey === b.questionKey &&
    reviewedA.population === reviewedB.population &&
    reviewedA.method === reviewedB.method &&
    reviewedA.base === reviewedB.base;
  if (
    a.id === b.id ||
    a.surveyId !== b.surveyId ||
    canonicalInstitute(a.institute) !== canonicalInstitute(b.institute) ||
    a.noticeSource !== b.noticeSource ||
    a.fieldworkStart !== b.fieldworkStart ||
    a.fieldworkEnd !== b.fieldworkEnd ||
    !baseA ||
    !baseB ||
    (!sameReviewedScope &&
      JSON.stringify(questionScope(a, baseA)) !==
        JSON.stringify(questionScope(b, baseB)))
  )
    return null;
  const left = new Map(a.results.map((result) => [result.id, result]));
  const right = new Map(b.results.map((result) => [result.id, result]));
  const added = b.results
    .filter(({ id }) => !left.has(id))
    .map(({ name }) => name)
    .sort();
  const removed = a.results
    .filter(({ id }) => !right.has(id))
    .map(({ name }) => name)
    .sort();
  if (!added.length && !removed.length) return null;
  const kind =
    added.length === 1 && removed.length === 0
      ? 'ajout'
      : added.length === 0 && removed.length === 1
        ? 'retrait'
        : added.length === 1 && removed.length === 1
          ? 'substitution'
          : 'multiple';
  const results = [...new Set([...left.keys(), ...right.keys()])]
    .map((id) => {
      const before = left.get(id),
        after = right.get(id);
      const aBp = exact(before),
        bBp = exact(after);
      const status = (result) =>
        !result
          ? 'non-teste'
          : result.below !== undefined
            ? 'sous-le-seuil'
            : result.percentage === null
              ? 'non-publie'
              : 'exact';
      return {
        id,
        name: (before ?? after).name,
        a: aBp === null ? null : aBp / 100,
        b: bBp === null ? null : bBp / 100,
        aStatus: status(before),
        bStatus: status(after),
        aBelow: before?.below ?? null,
        bBelow: after?.below ?? null,
        delta: aBp === null || bBp === null ? null : (bBp - aBp) / 100,
      };
    })
    .sort(
      (first, second) =>
        first.name.localeCompare(second.name, 'fr') ||
        first.id.localeCompare(second.id),
    );
  return {
    id: stableId('paire', [a.id, b.id]),
    transitionId: stableId('transition', [
      seriesScope(a, reviewedThrough),
      seriesScope(b, reviewedThrough),
    ]),
    aId: a.id,
    bId: b.id,
    title: radarPollTitle(a) + ' → ' + radarPollTitle(b),
    institute: a.institute,
    kind,
    added,
    removed,
    results,
  };
}

/** @param {ReviewedPoll[]} polls
 * @param {{surveyId: string, observations: string[], url: string, checked: string, description: string, baseWithSample?: boolean}[]} protocols */
export function scenarioPairs(polls, protocols, asOf, reviewedThrough = asOf) {
  const byId = new Map(polls.map((poll) => [poll.id, poll]));
  return protocols
    .filter(({ checked }) => checked <= reviewedThrough)
    .flatMap((protocol) => {
      const rows = protocol.observations.flatMap((id) => {
        const poll = byId.get(id);
        return poll && poll.surveyId === protocol.surveyId ? [poll] : [];
      });
      return rows.flatMap((a, index) =>
        rows.slice(index + 1).flatMap((b) => {
          const comparison = scenarioDifference(
            a,
            b,
            protocol.baseWithSample,
            reviewedThrough,
          );
          return comparison
            ? [
                {
                  ...comparison,
                  surveyId: a.surveyId,
                  aNumber: protocol.observations.indexOf(a.id) + 1,
                  bNumber: protocol.observations.indexOf(b.id) + 1,
                  aPage: a.noticePage,
                  bPage: b.noticePage,
                  end: b.fieldworkEnd,
                  protocol: protocol.description,
                  protocolUrl: protocol.url,
                },
              ]
            : [];
        }),
      );
    });
}

/** @param {ReturnType<typeof scenarioPairs>} comparisons */
export function pairedTransitions(comparisons, asOf) {
  const groups = /** @type {Map<string, ReturnType<typeof scenarioPairs>>} */ (
    new Map()
  );
  for (const pair of comparisons) {
    const age = dayDifference(pair.end, asOf);
    if (age < 0 || age >= recentDays) continue;
    if (!groups.has(pair.transitionId)) groups.set(pair.transitionId, []);
    groups.get(pair.transitionId).push(pair);
  }
  return [...groups]
    .map(([id, rows]) => {
      const independent = new Set(),
        institutes = new Set();
      const pairs = rows
        .sort((a, b) => b.end.localeCompare(a.end) || a.id.localeCompare(b.id))
        .filter((pair) => {
          const institute = canonicalInstitute(pair.institute);
          if (independent.has(pair.surveyId) || institutes.has(institute))
            return false;
          independent.add(pair.surveyId);
          institutes.add(institute);
          return true;
        });
      const results = pairs[0].results.map(({ id, name }) => ({
        id,
        name,
        ...distribution(
          pairs.flatMap((pair) => {
            const row = pair.results.find((result) => result.id === id);
            return row?.delta == null ? [] : [Math.round(row.delta * 100)];
          }),
        ),
      }));
      return {
        id,
        title: pairs[0].title,
        pairIds: pairs.map((pair) => pair.id),
        results,
      };
    })
    .sort((a, b) => a.id.localeCompare(b.id));
}
