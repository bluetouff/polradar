import { measures } from './data';
import { measurePreviews } from './measure-previews';

// Preserve the order and primary topic of the unfiltered directories.
export const topicCharts = Map.groupBy(
  measures.filter(
    (measure) =>
      measure.scope !== 'archive' &&
      measurePreviews.has('mesure-' + measure.id),
  ),
  (measure) => measure.theme,
);

export function topicBase(
  language: 'fr' | 'en',
  slug: string,
  chartsOnly = false,
) {
  return language === 'en'
    ? '/en/topics/' + slug + '/' + (chartsOnly ? 'with-charts/' : '')
    : '/themes/' + slug + '/' + (chartsOnly ? 'avec-graphique/' : '');
}
