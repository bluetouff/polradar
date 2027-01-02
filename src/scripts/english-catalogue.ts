import { csvValue, matchesSearchFilters } from '../lib/features.mjs';
import { pageRange } from '../lib/pagination';
import { englishSearchKinds } from '../lib/search-kinds';
import { catalogueInsight, hasChart } from './search-insight';
import { chartFilter, chartPositions } from './search-charts';
import type { SearchEntry } from '../lib/search';
import { download, el, publicData } from './ui';
import { record, rows, safeAnswerLink, text } from './english-answer-view';

import {
  documentEntries,
  type Book,
  type Entry,
} from '../lib/catalogue-entries';
import {
  packed,
  filterIndex,
  filterPage,
  selection,
  fullRows,
} from './filter-data';

type DocumentRow = { en: Entry };
function exportActions(
  source: Entry[] | (() => Promise<Entry[]>),
  revision: string,
  label: string,
  visible?: (index: number) => boolean,
) {
  const actions = el('div', undefined, 'en-evidence-actions');
  const status = el('span');
  status.setAttribute('role', 'status');
  for (const format of ['CSV', 'JSON'] as const) {
    const button = el('button', label + ' (' + format + ')', 'en-action');
    button.type = 'button';
    button.addEventListener('click', async () => {
      button.disabled = true;
      try {
        if (typeof source === 'function')
          status.textContent = 'Preparing export…';
        const entries =
          typeof source === 'function'
            ? await source()
            : visible
              ? source.filter((_, index) => visible(index))
              : source;
        status.textContent = '';
        const content =
          format === 'JSON'
            ? JSON.stringify(
                { sourceCommit: revision || null, results: entries },
                null,
                2,
              ) + '\n'
            : '\uFEFF' +
              [
                [
                  'ID',
                  'Type',
                  'Title',
                  'Summary',
                  'URL',
                  'Year',
                  'Scope',
                  'Language',
                  'Edition',
                ],
                ...entries.map((entry) => [
                  entry.id,
                  entry.type,
                  entry.title,
                  entry.summary,
                  entry.url,
                  entry.year,
                  entry.scope,
                  entry.language,
                  revision,
                ]),
              ]
                .map((row) => row.map(csvValue).join(','))
                .join('\r\n') +
              '\r\n';
        download(
          content,
          format === 'CSV'
            ? 'text/csv;charset=utf-8'
            : 'application/json;charset=utf-8',
          'polradar-search.' + format.toLowerCase(),
        );
      } catch {
        status.textContent =
          'The export could not be prepared. Please try again.';
      } finally {
        button.disabled = false;
      }
    });
    actions.append(button);
  }
  if (typeof source === 'function') actions.append(status);
  return actions;
}

export function englishAnswerExport(
  payload: unknown,
  revision: string,
  visible?: (index: number) => boolean,
) {
  const data = record(record(payload).donnees);
  const translations = new Map(
    rows(record(data.presentation).items).map((item) => [
      text(item.id) + ':' + text(item.versionId),
      item,
    ]),
  );
  const entries = rows(data.resultats).map((item): Entry => {
    const id = text(item.id);
    const local = translations.get(id + ':' + text(item.versionId));
    return {
      id,
      type: text(item.type),
      title: text(local?.title) || text(item.titre),
      summary: text(local?.summary) || text(item.resume),
      url: text(local?.detailUrl) || text(local?.url) || text(item.url),
      scope: text(item.statut),
      year: text(item.date).slice(0, 4),
      language: local ? 'en' : 'fr',
    };
  });
  return entries.length
    ? exportActions(entries, revision, 'Export this page', visible)
    : undefined;
}

