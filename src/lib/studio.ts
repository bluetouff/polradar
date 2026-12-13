import { createHash } from 'node:crypto';
import { creditStudioGraphic, studioRights } from './studio-rights';
import type { Graphic } from './chart-publication';
import { editionId } from './chart-publication';
import { escapeXml } from './escape-html.mjs';
import {
  candidates,
  candidateById,
  dataset,
  formatDate,
  formatTimestamp,
  measureById,
  meta,
  polls,
  sourceById,
  sources,
} from './data';
import { economy } from './economy-data';
import { economyGraphic } from './economy-graphic.mjs';
import { pollGraphic, pollEmbeds } from './poll-graphic.mjs';
import { pollReferenceDate } from './features.mjs';
import { payrolls, salaryGraphic, salaryImage } from './csg-paie.mjs';
import comparison from '../data/retirement-comparison.json';
import {
  liveGraphicPath,
  retirementEdition,
  retirementSources,
} from './retirement-embed.mjs';
import { sourceCommit } from '../../scripts/release-revision.mjs';
import { legislativeVotes } from './votes-data';
import { chambers } from './legislative-votes.mjs';
import { studioCard } from './studio-card';
import type { RadarComparison } from './studio-radar-card';
import {
  studioBarsGraphic,
  studioBudgetGraphic,
  studioTimelineGraphic,
} from './studio-editorial';
import { isDocumentedDigitalMeasure } from './digital-data';
import {
  comparisonScale,
  orderedPairRows,
  points,
  reading,
} from './radar/graphics.mjs';
import { studioMaps } from './studio-maps';
import {
  asOf as radarAsOf,
  evidenceFor as radarEvidence,
  methodVersion as radarMethod,
  pairs as radarPairs,
  priorities as radarPriorities,
} from './radar/data';
import { airtime, budgetAssessments } from './visual-data';
import { formatDuration } from './airtime-view.mjs';
import {
  budgetAllocationTotal,
  formatBudgetAmount,
  formatMoney,
} from './campaign-visuals-view.mjs';
import { evolution } from './proposal-data';
import {
  documentaryEvolution,
  documentaryRepers,
  type DocumentaryIndicator,
} from './documentary-indicators';
import {
  evidenceDate,
  evolutionKinds,
  stateValue,
  stateUnit,
} from './proposal-view.mjs';
import { predictionMarkets } from './market-data';
import { marketPercent } from './markets.mjs';
import { labelPeriod } from './economy.mjs';
import {
  studioArchiveDirectory,
  studioArchiveLocation,
  studioArchives,
} from './studio-archive.mjs';

export const studioPollArchives = polls
  .filter((poll) => poll.historicalImport)
  .sort(
    (a, b) =>
      pollReferenceDate(b).localeCompare(pollReferenceDate(a)) ||
      a.institute.localeCompare(b.institute, 'fr') ||
      a.noticePage - b.noticePage ||
      a.id.localeCompare(b.id),
  );

export const studioFamilies = {
  economie: 'Indicateurs économiques',
  sondages: 'Sondages',
  radar: 'Le Radar',
  retraites: 'Retraites',
  fiscalite: 'Fiscalité',
  scrutins: 'Votes parlementaires',
  budgets: 'Budgets annoncés',
  evolution: 'Évolution des propositions',
  arcom: 'Temps de parole',
  marches: 'Marchés prédictifs',
  logement: 'Logement social',
  soins: 'Accès aux soins',
  elections: 'Cartes électorales',
};
type Family = keyof typeof studioFamilies;
type Cell = string | number | null;
interface Item {
  id: string;
  family: Family;
  label: string;
  graphic: Graphic;
  live: string;
  columns: string[];
  rows: Cell[][];
  generated?: boolean;
  radarComparison?: RadarComparison;
  documentaryIndicator?: DocumentaryIndicator;
}
const items: Item[] = [];
function publish(
  family: Family,
  key: string,
  label: string,
  graphic: Graphic,
  columns: string[],
  rows: Cell[][],
  live?: string,
  radarComparison?: RadarComparison,
  documentaryIndicator?: DocumentaryIndicator,
) {
  const id = family + '-' + key;
  if (!/^[a-z0-9][a-z0-9-]+$/.test(id) || items.some((i) => i.id === id))
    throw new Error('Identifiant Studio invalide : ' + id);
  items.push({
    id,
    family,
    label,
    graphic,
    columns,
    rows,
    live: live ?? '/graphiques/studio/' + id + '.svg',
    generated: !live,
    radarComparison,
    documentaryIndicator,
  });
}

