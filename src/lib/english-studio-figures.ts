import type { Graphic } from './chart-publication';
import {
  studioBarsGraphic,
  studioBudgetGraphic,
  studioTimelineGraphic,
} from './studio-editorial';
import { studioCard } from './studio-card';
import type { studioItems } from './studio';
import { formatDuration } from './airtime-view.mjs';
import { marketPercent } from './markets.mjs';
import { candidateById, dataset, formatTimestamp, sourceById } from './data';
import { englishDate } from './english';
import { englishBallotRegister, englishChambers } from './english-votes';
import { englishSource } from './english';
import { budgetById } from './visual-data';
import budgetCopy from '../data/english-programme-budgets.json';
import {
  budgetAllocationTotal,
  formatBudgetAmount,
  formatMoney,
} from './campaign-visuals-view.mjs';
import { evolution } from './proposal-data';
import { englishProgrammeTracks } from './english-programme-evolution';
import { englishEvolution, englishRetirement } from './documentary-english';
import { englishRadarPriorities } from './english-radar-context';
import { asOf, evidenceFor, methodVersion, pairs } from './radar/data';
import { pollValue } from './english-polls';
import { pollCommissioner } from './poll-commissioner';
import { englishPollChoice, englishPollScenario } from './english-poll-labels';
import { documentedPolls } from './data';
import { salaryGraphic } from './csg-paie.mjs';
import { retirementCard } from './retirement-embed.mjs';
import comparison from '../data/retirement-comparison.json';
import {
  englishRetirementCohortUrl,
  englishRetirementCopy,
  retirementBirthLabel,
} from './english-retirement-comparison';
import { studioMaps } from './studio-maps';

type Item = (typeof studioItems)[number];
type Copy = {
  label?: string;
  graphic: Graphic;
  columns: string[];
  rows: Item['rows'];
};
const language = 'en';
const numbers = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 2 });
const monthFormat = new Intl.DateTimeFormat('en-GB', {
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
});
const ballots = new Map(
  englishBallotRegister.map((record) => [record.ballot.id, record]),
);
const tracks = new Map(
  englishProgrammeTracks.map((track) => [track.id, track]),
);
const pairById = new Map(pairs.map((pair) => [pair.id, pair]));
const pollsById = new Map(documentedPolls.map((poll) => [poll.id, poll]));
const retirementById = new Map(
  englishRetirement.map((record) => [record.id, record]),
);
const maps = new Map(
  studioMaps('en').map((map) => [map.family + '-' + map.id, map]),
);

function ballotFigure(id: string, page: string): Copy | undefined {
  const record = ballots.get(id);
  if (!record || record.copy.language !== 'en') return;
  const { ballot, copy } = record;
  const desk = englishChambers[ballot.chamber];
  const counts = [
    ballot.tally.for,
    ballot.tally.against,
    ballot.tally.abstained,
  ];
  const rows = ['For', 'Against', 'Abstentions'].map((label, index) => {
    const value = counts[index];
    return {
      label,
      value,
      reading: value === null ? 'Not published' : numbers.format(value),
    };
  });
  return {
    graphic: studioBarsGraphic({
      language,
      family: 'scrutins',
      title: copy.title,
      desk,
      date: englishDate(ballot.date),
      rows,
      scale: ballot.tally.voters,
      scaleLabel: 'Votes by position',
      note:
        ballot.kind === 'motion-censure'
          ? 'Only votes in favour of the motion of no confidence are counted.'
          : 'Bar lengths show each count on a shared scale from zero to the total number of voters.',
      sources: [
        { label: desk + ' · Official vote record', url: ballot.source.url },
      ],
      page,
    }),
    columns: [
      'Date',
      'Chamber',
      'Vote',
      'Position',
      'Votes',
      'Voters',
      'Source',
    ],
    rows: rows.map(({ label, value }) => [
      ballot.date,
      desk,
      copy.title,
      label,
      value,
      ballot.tally.voters,
      ballot.source.url,
    ]),
  };
}

