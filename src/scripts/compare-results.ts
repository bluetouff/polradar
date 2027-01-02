import { setupChartFilter } from './compare-chart-filter';

// Load the comparison data and result tools together once a selection is made.
export { comparisonManifest, comparisonData } from './compare-data';
export { comparisonInsight } from './comparison-insight';
export { comparableMetricGroups } from '../lib/comparable-metrics.mjs';

export function setupResultCharts(
  panels: { card: HTMLElement; tab: HTMLButtonElement }[],
  selected: () => number,
  activate: (index: number) => void,
) {
  const columns = panels.map(({ card, tab }) => {
    const body = card.querySelector<HTMLDetailsElement>('.comparison-body')!;
    const counter = card.querySelector<HTMLElement>('.comparison-count')!;
    const matches = body.querySelectorAll('.comparison-insight').length;
    let open = true;
    return {
      counter,
      tab,
      matches,
      toggle(filtered: boolean) {
        body.hidden = filtered && !matches;
        if (!matches) return;
        if (filtered) open = body.open;
        body.open = filtered || open;
        for (const child of body.querySelectorAll<HTMLElement>(
          ':scope > :not(summary)',
        )) {
          // A supplementary proposal keeps its own qualification.
          const row = child.matches('.compare-complement')
            ? child.nextElementSibling
            : child;
          child.hidden = filtered && !row?.querySelector('.comparison-insight');
        }
      },
    };
  });
  setupChartFilter(columns, selected, activate);
}
