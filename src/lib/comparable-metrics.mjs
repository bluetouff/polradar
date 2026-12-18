import { metricGroups } from './features.mjs';

/**
 * A numeric key can cover several rules. Keep their labels distinct while the
 * common grouping checks units and the renderer shows each entry's conditions.
 * @param {import('./data').Measure[]} measures
 * @param {Pick<import('./data').Candidate, 'id' | 'name'>[]} candidates
 */
export function comparableMetricGroups(measures, candidates) {
  return metricGroups(
    measures.map((measure) => ({
      ...measure,
      metrics: measure.metrics.map((metric) => ({
        ...metric,
        key: JSON.stringify([metric.key, metric.label]),
      })),
    })),
    candidates,
  );
}
