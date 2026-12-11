import type { Graphic } from './chart-publication';
import { escapeHtml as esc } from './escape-html.mjs';
import { wrapLabel } from './proposal-view.mjs';
import { studioEditorialArt } from './studio-editorial-art';

const width = 640;
const inset = 34;
const contentWidth = width - 2 * inset;
const artX = width - inset - 236;
const columnWidth = artX - inset - 25;
const ink = '#183540';
const muted = '#405b60';
const teal = '#22666a';
const red = '#a34538';
const rule = '#b7c8bb';
const serif = 'Georgia, Times New Roman, serif';

interface Editorial {
  title: string;
  desk: string;
  date: string;
  note: string;
  theme?: string;
  sources: Graphic['sources'];
  page: string;
  language?: 'en' | 'fr';
}

interface BudgetGraphic extends Editorial {
  nature: string;
  amount: string;
  horizon: string;
  allocation: ChartRow[];
  scale: number;
  scaleLabel: string;
}

interface TimelineGraphic extends Editorial {
  comparison: string;
  stages: { date: string; edition: string; statement: string }[];
}

interface ChartRow {
  label: string;
  reading: string;
  value: number | null;
}

interface BarsGraphic extends Editorial {
  family: 'scrutins' | 'arcom' | 'marches';
  rows: ChartRow[];
  scale: number;
  scaleLabel: string;
}

function textBlock(
  value: string,
  x: number,
  top: number,
  room: number,
  size: number,
  color = ink,
  weight = 400,
  font = 'system-ui, sans-serif',
) {
  const widthFactor = font === serif && size >= 34 ? 0.55 : 0.59;
  const limit = Math.max(1, Math.floor(room / (size * widthFactor)));
  const rows: string[] = wrapLabel(value, limit);
  const step = Math.ceil(size * 1.36);
  const first = top + Math.ceil(size * 1.03);
  const svg = rows
    .map((row, i) => {
      const fit =
        row.length > limit
          ? ` textLength="${room}" lengthAdjust="spacingAndGlyphs"`
          : '';
      return `<text x="${x}" y="${first + i * step}" font-family="${font}" font-size="${size}" font-weight="${weight}" fill="${color}"${fit}>${esc(row)}</text>`;
    })
    .join('');
  return {
    svg,
    end: first + (rows.length - 1) * step + Math.ceil(size * 0.34),
  };
}

function masthead(input: Editorial, room = contentWidth) {
  const desk = textBlock(input.desk, inset, 40, room, 16, teal, 650);
  const title = textBlock(
    input.title,
    inset,
    desk.end + 11,
    room,
    room === contentWidth ? 37 : 34,
    ink,
    400,
    serif,
  );
  return {
    end: title.end + 14,
    svg:
      `<path d="M${inset} 25h${contentWidth}" stroke="${rule}"/><path d="M${inset} 25h35" stroke="${red}" stroke-width="2.5"/>` +
      desk.svg +
      title.svg,
  };
}

function editorialFooter(input: Editorial, top: number) {
  const note = textBlock(input.note, inset, top + 18, contentWidth, 18, ink);
  const reference =
    input.sources.length === 1
      ? 'Source · ' + input.sources[0].label
      : input.language === 'en'
        ? 'See the caption for full references'
        : 'Références détaillées dans la légende';
  const source = textBlock(
    reference,
    inset,
    note.end + 16,
    contentWidth,
    15,
    muted,
    550,
  );
  const date = textBlock(
    input.date,
    inset,
    source.end + 6,
    contentWidth,
    14,
    muted,
  );
  return {
    end: date.end + 23,
    svg:
      `<path d="M${inset} ${top}h${contentWidth}" stroke="${rule}"/>` +
      note.svg +
      source.svg +
      date.svg,
  };
}

