import { z } from 'astro/zod';
import { sourceCommit } from '../../../scripts/release-revision.mjs';
import {
  candidates,
  documentedPolls,
  events,
  measures,
  sources,
  themes,
  versions,
  type DocumentedPoll,
} from '../data';
import { agenda, airtime } from '../visual-data';
import { proposalTracks } from '../proposal-data';
import { specialStudies } from '../poll-catalogue-data';
import { economy, economyCollectedAt } from '../economy-data';
import {
  civilDateInParis,
  dateSchema,
  idSchema,
  publicUrlSchema,
} from '../schema.mjs';
import protocols from '../../data/radar-protocols.json';
import electoralAirtimeRows from '../../data/airtime-electoral.json';
import { electoralAirtime } from './airtime.mjs';
import {
  analysedPolls,
  canonicalInstitute,
  digest,
  methodVersion,
  pairedTransitions,
  scenarioPairs,
  validateScopeReviews,
} from './polls.mjs';
import {
  chronologyDates,
  radarCutoff,
  recentTerrains,
  shiftDay,
  temporalRelation,
} from './time.mjs';
import { presentSurveys, selectFeaturedPair } from './presentation.mjs';
import { editionChanges } from './changes.mjs';
import { archiveData, archiveRegister, radarHistory } from './history.mjs';

const protocolSchema = z.strictObject({
  surveyId: idSchema,
  observations: z.array(idSchema).min(2).max(16),
  url: publicUrlSchema,
  checked: dateSchema,
  baseWithSample: z.literal(true).optional(),
  description: z.string().min(1).max(500),
});

const now = new Date();
const closedDay = radarCutoff(now);
export const asOf = dateSchema.parse(
  process.env.POLRADAR_RADAR_CUTOFF ?? closedDay,
);
if (asOf > closedDay) throw Error('Date d’arrêt du Radar non close');
// The build pins the last closed civil day across both static passes.
// Documentary attestations may be checked on the following publication day.
export const methodologyReviewedThrough = shiftDay(asOf, 1);
export const methodUrl = '/radar/#methode';
const sourceById = new Map(sources.map((source) => [source.id, source]));
const pollsById = new Map(documentedPolls.map((poll) => [poll.id, poll]));
const proposalById = new Map(measures.map((measure) => [measure.id, measure]));

function publication(poll: DocumentedPoll) {
  const ref = poll.firstPublication;
  return ref.status === 'verifiee' && ref.checked <= asOf
    ? { media: ref.media, date: ref.date, url: ref.sourceUrl }
    : null;
}

function pagedSource(id: string, page: number) {
  const source = sourceById.get(id)!;
  return {
    id,
    title: source.title,
    url: source.url.split('#')[0] + '#page=' + page,
    page,
  };
}

export function evidenceFor(id: string) {
  const poll = pollsById.get(id)!;
  return {
    id,
    surveyId: poll.surveyId,
    institute: poll.institute,
    commissioner: poll.commissioner,
    title: poll.scenario,
    round: poll.round,
    start: poll.fieldworkStart,
    end: poll.fieldworkEnd,
    published: poll.published,
    firstPublication: publication(poll),
    population: poll.population,
    method: poll.method,
    question: poll.question?.status === 'verifiee' ? poll.question : null,
    usefulSample: poll.usefulSample,
    sample: poll.sampleSize,
    margin: poll.margin,
    notice: pagedSource(poll.noticeSource, poll.noticePage),
    result: pagedSource(
      poll.resultSource ?? poll.noticeSource,
      poll.resultPage ?? poll.noticePage,
    ),
    url: '/sondages/#enquete=' + id,
  };
}

const reviewedProtocols = protocolSchema.array().max(80).parse(protocols);
for (const protocol of reviewedProtocols) {
  if (
    new Set(protocol.observations).size !== protocol.observations.length ||
    protocol.observations.some(
      (id) => pollsById.get(id)?.surveyId !== protocol.surveyId,
    )
  )
    throw Error(
      'Protocole sans observations concordantes (' + protocol.surveyId + ')',
    );
}

