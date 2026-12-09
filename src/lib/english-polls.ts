import { documentedPolls } from './data';
import { englishDate } from './english';
import {
  asOf,
  comparisonSurveys,
  evidenceFor,
  featuredPair,
} from './radar/data';
import { orderedPairRows } from './radar/graphics.mjs';

export type Evidence = ReturnType<typeof evidenceFor>;
type Pair = NonNullable<typeof featuredPair>;
export type PollValue = {
  value: number | null;
  below: number | null;
  tested: boolean;
};
export type PollRow = { name: string; values: PollValue[] };
export type EnglishPoll = {
  id: string;
  title: string;
  series: { label: string; evidence: Evidence }[];
  rows: PollRow[];
  changes?: { added: string[]; removed: string[] };
};

const polls = new Map(documentedPolls.map((poll) => [poll.id, poll]));
const decimal = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 2 });

export function pollValue({ value, below, tested }: PollValue) {
  if (value !== null) return decimal.format(value) + '%';
  if (!tested) return 'Not tested';
  return below === null ? 'Not reported' : '<' + decimal.format(below) + '%';
}

export function fieldwork({ start, end }: Evidence) {
  return start === end
    ? englishDate(end)
    : englishDate(start) + ' – ' + englishDate(end);
}

const rangeFormatter = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
});
export function shortFieldwork({ start, end }: Evidence) {
  return rangeFormatter.formatRange(new Date(start), new Date(end));
}

function comparison(pair: Pair): EnglishPoll & { surveyId: string } {
  return {
    id: pair.id,
    surveyId: pair.surveyId,
    title: 'First-round scenarios',
    changes: { added: pair.added, removed: pair.removed },
    series: [
      { label: 'Scenario A', evidence: evidenceFor(pair.aId) },
      { label: 'Scenario B', evidence: evidenceFor(pair.bId) },
    ],
    rows: orderedPairRows(pair.results).map((row) => ({
      name: row.name,
      values: [
        {
          value: row.a,
          below: row.aBelow,
          tested: row.aStatus !== 'non-teste',
        },
        {
          value: row.b,
          below: row.bBelow,
          tested: row.bStatus !== 'non-teste',
        },
      ],
    })),
  };
}

function observation(id: string): EnglishPoll {
  const poll = polls.get(id)!;
  const evidence = evidenceFor(id);
  const title =
    poll.round === 'premier'
      ? 'First-round voting intentions'
      : 'Run-off voting intentions';
  return {
    id,
    title,
    series: [{ label: 'Share', evidence }],
    rows: [...poll.results]
      .sort((a, b) => (b.percentage ?? -1) - (a.percentage ?? -1))
      .map((row) => ({
        name: row.name,
        values: [
          { value: row.percentage, below: row.below ?? null, tested: true },
        ],
      })),
  };
}

const recentPairs = comparisonSurveys
  .filter(({ firstRoundPairs }) => firstRoundPairs.length > 0)
  .slice(0, 4)
  .map(
    ({ referencePairs, firstRoundPairs }) =>
      referencePairs[0] ?? firstRoundPairs[0],
  );

export const englishPairs = [
  ...new Map(
    [...(featuredPair ? [featuredPair] : []), ...recentPairs].map((pair) => [
      pair.id,
      comparison(pair),
    ]),
  ).values(),
];

export const englishRunoffs = comparisonSurveys
  .filter(({ duels }) => duels.length > 0)
  .slice(0, 3)
  .flatMap(({ duels }) => duels.slice(0, 3).map(({ id }) => observation(id)));

const latestFirstRound = documentedPolls
  .filter(
    (poll) =>
      !poll.historicalImport &&
      poll.round === 'premier' &&
      poll.published &&
      poll.published <= asOf,
  )
  .sort(
    (a, b) =>
      b.fieldworkEnd.localeCompare(a.fieldworkEnd) ||
      b.published!.localeCompare(a.published!) ||
      a.noticePage - b.noticePage ||
      a.id.localeCompare(b.id),
  )[0];

export const englishStudioCharts = [
  ...(latestFirstRound
    ? [
        {
          ...observation(latestFirstRound.id),
          slug: 'first-round',
          label: 'First round',
        },
      ]
    : []),
  ...(englishPairs[0]
    ? [{ ...englishPairs[0], slug: 'scenarios', label: 'Scenarios' }]
    : []),
  ...(englishRunoffs[0]
    ? [{ ...englishRunoffs[0], slug: 'run-off', label: 'Run-off' }]
    : []),
];

export type EnglishStudioChart = (typeof englishStudioCharts)[number];
const studioPath = (slug: string) => '/en/studio/' + slug;
export const studioPage = (slug: string) =>
  slug === englishStudioCharts[0]?.slug
    ? '/en/studio/'
    : studioPath(slug) + '/';
export const studioSvg = (slug: string) => studioPath(slug) + '.svg';
export const studioCsv = (slug: string) => studioPath(slug) + '-csv.txt';

export function pollScale(rows: PollRow[]) {
  const maximum = Math.max(
    0,
    ...rows.flatMap(({ values }) =>
      values.map(({ value, below }) => value ?? below ?? 0),
    ),
  );
  return Math.max(10, Math.ceil(maximum / 10) * 10);
}
