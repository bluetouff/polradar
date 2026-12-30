import {
  nfpLegislativeAgreementUrl,
  nfpOriginal,
} from './source-destination.mjs';
import input from '../data/indicateurs-documentaires.json';
import { z } from 'astro/zod';
import { sourceCommit } from '../../scripts/release-revision.mjs';
import { attributionLabel } from './attribution.mjs';
import { candidateById, measureById, sourceById, versions } from './data';
import {
  countDocumentaryFacets,
  countDocumentaryTransitions,
  documentaryDelta,
  documentaryFacets,
  documentaryMethods,
  documentaryStates,
  transitionKinds,
  transitionWindow,
} from './documentary-indicator-method.mjs';
import { proposalTracks } from './proposal-data';
import { evidenceDate, stateValue, stateUnit } from './proposal-view.mjs';
import { dateSchema, idSchema } from './schema.mjs';

import {
  passageKey,
  qualifiesEvidence,
  reviewStatus,
  transitionReview,
} from './documentary-review.mjs';

const reviewHash = z.string().regex(/^[a-f0-9]{64}$/);
const short = z.string().trim().min(1).max(400);
const proofSchema = z.strictObject({
  source: idSchema,
  version: idSchema.optional(),
  anchor: short.optional(),
  passage: short.optional(),
});
const review = z.strictObject({
  state: z.enum(['D', 'M', 'R', 'C', 'N', 'U']),
  text: short,
  proofs: z.array(proofSchema).max(5),
});
const facetKeys = ['age', 'duree', 'acces', 'pension', 'calendrier'] as const;
const data = z
  .strictObject({
    reviewedOn: dateSchema,
    links: z.array(
      z.strictObject({
        kind: z.literal('complement'),
        from: idSchema,
        to: idSchema,
        source: idSchema,
        passage: short,
        facets: z.array(z.enum(facetKeys)).min(1),
      }),
    ),
    repers: z
      .array(
        z.strictObject({
          version: idSchema,
          reviewHash,
          caveatFacet: z.enum(facetKeys).optional(),
          facets: z.record(z.enum(facetKeys), review),
        }),
      )
      .min(1)
      .max(24),
    evolution: z.strictObject({
      reviewHash,
      qualificationHash: reviewHash,
      start: dateSchema,
      end: dateSchema,
      tracks: z.array(idSchema).min(1).max(24),
      transitions: z
        .array(
          z.strictObject({
            id: idSchema,
            before: idSchema,
            after: idSchema,
            author: short,
            kind: z.enum([
              'evolution',
              'retrait',
              'precision',
              'maintien',
              'mise-a-jour-documentaire',
              'non-comparable',
              'a-relire',
            ]),
            facet: short,
            note: short,
          }),
        )
        .min(1)
        .max(24),
    }),
  })
  .parse(input);

export const retirementQuestion = 'retraites-conditions-depart';
const questionURL = '/questions/' + retirementQuestion + '/';
const versionIndex = new Map(versions.map((v) => [v.id, v]));
const dateProof = {
  cutoff: data.reviewedOn,
  reviewedOn: data.reviewedOn,
  calculatedAt: process.env.POLRADAR_INDICATORS_CALCULATED_AT ?? null,
};
function studioLink(id: string) {
  return '/studio/#' + id + (sourceCommit ? '?revision=' + sourceCommit : '');
}
const qualification = (source: ReturnType<typeof sourceById>) =>
  source.kind === 'archive'
    ? 'reproduction-archivee'
    : ['campagne', 'parti', 'institution'].includes(source.kind)
      ? 'primaire'
      : source.originalFormat
        ? 'declaration-originale-dans-la-presse'
        : 'secondaire';

