import { events as campaignEvents, sourceById } from '../data';
import { explorer } from './explorer-data';
import { methodologyReviewedThrough, observations, radarCore } from './data';
import { leadScope } from './polls.mjs';
import { buildMemory } from './memory-index.mjs';

const methods = new Map(
  observations.map((poll) => {
    const q = poll.question;
    const scope = leadScope(poll, methodologyReviewedThrough);
    return [
      poll.id,
      {
        questionnaire:
          sourceById(q.sourceId).url.split('#')[0] + '#page=' + q.page,
        perimetre: scope.leadScope,
        critere: scope.leadBasis,
      },
    ];
  }),
);

// Preserve the distinction between an announcement, an event and the
// publication of its source. Without a dated source, do not replay an item.
const events = radarCore.chronology.events.flatMap((e) => {
  const reference = e.sources
    .filter((s) => s.published)
    .sort((a, b) => a.published!.localeCompare(b.published!))[0];
  if (!reference?.published) return [];
  return [
    {
      id: e.id,
      date: e.date,
      publication: reference.published,
      type: e.category,
      nature: e.dateKind,
      statut: e.status,
      titre: e.title,
      source: reference.url,
      candidats: e.candidates,
    },
  ];
});
const recentIds = new Set(events.map((e) => e.id));
for (const event of campaignEvents) {
  if (
    recentIds.has(event.id) ||
    event.category === 'sondage' ||
    event.date > explorer.asOf
  )
    continue;
  const reference = event.sources
    .map(sourceById)
    .filter(
      (s) =>
        s?.published &&
        s.checked <= explorer.asOf &&
        s.published <= explorer.asOf,
    )
    .sort((a, b) => a.published!.localeCompare(b.published!))[0];
  if (!reference?.published) continue;
  events.push({
    id: event.id,
    date: event.date,
    publication: reference.published,
    type: event.category,
    nature: event.dateKind,
    statut: event.kind === 'past' ? 'documente' : 'annonce',
    titre: event.title,
    source: reference.url,
    candidats: event.candidates,
  });
}
const changes = radarCore.documentaryChanges.flatMap((e) => {
  const publication = e.after.source.published;
  return publication
    ? [
        {
          id: e.id,
          date: e.date,
          publication,
          type: 'evolution',
          nature: e.after.date.kind,
          statut: e.status,
          titre: e.title,
          source: e.after.source.url,
          url: e.url,
          candidats: [e.candidateId],
        },
      ]
    : [];
});
const survey = radarCore.priorities;
const priorities = survey
  ? [
      {
        id: survey.id,
        date: survey.date,
        publication: survey.date,
        type: 'priorites',
        nature: 'publication',
        statut: 'documente',
        titre: survey.title,
        source: survey.survey.source,
        url: '/radar/#' + survey.id,
        candidats: [],
      },
    ]
  : [];
const speaking = radarCore.media.electoral.map((e) => ({
  id: e.id,
  date: e.publication,
  publication: e.publication,
  type: 'medias',
  nature: 'publication',
  statut: 'documente',
  titre:
    (e.kind === 'parole' ? 'Temps de parole' : 'Temps d’antenne') +
    ' · ' +
    e.media,
  source: e.source,
  url: '/radar/#' + radarCore.media.id,
  candidats: [],
}));

export const memory = buildMemory(explorer, methods, [
  ...events,
  ...changes,
  ...priorities,
  ...speaking,
]);
