import { formatDate } from '../data';
import { comparisonSurveys, evidenceFor } from './data';
import { englishDate } from '../english';

export function surveyLinks(sources: string[], language: 'fr' | 'en') {
  const en = language === 'en';
  return comparisonSurveys.flatMap((survey) => {
    const sample = evidenceFor(
      survey.firstRoundPairs[0]?.aId ?? survey.duels[0].id,
    );
    if (
      !sources.includes(sample.notice.id) &&
      !sources.includes(sample.result.id)
    )
      return [];
    const date = survey.published ?? survey.end;
    return [
      {
        href:
          (en ? '/en/radar/surveys/' : '/radar/enquetes/') + survey.id + '/',
        label:
          'Radar · ' +
          survey.institute +
          ', ' +
          (en ? englishDate(date) : formatDate(date)),
        icon: 'sondages',
      },
    ];
  });
}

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
