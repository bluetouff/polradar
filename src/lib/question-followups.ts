import { z } from 'astro/zod';
import rows from '../data/question-followups.json';
import { dataset } from './data';
import {
  documentaryLabel,
  documentaryRelations,
} from './documentary-relations';
import { questions } from './questions';
import { dateSchema, idSchema } from './schema.mjs';

const observationSchema = z.strictObject({
  id: idSchema,
  question: idSchema,
  decision: idSchema,
  kind: z.enum(['recommandation', 'application-constatee']),
  date: dateSchema,
  sourceId: idSchema,
  locator: z.string().trim().min(1).max(400),
  summary: z.string().trim().min(1).max(500),
});
const notes = observationSchema.array().parse(rows);
const sourceIndex = new Map(
  dataset.sources.map((source) => [source.id, source]),
);
const lawEdges = documentaryRelations.filter(
  (relation) =>
    relation.origin.type === 'question' &&
    relation.target.type === 'droit-en-vigueur' &&
    relation.date?.type === 'promulgation',
);
const ids = new Set<string>();
const observed = notes.map((note) => {
  const source = sourceIndex.get(note.sourceId);
  const related = lawEdges.find(
    ({ origin, target }) =>
      origin.id === note.question && target.id === note.decision,
  );
  if (
    ids.has(note.id) ||
    !related?.date ||
    !source?.published ||
    source.kind !== 'institution' ||
    note.date < related.date.value ||
    source.published < note.date ||
    source.checked < source.published
  ) {
    throw Error('Repère de suivi incohérent : ' + note.id);
  }
  ids.add(note.id);
  return {
    ...note,
    source: {
      id: source.id,
      title: source.title,
      url: source.url,
      published: source.published,
    },
  };
});
const notesByQuestion = new Map<string, typeof observed>();
for (const note of observed) {
  const items = notesByQuestion.get(note.question) ?? [];
  items.push(note);
  notesByQuestion.set(note.question, items);
}
export const questionFollowups = questions.flatMap((question) => {
  const decisions = lawEdges.filter(({ origin }) => origin.id === question.id);
  if (!decisions.length) return [];
  const further = notesByQuestion.get(question.id) ?? [];
  return [
    {
      id: question.id,
      url: question.href + '#suivi-documentaire',
      propositions: question.entries.map(
        ({ measure, version, relation, author }) => ({
          id: measure.id,
          versionId: version.id,
          scope: version.snapshot.scope,
          author,
          url: relation.target.url,
          sources: relation.sources,
        }),
      ),
      decisions: decisions.map(({ target, date, sources }) => ({
        id: target.id,
        title: documentaryLabel(target),
        date: date!.value,
        url: target.url,
        sources,
      })),
      recommandations: further.filter(({ kind }) => kind === 'recommandation'),
      applicationsConstatees: further.filter(
        ({ kind }) => kind === 'application-constatee',
      ),
    },
  ];
});