function airtimeFigure(item: Item, page: string): Copy {
  const [month, , candidate] = item.rows[0];
  const date = monthFormat.format(new Date(String(month) + '-01'));
  const rows = item.rows.flatMap(([, outlet, , seconds]) =>
    typeof seconds === 'number'
      ? [
          {
            label: String(outlet),
            value: seconds,
            reading: formatDuration(seconds, 'en'),
          },
        ]
      : [],
  );
  const scale = Math.max(...rows.map(({ value }) => value));
  return {
    graphic: studioBarsGraphic({
      language,
      family: 'arcom',
      title: String(candidate),
      desk: 'Broadcast airtime · Arcom',
      date,
      rows,
      scale,
      scaleLabel:
        scale > 0
          ? 'Scale: 0 to ' + formatDuration(scale, 'en')
          : 'Published airtime',
      note: 'Published speaking time by outlet. Blank cells are excluded and some observations cover only part of the month.',
      sources: item.graphic.sources.map((row) => ({
        ...row,
        label: 'Arcom · Monthly return',
      })),
      page,
    }),
    columns: [
      'Month',
      'Outlet',
      'Public figure',
      'Published seconds',
      'Reported cells',
      'Source',
    ],
    rows: item.rows,
  };
}

function marketFigure(item: Item, page: string): Copy {
  const [provider, , , , , date] = item.rows[0];
  const prices = ['Best bid', 'Best ask', 'Last trade'];
  const title = item.graphic.title === 'Autre' ? 'Other' : item.graphic.title;
  const label = provider + ' · ' + title;
  return {
    label,
    graphic: studioBarsGraphic({
      language,
      family: 'marches',
      title,
      desk: 'Prediction market · ' + provider,
      date: formatTimestamp(String(date), 'en') + ' (Paris)',
      rows: item.rows.map((row, index) => ({
        label: prices[index],
        value: typeof row[3] === 'number' ? row[3] : null,
        reading: marketPercent(
          typeof row[3] === 'number' ? row[3] : null,
          'en',
        ),
      })),
      scale: 1,
      scaleLabel: 'Scale: 0–100%',
      note:
        'Prices for the “Yes” contract as a percentage of its settlement value. Quotes and settlement rules are specific to ' +
        provider +
        '.',
      sources: item.graphic.sources.map((row) => ({
        ...row,
        label: provider + ' · Event and settlement rules',
      })),
      page,
    }),
    columns: [
      'Exchange',
      'Contract',
      'Exact question',
      'Price (fraction of settlement value)',
      'Price type',
      'Observed at (UTC)',
      'Contract updated at',
      'Source and settlement rules',
    ],
    rows: item.rows.map((row, index) =>
      row.map((value, column) => (column === 4 ? prices[index] : value)),
    ),
  };
}

const budgetTexts: Record<string, string> = {
  ...budgetCopy,
  'Équipe de L’Avenir en commun': 'L’Avenir en commun team',
  'Parti communiste français, présenté par Fabien Roussel':
    'French Communist Party, presented by Fabien Roussel',
  'Équipe de François Ruffin': 'François Ruffin’s team',
  'Campagne de Marine Tondelier': 'Marine Tondelier’s campaign',
  'Jean-Philippe Tanguy pour le Rassemblement national':
    'Jean-Philippe Tanguy for the Rassemblement national',
  'Polradar, à partir des deux estimations présentées par Jean-Philippe Tanguy':
    'Polradar, based on the two estimates presented by Jean-Philippe Tanguy',
};
const budgetText = (value: string) =>
  Object.hasOwn(budgetTexts, value) ? budgetTexts[value] : value;

