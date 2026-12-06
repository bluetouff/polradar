import type { Graphic } from './chart-publication';
import { escapeHtml as esc } from './escape-html.mjs';
import { wrapLabel } from './proposal-view.mjs';
import { laneX, pairLane } from './radar/graphics.mjs';

interface Line {
  name: string;
  reading: string;
  value?: number | null;
  pair?: { a: number | null; b: number | null };
}
interface Card {
  title: string;
  desk: string;
  date: string;
  lines: Line[];
  note: string;
  sources: Graphic['sources'];
  page: string;
  scale?: number;
  comparison?: { a: string; b: string; max: number };
}

export function studioCard({
  title,
  desk,
  date,
  lines,
  note,
  sources,
  page,
  scale,
  comparison,
}: Card): Graphic {
  const width = comparison ? 360 : 640;
  const inset = comparison ? 20 : 34;
  const plotWidth = width - 2 * inset;
  const rowSize = comparison ? 19 : 16;
  let y = comparison ? 32 : 45;
  function linesAt(
    value: string,
    limit: number,
    size: number,
    color: string,
    weight = 450,
  ) {
    const available = comparison
      ? Math.floor(plotWidth / (size * 0.61))
      : limit;
    const rows: string[] = wrapLabel(value, Math.min(limit, available));
    return rows
      .map((part) => {
        const baseline = y;
        y += Math.ceil(size * 1.38);
        return (
          '<text x="' +
          inset +
          '" y="' +
          baseline +
          '" fill="' +
          color +
          '" font-size="' +
          size +
          '" font-weight="' +
          weight +
          '">' +
          esc(part) +
          '</text>'
        );
      })
      .join('');
  }
  let body = linesAt(desk, 47, 17, '#9adce0', 600);
  y += 11;
  body += linesAt(title, 29, comparison ? 25 : 29, 'white', 650);
  body += linesAt(date, 52, 17, '#cee4e8');
  const headerEnd = y + 8;
  y += comparison ? 36 : 49;
  if (comparison) {
    body += linesAt(comparison.a, 58, rowSize, '#226e64', 650);
    body += linesAt(comparison.b, 58, rowSize, '#6f4f83', 650);
    body += linesAt(
      'Échelle commune de 0 à ' + comparison.max + ' %',
      58,
      rowSize,
      '#3c5c68',
    );
    y += 12;
  }
  for (const line of lines) {
    body += linesAt(line.name, 47, 20, '#163848', 650);
    body += linesAt(line.reading, 58, rowSize, '#3c5c68');
    if (comparison && line.pair) {
      const { a, b } = pairLane(line.pair, comparison.max);
      const x = (unit: number) => inset + (unit * plotWidth) / 240;
      const cy = y - 6;
      body +=
        '<path d="M' +
        x(laneX(0, comparison.max)) +
        ' ' +
        cy +
        'H' +
        x(laneX(comparison.max, comparison.max)) +
        '" stroke="#91b0ad"/>';
      if (a !== null && b !== null)
        body +=
          '<path d="M' +
          x(a) +
          ' ' +
          (cy - 5) +
          'L' +
          x(b) +
          ' ' +
          (cy + 5) +
          '" stroke="#425d62" stroke-width="2"/>';
      if (a !== null)
        body +=
          '<circle cx="' +
          x(a) +
          '" cy="' +
          (cy - 5) +
          '" r="5.6" fill="#226e64"/>';
      if (b !== null)
        body +=
          '<rect x="' +
          (x(b) - 5) +
          '" y="' +
          cy +
          '" width="10" height="10" fill="#6f4f83"/>';
      y += 16;
    }
    if (
      scale !== undefined &&
      typeof line.value === 'number' &&
      line.value >= 0 &&
      scale > 0
    ) {
      const bar = Math.max(0, Math.min(1, line.value / scale)) * 572;
      body +=
        '<rect x="34" y="' +
        (y - 10) +
        '" width="572" height="6" rx="3" fill="#d4e4e6"/>' +
        (bar > 0
          ? '<rect x="34" y="' +
            (y - 10) +
            '" width="' +
            bar.toFixed(3) +
            '" height="6" rx="3" fill="#277e87"/>'
          : '');
      y += 9;
    }
    y += 21;
  }
  body += `<path d="M${inset} ${y - 16}h${plotWidth}" stroke="#afc8cb"/>`;
  y += 10;
  body += linesAt(note, 63, 15, '#365864');
  y += 6;
  body += linesAt(
    'Polradar · ' +
      (sources.length === 1
        ? sources[0].label
        : 'Références détaillées dans la légende'),
    61,
    15,
    '#245b68',
    600,
  );
  const height = y + 14;
  const alt = [
    title,
    desk,
    date,
    ...(comparison
      ? [comparison.a, comparison.b, 'Échelle 0 à ' + comparison.max + ' %']
      : []),
    ...lines.map((line) => line.name + ' : ' + line.reading),
    note,
  ].join('. ');
  return {
    width,
    height,
    title,
    alt,
    sources,
    dateLabel: date,
    page,
    svg:
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' +
      width +
      ' ' +
      height +
      '" width="' +
      width +
      '" height="' +
      height +
      '" role="img" aria-labelledby="titre description"><title id="titre">' +
      esc(title) +
      '</title><desc id="description">' +
      esc(alt) +
      '</desc><defs><linearGradient id="teinte" x2="1" y2=".5"><stop stop-color="#102a3b"/><stop offset="1" stop-color="#18515c"/></linearGradient></defs><rect width="' +
      width +
      '" height="' +
      height +
      `" rx="16" fill="#f1f6f6"/><path d="M16 0h${width - 32}q16 0 16 16v` +
      (headerEnd - 16) +
      'H0V16Q0 0 16 0" fill="url(#teinte)"/><g font-family="system-ui, sans-serif">' +
      body +
      '</g></svg>',
  };
}