validateScopeReviews(documentedPolls);
const { series, historicalSeries, observations, publicPolls, coverage } =
  analysedPolls(documentedPolls, asOf, methodologyReviewedThrough);
export const historicalCandidates = Map.groupBy(
  historicalSeries,
  ({ candidateId }) => candidateId,
);
const pairs = scenarioPairs(
  observations,
  reviewedProtocols,
  asOf,
  methodologyReviewedThrough,
);
export const comparisonSurveys = presentSurveys(
  observations,
  pairs,
  reviewedProtocols,
  methodologyReviewedThrough,
);
export const featuredPair = selectFeaturedPair(
  comparisonSurveys.flatMap(({ firstRoundPairs }) => firstRoundPairs),
  asOf,
);
const transitions = pairedTransitions(pairs, asOf);
const byNewest = <T extends { date: string; id: string }>(a: T, b: T) =>
  b.date.localeCompare(a.date) || a.id.localeCompare(b.id);

const chronologyStart = shiftDay(asOf, -29);
const sourcesByEvent = (ids: string[]) =>
  ids.flatMap((id) => {
    const source = sourceById.get(id);
    return source &&
      source.checked <= asOf &&
      (!source.published || source.published <= asOf)
      ? [
          {
            id,
            title: source.title,
            url: source.url,
            published: source.published ?? null,
          },
        ]
      : [];
  });
const chronEvents = events.flatMap((event) => {
  const refs = sourcesByEvent(event.sources);
  if (
    !refs.length ||
    event.date < chronologyStart ||
    event.date > asOf ||
    event.category === 'sondage'
  )
    return [];
  return [
    {
      id: event.id,
      title: event.title,
      ...chronologyDates(event),
      status: event.kind === 'past' ? 'documente' : 'annonce',
      category: event.category,
      sources: refs,
      candidates: event.candidates,
      time: null as string | null,
      timezone: null as string | null,
    },
  ];
});
const cityNames = new Map(agenda.cities.map(({ id, name }) => [id, name]));
for (const meeting of agenda.events) {
  if (
    meeting.date < chronologyStart ||
    meeting.date > asOf ||
    chronEvents.some(({ id }) => id === meeting.id)
  )
    continue;
  const refs = sourcesByEvent([meeting.source]);
  if (!refs.length) continue;
  const city = meeting.city ? cityNames.get(meeting.city) : null;
  chronEvents.push({
    id: meeting.id,
    title: city ? meeting.title + ' · ' + city : meeting.title,
    ...chronologyDates({ date: meeting.date, dateKind: 'evenement' }),
    status: meeting.status,
    category: 'meeting',
    sources: refs,
    candidates: [meeting.candidate],
    time: meeting.time ?? null,
    timezone: meeting.timezone,
  });
}
chronEvents.sort(byNewest);
const terrains = recentTerrains(publicPolls, asOf).map((terrain) => ({
  ...terrain,
  evidence: evidenceFor(terrain.observationId),
  links: chronEvents.map(({ id, date, dateKind }) => ({
    eventId: id,
    dateKind,
    relation: temporalRelation(
      dateKind === 'mise-a-jour' ? null : { start: date, end: date },
      terrain,
    ),
    precision: 'jour',
  })),
}));

const priorityStudy = specialStudies.find(
  (study) => 'number' in study && study.number === '10386',
)!;
const priorityTable = priorityStudy.tables.find(
  ({ title }) => title === 'Priorités du prochain exécutif',
)!;
const prioritiesSource =
  'https://elabe.fr/fichier-pdf/13407-20261118_elabe_bfmtv_les-francais-et-les-programmes-presidentiels/#page=7';