for (const series of economy) {
  const columns = ['Période', 'Valeur', 'Unité', 'Drapeau Eurostat', 'Source'];
  const rows = (values: typeof series.observations) =>
    values.map(([period, value, flag]) => [
      period,
      value,
      series.unit,
      flag ?? null,
      series.links.table,
    ]);
  publish(
    'economie',
    series.id,
    series.title + ' · série complète',
    economyGraphic(economy, series.id),
    columns,
    rows(series.observations),
    '/graphiques/economie/' + series.id + '.svg',
  );
  const periodsPerYear =
    series.frequency === 'M' ? 12 : series.frequency === 'Q' ? 4 : 1;
  const span = periodsPerYear === 1 ? 5 : periodsPerYear;
  const position = (period: string) =>
    Number(period.slice(0, 4)) * periodsPerYear +
    (period.length === 4
      ? 0
      : Number(period.split('-')[1].replace('Q', '')) - 1);
  const latest = position(series.observations.at(-1)![0]);
  const observations = series.observations.filter(
    ([p]) => position(p) > latest - span,
  );
  if (observations.length === series.observations.length) continue;
  const window =
    series.frequency === 'M'
      ? '12 derniers mois'
      : series.frequency === 'Q'
        ? '4 derniers trimestres'
        : '5 dernières années';
  const title = series.title + ' · ' + window;
  publish(
    'economie',
    series.id + '-periode-recente',
    title,
    economyGraphic([{ ...series, title, observations }], series.id),
    columns,
    rows(observations),
  );
}
for (const series of pollEmbeds(polls)) {
  for (const wave of series.waves) {
    const graphic = pollGraphic(wave, sources);
    publish(
      'sondages',
      wave.id,
      wave.institute +
        ' · ' +
        formatDate(pollReferenceDate(wave)) +
        ' · ' +
        wave.scenario,
      graphic,
      [
        'Candidat testé',
        'Intentions exprimées (%)',
        'En dessous de (%)',
        'Hypothèse',
        'Début du terrain',
        'Fin du terrain',
        'Publication',
        'Source des résultats',
      ],
      wave.results.map((r: (typeof wave.results)[number]) => [
        r.name,
        r.percentage,
        r.below ?? null,
        wave.scenario,
        wave.fieldworkStart,
        wave.fieldworkEnd,
        wave.published,
        sourceById(wave.resultSource ?? wave.noticeSource).url +
          '#page=' +
          (wave.resultPage ?? wave.noticePage),
      ]),
      '/graphiques/sondages/' + series.id + '.svg',
    );
  }
}
for (const cohort of comparison.cohorts) {
  const { metadata, svg } = retirementEdition(
    comparison,
    cohort,
    dataset,
    sourceCommit,
  );
  const references = retirementSources(
    metadata.legal.sources,
    metadata.programmes,
  ).map((source) => ({ ...source, url: new URL(source.url, meta.site).href }));
  publish(
    'retraites',
    cohort.id,
    'Naissance · ' + cohort.label,
    {
      width: 480,
      height: metadata.height,
      svg,
      title: 'Retraites · ' + cohort.label,
      alt: metadata.summary,
      dateLabel: formatDate(metadata.editionOn),
      page: metadata.page,
      sources: references,
    },
    [
      'Génération',
      'Paramètre',
      'Règle ou programme',
      'Valeur documentée',
      'Vérification de la règle ou de la fiche',
      'Nature de la valeur',
      'Condition',
      'Calendrier annoncé',
      'Source',
    ],
    metadata.panels.flatMap((panel, metricIndex) =>
      panel.rows.map((r, index) => [
        cohort.label,
        panel.label,
        r.name,
        r.text,
        index === 0
          ? metadata.legal.reviewedOn
          : metadata.programmes[index - 1].versionChecked,
        r.scope === 'droit' ? 'Règle générale' : 'Objectif de programme',
        r.condition,
        r.timing,
        index === 0
          ? metadata.legal.sources[0].url
          : (metadata.programmes[index - 1].values[metricIndex]?.source.url ??
            null),
      ]),
    ),
    liveGraphicPath(cohort.id),
  );
}
const salary = salaryGraphic();
publish(
  'fiscalite',
  'csg',
  'CSG sur trois salaires bruts',
  salary,
  [
    'Salaire brut mensuel (€)',
    'Assiette (€)',
    'Part déductible (€)',
    'Part non déductible (€)',
    'Total CSG (€)',
    'Source',
  ],
  payrolls.map((p) => [
    p.gross / 100,
    p.base / 100,
    p.deducted / 100,
    p.other / 100,
    p.total / 100,
    salary.sources[0].url,
  ]),
  salaryImage,
);

