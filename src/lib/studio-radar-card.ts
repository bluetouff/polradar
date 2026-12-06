import logo from '../../public/marque/polradar.svg?raw';
import { escapeXml } from './escape-html.mjs';
import { wrapLabel } from './proposal-view.mjs';
import { points, reading } from './radar/graphics.mjs';

interface PairRow {
  name: string;
  a: number | null;
  b: number | null;
  aStatus: string;
  bStatus: string;
  aBelow: number | null;
  bBelow: number | null;
  delta: number | null;
}

export interface RadarComparison {
  title: string;
  a: string;
  b: string;
  scale: number;
  scope: string;
  population: string;
  source: string;
  rows: PairRow[];
}

const width = 448;
const inset = 16;
const right = width - inset;
const content = width - 2 * inset;
const ink = '#193744';
const secondary = '#495a5b';
const rule = '#c9d1c9';
const colors = { a: '#216761', b: '#62517a' };
const serif = 'Georgia, Times New Roman, serif';
const brand = logo
  .replace(
    'width="208" height="48"',
    `x="${inset}" y="9" width="104" height="24"`,
  )
  .replace(
    'role="img" aria-labelledby="titre"',
    'data-studio-logo="polradar" aria-hidden="true"',
  )
  .replaceAll('var(--logo-signal, currentColor)', colors.a);

function label(
  value: string,
  x: number,
  y: number,
  {
    size = 13,
    weight = 450,
    fill = ink,
    end = false,
    room,
    family,
    readingSide,
  }: {
    size?: number;
    weight?: number;
    fill?: string;
    end?: boolean;
    room?: number;
    family?: string;
    readingSide?: string;
  } = {},
) {
  // Long individual words also keep their bounds when the local fonts differ.
  const fit = room && value.length * size * 0.62 > room;
  return `<text x="${x}" y="${y}" font-size="${size}" font-weight="${weight}" fill="${fill}"${end ? ' text-anchor="end"' : ''}${fit ? ` textLength="${room}" lengthAdjust="spacingAndGlyphs"` : ''}${family ? ` font-family="${family}"` : ''}${readingSide ? ` data-reading="${readingSide}"` : ''}>${escapeXml(value)}</text>`;
}

const horizontalRule = (y: number) =>
  `<path d="M${inset} ${y}H${right}" stroke="${rule}"/>`;

function lanes(
  row: PairRow,
  y: number,
  step: number,
  wide: boolean,
  maximum: number,
) {
  const height = wide ? 4 : 7;
  const x = wide ? 158 : 32;
  const plotWidth = wide ? 88 : 306;
  return (['a', 'b'] as const)
    .map((side, i) => {
      const value = row[side];
      const text = reading(value, row[`${side}Status`], row[`${side}Below`]);
      const baseline = wide ? y + step / 2 + 4 : y + 33 + i * 16;
      const barY = wide ? y + step / 2 - 5 + i * 7 : baseline - 7;
      const length = value === null ? 0 : (plotWidth * value) / maximum;
      return (
        (wide
          ? ''
          : label(side.toUpperCase(), inset, baseline, {
              size: 12,
              weight: 550,
              fill: colors[side],
            })) +
        (value === null
          ? ''
          : `<rect x="${x}" y="${barY}" width="${plotWidth}" height="${height}" rx="2" fill="#e2e8e2"/>` +
            (length > 0
              ? `<rect x="${x}" y="${barY}" width="${length.toFixed(3)}" height="${height}" rx="2" fill="${colors[side]}"/>`
              : '')) +
        label(text, wide ? 307 + i * 66 : right, baseline, {
          weight: 550,
          end: true,
          room: wide ? 61 : 88,
          fill: wide ? colors[side] : ink,
          readingSide: side.toUpperCase(),
        })
      );
    })
    .join('');
}

