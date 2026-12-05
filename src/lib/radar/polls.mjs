import { createHash } from 'node:crypto';
import { comparePollWaves } from '../features.mjs';
import { shiftDay } from './time.mjs';

/** @typedef {import('../data').Poll} Poll */
/** @typedef {Poll['results'][number]} Result */
/** @typedef {Poll & {surveyId: string, published: string, question: Extract<NonNullable<Poll['question']>, {status: 'verifiee'}>}} ReviewedPoll */

export const methodVersion = 'radar-v1';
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
/** @param {ReviewedPoll} poll */
const seriesScope = (poll) => [
  ...questionScope(poll),
  lineup(poll),
  // An alliance or option can be part of the documented scenario label.
  typography(poll.scenario),
];

/** @param {Poll} poll */
function admission(poll, asOf) {
  if (!poll.published) return 'publication-inconnue';
  if (poll.published > asOf) return 'publication-apres-arret';
  if (poll.question?.status !== 'verifiee') return 'question-a-relire';
  if (poll.question.checked > asOf) return 'relecture-apres-arret';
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
      if (terrains.has(row.surveyId) || institutes.has(row.institute))
        return false;
      terrains.add(row.surveyId);
      institutes.add(row.institute);
      return true;
    });
}

/** @param {ReviewedPoll} a @param {ReviewedPoll} b */
function distinctWaves(a, b) {
  return (
    a.institute === b.institute &&
    a.surveyId !== b.surveyId &&
    a.fieldworkEnd < b.fieldworkStart &&
    !/\b(?:rolling|vagues? glissantes?|panel longitudinal|mêmes répondants|échantillon (?:commun|réinterrogé))\b/iu.test(
      a.method + ' ' + b.method,
    )
  );
}

/** @param {ReviewedPoll[]} rows @param {Result} candidate */
function seriesPoint(rows, candidate, asOf) {
  const numerics = rows
    .filter((poll) => poll.published <= asOf && poll.question.checked <= asOf)
    .flatMap((poll) => {
      const bp = exact(poll.results.find(({ id }) => id === candidate.id));
      return bp === null ? [] : [{ poll, bp }];
    });
  const latest = latestTerrains(
    numerics
      .map(({ poll }) => poll)
      .filter(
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

/** @template {Poll} P @param {P[]} polls @param {string} asOf */
export function analysedPolls(polls, asOf) {
  const exclusions = Object.create(null);
  const reviewed = /** @type {ReviewedPoll[]} */ ([]);
  const publicPolls = polls.filter(
    (poll) => poll.published && poll.published <= asOf,
  );
  for (const poll of polls) {
    const reason = admission(poll, asOf);
    if (reason) exclusions[reason] = (exclusions[reason] ?? 0) + 1;
    else reviewed.push(/** @type {ReviewedPoll} */ (poll));
  }
  /** @type {Map<string, ReviewedPoll[]>} */
  const unique = new Map();
  for (const poll of reviewed.sort(comparePollWaves)) {
    const key = JSON.stringify([poll.surveyId, seriesScope(poll)]);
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
    const key = stableId('configuration', seriesScope(poll));
    if (!scopes.has(key)) scopes.set(key, []);
    scopes.get(key).push(poll);
  }
  const series = [...scopes]
    .flatMap(([scopeId, rows]) => {
      const latest = rows.at(-1);
      // Keep individual observations of current configurations, even if a
      // calculation requires more institutes. Older scopes remain in the polls.
      if (dayDifference(latest.fieldworkEnd, asOf) >= recentDays) return [];
      return latest.results.map((candidate) => ({
        id: stableId('serie', [scopeId, candidate.id]),
        scopeId,
        candidateId: candidate.id,
        name: candidate.name,
        title: candidate.name + ' · ' + latest.scenario,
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
          const point = seriesPoint(rows, candidate, date).variation;
          return { date, median: point.median, institutes: point.count };
        }),
        ...seriesPoint(rows, candidate, asOf),
      }));
    })
    .sort(
      (a, b) =>
        a.name.localeCompare(b.name, 'fr') ||
        a.scenario.localeCompare(b.scenario, 'fr') ||
        a.id.localeCompare(b.id),
    );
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
export function scenarioDifference(a, b, baseWithSample = false) {
  const baseA = documentedBase(a, baseWithSample),
    baseB = documentedBase(b, baseWithSample);
  if (
    a.id === b.id ||
    a.surveyId !== b.surveyId ||
    a.institute !== b.institute ||
    a.noticeSource !== b.noticeSource ||
    a.fieldworkStart !== b.fieldworkStart ||
    a.fieldworkEnd !== b.fieldworkEnd ||
    !baseA ||
    !baseB ||
    JSON.stringify(questionScope(a, baseA)) !==
      JSON.stringify(questionScope(b, baseB))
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
    transitionId: stableId('transition', [seriesScope(a), seriesScope(b)]),
    aId: a.id,
    bId: b.id,
    title: a.scenario + ' → ' + b.scenario,
    institute: a.institute,
    kind,
    added,
    removed,
    results,
  };
}

/** @param {ReviewedPoll[]} polls
 * @param {{surveyId: string, observations: string[], url: string, checked: string, description: string, baseWithSample?: boolean}[]} protocols */
export function scenarioPairs(polls, protocols, asOf) {
  const byId = new Map(polls.map((poll) => [poll.id, poll]));
  return protocols
    .filter(({ checked }) => checked <= asOf)
    .flatMap((protocol) => {
      const rows = protocol.observations.flatMap((id) => {
        const poll = byId.get(id);
        return poll && poll.surveyId === protocol.surveyId ? [poll] : [];
      });
      return rows.flatMap((a, index) =>
        rows.slice(index + 1).flatMap((b) => {
          const comparison = scenarioDifference(a, b, protocol.baseWithSample);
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
    if (age < 0 || age >= 60) continue;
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
          if (independent.has(pair.surveyId) || institutes.has(pair.institute))
            return false;
          independent.add(pair.surveyId);
          institutes.add(pair.institute);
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
