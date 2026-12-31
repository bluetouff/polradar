import type { Measure } from '../lib/data';
import type { ProposalEntry } from '../lib/catalogue-entries';
import { filterEntries } from '../lib/features.mjs';
import { comparisonInsight, reviewedVersions } from './comparison-insight';
import { updateChartFilter } from './search-charts';

type Row =
  | Pick<Measure, 'id' | 'revision' | 'scope'>
  | Pick<ProposalEntry, 'url' | 'language' | 'scope'>;

export const measureChartPositions = new Set(
  document
    .querySelector<HTMLElement>('[data-chart-positions]')
    ?.dataset.chartPositions?.split(' ')
    .filter(Boolean)
    .map(Number),
);

// Translated catalogue rows carry the current record URL in this edition.
const versions = new Set(reviewedVersions());
const records = new Map(
  Array.from(versions, (version) => [
    '/en/records/' + version.replace(/-v\d+$/, '') + '/',
    version,
  ]),
);
function versionOf(row: Row) {
  if (row.scope !== 'campagne' && row.scope !== 'orientation') return;
  if ('url' in row)
    return row.language === 'en' ? records.get(row.url) : undefined;
  const version = row.id + '-v' + row.revision;
  return versions.has(version) ? version : undefined;
}

export function measureInsight(row: Row) {
  const version = versionOf(row);
  return version ? comparisonInsight(version) : undefined;
}

export function measureCharts<T extends Row>() {
  const label = document.querySelector<HTMLLabelElement>(
    '#measure-chart-filter',
  )!;
  const root = label.closest<HTMLElement>('[data-paged-results]')!;
  return {
    refinement: label.querySelector('input')!,
    select(rows: T[], filters: URLSearchParams) {
      const results = filterEntries(rows, Object.fromEntries(filters));
      return filters.get('charts') === '1'
        ? results.filter(versionOf)
        : results;
    },
    onResults(rows: T[], _types?: [string, number][], chartCount?: number) {
      // The unfiltered static page does not load the catalogue.
      const initial = !rows.length && root.dataset.catalogueState === 'results';
      updateChartFilter(
        label,
        chartCount ??
          (initial
            ? measureChartPositions.size
            : rows.filter(versionOf).length),
      );
    },
  };
}
