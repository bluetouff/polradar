import { createHash } from 'node:crypto';
import copy from '../data/english-questions.json';
import { activeCandidates } from './data';
import { englishTopics } from './english';
import { englishDivergenceCopy } from './english-divergences';
import { questions, questionThemes } from './questions';

type Question = (typeof questions)[number];
const titles = new Map(Object.entries(copy));
const extraTopics = [
  { id: 'agriculture', slug: 'agriculture', label: 'Agriculture and food' },
  { id: 'numerique', slug: 'digital', label: 'Digital policy' },
];

export function englishQuestion(q: Pick<Question, 'id' | 'theme' | 'title'>) {
  const title = titles.get(q.id);
  if (!title) return undefined;
  const from = createHash('sha256')
    .update(JSON.stringify([q.theme, q.title]))
    .digest('hex');
  if (title[0] !== from) return undefined;
  return { title: title[1], url: '/en/questions/' + q.id + '/' };
}

export const englishQuestions = questions.flatMap((original) => {
  const translation = englishQuestion(original);
  const originalContext = original.comparisonContext;
  const context = originalContext && englishDivergenceCopy(originalContext);
  return translation
    ? [
        {
          original,
          ...translation,
          comparisonContext: context !== originalContext ? context : undefined,
        },
      ]
    : [];
});
export type EnglishQuestion = (typeof englishQuestions)[number];

export const englishQuestionTopics = questionThemes.map(({ id, icon }) => {
  const topic = [...englishTopics, ...extraTopics].find((t) => t.id === id);
  if (!topic) throw new Error('Missing English question theme: ' + id);
  return {
    ...topic,
    icon,
    url: '/en/issues/' + topic.slug + '/',
    questions: englishQuestions.filter(({ original }) => original.theme === id),
  };
});
export type EnglishQuestionTopic = (typeof englishQuestionTopics)[number];

export function englishQuestionPresentations() {
  return englishQuestions.map(
    ({ original, title, url, comparisonContext }) => ({
      id: original.id,
      title,
      theme: original.theme,
      url,
      originalUrl: original.href,
      review: 'editorial',
      ...(comparisonContext ? { comparisonContext } : {}),
      coverage: {
        documented: original.candidateIds.length,
        tracked: activeCandidates.length,
      },
    }),
  );
}
