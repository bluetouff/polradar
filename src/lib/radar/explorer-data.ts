import relocatedNotices from '../../data/commission-notice-relocations.json';
import { commissionNoticeLink } from '../commission-notice-link.mjs';
import {
  asOf,
  observations,
  historicalSeries,
  comparisonSurveys,
  radarCore,
  sourceCommit,
  methodVersion,
  evidenceFor,
} from './data';
import { civilDateInParis } from '../schema.mjs';
import { canonicalInstitute, digest, radarPollTitle } from './polls.mjs';
import { personId, points, rankedResults } from './exploration.mjs';
import { pairNoiseThreshold } from './presentation.mjs';

const legacyNoticeUrls = new Map(
  relocatedNotices.map((url) => [commissionNoticeLink(url), url]),
);

function fingerprintUrl(current: string) {
  const [documentUrl] = current.split('#', 1);
  const legacy = legacyNoticeUrls.get(documentUrl);
  return legacy ? legacy + current.slice(documentUrl.length) : current;
}

const names = new Map<string, string>();
const rows = observations
  .map((poll) => {
    const proof = evidenceFor(poll.id);
    for (const { id, name } of poll.results) {
      const key = personId(id);
      if (names.has(key) && names.get(key) !== name)
        throw Error('Libellé de candidature incohérent ' + key);
      names.set(key, name);
    }
    const row = {
      id: poll.id,
      survey: poll.surveyId,
      title: radarPollTitle(poll),
      round: poll.round,
      institute: canonicalInstitute(poll.institute),
      start: poll.fieldworkStart,
      end: poll.fieldworkEnd,
      published: poll.published,
      sample: poll.usefulSample,
      source: proof.result.url,
      notice: proof.notice.url,
      url: proof.url,
      results: rankedResults(poll.results, poll.round),
    };
    // Verified moves of the same official document preserve the observation fingerprint.
    const stamp = digest({
      ...row,
      source: fingerprintUrl(row.source),
      notice: fingerprintUrl(row.notice),
    }).slice(0, 20);
    return { ...row, stamp };
  })
  .reverse()
  .sort((a, b) => b.published.localeCompare(a.published));
const byId = new Map(rows.map((r) => [r.id, r]));
const pairs = comparisonSurveys.flatMap((s) =>
  s.firstRoundPairs.map((p) => {
    const a = byId.get(p.aId)!,
      b = byId.get(p.bId)!;
    const ids = (r: typeof a): string[] =>
      r.results.map(({ id }: { id: string }) => id);
    const diff = (l: typeof a, r: typeof a) =>
      ids(l).filter((id) => !ids(r).includes(id));
    return {
      id: p.id,
      kind: p.kind,
      aId: p.aId,
      bId: p.bId,
      aNumber: p.aNumber,
      bNumber: p.bNumber,
      removed: diff(a, b),
      added: diff(b, a),
      threshold: pairNoiseThreshold(a.sample, b.sample),
      deltas: p.results.flatMap(({ id, delta }) =>
        delta == null ? [] : [{ id: personId(id), delta }],
      ),
      url: '/radar/enquetes/' + p.surveyId + '/#' + p.id,
    };
  }),
);
// Keep the attested scope from documentedHistory, including its non-overlapping waves.
const changes = historicalSeries.flatMap((s) =>
  s.observations.slice(1).map((prior, i) => {
    const next = s.observations[i];
    return {
      id: personId(s.candidateId),
      aId: prior.observationId,
      bId: next.observationId,
      delta: points(prior.value, next.value),
      url: s.url,
    };
  }),
);
const archives = radarCore.archives
  .flatMap((a) =>
    a.withdrawal
      ? []
      : [
          {
            id: a.id,
            asOf: a.asOf,
            available: civilDateInParis(
              new Date(a.publishedAt ?? a.observedAt),
            ),
            availability: a.publishedAt ? 'publication' : 'observation',
            url: a.url,
            counts: a.counts,
          },
        ],
  )
  .sort(
    (a, b) =>
      b.available.localeCompare(a.available) || b.asOf.localeCompare(a.asOf),
  );
export function explorerEvents(
  titleFor: (event: (typeof radarCore.chronology.events)[number]) => string,
) {
  return radarCore.chronology.events.flatMap((event) => {
    const source = event.sources
      .filter((s) => s.published)
      .sort((a, b) => a.published!.localeCompare(b.published!))[0];
    if (!source?.published) return [];
    return [
      {
        date: event.date,
        dateKind: event.dateKind,
        title: titleFor(event),
        category: event.category,
        status: event.status,
        published: source.published,
        source: source.url,
      },
    ];
  });
}
export const explorer = {
  version: 1,
  sourceCommit,
  methodVersion,
  asOf,
  people: [...names]
    .map(([id, name]) => ({ id, name }))
    .sort((a, b) => a.name.localeCompare(b.name, 'fr')),
  rows,
  pairs,
  changes,
  archives,
  events: explorerEvents((event) => event.title),
  eventStart: radarCore.chronology.start,
};
export type Explorer = typeof explorer;
