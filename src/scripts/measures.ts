import {
  packed,
  filterIndex,
  filterPage,
  selection,
  fullRows,
} from './filter-data';
import { corpus, measureCard } from './ui';
import { catalogue } from './catalogue';
import { focusResults } from './pager';
import {
  measureChartPositions,
  measureCharts,
  measureInsight,
} from './measure-charts';
import { measureSearchText } from '../lib/features.mjs';
import type { Measure } from '../lib/data';
let data: Parameters<typeof measureCard>[1];
catalogue<Measure & { text?: string }>({
  form: document.querySelector<HTMLFormElement>('#measure-filters')!,
  results: document.querySelector<HTMLElement>('#measure-results')!,
  count: document.querySelector<HTMLElement>('#measure-count')!,
  facetPage: packed
    ? async (filters, page) => {
        const index = await filterIndex();
        data = { ...index.context, sources: [] };
        return filterPage<Measure>(
          index,
          selection(index, filters, measureChartPositions),
          page,
        );
      }
    : undefined,
  load: async () => {
    const index = packed ? await filterIndex() : undefined;
    const source = index
      ? {
          ...index.context,
          sources: [],
          measures: await fullRows<Measure>(index),
        }
      : await corpus();
    data = source;

    const names = new Map(data.candidates.map((c) => [c.id, c.name]));
    const themes = new Map(data.themes.map((t) => [t.id, t.label]));
    return source.measures.map((m) => ({
      ...m,
      text: measureSearchText(m, names.get(m.candidate), themes.get(m.theme)),
    }));
  },
  ...measureCharts<Measure & { text?: string }>(),
  card: (row) =>
    measureCard(
      row,
      data,
      false,
      'h3',
      undefined,
      undefined,
      measureInsight(row),
    ),
});

document.querySelector('.coverage-bars')?.addEventListener('click', (event) => {
  if (
    !(event instanceof MouseEvent) ||
    event.defaultPrevented ||
    event.button !== 0 ||
    event.ctrlKey ||
    event.metaKey ||
    event.shiftKey ||
    event.altKey
  )
    return;
  const link =
    event.target instanceof Element
      ? event.target.closest<HTMLAnchorElement>('a[data-filter-theme]')
      : null;
  if (!link?.dataset.filterTheme) return;
  event.preventDefault();
  location.hash = new URLSearchParams({
    theme: link.dataset.filterTheme,
  }).toString();
  focusResults(document.querySelector<HTMLElement>('#resultats')!);
});