function budgetFigure(id: string, page: string): Copy {
  const item = budgetById.get(id)!;
  const source = sourceById(item.source);
  const author = item.estimator
    ? budgetText(item.estimator)
    : 'Estimator unspecified';
  const scope =
    item.scope === 'parti' ? 'Party programme' : 'Campaign document';
  const kind = {
    depense: 'Proposed spending',
    economie: 'Announced savings',
    recette: 'Announced revenue',
    'baisse-recette': 'Announced revenue reduction',
    financement: 'Proposed funding',
    trajectoire: 'Projected path',
  }[item.kind];
  const percent = item.allocationUnit === 'pourcentage';
  const scale = budgetAllocationTotal(item);
  const title = budgetText(item.label);
  const horizon = budgetText(item.horizon);
  return {
    label: candidateById(item.dossier).name + ' · ' + title,
    graphic: studioBudgetGraphic({
      language,
      title,
      desk: scope + ' · ' + author,
      date: item.reviewedOn
        ? 'Checked ' + englishDate(item.reviewedOn)
        : 'Accessed ' + englishDate(source.checked),
      nature: kind,
      amount: formatBudgetAmount(item, 'en'),
      horizon,
      allocation: item.allocation.map(({ label, value }) => ({
        label: budgetText(label),
        value,
        reading: percent
          ? numbers.format(value) + '%'
          : formatMoney(value, false, 'en'),
      })),
      scale,
      scaleLabel: percent
        ? 'Scale: 0–100%'
        : 'Scale: 0 to ' +
          formatMoney(scale, false, 'en') +
          ' · total of the items shown',
      note: budgetText(item.publicScope ?? item.locator),
      sources: [{ label: englishSource(source.id).title, url: source.url }],
      page,
    }),
    columns: [
      'Estimator',
      'Attribution',
      'Proposal',
      'Type',
      'Amount (€)',
      'Upper bound (€)',
      'Approximate',
      'Timeframe',
      'Source',
    ],
    rows: [
      [
        author,
        scope,
        title,
        kind,
        item.euros,
        item.eurosMax ?? null,
        item.approximate ? 'Yes' : 'No',
        horizon,
        source.url,
      ],
    ],
  };
}

const quantities: Record<string, string> = {
  'euros-net-mois': 'euros net per month',
  'euros-mois': 'euros per month',
  euros: 'euros',
  ans: 'years of age',
  pourcentage: '%',
  'logements-an': 'homes per year',
  tranches: 'bands',
  signatures: 'signatures',
};
const trackKind = {
  montant: 'Revised amount',
  conditions: 'Conditions compared',
  perimetre: 'Different scope',
  maintien: 'Terms retained',
};
function timelineFigure(id: string, page: string): Copy | undefined {
  const track = tracks.get(id);
  if (!track || track.language !== 'en') return;
  return {
    graphic: studioTimelineGraphic({
      language,
      title: track.title,
      desk: 'Candidate dossier · ' + track.name,
      date: 'Checked ' + englishDate(evolution.checked),
      theme: track.theme,
      comparison: trackKind[track.kind],
      stages: track.states.map((state) => ({
        date: state.date.label + ' · ' + state.date.formatted,
        edition: state.editionCopy.text,
        statement: state.statement,
      })),
      note: track.note,
      sources: track.states.map(({ source }) => ({
        label: source.title,
        url: source.url,
      })),
      page,
    }),
    columns: [
      'Document date',
      'Date type',
      'Edition',
      'Proposal',
      'Documented value',
      'Unit',
      'Scope',
      'Source',
    ],
    rows: track.states.map((state) => [
      state.date.value,
      state.date.label,
      state.editionCopy.text,
      state.statement,
      state.value,
      quantities[state.unit] ?? null,
      state.populationCopy,
      state.source.url,
    ]),
  };
}

