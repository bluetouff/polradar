import { attributionLabel } from './attribution.mjs';
import { debateSourceLink } from './debate-source-links';
import {
  candidateById,
  events,
  measures,
  measureVersions,
  sourceById,
  versions,
} from './data';

const editionById = new Map(versions.map((version) => [version.id, version]));
const debateSources = [
  {
    id: 'bfmtv-ia-2026-12-04',
    title: 'Débat présidentiel de BFMTV sur l’IA',
    date: '2026-12-04',
    sourceIds: [
      'bfmtv-debat-ia-20261204-2536s',
      'bfmtv-debat-ia-20261204-3614s',
      'bfmtv-debat-ia-20261204-4673s',
      'bfmtv-debat-ia-20261204-6029s',
      'bfmtv-debat-ia-20261204-215s',
      'bfmtv-debat-ia-20261204-676s',
      'bfmtv-debat-ia-20261204-1006s',
      'bfmtv-debat-ia-20261204-5906s',
      'bfmtv-debat-ia-20261204-5938s',
    ],
  },
  {
    id: 'lci-restos-2026-11-16',
    title: 'Débat LCI et Les Restos du Cœur',
    date: '2026-11-16',
    sourceIds: ['lci-restos-debat-16-novembre'],
  },
  {
    id: 'lepen-reims-2026-11-25',
    title: 'Marine Le Pen face aux entrepreneurs à Reims',
    date: '2026-11-25',
    sourceIds: ['lepen-reims-lci-salaires-2026', 'lepen-reims-lci-normes-2026'],
  },
  {
    id: 'philippe-bfmtv-2026-08-30',
    title: 'Entretien d’Édouard Philippe sur BFMTV',
    date: '2026-08-30',
    sourceIds: [
      'philippe-bfmtv-ame-30-aout-2026',
      'philippe-bfmtv-referendum-30-aout-2026',
    ],
  },
];
const identified = new Map(
  debateSources.flatMap((event) =>
    event.sourceIds.map((id) => [id, event] as const),
  ),
);

const campaignReplays = events.flatMap((event) =>
  event.intervention?.replay
    ? [{ event, source: sourceById(event.intervention.replay) }]
    : [],
);
export const campaignReplaySources = new Map(
  campaignReplays.map(({ event, source }) => [event.id, source]),
);
const replayEventByUrl = new Map(
  campaignReplays.map(({ event, source }) => [source.url, event]),
);
const interventionBySourceId = new Map(
  events.flatMap((event) =>
    (event.intervention?.passages ?? []).map((id) => [id, event] as const),
  ),
);

export const debateEvidence = measures
  .flatMap((measure) => {
    if (measure.scope !== 'campagne' && measure.scope !== 'orientation')
      return [];
    const current = editionById.get(`${measure.id}-v${measure.revision}`)!;
    return current.snapshot.sourceRefs.flatMap((ref, currentIndex) => {
      const source = sourceById(ref.sourceId);
      const intervention = interventionBySourceId.get(source.id);
      const replay = intervention
        ? undefined
        : replayEventByUrl.get(source.publicationReference ?? '');
      if (
        source.originalFormat !== 'entretien' &&
        source.originalFormat !== 'debat' &&
        !((intervention || replay) && source.originalFormat === 'declaration')
      )
        return [];
      const samePassage = (entry: typeof ref) =>
        entry.sourceId === ref.sourceId &&
        entry.locator === ref.locator &&
        entry.fragment === ref.fragment;
      const event = intervention ?? replay ?? identified.get(source.id);
      const date = intervention?.eventDate ?? event?.date ?? source.published;
      const datedIntervention = intervention
        ? Boolean(
            intervention.eventDate || intervention.dateKind === 'evenement',
          )
        : Boolean(event);
      // Un compte rendu daté doit citer la version de la proposition qu’il documente.
      const published = event && (source.published ?? event.date);
      const version = published
        ? (measureVersions(measure.id).findLast(
            ({ snapshot }) =>
              snapshot.sourceRefs.some(samePassage) &&
              snapshot.sourceRefs.every(({ sourceId }) => {
                const day = sourceById(sourceId).published;
                return !day || day <= published;
              }),
          ) ?? current)
        : current;
      const index =
        version === current
          ? currentIndex
          : version.snapshot.sourceRefs.findIndex(samePassage);
      const author = attributionLabel(
        version.snapshot,
        candidateById(measure.candidate).name,
      );
      return [
        {
          // Conserver les liens déjà diffusés pour les comptes rendus historiques.
          id: `${replay ? version.id : current.id}--${source.id}--${(replay ? index : currentIndex) + 1}`,
          referenceIndex: index,
          title: version.snapshot.title,
          description: version.snapshot.description,
          theme: measure.theme,
          candidate: measure.candidate,
          author,
          nature: measure.scope,
          format: source.originalFormat,
          date,
          dateType: datedIntervention
            ? 'intervention'
            : date
              ? 'publication'
              : null,
          event: event
            ? { id: event.id, title: event.title, date: date ?? event.date }
            : null,
          version: version.id,
          url: `/mesures/${measure.id}/#version-${version.number}`,
          source: {
            id: source.id,
            title: source.title,
            ...debateSourceLink(source, ref),
            published: source.published,
            checked: source.checked,
          },
        },
      ];
    });
  })
  .sort(
    (a, b) =>
      (b.date ?? '').localeCompare(a.date ?? '') || a.id.localeCompare(b.id),
  );
