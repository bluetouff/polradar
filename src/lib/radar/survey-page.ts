import { formatDate } from '../data';
import type { comparisonSurveys } from './data';

export function surveyPage(survey: (typeof comparisonSurveys)[number]) {
  const date = formatDate(survey.published ?? survey.end).replace(
    /^1 /,
    '1er ',
  );
  const context = `${survey.institute}, ${date}`;
  const duelCount = survey.duels.length;
  const firstRound = survey.firstRoundCount
    ? `${survey.firstRoundCount} hypothèses du premier tour`
    : '';
  const secondRound = duelCount
    ? `${duelCount} duel${duelCount === 1 ? '' : 's'} du second tour`
    : '';
  const scope = [firstRound, secondRound].filter(Boolean).join(' et ');
  return {
    href: `/radar/enquetes/${survey.id}/`,
    title: `${context} · ${firstRound || secondRound}`,
    description: `${context}. ${scope} de la présidentielle 2027, avec les bases et les pages sources.`,
  };
}