const priorityThemes = new Map([
  ['Santé', 'sante'],
  ['Sécurité', 'securite'],
  ['Dette publique', 'fiscalite'],
  ['Immigration', 'immigration'],
  ['Éducation', 'education'],
  ['Emploi', 'travail'],
  ['Lutte et adaptation au dérèglement climatique', 'climat'],
  ['Retraites', 'retraites'],
  ['Fiscalité', 'fiscalite'],
  ['Logement', 'logement'],
  ['Conflits internationaux', 'europe'],
  ['Menace terroriste', 'securite'],
]);
const priorityStart = shiftDay(priorityStudy.fieldworkEnd, -29);
const byMeasure = new Map<string, typeof versions>();
for (const version of versions) {
  if (
    version.observedOn > asOf ||
    (version.recordedAt && version.recordedAt.slice(0, 10) > asOf)
  )
    continue;
  const previous = byMeasure.get(version.measureId) ?? [];
  previous.push(version);
  byMeasure.set(version.measureId, previous);
}
for (const history of byMeasure.values())
  history.sort((a, b) => a.number - b.number);

const prioritiesProposals = new Map<
  string,
  {
    id: string;
    versionId: string;
    publication: string;
    observed: string;
    sourceId: string;
    sourceUrl: string;
    theme: string;
    title: string;
    url: string;
  }
>();
const newlyIndexed = new Map<string, string[]>();
let undated = 0;
for (const [id, history] of byMeasure) {
  const first = history[0];
  const measure = proposalById.get(id);
  if (
    !measure ||
    first.snapshot.scope === 'archive' ||
    first.snapshot.scope === 'orientation'
  )
    continue;
  const proof = first.snapshot.sourceRefs
    .flatMap(({ sourceId, fragment, locator }) => {
      const source = sourceById.get(sourceId);
      return source &&
        source.published &&
        source.published <= first.observedOn &&
        ['campagne', 'parti'].includes(source.kind)
        ? [
            {
              id: source.id,
              date: source.published,
              url: fragment
                ? source.url.split('#')[0] + '#' + fragment
                : source.url,
              locator,
            },
          ]
        : [];
    })
    .sort(
      (a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id),
    )[0];
  if (!proof) {
    if (
      first.observedOn >= priorityStart &&
      first.observedOn <= priorityStudy.fieldworkEnd
    )
      undated++;
    continue;
  }
  if (
    proof.date < priorityStart &&
    first.observedOn >= priorityStart &&
    first.observedOn <= priorityStudy.fieldworkEnd
  ) {
    newlyIndexed.set(measure.theme, [
      ...(newlyIndexed.get(measure.theme) ?? []),
      id,
    ]);
  }
  if (proof.date >= priorityStart && proof.date <= priorityStudy.fieldworkEnd)
    prioritiesProposals.set(id, {
      id,
      versionId: first.id,
      publication: proof.date,
      observed: first.observedOn,
      sourceId: proof.id,
      sourceUrl: proof.url,
      theme: measure.theme,
      title: first.snapshot.title,
      url: `/mesures/${id}/#version-${first.number}`,
    });
}
const programRows = [...prioritiesProposals.values()].sort((a, b) =>
  a.id.localeCompare(b.id),
);
export const priorities =
  priorityStudy.publication?.date && priorityStudy.publication.date <= asOf
    ? {
        id: 'preoccupations-programmes',
        title: 'Préoccupations déclarées et propositions documentées',
        date: priorityStudy.publication.date,
        range: { from: priorityStart, to: priorityStudy.fieldworkEnd },
        survey: {
          institute: priorityStudy.institute,
          commissioner: priorityStudy.commissioner,
          start: priorityStudy.fieldworkStart,
          end: priorityStudy.fieldworkEnd,
          question:
            'Parmi les domaines suivants, lesquels devraient être, selon vous, les priorités d’action du prochain président de la République et de son gouvernement ?',
          base: priorityTable.base,
          population: priorityStudy.population,
          optionsAllowed: 3,
          source: prioritiesSource,
          notice: priorityStudy.url + '#page=' + priorityTable.page,
          options: priorityTable.results.map(({ label, percentage }) => ({
            label,
            percentage,
            themeId: priorityThemes.get(label) ?? null,
          })),
        },
        topics: themes.map(({ id, label }) => {
          const proposals = programRows.filter(({ theme }) => theme === id);
          return {
            id,
            label,
            count: proposals.length,
            sources: new Set(proposals.map(({ sourceId }) => sourceId)).size,
            proposalIds: proposals.map(({ id }) => id),
            newlyIndexed: newlyIndexed.get(id) ?? [],
          };
        }),
        undated,
        proposals: programRows,
      }
    : null;

