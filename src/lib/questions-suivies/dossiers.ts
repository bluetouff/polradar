import { selection } from './questions';
import { aRelire } from './preuves.mjs';
import {
  candidateById,
  measureById,
  measureVersions,
  versions,
  themeById,
  sourceById,
} from '../data';
import { proposalTracks } from '../proposal-data';
import { evidenceDate } from '../proposal-view.mjs';
import { documentaryEvolution } from '../documentary-indicators';
import { reviewDigest } from '../documentary-review.mjs';
import { attributionLabel } from '../attribution.mjs';
import { voteCases } from '../votes-data';
import {
  ballotKinds,
  positionLabel,
  decisionLabel,
  voteCasePath,
} from '../legislative-votes.mjs';
import { debateEvidence } from '../debate-evidence';
import { questionsForMeasureVersion } from '../questions';
import { sourceCommit } from '../../../scripts/release-revision.mjs';

export const steps = [
  [
    'Programme définitif',
    'Candidature',
    'Document final daté, passage et calendrier à conserver.',
  ],
  ['Annonce', 'Exécutif', 'Annonce datée et acteur chargé de la mesure.'],
  [
    'Dépôt',
    'Gouvernement ou parlementaires',
    'Numéro du texte et disposition qui reprend la mesure.',
  ],
  [
    'Vote',
    'Assemblée concernée',
    'Scrutin, objet exact et résultat de chaque lecture.',
  ],
  [
    'Adoption définitive',
    'Parlement',
    'Texte définitif et version de la disposition retenue.',
  ],
  [
    'Promulgation',
    'Présidence de la République',
    'Loi promulguée publiée au Journal officiel.',
  ],
  [
    'Entrée en vigueur',
    'Autorité compétente',
    'Date applicable, textes d’application et publics concernés.',
  ],
  [
    'Effets observés',
    'Producteur de données',
    'Série datée, période de référence et population comparable.',
  ],
].map(([stage, actor, evidence]) => ({
  stage,
  actor,
  evidence,
  status: 'non-evalue',
}));

const versionsById = new Map(versions.map((v) => [v.id, v]));
if (new Set(selection.map((s) => s.id)).size !== selection.length)
  throw Error('Question en double');
export const dossiers = selection.map(
  ({
    id,
    question,
    answer,
    missing,
    version,
    criterion,
    effect,
    speech,
    proof,
  }) => {
    const t = proposalTracks.find((x) => x.id === id);
    if (!t || t.measureIds.length !== 1)
      throw Error('Dossier sans mesure unique ' + id);
    const measure = measureById(t.measureIds[0]);
    const history = measureVersions(measure.id);
    const original = history.find((v) => v.id === version);
    if (
      !original ||
      t.candidate !== measure.candidate ||
      measure.theme !== t.theme
    )
      throw Error('Version ou attribution incompatible ' + id);
    const candidate = candidateById(t.candidate);
    const author = attributionLabel(original.snapshot, candidate.name);
    const sources = original.snapshot.sourceRefs.map((ref) => {
      const source = sourceById(ref.sourceId);
      return {
        id: source.id,
        title: source.title,
        url: source.url,
        passage: ref.locator,
      };
    });
    const states = t.states.map((s) => ({
      id: s.id,
      date: s.date,
      dateLabel: evidenceDate(s),
      scope: s.scope,
      edition: s.edition,
      text: s.statement,
      source: s.source,
    }));
    const event = documentaryEvolution.events.find((e) => e.track === id);
    const review = event ? documentaryEvolution.review.status : null;
    const transition =
      event && review === 'conforme'
        ? {
            id: event.id,
            kind: event.kind,
            label: event.kindLabel,
            facet: event.facet,
            note: event.note,
            before: event.before.id,
            after: event.after.id,
          }
        : null;
    const votes = voteCases
      .filter((v) => v.measureId === measure.id && v.candidate === t.candidate)
      .flatMap((v) =>
        v.ballots.map((b) => ({
          id: b.id,
          date: b.date,
          title: b.title,
          kind: ballotKinds[b.kind],
          decision: decisionLabel(b),
          actor: b.position.officialName,
          position: positionLabel(b.position, b),
          group: b.position.groupAtTime,
          source: b.rollCall,
          scope: b.link.context,
          version: v.versionId,
          url: voteCasePath(v.id),
        })),
      );
    const interventions = debateEvidence
      .filter(
        (row) =>
          row.candidate === t.candidate &&
          row.theme === t.theme &&
          (row.version === version || (speech && row.version === speech)),
      )
      .map((row) => ({
        id: row.id,
        date: row.date,
        dateType: row.dateType,
        version: row.version,
        url: row.url,
        author: row.author,
        title: row.title,
        source: row.source,
      }));
    const changes = history.map((v) => ({
      id: v.id,
      kind: v.kind,
      observedOn: v.observedOn,
      summary: v.summary,
      url: '/mesures/' + measure.id + '/#version-' + v.number,
    }));
    const comparisons = questionsForMeasureVersion(measure.id, version).map(
      (q) => ({ url: q.href, title: q.title }),
    );
    const scope = original.snapshot.scope;
    const evidence = {
      version,
      author,
      scope,
      sources,
      states,
      votes,
      interventions,
    };
    const stale = aRelire(
      evidence,
      proof,
      measure.id + '-v' + measure.revision,
      review,
    );
    const versionsToRead = new Set([
      version,
      ...votes.map((v) => v.version),
      ...interventions.map((r) => r.version),
    ]);
    const calls = [
      ...[...versionsToRead].map((ref) => {
        const row = versionsById.get(ref);
        if (!row) throw Error('Version de référence absente ' + ref);
        return {
          name: 'polradar_measure',
          arguments: {
            id: row.measureId,
            version: row.number,
            expectedRevision: sourceCommit,
          },
        };
      }),
      ...votes.map((v) => ({
        name: 'polradar_votes',
        arguments: {
          candidate: candidate.id,
          ballot: v.id,
          expectedRevision: sourceCommit,
        },
      })),
    ];
    return {
      id,
      url: '/questions-suivies/' + id + '/',
      question,
      answer: stale ? null : answer,
      missing: stale ? null : missing,
      review,
      qualification: stale ? null : transition,
      status: stale ? 'a-relire' : 'documente',
      ...evidence,
      candidate: candidate.id,
      themeId: t.theme,
      theme: themeById(t.theme).label,
      measureUrl: '/mesures/' + measure.id + '/#version-' + original.number,
      calls: sourceCommit ? calls : [],
      changes,
      comparisons,
      mandate: {
        status: 'non-evalue',
        criterion: stale ? null : criterion,
        effect: stale ? null : effect,
      },
    };
  },
);
export const publication = { version: 1, sourceCommit, steps, dossiers };
export const stateKey = (...groups: unknown[]) =>
  groups.map((g) => reviewDigest(g)).join('.');
export const watchDossiers = dossiers.map((d) => ({
  id: d.id,
  url: d.url,
  question: d.question,
  state: stateKey(
    [d.scope, d.author, d.review, d.status],
    [d.answer, d.qualification, d.mandate],
    [d.states, d.votes, d.changes, d.interventions, d.sources, d.missing],
  ),
}));