function versionEvidence(
  proof: z.infer<typeof proofSchema>,
  versionId: string,
) {
  const version = versionIndex.get(proof.version ?? versionId)!;
  const measure = version && measureById(version.measureId);
  const reference = version?.snapshot.sourceRefs.find(
    ({ sourceId }) => sourceId === proof.source,
  );
  if (!reference || !measure)
    throw Error('Passage absent de la version relue : ' + proof.source);
  const source = sourceById(proof.source);
  const fragment = proof.anchor
    ? ':~:text=' + encodeURIComponent(proof.anchor).replace(/-/g, '%2D')
    : reference.fragment;
  return {
    id: source.id,
    title: source.title,
    kind: source.kind,
    qualification: qualification(source),
    url: fragment
      ? source.url.split('#')[0] + '#' + fragment
      : source.id === 'rn-retraites-17-novembre-2026'
        ? source.url + '&t=1048'
        : source.url,
    passage: proof.passage ?? reference.locator,
    publishedOn: source.published ?? null,
    publishedYear: source.publishedYear ?? null,
    consultedOn: source.checked,
    recordedAt: version.recordedAt,
    version: version.id,
    author: attributionLabel(
      version.snapshot,
      candidateById(measure.candidate).name,
    ),
    scope: version.snapshot.scope,
  };
}

function unique<T>(values: T[], key: (value: T) => string) {
  return [...new Map(values.map((value) => [key(value), value])).values()];
}

export const documentaryRepers = data.repers.map((entry) => {
  const { version: id, facets, reviewHash, caveatFacet } = entry;
  const version = versionIndex.get(id);
  if (!version) throw Error('Version relue inconnue : ' + id);
  const measure = measureById(version.measureId);
  const candidate = candidateById(measure.candidate);
  const author = attributionLabel(version.snapshot, candidate.name);
  const currentVersion = measure.id + '-v' + measure.revision;
  const urlVersion = '/mesures/' + measure.id + '/#version-' + version.number;
  const repers = facetKeys.map((key) => {
    const { state, text, proofs } = facets[key];
    const sources = unique(
      proofs.map((p) => versionEvidence(p, id)),
      passageKey,
    );
    if (
      (['D', 'M'].includes(state) && !sources.length) ||
      (state === 'C' && sources.length < 2) ||
      sources.some(
        (s) =>
          !qualifiesEvidence(
            { version: id, author, scope: version.snapshot.scope },
            key,
            s,
            data.links,
          ),
      ) ||
      (['D', 'C'].includes(state) &&
        sources.some((s) => s.qualification === 'secondaire'))
    )
      throw Error('Qualification du repère à revoir : ' + id + '/' + key);
    const [label, criterion] = documentaryFacets[key];
    return {
      id: key,
      label,
      criterion,
      state,
      stateLabel: documentaryStates[state],
      text,
      sources,
    };
  });
  const result = countDocumentaryFacets(repers);
  const sources = unique(
    repers.flatMap(({ sources }) => sources),
    passageKey,
  );
  const related = [...new Set([id, ...sources.map((s) => s.version)])]
    .sort()
    .map((key) => versionIndex.get(key)!);
  const pieces = [...new Set(sources.map((s) => s.id))]
    .sort()
    .map((key) => sourceById(key));
  const review = reviewStatus(
    reviewHash,
    [related, pieces, facets],
    related.map((v) => ({
      reviewed: v.id,
      current: v.measureId + '-v' + measureById(v.measureId).revision,
    })),
  );
  const caveat = caveatFacet ? facets[caveatFacet].text : null;
  return {
    id: 'reperes-' + measure.id,
    family: 'repères' as const,
    title: 'Conditions de départ · ' + author,
    definition:
      'Part des repères documentés dans les sources examinées pour cet engagement.',
    ...result,
    unit: 'pourcentage',
    cohort: {
      id: 'regles-de-depart-retraites',
      size: 1,
      rule: 'Une proposition de campagne identifiée, dans sa version relue. Les mesures liées n’ajoutent aucun repère.',
    },
    filters: {
      question: retirementQuestion,
      candidate: candidate.id,
      scope: version.snapshot.scope,
    },
    window: null,
    exclusions: repers
      .filter(({ state }) => state === 'N')
      .map(({ id, text }) => ({ id, reason: text })),
    references: {
      question: questionURL,
      commitment: measure.id,
      version: id,
      currentVersion,
      urlVersion,
      author,
      candidacy: candidate.status,
      withdrawnOn: candidate.withdrawnOn ?? null,
    },
    sources,
    review,
    caveat,
    links: data.links.filter((l) => l.from === id),
    method: documentaryMethods.repers,
    sourceCommit,
    dates: {
      ...dateProof,
      observedOn: version.observedOn,
      recordedAt: version.recordedAt,
    },
    limits:
      'Les repères portent sur les textes indiqués. Le résultat ne mesure ni les effets sur les pensions ni la faisabilité de la réforme.',
    summary:
      result.denominator === null
        ? result.numerator + ' repères documentés. ' + result.reason
        : result.numerator +
          ' repères documentés sur ' +
          result.denominator +
          ' applicables.' +
          (result.reason ? ' ' + result.reason : ''),
    url: '/mesures/' + measure.id + '/#ce-que-l-engagement-precise',
    studio: studioLink('retraites-reperes-' + measure.id),
    repers,
  };
});
if (
  new Set(documentaryRepers.map(({ id }) => id)).size !==
  documentaryRepers.length
)
  throw Error('Engagement relu en double');

