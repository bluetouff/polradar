import { createHash } from 'node:crypto';
import editions from '../data/retirement-graphic-editions.json' with { type: 'json' };
import { escapeHtml as esc } from './social-image-view.mjs';
import {
  retirementComparison,
  retirementUrl,
} from './retirement-comparison.mjs';
import { retirementContextSvg, retirementSummary } from './retirement-svg.mjs';

const archivedCardHeight = 610;
const dateFr = (day) =>
  new Intl.DateTimeFormat('fr-FR', {
    dateStyle: 'long',
    timeZone: 'UTC',
  }).format(new Date(day + 'T12:00:00Z'));
export const liveGraphicPath = (id) => '/graphiques/retraites/' + id + '.svg';
export const archiveGraphicPath = (digest) =>
  '/graphiques/retraites/editions/' + digest + '.svg';
export const frozenGraphicPath = (svg) =>
  archiveGraphicPath(createHash('sha256').update(svg).digest('hex'));

/** @param {{ copy: (text: string) => string, label: string, page: string, date: (value: string) => string }} [english] */
export function retirementCard(comparison, cohort, dataset, english) {
  const {
    panels: originalPanels,
    programmes: originalProgrammes,
    editionOn,
  } = retirementComparison(comparison, cohort, dataset);
  const copy = english?.copy ?? ((value) => value);
  const panels = english
    ? originalPanels.map((panel) => ({
        ...panel,
        label: copy(panel.label),
        rows: panel.rows.map((row) => ({
          ...row,
          name: copy(row.name),
          text: copy(row.text),
          condition: row.condition ? copy(row.condition) : null,
          timing: row.timing ? copy(row.timing) : null,
        })),
      }))
    : originalPanels;
  const programmes = english
    ? originalProgrammes.map((programme) => ({
        ...programme,
        note: copy(programme.note),
        timing: programme.timing ? copy(programme.timing) : null,
        values: programme.values.map(
          (fact) =>
            fact && {
              ...fact,
              text: copy(fact.text),
              condition: fact.condition ? copy(fact.condition) : null,
            },
        ),
      }))
    : originalProgrammes;
  const birth = english?.label ?? cohort.label;
  const page = english?.page ?? retirementUrl(cohort.id);
  const summary = retirementSummary(panels, programmes);
  const groups = panels
    .map((panel, index) => {
      const top = 102 + index * 148;
      const rows = panel.rows
        .map((row, i) => {
          const y = top + 56 + i * 28;
          const trackLeft = 210,
            trackWidth = 85;
          const dot =
            row.position === null
              ? ''
              : `<path d="M${trackLeft} ${y - 5}h${trackWidth}" stroke="#b3cbd1" stroke-width="2"/><circle cx="${(trackLeft + row.position * trackWidth).toFixed(2)}" cy="${y - 5}" r="4.5" fill="${i === 0 ? '#16394a' : '#15707c'}"/>`;
          const value = english
            ? row.text.replace(/ years and (\d+) months$/, 'y $1m')
            : row.text;
          return `${i === 0 ? `<rect x="14" y="${y - 19}" width="452" height="25" rx="4" fill="#e0eef0"/>` : ''}<text x="24" y="${y}" font-size="17">${esc(row.name)}</text>${dot}<text x="455" y="${y}" text-anchor="end" font-size="17" font-weight="${row.position === null ? '400' : '650'}" fill="${row.position === null ? '#49646d' : '#17394a'}">${esc(value)}</text>`;
        })
        .join('\n');
      const unit =
        panel.id === 'duree'
          ? english
            ? 'quarters'
            : 'trim.'
          : english
            ? 'years'
            : 'ans';
      return `<g><text x="24" y="${top + 14}" fill="#0c6372" font-size="20" font-weight="650">${esc(panel.label)}</text><g fill="#486572" font-size="13"><text x="210" y="${top + 32}" text-anchor="middle">${panel.ticks[0]}</text><text x="295" y="${top + 32}" text-anchor="middle">${panel.ticks.at(-1)} ${unit}</text></g>${rows}</g>`;
    })
    .join('\n');
  const dateFormat = english?.date ?? dateFr;
  const review = dateFormat(comparison.reviewedOn);
  const date = dateFormat(editionOn);
  const updated = editionOn !== comparison.reviewedOn;
  const description = english
    ? 'Edition as at ' + date + '. Law checked on ' + review + '.'
    : 'Édition du ' + date + '. Droit vérifié le ' + review + '.';
  const footer = updated
    ? [
        'Régime général · droit vérifié le ' + review,
        'Programmes · édition au ' + date,
      ]
    : [
        'Régime général · vérifié le ' + review,
        'Légifrance · Assurance retraite · programmes des candidats',
      ];
  if (english) {
    footer[0] = 'General scheme · law checked ' + review;
    footer[1] = 'Campaign proposals · edition as at ' + date;
  }
  const notes = retirementContextSvg(programmes, { x: 24, y: 572, limit: 62 });
  const height = archivedCardHeight + notes.height;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="${height}" viewBox="0 0 480 ${height}" role="img" aria-labelledby="titre description">
<title id="titre">${english ? 'Pensions · born ' : 'Retraites · génération '}${esc(birth)}</title><desc id="description">${esc(summary)}. ${esc(description)}</desc>
<defs><linearGradient id="entete" x2="1" y2="1" gradientUnits="objectBoundingBox"><stop stop-color="#122b3e"/><stop offset="1" stop-color="#155462"/></linearGradient></defs>
<rect width="480" height="${height}" rx="13" fill="#f4f9f9"/>
<g font-family="system-ui, sans-serif" fill="#183846"><path d="M13 0h454q13 0 13 13v80H0V13Q0 0 13 0" fill="url(#entete)"/>
<g fill="none" stroke="#89d6d7" stroke-width="2" stroke-linecap="round"><circle cx="36" cy="27" r="10"/><path d="M36 27l11-11"/></g>
<text x="55" y="32" fill="#d7eef0" font-size="16" letter-spacing="1.5">polradar</text>
<text x="24" y="71" fill="white" font-size="28" font-weight="650">${english ? 'Pensions' : 'Retraites'}</text><text x="455" y="69" text-anchor="end" fill="#d7eef0" font-size="17">${esc(birth)}</text>
${groups}
<path d="M24 548h432" stroke="#a8c2c7"/>${notes.svg}<text x="24" y="${572 + notes.height}" font-size="16">${esc(footer[0])}</text>
<text x="24" y="${596 + notes.height}" font-size="14" fill="#425f6a">${esc(footer[1])}</text></g></svg>`;
  return {
    svg,
    panels,
    programmes,
    height,
    summary,
    date,
    editionOn,
    page,
  };
}

export function retirementEdition(comparison, cohort, dataset, sourceCommit) {
  const card = retirementCard(comparison, cohort, dataset);
  const metadata = {
    version: 1,
    sourceCommit,
    editionOn: card.editionOn,
    height: card.height,
    cohort,
    summary: card.summary,
    page: card.page,
    legal: {
      reviewedOn: comparison.reviewedOn,
      effectiveFrom: comparison.effectiveFrom,
      sources: comparison.legalSources,
    },
    programmes: card.programmes,
    panels: card.panels,
  };
  const svg =
    card.svg.slice(0, -'</svg>'.length) +
    '<metadata id="polradar-edition">' +
    esc(JSON.stringify(metadata)) +
    '</metadata></svg>';
  return { metadata, svg };
}

export function archivedRetirement(cohortId) {
  for (const edition of editions.toReversed()) {
    const cohort = edition.cohorts.find(({ id }) => id === cohortId);
    if (!cohort) continue;
    return {
      ...edition,
      ...cohort,
      height:
        'height' in cohort && typeof cohort.height === 'number'
          ? cohort.height
          : archivedCardHeight,
      date: dateFr(edition.editionOn),
      image: archiveGraphicPath(cohort.sha256),
    };
  }
  throw new Error('Graphique de retraites sans édition archivée : ' + cohortId);
}

export function retirementSources(legalSources, programmes) {
  const references = [
    ...legalSources,
    ...programmes.flatMap((programme) => [
      {
        label: programme.name + ' · version comparée',
        url: programme.versionLink,
      },
      ...programme.values.flatMap((value) =>
        value ? [{ label: value.source.title, url: value.source.url }] : [],
      ),
      ...(programme.detailSource ? [programme.detailSource] : []),
    ]),
  ];
  return [...new Map(references.map((s) => [s.url, s])).values()];
}

export function retirementSnippet({
  image,
  page,
  cohort,
  frozen,
  date,
  sources,
  summary,
  height = archivedCardHeight,
}) {
  const text =
    'Retraites, génération ' +
    cohort +
    '. ' +
    (frozen
      ? summary + '. Édition du ' + date + '.'
      : 'Droit en vigueur et trois programmes. Tableau des valeurs et sources dans la légende.');
  const caption = frozen
    ? [
        `<a href="${esc(image)}" rel="noreferrer">Polradar · édition du ${esc(date)}</a>`,
        ...sources.map(
          (s) => `<a href="${esc(s.url)}" rel="noreferrer">${esc(s.label)}</a>`,
        ),
      ].join(' · ')
    : `<a href="${esc(page)}#retirement-graph" rel="noreferrer">Polradar · tableau des valeurs</a> · <a href="${esc(page)}#retirement-references" rel="noreferrer">Sources</a>`;
  const imageHeight =
    Number.isSafeInteger(height) && height > 0 ? height : archivedCardHeight;
  return `<figure>
  <img src="${esc(image)}" alt="${esc(text)}" width="480" height="${imageHeight}" style="max-width:100%;height:auto" loading="lazy" decoding="async" referrerpolicy="no-referrer">
  <figcaption>${caption}</figcaption>
</figure>`;
}