export async function englishCatalogue(
  filters: URLSearchParams,
  revision: string,
) {
  let total: number;
  let chartCount: number;
  let only = false;
  let load: (page: number, withCharts: boolean) => Promise<Entry[]>;
  let all: () => Promise<Entry[]>;
  if (packed) {
    const index = await filterIndex(revision);
    const matches = selection(index, filters, chartPositions);
    total = matches.positions.length;
    chartCount = matches.charts.length;
    const positions = (withCharts: boolean) =>
      withCharts ? matches.charts : matches.positions;
    revision = index.context.revision ?? revision;
    load = async (page, withCharts) =>
      (
        await filterPage<DocumentRow>(
          index,
          { ...matches, positions: positions(withCharts) },
          page,
        )
      ).rows.map((row) => row.en);
    all = async () =>
      (await fullRows<DocumentRow>(index, positions(only))).map(
        (row) => row.en,
      );
  } else {
    const [index, book] = await Promise.all([
      publicData<SearchEntry[]>('/api/recherche.json'),
      publicData<Book>('/api/presentations-en.json'),
    ]);
    if (revision && book.sourceCommit !== revision)
      throw Error('Edition changed');
    revision = book.sourceCommit;
    const options = Object.fromEntries(filters);
    const entries = documentEntries(
      index.filter((row) => matchesSearchFilters(row, options)),
      book,
    );
    total = entries.length;
    const charts = entries.filter(hasChart);
    chartCount = charts.length;
    load = async (page, withCharts) => {
      const rows = withCharts ? charts : entries;
      const { start, end } = pageRange(rows.length, page);
      return rows.slice(start, end);
    };
    all = async () => (only ? charts : entries);
  }
  const content = el('div', undefined, 'en-panel en-stack');
  const heading = el('h2', 'Document catalogue');
  heading.tabIndex = -1;
  const count = el('p', undefined, 'en-note');
  count.setAttribute('role', 'status');
  const list = el('ul', undefined, 'en-sources');
  list.id = 'en-catalogue-results';
  const filter = chartFilter(list.id, chartCount);
  const navigation = el('div', undefined, 'en-evidence-actions');
  const previous = el('button', 'Previous page', 'en-action');
  const next = el('button', 'Next page', 'en-action');
  navigation.append(previous, next);
  let page = 1;
  let previousPage = 1;
  async function show(value: number, withCharts: boolean) {
    const range = pageRange(withCharts ? chartCount : total, value);
    const entries = await load(range.page, withCharts);
    only = withCharts;
    page = range.page;
    const proposals = only || filters.get('type') === 'mesure';
    list.classList.toggle('en-proposal-results', proposals);
    count.textContent = range.total
      ? `${range.total.toLocaleString('en-GB')} document${range.total === 1 ? '' : 's'} · Page ${range.page} of ${range.pages}`
      : 'No documents match these filters.';
    previous.disabled = page <= 1;
    next.disabled = page >= range.pages;
    list.replaceChildren(
      ...entries.map((entry) => {
        const item = el('li');
        const title =
          safeAnswerLink(entry.title, entry.url) ?? el('span', entry.title);
        title.lang = entry.language;
        const label = proposals ? el('h3') : title;
        if (proposals) label.append(title);
        item.append(
          el(
            'p',
            [englishSearchKinds[entry.type], entry.year]
              .filter(Boolean)
              .join(' · '),
            'en-note',
          ),
          label,
        );
        if (entry.summary) {
          const summary = el('p', entry.summary);
          summary.lang = entry.language;
          item.append(summary);
        }
        const insight = catalogueInsight(entry);
        if (insight) item.append(insight);
        return item;
      }),
    );
  }
  previous.type = next.type = 'button';
  let loading = false;
  async function move(target: number, toggle = false) {
    if (loading) {
      if (filter) filter.input.checked = only;
      return;
    }
    loading = true;
    const before = previous.disabled,
      after = next.disabled;
    previous.disabled = next.disabled = true;
    count.textContent = 'Loading documents…';
    try {
      await show(target, filter?.input.checked ?? false);
      if (content.isConnected) {
        history.replaceState(
          { ...history.state, catalogue: { only, page, previousPage } },
          '',
        );
        if (!toggle) heading.focus();
      }
    } catch {
      if (filter) filter.input.checked = only;
      previous.disabled = before;
      next.disabled = after;
      count.textContent =
        'Could not load the requested page. The previous results are still available.';
    } finally {
      loading = false;
    }
  }
  previous.addEventListener('click', () => void move(page - 1));
  next.addEventListener('click', () => void move(page + 1));
  const saved = history.state?.catalogue;
  content.append(heading, count);
  if (filter) {
    content.append(filter.label);
    filter.input.checked = saved?.only === true;
    if (Number.isSafeInteger(saved?.previousPage))
      previousPage = saved.previousPage;
    filter.input.addEventListener('change', () => {
      if (filter.input.checked) previousPage = page;
      void move(filter.input.checked ? 1 : previousPage, true);
    });
  }
  await show(
    Number.isSafeInteger(saved?.page) ? saved.page : 1,
    filter?.input.checked ?? false,
  );
  content.append(list);
  if (total)
    content.append(
      navigation,
      exportActions(all, revision, 'Export matching documents'),
    );
  return { content, heading };
}
