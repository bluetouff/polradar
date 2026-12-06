import type { APIRoute, GetStaticPaths } from 'astro';
import { formatDate, polls, sourceById, sources } from '../../../lib/data';
import { campaignBriefs } from '../../../lib/briefs';
import {
  digitalLawAsOf,
  digitalLawSections,
} from '../../../lib/digital-law-data';
import { economy, statements } from '../../../lib/economy-data';
import { financing, financingMaps } from '../../../lib/proposal-data';
import { airtime } from '../../../lib/visual-data';
import comparison from '../../../data/retirement-comparison.json';
import {
  formatAge,
  retirementPath,
} from '../../../lib/retirement-comparison.mjs';
import { editionId } from '../../../lib/chart-publication';
import {
  studioDataPath,
  studioEmbedEdition,
  studioEmbedEditions,
  studioFamilies,
  studioHostedArchive,
  studioItems,
} from '../../../lib/studio';
import {
  archivedRetirement,
  liveGraphicPath,
} from '../../../lib/retirement-embed.mjs';

const origin = 'https://polradar.fr';
const url = (path: string) => new URL(path, origin).href;
const latestRetirementCohort = comparison.cohorts.at(-1)!;
const retirementAgeSource = sourceById('assurance-retraite-age');
const retirementEffectiveDate = formatDate(comparison.effectiveFrom).replace(
  /^1 /,
  '1er ',
);
function standardGraphic(id: string, studioId: string) {
  const { frozen, live } = studioEmbedEdition(studioId);
  const sha256 = editionId(frozen);
  const archive = studioHostedArchive(frozen);
  return {
    id,
    title: frozen.title,
    description: frozen.alt,
    dateLabel: frozen.dateLabel,
    sources: frozen.sources,
    page: url(frozen.page),
    actualise: url(live),
    fige: url('/graphiques/editions/' + sha256 + '.svg'),
    editionFigee: { sha256, donneesDansSVG: 'metadata#studio-data' },
    conservation: archive ? 'archivee' : 'edition-courante',
    ...(archive?.provenance ? { provenance: url(archive.provenance) } : {}),
  };
}
function studioLinks(item: (typeof studioItems)[number]) {
  return {
    famille: studioFamilies[item.family],
    studio: url('/studio/#' + item.id),
    donnees: url(studioDataPath(item)),
    formatDonnees: item.generated ? 'image/svg+xml' : 'application/json',
    ...(item.generated ? { donneesDansSVG: 'metadata#studio-data' } : {}),
  };
}
const collections = {
  sources: () => ({ items: sources }),
  droit: () => ({
    items: [
      ...digitalLawSections.flatMap((section) =>
        section.cases.map((item) => ({
          ...item,
          title: item.question,
          section: section.title,
          checked: digitalLawAsOf,
          page: url(item.href),
        })),
      ),
      {
        id: 'retraite-regime-general',
        title: 'Âge légal et durée d’assurance du régime général',
        checked: comparison.reviewedOn,
        effectiveFrom: comparison.effectiveFrom,
        automaticAgeMonths: comparison.automaticAgeMonths,
        cohorts: comparison.cohorts,
        sources: comparison.legalSources,
        page: url(retirementPath),
        rules: [
          {
            title: 'Âge légal de départ selon la génération',
            body:
              `Dans le cas général, l’âge légal dépend de la date de naissance. Pour les pensions prenant effet à partir du ${retirementEffectiveDate}, il est de ${formatAge(latestRetirementCohort.ageMonths)} pour la génération ${latestRetirementCohort.label.toLowerCase()}. ` +
              'Le dossier donne l’âge et la durée d’assurance pour les autres générations ainsi que les exceptions.',
            refs: [
              {
                sourceId: retirementAgeSource.id,
                label: `Tableau de l’âge légal pour les retraites prenant effet à partir du ${retirementEffectiveDate}`,
                url: retirementAgeSource.url,
              },
            ],
          },
        ],
      },
    ],
  }),
  verifications: () => ({
    items: statements.map((s) => ({ ...s, date: s.statement.date })),
  }),
  breves: async () => ({
    items: (await campaignBriefs()).map((b) => ({
      id: b.article.id,
      title: b.article.data.title,
      description: b.article.data.description,
      date: b.article.data.published,
      evenement:
        b.event.eventDate ??
        (b.event.dateKind === 'evenement' ? b.event.date : null),
      dateDocumentaire: b.event.date,
      typeDateDocumentaire: b.event.dateKind,
      category: b.event.category,
      candidats: b.event.candidates,
      sources: b.event.sources.map(sourceById),
      page: url(b.href),
    })),
  }),
  financements: () => ({
    checked: financing.checked,
    items: financingMaps.map((m) => ({
      ...m,
      sources: [m.entry.source, ...(m.entry.additionalSources ?? [])].map(
        sourceById,
      ),
      page: url('/financements/#carte=' + m.id),
    })),
  }),
  arcom: () => ({
    checked: airtime.checked,
    items: airtime.months.flatMap((m) =>
      m.services.map((s) => ({
        id:
          m.month +
          '-' +
          s.kind +
          '-' +
          s.name
            .toLowerCase()
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/gu, '')
            .replace(/[^a-z0-9]+/gu, '-')
            .replace(/-$/u, ''),
        title: s.name,
        date: m.month,
        source: m.sourceUrl,
        sha256: m.sha256,
        unit: 'secondes',
        ...s,
        page: url('/temps-de-parole/'),
      })),
    ),
  }),
  graphiques: () => {
    const published = [
      standardGraphic('csg', 'fiscalite-csg'),
      ...economy.map((s) =>
        standardGraphic('economie-' + s.id, 'economie-' + s.id),
      ),
      ...polls
        .filter((p) => !p.historicalImport)
        .map((p) => standardGraphic('sondage-' + p.id, 'sondages-' + p.id)),
      ...comparison.cohorts.map((c) => {
        const archive = archivedRetirement(c.id);
        return {
          id: 'retraite-' + c.id,
          title: 'Retraites · génération ' + archive.label,
          description: archive.summary,
          dateLabel: archive.date,
          sources: archive.legal.sources,
          programmes: archive.programmes,
          page: url(archive.page),
          actualise: url(liveGraphicPath(c.id)),
          fige: url(archive.image),
          conservation: 'archivee',
          editionFigee: {
            date: archive.editionOn,
            sourceCommit: archive.sourceCommit,
            sha256: archive.sha256,
            donneesDansSVG: 'metadata#polradar-edition',
          },
        };
      }),
    ];
    const editions = new Map(studioItems.map((item) => [item.id, item]));
    return {
      politiqueConservation: url('/studio/catalogue/#conservation'),
      items: [
        ...published.map((entry) => {
          // Ces identifiants et éditions restent valides pour les anciens lecteurs.
          const studioId =
            entry.id === 'csg'
              ? 'fiscalite-csg'
              : entry.id
                  .replace(/^sondage-/, 'sondages-')
                  .replace(/^retraite-/, 'retraites-');
          const item = editions.get(studioId);
          if (!item) throw Error('Édition absente du Studio : ' + entry.id);
          return { ...entry, ...studioLinks(item) };
        }),
        ...studioItems
          .filter((item) => item.generated)
          .map((item) =>
            studioEmbedEditions.has(item.id)
              ? { ...standardGraphic(item.id, item.id), ...studioLinks(item) }
              : {
                  id: item.id,
                  title: item.graphic.title,
                  description: item.graphic.alt,
                  dateLabel: item.graphic.dateLabel,
                  sources: item.graphic.sources,
                  page: url(item.graphic.page),
                  actualise: url(item.live),
                  editionFigee:
                    'Fichier autonome à télécharger dans le Studio.',
                  conservation: 'fichier-autonome',
                  ...studioLinks(item),
                },
          ),
      ],
    };
  },
};
export const getStaticPaths = (() =>
  Object.keys(collections).map((collection) => ({
    params: { collection },
  }))) satisfies GetStaticPaths;
export const GET: APIRoute = async ({ params }) => {
  const name = params.collection as keyof typeof collections;
  const data = await collections[name]();
  if (new Set(data.items.map((x) => x.id)).size !== data.items.length)
    throw Error('Identifiant documentaire en double : ' + name);
  return Response.json({ version: 1, collection: name, ...data });
};
