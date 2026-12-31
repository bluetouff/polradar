import type { SearchEntry } from '../lib/search';
import { comparisonInsight, reviewedVersions } from './comparison-insight';

// The catalogue is bound to the page by its digest. It has canonical IDs
// and URLs, but does not include revision numbers.
const versions = new Map(
  Array.from(reviewedVersions(), (version) => [
    'mesure-' + version.replace(/-v\d+$/, ''),
    version,
  ]),
);

export const chartIds = new Set(versions.keys());

type ChartEntry = Pick<SearchEntry, 'id' | 'type' | 'scope' | 'url'>;

function catalogueVersion(entry: ChartEntry) {
  const version = versions.get(entry.id);
  if (
    !version ||
    entry.type !== 'mesure' ||
    !['campagne', 'orientation'].includes(entry.scope)
  )
    return;
  const root =
    document.documentElement.lang === 'en' ? '/en/records/' : '/mesures/';
  if (entry.url !== root + entry.id.slice('mesure-'.length) + '/') return;
  return version;
}

export function hasChart(entry: ChartEntry) {
  return !!catalogueVersion(entry);
}

export function catalogueInsight(entry: ChartEntry) {
  const version = catalogueVersion(entry);
  if (version) return comparisonInsight(version);
}

// A documentary answer may cite past versions or several passages from the
// same record. Keep a fresh set for each result list, including history restores.
export function answerInsights(revision: string) {
  const current = document.querySelector<HTMLElement>(
    '#answer-panel, [data-en-search]',
  )?.dataset.revision;
  const seen = new Set<string>();
  return (entry: Record<string, unknown>) => {
    const { versionId, statut, url } = entry;
    if (
      !current ||
      revision !== current ||
      typeof versionId !== 'string' ||
      (statut !== 'campagne' && statut !== 'orientation') ||
      seen.has(versionId)
    )
      return;
    const match = /^(.+)-v(\d+)$/.exec(versionId);
    if (!match) return;
    const [, id, number] = match;
    if (entry.id !== id && entry.id !== 'mesure-' + id) return;
    const path = '/mesures/' + id + '/#version-' + number;
    if (url !== path && url !== 'https://polradar.fr' + path) return;
    const card = comparisonInsight(versionId);
    if (card) seen.add(versionId);
    return card;
  };
}
