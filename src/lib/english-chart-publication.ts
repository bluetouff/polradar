import { csvValue } from './features.mjs';
import { economyGraphic } from './economy-graphic.mjs';
import { englishChartLabel } from './english-chart-catalogue';
import { englishEconomy } from './english-economy';
import {
  englishPollChartPath,
  englishPollGraphic,
} from './english-poll-embeds';
import { englishPollScenario } from './english-poll-labels';
import { documentedPolls, polls } from './data';
import { studioItems, studioPublication } from './studio';
import { creditStudioGraphic } from './studio-rights';
import { escapeXml } from './escape-html.mjs';
import { englishStudioFigure } from './english-studio-figures';
import { sourceCommit } from '../../scripts/release-revision.mjs';

type Item = (typeof studioItems)[number];
const economy = new Map(englishEconomy.map((row) => [row.id, row]));
const observations = new Map(documentedPolls.map((row) => [row.id, row]));
export const englishStudioFamilyLabels: Record<Item['family'], string> = {
  economie: 'Economic indicators',
  sondages: 'Polls',
  radar: 'Polling Radar',
  retraites: 'Pensions',
  fiscalite: 'Taxation',
  scrutins: 'Parliamentary votes',
  budgets: 'Published programme costings',
  evolution: 'Changes to proposals',
  arcom: 'Airtime',
  marches: 'Prediction markets',
  logement: 'Social housing',
  soins: 'Access to healthcare',
  elections: 'Election maps',
};
export const englishStudioPublicationPath = (id: string) =>
  '/en/studio/chart/' + id + '/';
export const englishStudioAssetPath = (id: string) =>
  '/en/studio/assets/' + id + '.svg';
const publications = new WeakMap<Item, ReturnType<typeof renderPublication>>();

export function englishStudioPublication(item: Item) {
  const cached = publications.get(item);
  if (cached) return cached;
  const publication = renderPublication(item);
  publications.set(item, publication);
  return publication;
}

function renderPublication(item: Item) {
  const view = englishChartLabel(item);
  if (item.family === 'economie') {
    const id = item.id
      .slice('economie-'.length)
      .replace(/-periode-recente$/, '');
    const row = economy.get(id)!;
    const periods = new Set(item.rows.map(([period]) => period));
    const series = {
      ...row,
      title: view.label,
      observations: row.observations.filter(([period]) => periods.has(period)),
    };
    const graphic = creditStudioGraphic(
      economyGraphic([series], row.id, 'en'),
      'economie',
      'en',
    );
    return {
      graphic,
      language: 'en',
      live: englishStudioAssetPath(item.id),
      page: view.page,
      label: view.label,
      columns: ['Period', 'Value', 'Unit', 'Eurostat flag', 'Source'],
      rows: series.observations.map(([period, value, flag]) => [
        period,
        value,
        row.unit,
        flag ?? null,
        row.links.table,
      ]),
    } as const;
  }
  if (item.family === 'sondages') {
    const id = item.id.slice('sondages-'.length);
    const poll = observations.get(id) ?? polls.find((row) => row.id === id);
    if (poll) {
      const graphic = englishPollGraphic(id);
      return {
        graphic,
        language: 'en',
        live: englishPollChartPath('waves', id),
        page: graphic.page,
        label: poll.institute + ' · ' + englishPollScenario(poll),
        columns: [
          'Candidate',
          'Voting intention (%)',
          'Below threshold (%)',
          'Scenario',
          'Fieldwork start',
          'Fieldwork end',
          'Publication date',
          'Results source',
        ],
        rows: item.rows.map((row) =>
          row.map((value, index) =>
            index === 3 ? englishPollScenario(poll) : value,
          ),
        ),
      } as const;
    }
  }
  const native = englishStudioFigure(item, view.page);
  if (native)
    return {
      ...native,
      graphic: creditStudioGraphic(native.graphic, item.family, 'en'),
      language: 'en',
      live: englishStudioAssetPath(item.id),
      page: native.graphic.page,
      label: native.label ?? view.label,
    } as const;
  const original = studioPublication(item);
  return {
    graphic: original.graphic,
    language: 'fr',
    live: item.live,
    page: view.page,
    label: view.label,
    columns: item.columns,
    rows: item.rows,
  } as const;
}

export function englishStudioCsv(item: Item) {
  const { columns, rows, page } = englishStudioPublication(item);
  return (
    '\uFEFF' +
    [
      [...columns, 'Polradar record'],
      ...rows.map((row) => [...row, new URL(page, 'https://polradar.fr').href]),
    ]
      .map((row) => row.map(csvValue).join(','))
      .join('\r\n') +
    '\r\n'
  );
}

export function englishStudioSvg(item: Item) {
  const publication = englishStudioPublication(item);
  const { svg, ...graphic } = publication.graphic;
  return (
    svg.slice(0, -'</svg>'.length) +
    '<metadata id="polradar-data">' +
    escapeXml(JSON.stringify({ ...publication, graphic, sourceCommit })) +
    '</metadata></svg>'
  );
}
