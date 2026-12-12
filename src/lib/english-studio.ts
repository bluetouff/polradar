import type { Graphic } from './chart-publication';
import { escapeXml } from './escape-html.mjs';
import { csvValue } from './features.mjs';
import {
  pollScale,
  pollValue,
  shortFieldwork,
  studioPage,
  type EnglishPoll,
} from './english-polls';
import { creditStudioGraphic, englishStudioPolicy } from './studio-rights';
import { pollCommissioner } from './poll-commissioner';

const width = 448;
const inset = 18;
const right = width - inset;
const colors = ['#216761', '#62517a'];

function chartText(
  value: string,
  x: number,
  y: number,
  size: number,
  {
    end = false,
    color = '#193744',
    room = width - 2 * inset,
    weight = 450,
  }: { end?: boolean; color?: string; room?: number; weight?: number } = {},
) {
  const constrain = Array.from(value).length * size * 0.62 > room;
  return `<text x="${x}" y="${y}" font-size="${size}" font-weight="${weight}" fill="${color}"${end ? ' text-anchor="end"' : ''}${constrain ? ` textLength="${room}" lengthAdjust="spacingAndGlyphs"` : ''}>${escapeXml(value)}</text>`;
}

export function englishGraphic(chart: EnglishPoll, page?: string): Graphic {
  const { evidence } = chart.series[0];
  const count = chart.series.length;
  const scale = chart.scale ?? pollScale(chart.rows);
  const step = count === 2 ? 55 : 38;
  const roster = [
    ...(chart.changes?.added.length
      ? ['Added in B: ' + chart.changes.added.join(', ')]
      : []),
    ...(chart.changes?.removed.length
      ? ['Removed from B: ' + chart.changes.removed.join(', ')]
      : []),
  ];
  const rosterHeight = roster.length * 18;
  const plotTop = 118 + rosterHeight;
  const plotWidth = right - inset - 117;
  const height = plotTop + step * chart.rows.length + 36;
  const dates = shortFieldwork(evidence);
  const sourceLine =
    count === 2
      ? 'Notices: pp. ' +
        chart.series.map(({ evidence: item }) => item.notice.page).join(' and ')
      : 'Notice: p. ' +
        evidence.notice.page +
        ' · Results: p. ' +
        evidence.result.page;
  const labels = count === 2 ? ['A', 'B'] : [''];
  const rows = chart.rows
    .map((row, index) => {
      const y = plotTop + index * step;
      const readings = row.values
        .map((reading, side) => {
          const rowY = y + 26 + side * 16;
          const length = plotWidth * ((reading.value ?? 0) / scale);
          const left = count === 2 ? inset + 18 : inset;
          return `${labels[side] ? chartText(labels[side], inset, rowY, 12, { color: colors[side], weight: 530 }) : ''}
${reading.value === null ? '' : `<rect x="${left}" y="${rowY - 8}" width="${plotWidth}" height="6" rx="3" fill="#d7e5e6"/><rect x="${left}" y="${rowY - 8}" width="${length.toFixed(2)}" height="6" rx="3" fill="${colors[side]}"/>`}
${chartText(pollValue(reading), right, rowY, 14, { end: true, color: colors[side], room: 99, weight: 530 })}`;
        })
        .join('');
      return chartText(row.name, inset, y + 10, 15, { weight: 540 }) + readings;
    })
    .join('');

  const data = {
    svg: `<rect x="0" y="0" width="${width}" height="${height}" rx="12" fill="#edf4f4"/>
<g font-family="system-ui, sans-serif">
${chartText(chart.title, inset, 38, 24, { weight: 520 })}
${chartText(evidence.institute + ' · ' + dates, inset, 61, 14, { color: '#365f69' })}
${roster.map((line, index) => chartText(line, inset, 86 + index * 18, 13)).join('')}
${chartText((count === 2 ? 'A and B · ' : '') + 'Scale: 0–' + scale + '%', inset, 87 + rosterHeight, 13, { color: '#365f69' })}
<path d="M${inset} ${100 + rosterHeight}H${right}" stroke="#cddfe0"/>
${rows}
${chartText(sourceLine, inset, height - 19, 13, { color: '#365f69' })}
</g>`,
    width,
    height,
    title: chart.title,
    alt: chart.title + ' · ' + evidence.institute + ', fieldwork ' + dates,
    dateLabel: 'Fieldwork ' + dates,
    page:
      'https://polradar.fr' +
      (page ??
        studioPage(
          'slug' in chart && typeof chart.slug === 'string' ? chart.slug : '',
        )),
    sources: chart.series.flatMap(({ label, evidence: item }) => [
      {
        label: label + ' · Official notice, p. ' + item.notice.page,
        url: item.notice.url,
      },
      {
        label: label + ' · Original results, p. ' + item.result.page,
        url: item.result.url,
      },
    ]),
  };
  return creditStudioGraphic(data, count === 2 ? 'radar' : 'sondages', 'en');
}

export function englishGraphicCsv(chart: EnglishPoll) {
  const header = [
    'Candidate',
    'Scenario',
    'Voting intention (%)',
    'Below threshold (%)',
    'Status',
    'Institute',
    'Commissioner',
    'Fieldwork start',
    'Fieldwork end',
    'Publication date',
    'Official notice',
    'Results source',
    'Reuse terms',
  ];
  const rows = chart.rows.flatMap(({ name, values }) =>
    values.map((reading, index) => {
      const { label, evidence } = chart.series[index];
      return [
        name,
        label,
        reading.value,
        reading.below,
        reading.value !== null
          ? 'Exact'
          : !reading.tested
            ? 'Not tested'
            : reading.below !== null
              ? 'Below threshold'
              : 'Not reported',
        evidence.institute,
        pollCommissioner(evidence.commissioner, 'en'),
        evidence.start,
        evidence.end,
        evidence.published,
        evidence.notice.url,
        evidence.result.url,
        englishStudioPolicy,
      ];
    }),
  );
  return (
    '\uFEFF' +
    [header, ...rows].map((row) => row.map(csvValue).join(',')).join('\r\n') +
    '\r\n'
  );
}
