import consultations from '../src/data/consultations.json' with { type: 'json' };
import { consultationEdition } from '../src/lib/consultations.mjs';
import { checkElectionCalendar } from '../src/lib/election-calendar.mjs';
import windows from '../src/data/fenetres-sondages.json' with { type: 'json' };
import { checkPollPublication } from '../src/lib/poll-publication.mjs';
import { withFirstPublications } from '../src/lib/poll-first-publications.mjs';
import firstPublications from '../src/data/poll-first-publications.json' with { type: 'json' };
import publicationDocuments from '../src/data/poll-publication-documents.json' with { type: 'json' };
import { readFile } from 'node:fs/promises';
import documentAuthors from '../src/data/document-authors.json' with { type: 'json' };
import {
  documentAuthorsSchema,
  validateDataset,
  validateFeatures,
} from '../src/lib/schema.mjs';
import { marketSnapshotSchema } from '../src/lib/markets.mjs';
import { divergenceGroups } from '../src/lib/divergences.mjs';
import {
  positionsSchema,
  validateDivergencePositions,
} from '../src/lib/divergence-positions.mjs';
import { chesFranceSchema } from '../src/lib/ches.mjs';
import { airtimeSchema } from '../src/lib/airtime.mjs';
import {
  economicStatementTools,
  economySchema,
  seriesConfigSchema,
  statementsSchema,
  validateEconomy,
} from '../src/lib/economy.mjs';
import {
  digitalLawSchema,
  validateDigitalLaw,
} from '../src/lib/digital-law.mjs';
import {
  digitalComparisonSchema,
  validateDigitalComparison,
} from '../src/lib/digital-comparison.mjs';
import {
  legislativeVotesSchema,
  validateLegislativeReferences,
} from '../src/lib/legislative-votes.mjs';
import {
  evolutionSchema,
  financingSchema,
  validateProposalReferences,
} from '../src/lib/proposal-evidence.mjs';
import {
  programmeBudgetSchema,
  agendaSchema,
  mapSchema,
  validateVisualReferences,
} from '../src/lib/campaign-visuals.mjs';

import { dailyHistorySchema } from '../src/lib/daily-updates.mjs';
import { editorialReviewSchema } from '../src/lib/editorial-reviews.mjs';
import {
  catalogueCoverage,
  catalogueSchema,
} from '../src/lib/poll-catalogue.mjs';
import { documentedSpecialStudies } from '../src/lib/poll-special-studies.mjs';
import { validateBriefIllustrations } from './validate-brief-illustrations.mjs';
import { everydayCoverage } from '../src/lib/everyday-coverage.mjs';
import { validatePatrimoine } from '../src/lib/patrimoine.mjs';
await validateBriefIllustrations();
dailyHistorySchema.parse(
  JSON.parse(
    await readFile(
      new URL('../src/data/daily-updates.json', import.meta.url),
      'utf8',
    ),
  ),
);

const names = [
  'candidates',
  'themes',
  'sources',
  'engagements',
  'events',
  'polls',
  'budget',
  'meta',
  'measures',
  'versions',
  'watch',
];
const entries = await Promise.all(
  names.map(async (name) => [
    name,
    JSON.parse(
      await readFile(
        new URL(`../src/data/${name}.json`, import.meta.url),
        'utf8',
      ),
    ),
  ]),
);
const dataset = Object.fromEntries(entries);
everydayCoverage(dataset);
consultationEdition(consultations, dataset, null);
const today = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Europe/Paris',
}).format(new Date());
const sourceIds = new Set(dataset.sources.map((source) => source.id));
const [catalogue, noticeAudits, specialStudies] = await Promise.all(
  ['poll-catalogue', 'poll-notice-audits', 'poll-special-studies'].map(
    async (name) =>
      JSON.parse(
        await readFile(
          new URL(`../src/data/${name}.json`, import.meta.url),
          'utf8',
        ),
      ),
  ),
);
const notices = catalogueCoverage(
  catalogueSchema.parse(catalogue),
  dataset.polls,
  dataset.sources,
  noticeAudits,
);
if (
  notices.some((r) => r.audit && r.audit.checked > today) ||
  documentedSpecialStudies(specialStudies, notices).some(
    (s) =>
      s.fieldworkEnd > today ||
      (s.publication?.date && s.publication.date > today),
  )
)
  throw new Error('Date de relecture ou de publication de sondage future');