for (const b of legislativeVotes.ballots) {
  const choices = [
    { name: 'Pour', value: b.tally.for },
    { name: 'Contre', value: b.tally.against },
    { name: 'Abstentions', value: b.tally.abstained },
  ];
  const desk = chambers[b.chamber];
  const date = formatDate(b.date);
  const lines = choices.map((c) => ({
    ...c,
    reading:
      c.value === null
        ? 'Non publié'
        : c.value.toLocaleString('fr-FR') + ' voix',
  }));
  const references = [{ label: b.source.title, url: b.source.url }];
  const note =
    b.kind === 'motion-censure'
      ? 'Seules les voix en faveur de la censure sont décomptées.'
      : 'La longueur représente le nombre de voix sur une échelle commune de 0 à ' +
        b.tally.voters +
        ' votants.';
  publish(
    'scrutins',
    b.id,
    date + ' · ' + desk + ' · ' + b.shortTitle,
    studioBarsGraphic({
      family: 'scrutins',
      title: b.shortTitle,
      desk,
      date,
      rows: lines.map(({ name, value, reading }) => ({
        label: name,
        value,
        reading,
      })),
      scale: b.tally.voters,
      scaleLabel: 'Voix par position',
      note,
      sources: references,
      page: '/votes/',
    }),
    [
      'Date',
      'Institution',
      'Objet du scrutin',
      'Position',
      'Voix',
      'Votants',
      'Source',
    ],
    choices.map((c) => [
      b.date,
      desk,
      b.title,
      c.name,
      c.value,
      b.tally.voters,
      b.source.url,
    ]),
  );
}
for (const budget of budgetAssessments) {
  const source = sourceById(budget.source);
  const author = budget.estimator ?? 'Auteur du chiffrage non renseigné';
  const scope =
    budget.scope === 'parti' ? 'Programme de parti' : 'Document de campagne';
  const date = budget.reviewedOn
    ? 'Vérifié le ' + formatDate(budget.reviewedOn)
    : 'Document consulté le ' + formatDate(source.checked);
  const kind = {
    depense: 'Dépense proposée',
    economie: 'Économie annoncée',
    recette: 'Recette annoncée',
    'baisse-recette': 'Baisse de recettes annoncée',
    financement: 'Financement proposé',
    trajectoire: 'Trajectoire annoncée',
  }[budget.kind];
  const themes = new Set(
    budget.targets.map(({ measureId }) =>
      isDocumentedDigitalMeasure(measureId)
        ? 'numerique'
        : measureById(measureId).theme,
    ),
  );
  const percent = budget.allocationUnit === 'pourcentage';
  const scale = budgetAllocationTotal(budget);
  publish(
    'budgets',
    budget.id,
    'Dossier ' + candidateById(budget.dossier).name + ' · ' + budget.label,
    studioBudgetGraphic({
      title: budget.label,
      desk: scope + ' · ' + author,
      date,
      theme: themes.size === 1 ? themes.values().next().value : undefined,
      nature: kind,
      amount: formatBudgetAmount(budget),
      horizon: budget.horizon,
      allocation: budget.allocation.map((part) => ({
        ...part,
        reading: percent
          ? part.value.toLocaleString('fr-FR') + ' %'
          : formatMoney(part.value),
      })),
      scale,
      scaleLabel: percent
        ? 'Échelle de 0 à 100 %'
        : 'Échelle de 0 à ' +
          formatMoney(scale) +
          ' · somme des postes détaillés',
      note: budget.publicScope ?? budget.locator,
      sources: [{ label: source.title, url: source.url }],
      page: '/budget-programmes/#' + budget.id,
    }),
    [
      'Auteur du chiffrage',
      'Attribution',
      'Objet',
      'Nature',
      'Montant (€)',
      'Borne supérieure (€)',
      'Montant approximatif',
      'Horizon',
      'Source',
    ],
    [
      [
        author,
        scope,
        budget.label,
        kind,
        budget.euros,
        budget.eurosMax ?? null,
        budget.approximate ? 'Oui' : 'Non',
        budget.horizon,
        source.url,
      ],
    ],
  );
}
for (const track of evolution.tracks) {
  const states = track.stateIds.map((id) =>
    evolution.states.find((s) => s.id === id)!,
  );
  const name = candidateById(track.candidate).name;
  const references = states.map((s) => ({
    label: s.source.title,
    url: s.source.url,
  }));
  publish(
    'evolution',
    track.id,
    name + ' · ' + track.title,
    studioTimelineGraphic({
      title: track.title,
      desk: 'Dossier · ' + name,
      date: 'Vérifié le ' + formatDate(evolution.checked),
      theme: track.theme,
      comparison: evolutionKinds[track.kind],
      stages: states.map((state) => ({
        date: evidenceDate(state),
        edition: state.edition,
        statement: state.statement,
      })),
      note: track.note,
      sources: references,
      page: '/evolution/#dossier=' + track.id,
    }),
    [
      'Date du document',
      'Nature de la date',
      'Édition',
      'Proposition',
      'Valeur documentée',
      'Unité ou périmètre',
      'Source',
    ],
    states.map((s) => [
      s.date.value,
      s.date.kind,
      s.edition,
      s.statement,
      stateValue(s),
      stateUnit(s),
      s.source.url,
    ]),
  );
}
for (const month of airtime.months) {
  const date = labelPeriod(month.month);
  for (const c of candidates) {
    const entries = month.services.map((s) => ({
      service: s,
      observation: s.observations.find((o) => o.candidate === c.id),
    }));
    const published = entries.filter(
      (r) => typeof r.observation?.seconds === 'number',
    );
    if (!published.length) continue;
    const rows = published.map(({ service, observation }) => ({
      label: service.name,
      reading: formatDuration(observation!.seconds),
      value: observation!.seconds,
    }));
    const scale = Math.max(...published.map((r) => r.observation!.seconds!));
    const unit =
      'Durées publiées par service. Les cellules absentes du relevé ne sont pas comptées. Certaines durées sont partielles.';
    publish(
      'arcom',
      month.month + '-' + c.id,
      c.name + ' · ' + date,
      studioBarsGraphic({
        family: 'arcom',
        title: c.name,
        desk: 'Temps de parole · Arcom',
        date,
        rows,
        scale,
        scaleLabel:
          scale > 0
            ? 'Échelle de 0 à ' + formatDuration(scale)
            : 'Durées publiées',
        note: unit,
        sources: [{ label: 'Arcom · relevé mensuel', url: month.sourceUrl }],
        page: '/temps-de-parole/',
      }),
      [
        'Mois',
        'Média',
        'Personnalité',
        'Secondes publiées',
        'Cellules renseignées',
        'Source',
      ],
      entries.map(({ service, observation }) => [
        month.month,
        service.name,
        c.name,
        observation?.seconds ?? null,
        observation?.publishedCells ?? 0,
        month.sourceUrl,
      ]),
    );
  }
}
for (const provider of predictionMarkets.providers) {
  const desk = provider.id === 'polymarket' ? 'Polymarket' : 'Kalshi';
  for (const contract of provider.contracts) {
    const rows = [
      { label: 'Meilleur achat', value: contract.bid },
      { label: 'Meilleure vente', value: contract.ask },
      { label: 'Dernière transaction', value: contract.lastPrice },
    ].map((c) => ({
      ...c,
      value: c.value ?? null,
      reading: marketPercent(c.value),
    }));
    const note =
      'Prix du contrat « oui », exprimés en pourcentage de sa valeur de règlement. Cotations et conditions de résolution propres à ' +
      desk +
      '.';
    publish(
      'marches',
      provider.id + '-' + contract.id.toLowerCase(),
      desk + ' · ' + contract.label,
      studioBarsGraphic({
        family: 'marches',
        title: contract.label,
        desk: 'Marché prédictif · ' + desk,
        date: formatTimestamp(provider.observedAt),
        rows,
        scale: 1,
        scaleLabel: 'Échelle de 0 à 100 %',
        note,
        sources: [
          { label: desk + ' · événement et conditions', url: provider.url },
        ],
        page: '/marches-predictifs/',
      }),
      [
        'Opérateur',
        'Contrat',
        'Question exacte',
        'Prix (fraction de la valeur de règlement)',
        'Type de prix',
        'Relevé UTC',
        'Dernière modification du contrat',
        'Source et conditions de règlement',
      ],
      rows.map(({ value, label }) => [
        desk,
        contract.id,
        contract.question,
        value,
        label,
        provider.observedAt,
        contract.updatedAt,
        provider.url,
      ]),
    );
  }
}
const radarNumber = new Intl.NumberFormat('fr-FR', {
  maximumFractionDigits: 2,
});
const radarScale = comparisonScale(radarPairs);
const radarDay = new Intl.DateTimeFormat('fr-FR', {
  timeZone: 'Europe/Paris',
  day: 'numeric',
  month: 'numeric',
  year: 'numeric',
});
function publishRadarPair(radarPair: (typeof radarPairs)[number], key: string) {
  const title = 'Deux hypothèses · ' + radarPair.institute;
  const a = radarEvidence(radarPair.aId);
  const b = radarEvidence(radarPair.bId);
  const results = orderedPairRows(radarPair.results);
  const comparison = {
    a: 'A (' + radarPair.aNumber + ') · ' + a.title,
    b: 'B (' + radarPair.bNumber + ') · ' + b.title,
    max: radarScale,
  };
  const round = a.round === 'premier' ? 'Premier tour' : 'Second tour';
  const scenario = (title: string) =>
    title.startsWith(round + ' · ') ? title.slice(round.length + 3) : title;
  const base = (value: number | null | undefined) =>
    value == null ? 'non renseignée' : radarNumber.format(value);
  const scope =
    (a.round === 'premier' ? '1er tour' : '2d tour') +
    ' · terrain clos ' +
    radarDay.format(new Date(a.end + 'T12:00:00Z')) +
    ' · bases utiles A ' +
    base(a.usefulSample) +
    ' / B ' +
    base(b.usefulSample);
  const population =
    a.population === b.population
      ? a.population
      : 'A : ' + a.population + ' · B : ' + b.population;
  const source =
    'Source · ' +
    a.institute +
    ' pour ' +
    a.commissioner +
    ' · A p. ' +
    a.result.page +
    ' / B p. ' +
    b.result.page;
  const references = [
    { label: 'Protocole · ' + radarPair.institute, url: radarPair.protocolUrl },
    { label: 'Source A · p. ' + a.result.page, url: a.result.url },
    { label: 'Source B · p. ' + b.result.page, url: b.result.url },
  ];
  for (const [label, { notice }] of [
    ['A', a],
    ['B', b],
  ] as const) {
    if (!references.some(({ url }) => url === notice.url)) {
      references.push({
        label: 'Notice ' + label + ' · p. ' + notice.page,
        url: notice.url,
      });
    }
  }
  publish(
    'radar',
    key,
    radarPair.institute +
      ' · ' +
      formatDate(a.published!) +
      ' · ' +
      radarPair.aNumber +
      ' / ' +
      radarPair.bNumber +
      ' · ' +
      radarPair.title,
    studioCard({
      title,
      desk: 'Sondages · Le Radar',
      date: formatDate(radarAsOf) + ' · ' + radarMethod,
      lines: results.map((row) => ({
        name: row.name,
        reading:
          'A ' +
          reading(row.a, row.aStatus, row.aBelow) +
          ' · B ' +
          reading(row.b, row.bStatus, row.bBelow) +
          ' · écart ' +
          (row.delta === null ? 'indisponible' : points(row.delta)),
        pair: row,
      })),
      comparison,
      note:
        a.institute +
        ' pour ' +
        a.commissioner +
        '. Terrain achevé le ' +
        formatDate(a.end) +
        '. Base utile A : ' +
        (a.usefulSample ?? 'inconnue') +
        ', B : ' +
        (b.usefulSample ?? 'inconnue') +
        '. Écart B − A en points de pourcentage.',
      sources: references,
      page: '/radar/#' + radarPair.id,
    }),
    [
      'Révision',
      'Méthode',
      'Arrêté au',
      'Personne',
      'A (%)',
      'B (%)',
      'Écart (points)',
      'État A',
      'État B',
      'Source A',
      'Source B',
      'Échelle maximale (%)',
      'Seuil A (%)',
      'Seuil B (%)',
    ],
    results.map((row) => [
      sourceCommit,
      radarMethod,
      radarAsOf,
      row.name,
      row.a,
      row.b,
      row.delta,
      row.aStatus,
      row.bStatus,
      a.result.url,
      b.result.url,
      radarScale,
      row.aBelow,
      row.bBelow,
    ]),
    undefined,
    {
      title,
      a: 'A (' + radarPair.aNumber + ') · ' + scenario(a.title),
      b: 'B (' + radarPair.bNumber + ') · ' + scenario(b.title),
      scale: radarScale,
      scope,
      population,
      source,
      rows: results,
    },
  );
}
for (const pair of radarPairs) publishRadarPair(pair, pair.id);
// Preserve the original public link to the comparison.
if (radarPairs[0]) publishRadarPair(radarPairs[0], 'configurations');
if (radarPriorities) {
  const report = radarPriorities;
  const title = 'Priorités déclarées pour le prochain exécutif';
  publish(
    'radar',
    'priorites',
    title,
    studioCard({
      title,
      desk: 'Enquête d’opinion · Le Radar',
      date: formatDate(report.date) + ' · ' + radarMethod,
      note:
        report.survey.base +
        ' Jusqu’à trois réponses possibles. Part des répondants qui citent le sujet.',
      lines: report.survey.options.map(({ label, percentage }) => ({
        name: label,
        reading: radarNumber.format(percentage) + ' %',
        value: percentage,
      })),
      scale: 100,
      sources: [
        {
          label: 'Élabe pour BFMTV · question et résultats',
          url: report.survey.source,
        },
      ],
      page: '/radar/#preoccupations-programmes',
    }),
    ['Révision', 'Méthode', 'Date de l’enquête', 'Sujet', 'Part (%)', 'Source'],
    report.survey.options.map(({ label, percentage }) => [
      sourceCommit,
      radarMethod,
      report.date,
      label,
      percentage,
      report.survey.source,
    ]),
  );
}
function publishDocumentaryIndicator(
  family: 'retraites' | 'evolution',
  key: string,
  indicator: DocumentaryIndicator,
  lines: { name: string; reading: string }[],
  columns: string[],
  rows: Cell[][],
) {
  publish(
    family,
    key,
    indicator.title,
    studioCard({
      desk:
        family === 'retraites'
          ? 'Ce que l’engagement précise'
          : 'Propositions · évolution',
      title: indicator.title,
      date:
        'Revue du ' +
        formatDate(indicator.dates.reviewedOn) +
        ' · Méthode v' +
        indicator.method.version +
        (indicator.family === 'repères'
          ? ' · ' + indicator.references.version
          : ''),
      lines,
      note: [indicator.review.message, indicator.summary, indicator.limits]
        .filter(Boolean)
        .join(' '),
      sources: [
        ...new Map(
          indicator.sources.map((s) => [s.id, { label: s.title, url: s.url }]),
        ).values(),
      ],
      page: indicator.url,
    }),
    [
      'Révision',
      'Version de méthode',
      'Revue',
      ...columns,
      'Contrôle des pièces',
    ],
    rows.map((row) => [
      indicator.sourceCommit,
      indicator.method.version,
      indicator.dates.reviewedOn,
      ...row,
      indicator.review.status,
    ]),
    undefined,
    undefined,
    indicator,
  );
}

