import type { DocumentedPoll } from './data';
import {
  englishPollChoice,
  englishPollScenario,
  englishPollScore,
} from './english-poll-labels';
import {
  pollColor,
  pollNoticeLabel,
  pollScoreLabel,
  rankedPollResults,
} from './features.mjs';
import { personId } from './radar/exploration.mjs';

export function initialPollSeries(groups: DocumentedPoll[][]) {
  const latest = groups.find((rows) => rows[0].round === 'premier')!;
  // Prefer the first hypothesis of this wave while it leads the index.
  if (latest.at(-1)?.surveyId === 'harris-2026-12-15') {
    return (
      groups.find(
        (rows) => rows.at(-1)?.id === 'harris-2026-12-20-10442-p37',
      ) ?? latest
    );
  }
  return latest;
}

type Result = DocumentedPoll['results'][number];

export function pollTiming(poll: DocumentedPoll, english: boolean) {
  const t = (fr: string, en: string) => (english ? en : fr);
  const first = poll.firstPublication;
  const verified = first?.status === 'verifiee';
  const published = verified ? first.date : poll.published;
  const day = published ?? poll.fieldworkEnd;
  const formatter = new Intl.DateTimeFormat(t('fr-FR', 'en-GB'), {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
  const civilDay = (value: string) => new Date(value + 'T12:00:00Z');
  const label = verified
    ? t('Première diffusion', 'First publication')
    : published
      ? t('Publication', 'Published')
      : t('Fin du terrain', 'Fieldwork ended');
  const fieldwork =
    published || poll.fieldworkStart !== poll.fieldworkEnd
      ? t('Terrain ', 'Fieldwork ') +
        formatter.formatRange(
          civilDay(poll.fieldworkStart),
          civilDay(poll.fieldworkEnd),
        )
      : '';
  return { day, label, date: formatter.format(civilDay(day)), fieldwork };
}

// A split bar only represents two exact, complementary published scores.
function split(poll: DocumentedPoll) {
  const [a, b] = poll.results;
  return poll.round === 'second' &&
    poll.results.length === 2 &&
    a.below === undefined &&
    b.below === undefined &&
    a.percentage !== null &&
    b.percentage !== null &&
    a.percentage + b.percentage === 100
    ? a.percentage
    : null;
}

export function pollDisplay(
  poll: DocumentedPoll,
  polls: DocumentedPoll[],
  english: boolean,
) {
  const t = (fr: string, en: string) => (english ? en : fr);
  const number = new Intl.NumberFormat(t('fr-FR', 'en-GB'));
  const title = (p: DocumentedPoll) =>
    english ? englishPollScenario(p) : p.scenario;
  const name = (r: Result) => (english ? englishPollChoice(r.name) : r.name);
  const score = (r: Result) =>
    english ? englishPollScore(r) : pollScoreLabel(r);
  const boundary = split(poll);
  const results = boundary === null ? rankedPollResults(poll) : poll.results;
  // One axis across first-round lists, including when switching waves.
  const maximum =
    poll.round === 'premier'
      ? polls.reduce(
          (max, other) =>
            other.round === 'premier'
              ? Math.max(max, ...other.results.map((r) => r.percentage ?? 0))
              : max,
          0,
        )
      : 100;
  const scale = Math.max(10, Math.ceil(maximum / 10) * 10);
  const rows = results.map((r) => ({
    id: personId(r.id),
    name: name(r),
    initials: name(r)
      .split(/[\s-]+/)
      .map((word) => word[0])
      .slice(0, 3)
      .join(''),
    score: score(r),
    series: 'series-' + pollColor(r.id),
    width:
      r.percentage === null || r.below !== undefined
        ? null
        : (r.percentage * 100) / scale,
  }));
  const page = poll.resultSource ? poll.resultPage : poll.noticePage;
  const source = poll.resultSource
    ? t('Résultats', 'Results')
    : t(pollNoticeLabel(poll), 'Official source');
  const related = poll.surveyId
    ? polls.filter(
        (other) =>
          other.surveyId === poll.surveyId &&
          other.institute === poll.institute &&
          other.id !== poll.id,
      )
    : [];
  const alternatives = (round: DocumentedPoll['round']) =>
    related
      .filter((other) => other.round === round)
      .map((other) => {
        const share = split(other);
        return {
          id: other.id,
          title: title(other).replace(
            /^(Premier tour|First round|Second tour|Run-off) · /,
            '',
          ),
          source: other.resultSource ?? other.noticeSource,
          page: other.resultSource ? other.resultPage : other.noticePage,
          share,
          pair:
            share === null
              ? []
              : other.results.map((r) => ({
                  id: personId(r.id),
                  name: name(r),
                  score: score(r),
                })),
        };
      });
  return {
    scenario: title(poll),
    boundary,
    rows,
    ticks: [0, scale / 4, scale / 2, scale * 0.75, scale].map(
      (value) => number.format(value) + t(' %', '%'),
    ),
    base:
      poll.usefulSample === null
        ? t(
            'Nombre de réponses exprimées non précisé',
            'Number of expressed choices not disclosed',
          )
        : t(
            number.format(poll.usefulSample) +
              ' personnes ont exprimé un choix',
            number.format(poll.usefulSample) +
              ' respondents expressed a choice',
          ),
    source: source + ', p. ' + page + ' ↗',
    first: alternatives('premier'),
    second: alternatives('second'),
  };
}
