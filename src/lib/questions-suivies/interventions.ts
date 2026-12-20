import { debateEvidence } from '../debate-evidence';
import { statements } from '../economy-data';
import { questionsForMeasure, questionsForMeasureVersion } from '../questions';
import { measureById, sourceById, versions } from '../data';
import { voteCases } from '../votes-data';
import { voteCasePath } from '../legislative-votes.mjs';
import { dossiers } from './dossiers';
import { sourceCommit } from '../../../scripts/release-revision.mjs';

const versionsById = new Map(versions.map((v) => [v.id, v]));
// Une intervention contient parfois des réponses sur plusieurs sujets.
// Limiter les renvois chiffrés aux passages retenus dans cette édition.
const relatedFigures = new Map([
  [
    'markovic-aider-reconversion-eleveurs-v3',
    'markovic-surface-agricole-alimentation-animale',
  ],
  [
    'markovic-maraichage-legumineuses-v3',
    'markovic-surface-agricole-alimentation-animale',
  ],
  [
    'fauvergue-reformer-application-peines-probation-v1',
    'fauvergue-detention-provisoire',
  ],
]);
export const interventionLinks = new Map(
  debateEvidence.map((row) => {
    const v = versionsById.get(row.version)!;
    const programme = v.snapshot.sourceRefs.flatMap((r) => {
      const s = sourceById(r.sourceId);
      const url = new URL(s.url);
      if (r.fragment) url.hash = r.fragment;
      return r.sourceId !== row.source.id &&
        s.kind === 'campagne' &&
        !s.originalFormat
        ? [{ title: s.title, url: url.href, passage: r.locator }]
        : [];
    });
    const linkedQuestions = questionsForMeasureVersion(v.measureId, v.id);
    const comparisons = (
      linkedQuestions.length || v.number === measureById(v.measureId).revision
        ? linkedQuestions
        : questionsForMeasure(v.measureId)
    ).map((q) => ({ url: q.href, title: q.title }));
    const votes = voteCases
      .filter(
        (c) =>
          c.candidate === row.candidate &&
          c.measureId === v.measureId &&
          c.versionId === v.id,
      )
      .map((c) => ({ url: voteCasePath(c.id), title: c.title, scope: c.note }));
    const figures = statements
      .filter(
        (s) =>
          s.id === relatedFigures.get(row.version) &&
          s.candidate === row.candidate &&
          s.statement.url === sourceById(row.source.id).url,
      )
      .map((s) => ({
        url: '/economie/declarations/#' + s.id,
        title: s.title,
        speaker: s.speaker,
        quote: s.quote,
        reference: s.reference,
        period: s.period,
        context: s.context,
        label: s.result.label,
      }));
    const follow = dossiers
      .filter((d) => d.interventions.some((r) => r.id === row.id))
      .map((d) => ({ url: d.url, title: d.question }));
    const related = { programme, comparisons, votes, figures, follow };
    const types = Object.entries(related)
      .filter(([, items]) => items.length > 0)
      .map(([k]) => k);
    return [row.id, { ...related, types }] as const;
  }),
);
export const interventionIndex = {
  sourceCommit,
  version: 1,
  items: debateEvidence.flatMap((r) => {
    const links = interventionLinks.get(r.id)!;
    return links.types.length
      ? [
          {
            id: r.id,
            version: r.version,
            author: r.author,
            title: r.title,
            date: r.date,
            dateType: r.dateType,
            url: '/debats/#' + r.id,
            source: r.source,
            ...links,
          },
        ]
      : [];
  }),
};