const window = { start: data.evolution.start, end: data.evolution.end };
const tracks = new Map(proposalTracks.map((track) => [track.id, track]));
const stateWithTrack = new Map(
  proposalTracks.flatMap((track) =>
    track.states.map((state) => [state.id, { state, track }] as const),
  ),
);
type State = (typeof proposalTracks)[number]['states'][number];

function sourceAsReviewed(state: State) {
  const source = sourceById(state.source.id);
  // Copie LFI04 vérifiée le 30 décembre 2026, identique au PDF collecté.
  if (
    source.id === 'nfp-2024-contrat' &&
    source.url === nfpLegislativeAgreementUrl &&
    source.checked === '2026-12-30' &&
    state.source.url === nfpOriginal &&
    state.source.sha256 ===
      'e6dd6fbd6c4315fbee86c2fcf4d7d008dfd2783d5a5ec1052fd0240c217a6cd3'
  )
    return { ...source, url: nfpOriginal, checked: '2026-11-18' };
  return source;
}

function stateEvidence(state: State) {
  return {
    id: state.source.id,
    title: state.source.title,
    kind: state.source.authority,
    qualification: qualification(sourceById(state.source.id)),
    url:
      state.source.url.endsWith('.pdf') &&
      state.trackId === 'groupe-rn-aide-medicale'
        ? state.source.url +
          '#page=' +
          (state.date.value === '2023-07-04' ? 6 : 2)
        : state.source.url,
    passage: state.source.locator,
    excerpt: state.source.quote,
    publishedOn: state.source.published,
    updatedOn: state.source.updated,
    consultedOn: state.observedOn,
    recordedAt: state.recordedAt,
    sha256: state.source.sha256,
  };
}

function stateView(state: State, author: string) {
  return {
    id: state.id,
    author,
    scope: state.scope,
    edition: state.edition,
    date: state.date,
    dateLabel: evidenceDate(state),
    text: state.statement,
    displayValue: stateValue(state),
    value: state.value,
    unit: state.unit,
    population: state.population,
    parameters: state.parameters,
    source: stateEvidence(state),
  };
}

function numericContext(state: State) {
  if (state.basisKey !== 'smic-mensuel-net' || state.unit !== 'euros-net-mois')
    return null;
  return {
    value: state.value,
    quantity: state.basisKey,
    unit: state.unit,
    currency: 'EUR',
    priceBasis: 'nominal',
    period: 'mois',
    population: state.population,
  };
}

const cohort = data.evolution.tracks.map((id) => {
  const track = tracks.get(id);
  if (!track) throw Error('Engagement inconnu dans la cohorte : ' + id);
  return {
    id,
    title: track.title,
    measureIds: track.measureIds,
    url: '/evolution/#dossier=' + id,
  };
});
const cohortIds = new Set(cohort.map(({ id }) => id));
if (
  cohortIds.size !== cohort.length ||
  window.start >= window.end ||
  window.end < dateProof.cutoff
)
  throw Error('Périmètre des évolutions incohérent');