function radarFigure(item: Item, id: string): Copy | undefined {
  if (id === 'priorites' && englishRadarPriorities) {
    const report = englishRadarPriorities;
    const title = 'Priorities for the next president and government';
    const note =
      report.survey.base +
      ' Up to three answers per person. Bars show the share of respondents who named each issue.';
    return {
      label: title,
      graphic: studioCard({
        language,
        title,
        desk: 'Public opinion · Polling Radar',
        date: englishDate(report.date) + ' · ' + methodVersion,
        note,
        scale: 100,
        lines: report.survey.options.map(({ label, percentage }) => ({
          name: label,
          reading: numbers.format(percentage) + '%',
          value: percentage,
        })),
        sources: [
          {
            label: 'Élabe for BFMTV · Survey question and results',
            url: report.survey.source,
          },
        ],
        page: '/en/radar/#preoccupations-programmes',
      }),
      columns: [
        'Revision',
        'Method',
        'Survey published',
        'Issue',
        'Share (%)',
        'Source',
      ],
      rows: item.rows.map((row, index) =>
        row.map((value, col) =>
          col === 3 ? report.survey.options[index].label : value,
        ),
      ),
    };
  }
  const pair = id === 'configurations' ? pairs[0] : pairById.get(id);
  const data = item.radarComparison;
  if (!pair || !data) return;
  const a = evidenceFor(pair.aId);
  const b = evidenceFor(pair.bId);
  const scenario = (id: string, number: number, label: string) =>
    `${label} (${number}) · ` + englishPollScenario(pollsById.get(id)!);
  const numberOf = (value: number | null | undefined) =>
    value == null ? 'not reported' : numbers.format(value);
  const status = (value: Item['rows'][number][number]) =>
    ({
      'non-teste': 'Not tested',
      'sous-le-seuil': 'Below threshold',
      exact: 'Exact',
      'non-publie': 'Not reported',
    })[String(value)] ?? value;
  const note = `${a.institute} for ${pollCommissioner(a.commissioner, 'en')}. Fieldwork ended ${englishDate(a.end)}. Respondent base: A ${numberOf(a.usefulSample)}, B ${numberOf(b.usefulSample)}. Differences are B minus A in percentage points.`;
  return {
    label: `${pair.institute} · ${englishDate(a.published!)} · Scenarios ${pair.aNumber} and ${pair.bNumber}`,
    graphic: studioCard({
      language,
      title: 'Two first-round scenarios',
      desk: 'Polling Radar',
      date: englishDate(asOf) + ' · ' + methodVersion,
      comparison: {
        a: scenario(pair.aId, pair.aNumber, 'A'),
        b: scenario(pair.bId, pair.bNumber, 'B'),
        max: data.scale,
      },
      lines: data.rows.map((row) => ({
        name: englishPollChoice(row.name),
        pair: row,
        reading:
          'A ' +
          pollValue({
            value: row.a,
            below: row.aBelow,
            tested: row.aStatus !== 'non-teste',
          }) +
          ' · B ' +
          pollValue({
            value: row.b,
            below: row.bBelow,
            tested: row.bStatus !== 'non-teste',
          }) +
          ' · Difference ' +
          (row.delta == null
            ? 'unavailable'
            : numbers.format(row.delta) + ' pp'),
      })),
      note,
      sources: [
        { label: 'Survey protocol · ' + pair.institute, url: pair.protocolUrl },
        {
          label: 'Scenario A · Results, p. ' + a.result.page,
          url: a.result.url,
        },
        {
          label: 'Scenario B · Results, p. ' + b.result.page,
          url: b.result.url,
        },
      ],
      page: '/en/radar/surveys/' + pair.surveyId + '/#' + pair.id,
    }),
    columns: [
      'Revision',
      'Method',
      'Cutoff date',
      'Candidate',
      'A (%)',
      'B (%)',
      'Difference (pp)',
      'A status',
      'B status',
      'Source A',
      'Source B',
      'Scale maximum (%)',
      'A threshold (%)',
      'B threshold (%)',
    ],
    rows: item.rows.map((row) =>
      row.map((value, column) =>
        column === 3 && typeof value === 'string'
          ? englishPollChoice(value)
          : column === 7 || column === 8
            ? status(value)
            : value,
      ),
    ),
  };
}

function retirementFigure(item: Item, id: string): Copy | undefined {
  if (item.documentaryIndicator) {
    const record = retirementById.get(id)!;
    const label = 'Retirement conditions · ' + record.author;
    return {
      label,
      graphic: studioCard({
        language,
        title: label,
        desk: 'Pensions · Conditions in the cited proposal',
        date:
          'Checked ' +
          englishDate(record.dates.reviewedOn) +
          ' · Method v' +
          record.method.version,
        note: record.summary + ' ' + record.limits,
        lines: record.conditions.map(({ label, state, stateLabel, text }) => ({
          name: label,
          reading: (state === 'D' ? '' : stateLabel + ' · ') + text,
        })),
        sources: item.graphic.sources,
        page: record.url,
      }),
      columns: [
        'Revision',
        'Method version',
        'Reviewed',
        'Version reviewed',
        'Author',
        'Documented',
        'Applicable',
        'Criterion',
        'Status',
        'Text and conditions',
        'Passages',
        'Sources',
      ],
      rows: item.rows.map((row, index) => {
        const condition = record.conditions[index];
        return [
          ...row.slice(0, 7),
          condition.label,
          condition.stateLabel,
          condition.text,
          ...row.slice(10),
        ];
      }),
    };
  }
  const cohort = comparison.cohorts.find((row) => row.id === id);
  if (!cohort) return;
  const birth = retirementBirthLabel(id);
  const label = 'Pensions · ' + birth;
  const page = englishRetirementCohortUrl(id);
  const graphic = retirementCard(comparison, cohort, dataset, {
    copy: englishRetirementCopy,
    label: birth,
    page,
    date: englishDate,
  });
  return {
    label,
    graphic: {
      svg: graphic.svg,
      title: label,
      width: 480,
      height: graphic.height,
      alt: graphic.summary,
      dateLabel: graphic.date,
      page,
      sources: item.graphic.sources,
    },
    columns: [
      'Birth cohort',
      'Measure',
      'Rule or programme',
      'Documented figure',
      'Rule or record checked',
      'Type of figure',
      'Condition',
      'Stated timetable',
      'Source',
    ],
    rows: item.rows.map((row) =>
      row.map((value, index) => {
        if (index === 0) return birth;
        if (index === 5)
          return value === 'Règle générale'
            ? 'General rule'
            : 'Programme target';
        return typeof value === 'string' && [1, 2, 3, 6, 7].includes(index)
          ? englishRetirementCopy(value)
          : value;
      }),
    ),
  };
}

