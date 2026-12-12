import { escapeXml } from '../escape-html.mjs';
import { csvValue } from '../features.mjs';
import {
  asOf,
  documentaryChanges,
  edition,
  evidenceFor,
  historicalSeries,
  media,
  methodUrl,
  methodVersion,
  pairs,
  priorities,
  radarCore,
  series,
  sourceCommit,
  transitions,
} from './data';

const outline = {
  sourceCommit,
  methodVersion,
  asOf,
  methodologyUrl: methodUrl,
};
const url = (id: string) => '/radar/#' + id;
const getEvidence = (ids: string[]) =>
  [...new Set(ids)].sort().map(evidenceFor);
const fullExport = '/api/radar/v1.json';
// The full export keeps the original question wording once per observation.
// The catalogue repeats source references for each series and pair.
const catalogueEvidence = (ids: string[]) =>
  getEvidence(ids).map(({ question, ...reference }) => reference);

export const radarPublication = {
  ...radarCore,
  evidence: getEvidence([
    ...series.flatMap(({ observations, variation }) => [
      ...observations.map(({ observationId }) => observationId),
      ...variation.pairs.flatMap(({ observationId, previousId }) => [
        observationId,
        previousId,
      ]),
    ]),
    ...historicalSeries.flatMap(({ observations }) =>
      observations.map(({ observationId }) => observationId),
    ),
    ...pairs.flatMap(({ aId, bId }) => [aId, bId]),
  ]),
};

// Only the index shares identical weeks with no observations. The full
// export retains every date, including gaps in otherwise populated series.
const emptyHistory =
  series.find(({ history }) =>
    history.every(
      ({ median, institutes }) => median === null && institutes === 0,
    ),
  )?.history ?? [];
const emptyHistoryKey = JSON.stringify(emptyHistory);

export const radarEntries = {
  version: 1,
  ...outline,
  emptyHistory,
  archiveRegister: '/api/radar/archives.json',
  items: [
    {
      ...outline,
      id: 'edition',
      title: 'Dernière édition du Radar',
      status: edition.changes.status,
      url: '/radar/',
      counts: edition.counts,
      changes:
        edition.changes.status === 'disponible'
          ? {
              newSurveys: edition.changes.newSurveys?.length,
              updatedSurveys: edition.changes.updatedSurveys?.length,
              newProposals: edition.changes.newProposals?.length,
              revisedProposals: edition.changes.revisedProposals?.length,
              methodChanged: edition.changes.methodChanged,
            }
          : null,
      publishedAt: edition.publishedAt,
      previousEdition: edition.previousEdition,
      export: '/api/radar/v1.json',
    },
    ...series.map((row) => ({
      ...outline,
      ...row,
      history:
        JSON.stringify(row.history) === emptyHistoryKey ? [] : row.history,
      url: url(row.id),
      status:
        row.variation.median !== null || row.dispersion.median !== null
          ? 'disponible'
          : 'donnees-insuffisantes',
      units: {
        variation: 'points-de-pourcentage',
        dispersion: 'pourcentage',
        amplitude: 'points-de-pourcentage',
      },
      export: fullExport,
      evidence: catalogueEvidence([
        ...row.observations.map(({ observationId }) => observationId),
        ...row.variation.pairs.flatMap(({ observationId, previousId }) => [
          observationId,
          previousId,
        ]),
      ]),
    })),
    ...pairs.map((pair) => ({
      ...outline,
      ...pair,
      published: evidenceFor(pair.bId).published,
      url: url(pair.id),
      status: 'disponible',
      comparison:
        transitions.find(({ id }) => id === pair.transitionId)?.pairIds
          .length ?? 0,
      units: {
        a: 'pourcentage',
        b: 'pourcentage',
        delta: 'points-de-pourcentage',
      },
      export: fullExport,
      evidence: catalogueEvidence([pair.aId, pair.bId]),
    })),
    {
      ...outline,
      id: 'chronologie',
      title: 'Terrains et chronologie de campagne',
      status: 'disponible',
      url: url('chronologie'),
      terrains: radarCore.chronology.terrains.map(
        ({ id, title, start, end, published, evidence }) => ({
          id,
          title,
          start,
          end,
          published,
          source: evidence.notice.url,
        }),
      ),
      events: radarCore.chronology.events,
      export: '/api/radar/v1.json',
    },
    {
      ...outline,
      id: media.id,
      title: media.title,
      status: media.electoralStatus,
      url: url(media.id),
      source: media.source,
      recommendation: media.recommendation,
      electoral: media.electoral
        .slice(-8)
        .map(({ id, start, end, kind, media, source }) => ({
          id,
          start,
          end,
          kind,
          media,
          source,
        })),
      months: media.months.map(({ month, source, terrainIds }) => ({
        month,
        source,
        terrainIds,
      })),
      export: '/api/radar/v1.json',
    },
    ...(priorities
      ? [
          {
            ...outline,
            id: priorities.id,
            title: priorities.title,
            status: 'disponible',
            url: url(priorities.id),
            range: priorities.range,
            survey: { ...priorities.survey, published: priorities.date },
            topics: priorities.topics.map(
              ({ id, label, count, sources: documents }) => ({
                id,
                label,
                count,
                documents,
              }),
            ),
            export: '/api/radar/v1.json',
          },
        ]
      : []),
    {
      ...outline,
      id: 'modifications',
      title: 'Modifications documentées des programmes',
      status: documentaryChanges.length
        ? 'disponible'
        : 'donnees-insuffisantes',
      url: url('modifications'),
      changes: documentaryChanges.length,
      export: '/api/radar/v1.json',
    },
    {
      ...outline,
      id: 'archives',
      title: 'Archives des éditions du Radar',
      status: radarCore.archives.length ? 'disponible' : 'archive-indisponible',
      url: '/radar/editions/',
      firstVerifiedAt: radarCore.archives.at(-1)?.observedAt ?? null,
    },
    // The register carries the full campaign context of each frozen edition.
    ...radarCore.archives.map(({ context, ...entry }) => ({
      ...entry,
      export: entry.data,
    })),
  ],
};