export function studioRadarCards(data: RadarComparison, shape: string) {
  const wide = shape === 'horizontal';
  const height = wide ? 252 : shape === 'carre' ? 448 : 560;
  const legendRoom = (content - 20) / 2;
  const legend = [data.a, data.b].map((value) =>
    wrapLabel(value, Math.floor(legendRoom / (12 * 0.58))),
  );
  const legendTop = 73;
  const legendHeight = Math.max(...legend.map((lines) => lines.length)) * 14;
  const axisTop = legendTop + legendHeight + 1;
  const top = axisTop + 7;
  const references = (
    wide
      ? [data.scope, data.source]
      : [data.population, data.scope, data.source]
  ).flatMap((value) =>
    wrapLabel(
      value,
      Math.floor(content / (12 * (value === data.population ? 0.57 : 0.5))),
    ),
  );
  const referenceStep = 13;
  const footer = height - 13 - (references.length + 1) * referenceStep;
  const rowHeight = wide ? 21 : 53;
  const perCard = Math.max(1, Math.floor((footer - top - 4) / rowHeight));
  const count = Math.ceil(data.rows.length / perCard);

  const scale = 'Échelle 0–' + data.scale + ' %';
  const axis = scale + ' · Écart B − A en points';
  const chartLegend = wide
    ? label(scale + ' · n. c. = non calculé', inset, axisTop, {
        size: 12,
        fill: secondary,
      }) +
      label('A (%)', 307, axisTop, { size: 12, fill: colors.a, end: true }) +
      label('B (%)', 373, axisTop, { size: 12, fill: colors.b, end: true }) +
      label('B − A', right, axisTop, {
        size: 12,
        fill: secondary,
        end: true,
      })
    : label(axis, inset, axisTop, { size: 12, fill: secondary });

  const masthead =
    brand +
    label(data.title, inset, 50, {
      size: 24,
      weight: 400,
      family: serif,
      room: content,
    }) +
    horizontalRule(57) +
    legend
      .map((lines, i) =>
        lines
          .map((line, j) =>
            label(line, inset + i * (legendRoom + 20), legendTop + j * 14, {
              size: 12,
              weight: 530,
              fill: i === 0 ? colors.a : colors.b,
              room: legendRoom,
            }),
          )
          .join(''),
      )
      .join('') +
    chartLegend +
    horizontalRule(top);
  const footerSvg =
    horizontalRule(footer) +
    references
      .map((line, i) =>
        label(line, inset, footer + (i + 1) * referenceStep, {
          size: 12,
          fill: secondary,
          room: content,
        }),
      )
      .join('') +
    label('Données et méthode · polradar.fr/radar/', inset, height - 11, {
      size: 11,
      fill: secondary,
    }) +
    label('CC BY 4.0', right, height - 11, {
      size: 11,
      fill: secondary,
      end: true,
    });

  return Array.from({ length: count }, (_, page) => {
    const first = Math.floor((page * data.rows.length) / count);
    const last = Math.floor(((page + 1) * data.rows.length) / count);
    const rows = data.rows.slice(first, last);
    const card = `Carte ${page + 1}/${count}`;
    const step = Math.min(
      rowHeight + (wide ? 8 : 19),
      (footer - top) / rows.length,
    );
    const chart = rows
      .map((row, i) => {
        const y = top + i * step;
        const mid = y + step / 2 + 4;
        const candidate = label(row.name, inset, wide ? mid : y + 16, {
          weight: 550,
          room: wide ? 136 : 310,
        });
        const delta = label(
          row.delta === null
            ? wide
              ? 'n. c.'
              : 'Non calculé'
            : points(row.delta),
          right,
          wide ? mid : y + 16,
          {
            size: 13,
            weight: 550,
            end: true,
            room: wide ? 49 : 76,
            readingSide: 'écart',
          },
        );
        return `<g data-candidate="${escapeXml(row.name)}">${candidate}${lanes(row, y, step, wide, data.scale)}${delta}</g>${i < rows.length - 1 ? horizontalRule(y + step) : ''}`;
      })
      .join('');
    const alt = [
      `${data.title}, ${card}`,
      data.a,
      data.b,
      axis,
      ...rows.map(
        (row) =>
          `${row.name} : A ${reading(row.a, row.aStatus, row.aBelow)}, B ${reading(row.b, row.bStatus, row.bBelow)}, écart ${row.delta === null ? 'non calculé' : points(row.delta)}`,
      ),
      data.population,
      data.scope,
      data.source,
    ].join('. ');
    return {
      width,
      height,
      alt,
      svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-labelledby="studio-card-title studio-card-description" data-card="${page + 1}" data-card-count="${count}">
  <title id="studio-card-title">${escapeXml(data.title)}, ${card}</title><desc id="studio-card-description">${escapeXml(alt)}</desc>
  <rect width="${width}" height="${height}" fill="#fcfaf2"/>
  <g font-family="system-ui, sans-serif">${masthead}${label(card, right, 25, { size: 12, weight: 530, end: true })}${chart}${footerSvg}</g>
</svg>`,
    };
  });
}