function editorialGraphic(
  input: Editorial,
  alt: string,
  svg: string,
  height: number,
): Graphic {
  return {
    width,
    height,
    title: input.title,
    alt,
    dateLabel: input.date,
    sources: input.sources,
    page: input.page,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-labelledby="titre description">
      <title id="titre">${esc(input.title)}</title><desc id="description">${esc(alt)}</desc>
      <rect width="${width}" height="${height}" rx="14" fill="#fbf8ee"/>
      ${svg}
    </svg>`,
  };
}

function chartRows(rows: ChartRow[], scale: number, top: number) {
  let svg = '';
  let y = top;
  for (const item of rows) {
    const label = textBlock(item.label, inset, y, contentWidth - 142, 17);
    const amount = textBlock(
      item.reading,
      width - inset - 121,
      y,
      121,
      16,
      teal,
      650,
    );
    const barY = Math.max(label.end, amount.end) + 7;
    svg += label.svg + amount.svg;
    if (item.value !== null && scale > 0) {
      const fraction = Math.max(0, Math.min(1, item.value / scale));
      const length = (contentWidth * fraction).toFixed(2);
      svg += `<rect x="${inset}" y="${barY}" width="${contentWidth}" height="5" rx="2.5" fill="#e1e9df"/>
        <rect x="${inset}" y="${barY}" width="${length}" height="5" rx="2.5" fill="${teal}"/>`;
    }
    y = barY + 19;
  }
  return { svg, end: y + 6 };
}

export function studioBudgetGraphic(input: BudgetGraphic): Graphic {
  const sections =
    input.language === 'en'
      ? { allocation: 'Breakdown', horizon: 'Stated timeframe' }
      : { allocation: 'Postes détaillés', horizon: 'Horizon annoncé' };
  const header = masthead(input);
  const top = header.end + 10;
  const nature = textBlock(
    input.nature,
    inset,
    top + 3,
    columnWidth,
    19,
    teal,
    650,
  );
  const figure = textBlock(
    input.amount,
    inset,
    nature.end + 14,
    columnWidth,
    input.amount.length > 10 ? 44 : 64,
    ink,
    400,
    serif,
  );
  const horizon = textBlock(
    input.horizon,
    inset,
    figure.end + 15,
    columnWidth,
    20,
    red,
    550,
  );
  const art = studioEditorialArt('budgets', input.theme, artX, top);
  let svg = header.svg + art + nature.svg + figure.svg + horizon.svg;
  let y = Math.max(top + 196, horizon.end) + 26;
  const details = input.scale > 0 ? input.allocation : [];
  if (details.length) {
    const section = textBlock(
      sections.allocation,
      inset,
      y,
      contentWidth,
      23,
      ink,
      400,
      serif,
    );
    const axis = textBlock(
      input.scaleLabel,
      inset,
      section.end + 6,
      contentWidth,
      15,
      muted,
    );
    const bars = chartRows(details, input.scale, axis.end + 16);
    svg += section.svg + axis.svg + bars.svg;
    y = bars.end;
  }
  const footer = editorialFooter(input, y);
  const alt = [
    input.title,
    input.desk,
    input.date,
    input.nature + ' : ' + input.amount,
    sections.horizon + ' : ' + input.horizon,
    input.note,
    ...(details.length
      ? [
          sections.allocation +
            '. ' +
            details.map((item) => item.label + ' ' + item.reading).join('. '),
        ]
      : []),
  ].join('. ');
  return editorialGraphic(input, alt, svg + footer.svg, footer.end);
}

export function studioTimelineGraphic(input: TimelineGraphic): Graphic {
  const header = masthead(input, columnWidth);
  const art = studioEditorialArt('evolution', input.theme, artX, 40);
  const comparison = textBlock(
    input.comparison,
    inset,
    header.end + 1,
    columnWidth,
    18,
    red,
    550,
  );
  const x = inset + 39;
  const room = width - inset - x;
  let y = Math.max(comparison.end, 236) + 25;
  let previousDot: number | undefined;
  let svg = header.svg + art + comparison.svg;
  for (const stage of input.stages) {
    const date = textBlock(stage.date, x, y, room, 16, red, 650);
    const edition = textBlock(
      stage.edition,
      x,
      date.end + 6,
      room,
      23,
      ink,
      400,
      serif,
    );
    const statement = textBlock(stage.statement, x, edition.end + 9, room, 19);
    const dot = y + 13;
    if (previousDot !== undefined)
      svg += `<path d="M${inset + 11} ${previousDot + 5}V${dot - 5}" stroke="#91aaa1" stroke-width="1.5"/>`;
    svg +=
      `<circle cx="${inset + 11}" cy="${dot}" r="5" fill="${red}"/>` +
      date.svg +
      edition.svg +
      statement.svg;
    previousDot = dot;
    y = statement.end + 27;
  }
  const footer = editorialFooter(input, y);
  const alt = [
    input.title,
    input.desk,
    input.date,
    ...input.stages.map(
      (stage) => stage.date + ' · ' + stage.edition + ' : ' + stage.statement,
    ),
    input.note,
  ].join('. ');
  return editorialGraphic(input, alt, svg + footer.svg, footer.end);
}

export function studioBarsGraphic(input: BarsGraphic): Graphic {
  const header = masthead(input, columnWidth);
  const art = studioEditorialArt(input.family, undefined, artX, 40);
  const top = Math.max(header.end, 236) + 8;
  const axis = textBlock(input.scaleLabel, inset, top, contentWidth, 16, muted);
  const chart = chartRows(input.rows, input.scale, axis.end + 15);
  const footer = editorialFooter(input, chart.end);
  const alt = [
    input.title,
    input.desk,
    input.date,
    ...input.rows.map((row) => row.label + ' : ' + row.reading),
    input.note,
  ].join('. ');
  return editorialGraphic(
    input,
    alt,
    header.svg + art + axis.svg + chart.svg + footer.svg,
    footer.end,
  );
}