for (const indicator of documentaryRepers) {
  publishDocumentaryIndicator(
    'retraites',
    indicator.id,
    indicator,
    indicator.repers.map((facet) => ({
      name: facet.label,
      reading:
        (facet.state === 'D' ? '' : facet.stateLabel + ' · ') + facet.text,
    })),
    [
      'Version relue',
      'Auteur',
      'Documentés',
      'Applicables',
      'Repère',
      'État',
      'Texte et conditions',
      'Passages',
      'Sources',
      'Versions des pièces',
    ],
    indicator.repers.map((facet) => [
      indicator.references.version,
      indicator.references.author,
      indicator.numerator,
      indicator.denominator,
      facet.label,
      facet.stateLabel,
      facet.text,
      facet.sources.map(({ passage }) => passage).join(' | '),
      facet.sources.map(({ url }) => url).join(' | '),
      facet.sources.map(({ version }) => version).join(' | '),
    ]),
  );
}
publishDocumentaryIndicator(
  'evolution',
  'ce-qui-a-change',
  documentaryEvolution,
  documentaryEvolution.events
    .filter(
      (event) =>
        event.inWindow === 'dans-fenetre' &&
        ['evolution', 'retrait'].includes(event.kind),
    )
    .flatMap((event) => [
      {
        name: 'Avant · ' + event.before.date.value,
        reading: event.before.text,
      },
      { name: 'Après · ' + event.after.date.value, reading: event.after.text },
    ]),
  [
    'Début inclus',
    'Fin exclue',
    'Cohorte N',
    'Comparés Q',
    'Avec évolution K',
    'Événements E',
    'Auteur',
    'Qualification',
    'Datation',
    'Avant',
    'Après',
    'Écart',
    'Unité de l’écart',
    'Source avant',
    'Source après',
  ],
  documentaryEvolution.events.map((event) => [
    documentaryEvolution.window.start,
    documentaryEvolution.window.end,
    documentaryEvolution.categories.N,
    documentaryEvolution.categories.Q,
    documentaryEvolution.categories.K,
    documentaryEvolution.categories.E,
    event.author,
    event.kindLabel,
    event.inWindow === 'date-indeterminee'
      ? 'Date indéterminée'
      : event.after.dateLabel,
    event.before.text,
    event.after.text,
    event.delta?.value ?? null,
    event.delta?.unit ?? null,
    event.before.source.url,
    event.after.source.url,
  ]),
);