const mediaStart = '2027-01-04';
const arcomRecommendation =
  'https://www.arcom.fr/se-documenter/espace-juridique/decisions/recommandation-du-4-novembre-2026-de-larcom-aux-services-de-communication-audiovisuelle-en-vue-de-lelection-du-president-de-la-republique';
const arcomOpenData =
  'https://www.arcom.fr/temps-parole/election/open-data/presidentielle/2027-23';
const mediaMonths =
  airtime.checked.slice(0, 10) <= methodologyReviewedThrough
    ? airtime.months.filter(({ month }) => month < asOf.slice(0, 7))
    : [];
const timeOf = electoralAirtime(electoralAirtimeRows, asOf);
export const media = {
  id: 'medias-et-sondages',
  title: 'Temps de parole et terrains de sondage',
  recommendation: arcomRecommendation,
  source: arcomOpenData,
  regime: [
    { start: mediaStart, end: '2027-03-15', category: 'Temps de parole' },
    {
      start: '2027-03-16',
      end: null,
      category: 'Temps de parole et d’antenne, selon la phase officielle',
    },
  ],
  electoralStatus: timeOf.length ? 'disponible' : 'non-publie-dans-le-registre',
  electoral: timeOf.map((item) => ({
    ...item,
    terrainIds: [
      ...new Set(
        publicPolls
          .filter(
            (poll) =>
              poll.fieldworkEnd >= item.start &&
              poll.fieldworkEnd <= item.end &&
              /France métropolitaine/iu.test(poll.population) &&
              item.geography === 'France métropolitaine',
          )
          .map((poll) => poll.surveyId)
          .filter((id): id is string => Boolean(id)),
      ),
    ].sort(),
  })),
  months: mediaMonths.map((month) => ({
    month: month.month,
    source: month.sourceUrl,
    sha256: month.sha256,
    services: month.services,
    terrainIds: [
      ...new Set(
        publicPolls
          .filter((poll) => poll.fieldworkEnd.startsWith(month.month))
          .map((poll) => poll.surveyId)
          .filter((id): id is string => Boolean(id)),
      ),
    ].sort(),
  })),
};

export const documentaryChanges = proposalTracks
  .flatMap((track) =>
    track.states.slice(1).flatMap((after, index) => {
      const before = track.states[index];
      if (
        before.date.value > asOf ||
        after.date.value > asOf ||
        before.observedOn > asOf ||
        after.observedOn > asOf ||
        !['publication', 'declaration', 'depot'].includes(after.date.kind)
      )
        return [];
      return [
        {
          id: track.id + '-' + after.id,
          title: track.title,
          candidateId: track.candidate,
          date: after.date.value,
          kind: track.kind,
          status: 'rapprochement-documentaire',
          before,
          after,
          url: '/evolution/#dossier=' + track.id,
        },
      ];
    }),
  )
  .sort(byNewest);
const bySurvey = new Map<string, DocumentedPoll[]>();
for (const poll of publicPolls) {
  if (!poll.surveyId) continue;
  const group = bySurvey.get(poll.surveyId) ?? [];
  group.push(poll);
  bySurvey.set(poll.surveyId, group);
}
const surveyFingerprint = [...bySurvey.entries()]
  .sort(([a], [b]) => a.localeCompare(b))
  .map(
    ([id, polls]) =>
      [
        id,
        digest(
          polls
            .sort((a, b) => a.id.localeCompare(b.id))
            .map((poll) => [
              poll.id,
              poll.results,
              poll.noticeSource,
              poll.noticePage,
              poll.published,
              publication(poll),
            ]),
        ),
      ] as const,
  );
const proposalFingerprint = [...byMeasure.entries()]
  .sort(([a], [b]) => a.localeCompare(b))
  .flatMap(([id, history]) => {
    const latest = history.at(-1)!;
    return ['campagne', 'parti'].includes(latest.snapshot.scope)
      ? [[id, latest.id] as const]
      : [];
  });