withFirstPublications(
  dataset.polls,
  firstPublications,
  dataset.sources,
  today,
  publicationDocuments,
);
for (const [id, credit] of Object.entries(
  documentAuthorsSchema.parse(documentAuthors),
)) {
  if (!sourceIds.has(id) || credit.checked > today)
    throw new Error('Crédit documentaire invalide : ' + id);
}
editorialReviewSchema(dataset.candidates, dataset.sources).parse(
  JSON.parse(
    await readFile(
      new URL('../src/data/editorial-reviews.json', import.meta.url),
      'utf8',
    ),
  ),
);
const digitalReview = JSON.parse(
  await readFile(
    new URL('../src/data/digital-reviews.json', import.meta.url),
    'utf8',
  ),
);
const reviewIds = [
  ...Object.keys(digitalReview.documents),
  ...(digitalReview.pending ?? []),
].sort();
if (
  !/^\d{4}-\d{2}-\d{2}$/.test(digitalReview.checked) ||
  digitalReview.checked >
    new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Paris' }).format(
      new Date(),
    ) ||
  reviewIds.join(',') !==
    dataset.candidates
      .map((c) => c.id)
      .sort()
      .join(',') ||
  Object.values(digitalReview.documents).some(
    (ids) =>
      !ids.length ||
      new Set(ids).size !== ids.length ||
      ids.some((id) => !dataset.sources.some((s) => s.id === id)),
  ) ||
  digitalReview.archives.some(
    (id) => !dataset.measures.some((m) => m.id === id && m.scope === 'archive'),
  )
)
  throw new Error('Périmètre ou références de la revue numérique invalides.');
const visualDatasets = [];
for (const [name, schema] of [
  ['programme-budgets', programmeBudgetSchema],
  ['campaign-agenda', agendaSchema],
  ['france-map', mapSchema],
  ['airtime', airtimeSchema],
  ['ches-france-2024', chesFranceSchema],
]) {
  visualDatasets.push(
    schema.parse(
      JSON.parse(
        await readFile(
          new URL(`../src/data/${name}.json`, import.meta.url),
          'utf8',
        ),
      ),
    ),
  );
}
const visualErrors = validateVisualReferences(
  visualDatasets[0],
  visualDatasets[1],
  dataset.candidates,
  dataset.sources,
  dataset.versions,
);
marketSnapshotSchema.parse(
  JSON.parse(
    await readFile(
      new URL('../src/data/prediction-markets.json', import.meta.url),
      'utf8',
    ),
  ),
);
const [series, economy, statements] = await Promise.all(
  ['economy-series', 'economy', 'economic-statements'].map(async (name) =>
    JSON.parse(
      await readFile(
        new URL(`../src/data/${name}.json`, import.meta.url),
        'utf8',
      ),
    ),
  ),
);
const statementRows = statementsSchema.parse(statements);
const measureIds = new Set(dataset.measures.map(({ id }) => id));
const toolIds = new Set(economicStatementTools.map(({ id }) => id));
const statementLinkErrors = [];
for (const row of statementRows) {
  for (const [ids, known] of [
    [row.relatedMeasures ?? [], measureIds],
    [row.relatedTools ?? [], toolIds],
  ]) {
    if (new Set(ids).size !== ids.length || ids.some((id) => !known.has(id))) {
      statementLinkErrors.push(
        `${row.id} : liens de déclaration inconnus ou dupliqués.`,
      );
    }
  }
}
const errors = [
  ...validatePatrimoine(),
  ...validateEconomy(
    seriesConfigSchema.parse(series),
    economySchema.parse(economy),
    statementRows,
  ),
  ...statementLinkErrors,
  ...validateDataset(dataset),
  ...validateFeatures(dataset),
  ...visualErrors,
];
const positions = JSON.parse(
  await readFile(
    new URL('../src/data/divergence-positions.json', import.meta.url),
    'utf8',
  ),
);
errors.push(
  ...validateDivergencePositions(
    positionsSchema.parse(positions),
    dataset,
    divergenceGroups(dataset.measures, dataset.candidates, dataset.themes).map(
      ({ id }) => id,
    ),
  ),
);
errors.push(
  ...validateDigitalComparison(
    digitalComparisonSchema.parse(
      JSON.parse(
        await readFile(
          new URL('../src/data/digital-comparison.json', import.meta.url),
          'utf8',
        ),
      ),
    ),
    dataset,
  ),
);
errors.push(
  ...validateDigitalLaw(
    digitalLawSchema.parse(
      JSON.parse(
        await readFile(
          new URL('../src/data/digital-law.json', import.meta.url),
          'utf8',
        ),
      ),
    ),
    dataset,
  ),
);
errors.push(
  ...validateLegislativeReferences(
    legislativeVotesSchema.parse(
      JSON.parse(
        await readFile(
          new URL('../src/data/legislative-votes.json', import.meta.url),
          'utf8',
        ),
      ),
    ),
    dataset,
  ),
);
const evidence = await Promise.all(
  ['proposal-evolution', 'financing-maps'].map(async (name) =>
    JSON.parse(
      await readFile(
        new URL(`../src/data/${name}.json`, import.meta.url),
        'utf8',
      ),
    ),
  ),
);
errors.push(
  ...validateProposalReferences(
    evolutionSchema.parse(evidence[0]),
    financingSchema.parse(evidence[1]),
    dataset,
    visualDatasets[0],
  ),
);
if (errors.length) {
  console.error(errors.join('\n'));
  process.exit(1);
}
checkElectionCalendar(dataset, windows);
checkPollPublication();
console.log(
  'Corpus valide : références, dates, archives, unités et cohérence budgétaire.',
);