export type RadarEntry = (typeof radarEntries.items)[number];

function radarCsvCell(value: number | string | null) {
  if (value === null) return '';
  return typeof value === 'number' ? String(value) : csvValue(value);
}

export function radarCsv(
  header: (number | string | null)[],
  rows: (number | string | null)[][],
) {
  return (
    '\uFEFF' +
    [header, ...rows]
      .map((row) => row.map(radarCsvCell).join(','))
      .join('\r\n') +
    '\r\n'
  );
}

export const radarCitation = (
  title: string,
  href: string,
  cutoff = asOf,
  method = methodVersion,
  revision = sourceCommit,
) =>
  `Polradar, « ${title} », données au ${cutoff}, méthode ${method}, révision ${revision ?? 'locale'}. https://polradar.fr${href}`;

export function editionFeed(language: 'en' | 'fr' = 'fr') {
  const english = language === 'en';
  const current =
    sourceCommit && !radarCore.archives.some(({ id }) => id === sourceCommit)
      ? [
          {
            id: sourceCommit,
            title: 'Édition arrêtée au ' + asOf,
            url: '/radar/',
            asOf,
            publishedAt: null,
            observedAt: null,
            withdrawal: undefined,
          },
        ]
      : [];
  const elements = [...current, ...radarCore.archives].map(
    (row) =>
      '<item><title>' +
      escapeXml(
        english ? 'Radar edition · data as of ' + row.asOf : row.title,
      ) +
      '</title><link>https://polradar.fr' +
      escapeXml(
        english
          ? row.url === '/radar/'
            ? '/en/radar/'
            : '/en/radar/editions/' + row.id + '/'
          : row.url,
      ) +
      '</link><guid isPermaLink="false">polradar:radar:' +
      row.id +
      '</guid>' +
      (row.publishedAt || row.observedAt
        ? '<pubDate>' +
          new Date((row.publishedAt ?? row.observedAt)!).toUTCString() +
          '</pubDate>'
        : '') +
      '<description>' +
      escapeXml(
        english
          ? row.withdrawal
            ? 'Withdrawn edition. See the edition page for details'
            : row.observedAt
              ? 'Edition verified online on ' + row.observedAt
              : 'Edition served by this site · data as of ' + row.asOf
          : row.withdrawal
            ? 'Édition retirée. ' + row.withdrawal.reason
            : row.observedAt
              ? 'Édition vérifiée en ligne le ' + row.observedAt
              : 'Édition disponible avec le site qui sert ce flux · données arrêtées au ' +
                row.asOf,
      ) +
      '.</description></item>',
  );
  return (
    '<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel>' +
    (english
      ? '<title>Polling Radar editions · Polradar</title><link>https://polradar.fr/en/radar/editions/</link><description>The current Polling Radar edition and verified previous editions.</description><language>en</language>'
      : '<title>Les éditions du Radar · Polradar</title><link>https://polradar.fr/radar/editions/</link><description>L’édition du Radar disponible sur le site et les éditions dont la publication a été vérifiée.</description>') +
    elements.join('') +
    '</channel></rss>'
  );
}