const candidacies = candidates.flatMap(({ id, name, status, statusSource }) => {
  const source = sourcesByEvent([statusSource])[0];
  return source
    ? [{ id, name, status, source: source.url, url: `/candidats/${id}/` }]
    : [];
});
const announcedEvents = agenda.events
  .flatMap(({ id, date, title, source, status, time, timezone }) => {
    const proof = sourcesByEvent([source])[0];
    return date > asOf && status === 'annonce' && proof
      ? [{ id, date, title, source: proof.url, time, timezone }]
      : [];
  })
  .sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
const economicIndicators =
  civilDateInParis(new Date(economyCollectedAt)) <= asOf
    ? economy
        .filter(
          ({ updatedAt }) => civilDateInParis(new Date(updatedAt)) <= asOf,
        )
        .map(({ id, title, latest, unit, updatedAt, links, sha256 }) => ({
          id,
          title,
          period: latest[0],
          value: latest[1]!,
          flag: latest[2],
          unit,
          updatedAt,
          source: links.api,
          sha256,
        }))
    : [];
const candidacyCounts = new Map<string, number>();
for (const { status } of candidacies)
  candidacyCounts.set(status, (candidacyCounts.get(status) ?? 0) + 1);
const context = {
  candidacies: Array.from(candidacyCounts, ([status, count]) => ({
    status,
    count,
  })).sort((a, b) => a.status.localeCompare(b.status, 'fr')),
  announced: announcedEvents.slice(0, 3).map(({ date, source, title }) => ({
    date,
    source,
    title,
  })),
  economy: economicIndicators
    .filter(({ id }) => ['inflation', 'chomage', 'croissance'].includes(id))
    .map(({ id, title, period, value, flag, unit, updatedAt, source }) => ({
      id,
      title,
      period,
      value,
      flag,
      unit,
      updatedAt,
      source,
    })),
};
const current = {
  version: 1,
  sourceCommit,
  methodVersion,
  asOf,
  cutoffPrecision: 'jour',
  publishedAt: null,
  counts: {
    surveys: surveyFingerprint.length,
    scenarios: publicPolls.length,
    observations: coverage.reviewed,
    institutes: new Set(
      publicPolls.map(({ institute }) => canonicalInstitute(institute)),
    ).size,
    proposals: proposalFingerprint.length,
  },
  surveys: surveyFingerprint,
  proposals: proposalFingerprint,
  context,
};
const previous = radarHistory.previous;
export const edition = {
  ...current,
  id: sourceCommit,
  previousEdition: previous?.sourceCommit ?? null,
  changes: editionChanges(previous, current),
  corpusFreshness: {
    edition: asOf,
    pollsPublished:
      publicPolls
        .map(({ published }) => published)
        .sort()
        .at(-1) ?? null,
    programmingSourceThrough: priorityStudy.fieldworkEnd,
  },
};
export const radarCore = {
  version: 1,
  sourceCommit,
  methodVersion,
  asOf,
  methodologyUrl: methodUrl,
  methodologyReviewedThrough,
  coverage,
  edition,
  series,
  historicalSeries,
  pairs,
  transitions,
  chronology: {
    start: chronologyStart,
    end: asOf,
    terrains,
    events: chronEvents,
    announced: announcedEvents,
  },
  priorities,
  media,
  documentaryChanges,
  archives: archiveRegister(radarHistory.entries).map((entry) => ({
    ...entry,
    title: 'Édition arrêtée au ' + entry.asOf,
    status: entry.withdrawal ? 'edition-retiree' : 'edition-verifiee',
    url: '/radar/editions/' + entry.id + '/',
    data: entry.withdrawal ? null : archiveData(entry.id),
  })),
  candidates: candidacies,
  economy: {
    collectedAt: economicIndicators.length ? economyCollectedAt : null,
    indicators: economicIndicators,
  },
};
// Same order as the event catalogue and its source links.
export const chronologySourceTitles = radarCore.chronology.events.map((event) =>
  event.sources.map((ref) => ref.title),
);

export {
  observations,
  series,
  historicalSeries,
  pairs,
  transitions,
  sourceCommit,
  methodVersion,
};