const pairs = new Set();
const events = data.evolution.transitions
  .map((row) => {
    const earlier = stateWithTrack.get(row.before);
    const later = stateWithTrack.get(row.after);
    const pair = row.before + '/' + row.after;
    if (
      !earlier ||
      !later ||
      earlier.track.id !== later.track.id ||
      !cohortIds.has(later.track.id) ||
      earlier.state.date.value >= later.state.date.value ||
      pairs.has(pair)
    )
      throw Error('États incompatibles : ' + row.id);
    pairs.add(pair);
    const before = stateView(earlier.state, row.author);
    const after = stateView(later.state, row.author);
    const inWindow = transitionWindow(after.date, window);
    const delta =
      row.kind === 'evolution'
        ? documentaryDelta(
            numericContext(earlier.state),
            numericContext(later.state),
          )
        : null;
    return {
      ...row,
      track: later.track.id,
      kindLabel: transitionKinds[row.kind],
      before,
      after,
      inWindow,
      delta,
      deltaLabel:
        delta &&
        (delta.value > 0 ? '+' : '') +
          delta.value.toLocaleString('fr-FR') +
          ' ' +
          stateUnit(later.state).replace('net par mois', '€ net par mois'),
      url: '/evolution/#dossier=' + later.track.id,
    };
  })
  .sort((a, b) => {
    const aDate =
      a.after.date.kind === 'consultation' ? '' : a.after.date.value;
    const bDate =
      b.after.date.kind === 'consultation' ? '' : b.after.date.value;
    return bDate.localeCompare(aDate) || a.id.localeCompare(b.id);
  });
if (new Set(events.map(({ id }) => id)).size !== events.length)
  throw Error('Événement documentaire en double');
const result = countDocumentaryTransitions([...cohortIds], events);
const { N, Q, K, E } = result.categories;
const examined = Q + ' engagements comparés dans une cohorte de ' + N + '.';
const summary = !Q
  ? result.reason!
  : !K
    ? 'Aucune évolution établie dans les transitions examinées. ' + examined
    : K +
      (K === 1 ? ' engagement présente' : ' engagements présentent') +
      ' une évolution datée et documentée. ' +
      examined;

export const documentaryEvolution = {
  id: 'evolutions-revues-2022-2026',
  family: 'évolutions' as const,
  review: transitionReview(
    reviewStatus(
      data.evolution.reviewHash,
      data.evolution.tracks.map((id) =>
        tracks.get(id)!.states.map((s) => [s, sourceAsReviewed(s)]),
      ),
      [],
    ),
    data.evolution,
    data.reviewedOn,
    documentaryMethods.evolution,
    transitionKinds,
  ),
  title: 'Ce qui a changé',
  definition:
    'Évolutions de fond ou retraits explicites entre deux états documentés de la même position.',
  ...result,
  unit: 'engagements',
  cohort: {
    id: 'comparaisons-edito-2022-2026',
    size: N,
    rule: 'Les quatre dossiers nommés dans la méthode possèdent au moins deux états et une relecture explicite. La cohorte ne représente pas l’ensemble des propositions.',
    tracks: cohort,
  },
  filters: {
    attribution: 'même auteur politique, portée compatible',
    event: 'date de l’état postérieur',
  },
  window,
  exclusions: [
    {
      id: 'nfp-2024',
      reason:
        'Le SMIC du NFP relève d’un programme collectif. Il ne date pas une évolution personnelle de Jean-Luc Mélenchon.',
    },
    {
      id: 'retouches-editoriales',
      reason:
        'Une correction, une indexation ou l’ajout d’une preuve n’établissent aucun changement de fond.',
    },
  ],
  references: { dossier: '/evolution/', events: events.map(({ id }) => id) },
  sources: unique(
    events.flatMap(({ before, after }) => [before.source, after.source]),
    (s) => s.id + ' ' + s.passage,
  ),
  method: documentaryMethods.evolution,
  sourceCommit,
  dates: dateProof,
  limits:
    E +
    (E === 1 ? ' événement daté' : ' événements datés') +
    ' dans la fenêtre. Les comparaisons sans date politique établie sont détaillées à part.',
  summary,
  url: '/evolution/#ce-qui-a-change',
  studio: studioLink('evolution-ce-qui-a-change'),
  events,
};

export type DocumentaryRepers = (typeof documentaryRepers)[number];
export type DocumentaryIndicator =
  DocumentaryRepers | typeof documentaryEvolution;

export const documentaryPublication = {
  version: 1,
  sourceCommit,
  checked: data.reviewedOn,
  items: [...documentaryRepers, documentaryEvolution],
};
