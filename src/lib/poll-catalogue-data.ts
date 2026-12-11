import { pagesFor } from './pagination';
import snapshot from '../data/poll-catalogue.json';
import audits from '../data/poll-notice-audits.json';
import specialStudyRows from '../data/poll-special-studies.json';
import { polls, sources } from './data';
import {
  catalogueSchema,
  catalogueCoverage,
  coverageLabels,
} from './poll-catalogue.mjs';
import { documentedSpecialStudies } from './poll-special-studies.mjs';

export const catalogue = catalogueSchema.parse(snapshot);
export const noticeRows = catalogueCoverage(
  catalogue,
  polls,
  sources,
  audits,
).sort(
  (a, b) =>
    (b.listedMonth ?? '').localeCompare(a.listedMonth ?? '') ||
    (b.number ?? '').localeCompare(a.number ?? '', 'fr', { numeric: true }) ||
    Number(b.downloadId) - Number(a.downloadId),
);
export const noticeViews = [
  { path: '', label: 'Toutes les notices', rows: noticeRows },
  ...Object.entries(coverageLabels).map(([key, label]) => ({
    path: key.replaceAll('_', '-'),
    label,
    rows: noticeRows.filter((r) => r.status === key),
  })),
];
export const specialStudies = documentedSpecialStudies(
  specialStudyRows,
  noticeRows,
);

export function pollNoticePaths() {
  return noticeViews.flatMap((v) => {
    const pages = pagesFor(v.rows.length);
    // Keep the address of the former results page while the filter is shorter.
    if (v.path === 'identifiee' && pages.length < 8) pages.push(8);
    return pages.map((page) => ({
      params: {
        path:
          [v.path, page > 1 ? 'page/' + page : ''].filter(Boolean).join('/') ||
          undefined,
      },
      props: { v, page },
    }));
  });
}