for (const map of studioMaps())
  publish(map.family, map.id, map.title, map.graphic, map.cols, map.records);
export const studioItems = items;
export function studioDataPath(item: Pick<Item, 'id' | 'generated'>) {
  return item.generated
    ? '/graphiques/studio/' + item.id + '.svg'
    : '/studio/donnees/' + item.id + '.json';
}

export function studioPublication(item: Item) {
  const graphic = creditStudioGraphic(item.graphic, item.family);
  return {
    ...item,
    graphic,
    rights: studioRights,
    edition: editionId(graphic),
    pageUrl: new URL(item.graphic.page, meta.site).href,
    liveUrl: new URL(item.live, meta.site).href,
  };
}

export function studioPublicationSvg(item: Item) {
  const publication = studioPublication(item);
  const { svg, ...graphic } = publication.graphic;
  return withStudioData(svg, { ...publication, graphic });
}

function withStudioData(svg: string, data: object) {
  return (
    svg.slice(0, -'</svg>'.length) +
    '<metadata id="studio-data">' +
    escapeXml(JSON.stringify(data)) +
    '</metadata></svg>'
  );
}

export const studioEmbedEditions = new Map(
  items
    .filter(
      (item) =>
        (!item.generated && item.family !== 'retraites') ||
        item.id.startsWith('radar-paire-') ||
        item.documentaryIndicator,
    )
    .map(
      ({
        id,
        live,
        graphic: original,
        columns,
        rows,
        documentaryIndicator,
      }) => {
        const { svg, ...graphic } = original;
        const data = {
          version: 1,
          id,
          graphic,
          rights: studioRights,
          columns,
          rows,
          ...(documentaryIndicator ? { documentaryIndicator } : {}),
        };
        const edition = createHash('sha256')
          .update(svg)
          .update(JSON.stringify(data))
          .digest('hex');
        const frozen = {
          ...graphic,
          svg: withStudioData(svg, { ...data, edition }),
        };
        return [id, { original, live, frozen }] as const;
      },
    ),
);

export function studioEmbedEdition(id: string) {
  const edition = studioEmbedEditions.get(id);
  if (!edition) throw new Error('Graphique intégrable inconnu : ' + id);
  return edition;
}

const archiveDirectory = studioArchiveDirectory('public');
const archived = archiveDirectory ? studioArchives(archiveDirectory) : null;

export function studioHostedArchive(graphic: Graphic) {
  if (!archived?.editions.size) return;
  const sha256 = editionId(graphic);
  if (!archived.editions.has(sha256)) return;
  const href = `/${studioArchiveLocation}/${sha256}`;
  return {
    svg: href + '.svg',
    provenance: archived.provenance.has(sha256) ? href + '.json' : undefined,
  };
}