function changesFigure(item: Item): Copy {
  const report = englishEvolution;
  const label = 'Documented programme changes';
  return {
    label,
    graphic: studioCard({
      language,
      title: label,
      desk: 'Proposals · Programme evolution',
      date:
        'Checked ' +
        englishDate(report.dates.reviewedOn) +
        ' · Method v' +
        report.method.version,
      note: `${report.categories.K} of ${report.categories.Q} comparable proposals had a documented change or explicit withdrawal. The comparison covers ${report.categories.N} selected proposals in the stated time window.`,
      lines: report.events
        .filter(
          ({ inWindow, kind }) =>
            inWindow === 'dans-fenetre' &&
            ['evolution', 'retrait'].includes(kind),
        )
        .flatMap(({ before, after }) => [
          { name: 'Before · ' + before.date.formatted, reading: before.text },
          { name: 'After · ' + after.date.formatted, reading: after.text },
        ]),
      sources: item.graphic.sources,
      page: report.url,
    }),
    columns: [
      'Revision',
      'Method version',
      'Reviewed',
      'Window start (inclusive)',
      'Window end (exclusive)',
      'Selected (N)',
      'Comparable (Q)',
      'With a change (K)',
      'Events (E)',
      'Author',
      'Change type',
      'Date',
      'Before',
      'After',
      'Difference',
      'Unit',
      'Earlier source',
      'Later source',
    ],
    rows: item.rows.map((row, index) => {
      const { author, kindLabel, inWindow, before, after, delta } =
        report.events[index];
      const unit =
        delta?.unit === '€ net par mois'
          ? 'euros net per month'
          : delta?.unit === '€ par mois'
            ? 'euros per month'
            : (delta?.unit ?? null);
      return [
        ...row.slice(0, 9),
        author,
        kindLabel,
        inWindow === 'date-indeterminee'
          ? 'Date uncertain'
          : after.date.formatted,
        before.text,
        after.text,
        delta?.value ?? null,
        unit,
        ...row.slice(16),
      ];
    }),
  };
}

export function englishStudioFigure(
  item: Item,
  page: string,
): Copy | undefined {
  const id = item.id.slice(item.family.length + 1);
  const map = maps.get(item.id);
  if (map)
    return {
      graphic: { ...map.graphic, page },
      columns: map.cols,
      rows: map.records,
    };
  switch (item.family) {
    case 'scrutins':
      return ballotFigure(id, page);
    case 'arcom':
      return airtimeFigure(item, page);
    case 'marches':
      return marketFigure(item, page);
    case 'budgets':
      return budgetFigure(id, page);
    case 'evolution':
      return item.documentaryIndicator
        ? changesFigure(item)
        : timelineFigure(id, page);
    case 'radar':
      return radarFigure(item, id);
    case 'retraites':
      return retirementFigure(item, id);
    case 'fiscalite':
      return {
        graphic: { ...salaryGraphic('en'), page },
        columns: [
          'Gross monthly salary (€)',
          'Assessment base (€)',
          'Deductible CSG (€)',
          'Non-deductible CSG (€)',
          'Total CSG (€)',
          'Source',
        ],
        rows: item.rows,
      };
  }
}
