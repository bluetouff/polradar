import type { Graphic } from './chart-publication';
import { escapeHtml } from './escape-html.mjs';
import { studioPictogram, type StudioIconFamily } from './studio-icons';
export const studioRights = {
  author: 'Polradar · bluetouff',
  work: 'CC BY 4.0',
  workUrl: 'https://creativecommons.org/licenses/by/4.0/',
  database: 'ODbL 1.0 · base originale de Polradar',
  thirdParty:
    'Les données et documents des tiers gardent les conditions indiquées par leurs producteurs.',
  identity: 'Nom, logo et identité de Polradar : droits réservés.',
  policy: 'https://polradar.fr/licences/',
};
export const englishStudioPolicy = 'https://polradar.fr/en/licences/';
export const studioCreditHeight = 52;

export function creditStudioGraphic(
  graphic: Graphic,
  family: StudioIconFamily,
  language: 'en' | 'fr' = 'fr',
): Graphic {
  const width = graphic.width,
    footer = graphic.height,
    height = footer + studioCreditHeight;
  const english = language === 'en';
  const rights = english
    ? {
        ...studioRights,
        policy: englishStudioPolicy,
        database: 'ODbL 1.0 · Polradar original database',
        thirdParty:
          'Third-party documents and data retain their producers’ terms.',
        identity: 'Polradar name, logo and identity: all rights reserved.',
      }
    : studioRights;
  const metadata = JSON.stringify({
    ...rights,
    sourcePage: graphic.page,
    date: graphic.dateLabel,
    sources: graphic.sources,
  });
  // The internal chart renderers emit these SVG presentation attributes.
  const drawing = graphic.svg
    .replaceAll(' font-weight="700"', ' font-weight="560"')
    .replaceAll(' font-weight="650"', ' font-weight="530"')
    .replaceAll(' font-weight="600"', ' font-weight="500"');
  // Geometry from the site's favicon, drawn into the SVG so it travels offline.
  const mark = `<g id="studio-watermark" aria-hidden="true" transform="translate(${width - 51} ${footer + 6}) scale(.9)" fill="none" stroke="#365f69" stroke-linecap="round" stroke-linejoin="round">
<path stroke-width="2.55" d="M6.5 41V22a16 16 0 0 1 24.2-13.7M37.3 15.9A16 16 0 0 1 22.5 38h-6"/>
<path stroke-width="1.7" d="M13 34V22a9.5 9.5 0 0 1 13-8.8M31.8 20a9.5 9.5 0 0 1-9.3 11.5h-3"/>
<path stroke="#527f88" stroke-width="2.15" d="m22.5 22 16-16"/>
<circle cx="22.5" cy="22" r="2.35" fill="#527f88" stroke="none"/>
</g>`;
  const pictogram = studioPictogram(family, 18, footer + 6, 40);
  const creditX = pictogram ? 68 : 20;
  const paper = pictogram ? '#edf4f4' : '#f1eee3';
  const separator = pictogram ? '#cddfe0' : '#c1cbbd';
  const radius = 12;
  const backing = `<path d="M0 ${footer - 16}H${width}V${height - radius}Q${width} ${height} ${width - radius} ${height}H${radius}Q0 ${height} 0 ${height - radius}Z" fill="${paper}"/>`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg"${english ? ' xml:lang="en"' : ''} width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-labelledby="studio-titre studio-description"><title id="studio-titre">${escapeHtml(graphic.title)}</title><desc id="studio-description">${escapeHtml(graphic.alt)}</desc><metadata>${escapeHtml(metadata)}</metadata>${backing}${drawing}
<path d="M0 ${footer + 0.5}H${width}" stroke="${separator}"/>
${pictogram}<g font-family="system-ui,sans-serif" fill="#254e59">
<text x="${creditX}" y="${footer + 21}" font-size="14" font-weight="500">${english ? 'Polradar chart' : 'Graphique Polradar'} · CC BY 4.0</text>
<text x="${creditX}" y="${footer + 39}" font-size="12">${english ? 'Data and credits' : 'Données et crédits'} · ${rights.policy.slice('https://'.length)}</text>
</g>${mark}</svg>`;
  return { ...graphic, svg, height };
}
