import { sourceDestination } from '../lib/source-destination.mjs';
import { municipalSearch } from './municipal-search';
import { catalogue } from './catalogue';
import { compactSearch } from './search-worker-client';
import { catalogueInsight, chartIds, hasChart } from './search-insight';
import { chartPositions, updateChartFilter } from './search-charts';
import { documentaryAnswer } from './answer-results';
import { takeSearchHandoff } from './search-handoff';
import { searchContext, searchStep, serializedFilters } from './search-context';
import { documentaryKeywords } from '../lib/search-intent';
import { savedParameters, saveView } from './saved-views';
import { el, anchor, icon, download, publicData } from './ui';
import { filterEntries, exportCsv } from '../lib/features.mjs';
import { searchSelectionPath } from '../lib/selection-links.mjs';
import {
  searchIcon,
  searchKinds,
  searchResultLabel,
} from '../lib/search-kinds';
import type { SearchEntry } from '../lib/search';
import type { Measure } from '../lib/data';
const form = document.querySelector<HTMLFormElement>('#search-form')!,
  results = document.querySelector<HTMLElement>('#search-results')!,
  count = document.querySelector<HTMLElement>('#search-count')!;
const options = document.querySelector<HTMLDetailsElement>('#search-options')!;
function revealActiveFilters() {
  const params = new URLSearchParams(location.hash.slice(1));
  if (
    ['candidate', 'theme', 'type', 'year', 'archives'].some((key) =>
      params.has(key),
    )
  )
    options.open = true;
}
revealActiveFilters();
window.addEventListener('hashchange', revealActiveFilters);
const empty = document.querySelector<HTMLTemplateElement>('#search-empty')!;
const discovery = document.querySelector<HTMLElement>('#search-discovery')!;
const toolbar = document.querySelector<HTMLElement>('.search-toolbar')!;
document.querySelector('#search-adjust')!.addEventListener('click', () => {
  queryInput.focus();
  queryInput.select();
});
const chartLabel = document.querySelector<HTMLLabelElement>(
  '#search-chart-filter',
)!;
const chartsOnly = chartLabel.querySelector('input')!;
const typeNav = document.querySelector<HTMLElement>('#search-types')!;
const typeSelect = form.querySelector<HTMLSelectElement>('[name=type]')!;
const queryInput = form.querySelector<HTMLInputElement>('#search-query')!;
const answerButton = form.querySelector<HTMLButtonElement>(
  '[data-search-intent=answer]',
)!;
const passagesButton =
  form.querySelector<HTMLButtonElement>('#search-passages')!;
const filterList = form.querySelector<HTMLElement>('#search-active-filters')!;
const filterControls = [
  ...options.querySelectorAll<HTMLSelectElement | HTMLInputElement>(
    'select, input[type=checkbox]',
  ),
];
const saveButton = document.querySelector<HTMLButtonElement>('#search-save')!;
const actionStatus = document.querySelector<HTMLElement>(
  '#search-action-status',
)!;
const forgetButton =
  document.querySelector<HTMLButtonElement>('#search-forget')!;
const answer = documentaryAnswer();
document
  .querySelector('#answer-choices')
  ?.addEventListener('click', (event) => {
    if (
      !(event instanceof MouseEvent) ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.altKey ||
      event.shiftKey ||
      !(event.target instanceof Element)
    )
      return;
    const choice = event.target.closest<HTMLAnchorElement>('a');
    if (!choice) return;
    const address = new URL(choice.href);
    if (
      address.origin !== location.origin ||
      address.pathname !== '/recherche/'
    )
      return;
    const fragment = new URLSearchParams(address.hash.slice(1));
    const question = fragment.get('q-local')?.trim();
    if (
      fragment.get('intention-locale') !== 'reponse' ||
      !question ||
      question.length > queryInput.maxLength
    )
      return;
    event.preventDefault();
    queryInput.value = question;
    form.requestSubmit(answerButton);
  });
const context = searchContext();
let visibleStep = '';
let pendingScroll: { step: string; top: number } | undefined;
const handoff = takeSearchHandoff();
const localParameters = new URLSearchParams(location.hash.slice(1));
const localQuery = localParameters
  .get('q-local')
  ?.trim()
  .slice(0, queryInput.maxLength);
const initialQuery = handoff?.query || localQuery;
function lookupOptions(filters: URLSearchParams, step: string) {
  const candidate = filters.get('candidate');
  const theme = filters.get('theme');
  const type = filters.get('type');
  const year = filters.get('year');
  const constraints = {
    ...(candidate ? { candidates: [candidate] } : {}),
    ...(theme ? { theme } : {}),
    ...(type ? { type } : {}),
    ...(year ? { catalogueYear: year } : {}),
    ...(filters.get('archives') === '1' ? { archives: true } : {}),
  };
  const submittedFilters = serializedFilters(filters);
  return {
    constraints: Object.keys(constraints).length ? constraints : undefined,
    labels: activeFilters().map(filterLabel),
    onResult(value: unknown, offset: number, passages: boolean) {
      context.saveAnswer(step, value, offset, passages);
      const current = searchStep();
      const sameSearch = context.read(current)?.filters === submittedFilters;
      if (sameSearch && current !== step)
        context.saveAnswer(current, value, offset, passages);
      visibleStep = sameSearch ? current : '';
      forgetButton.hidden = !context.hasEntries();
    },
  };
}

function requestAnswer(
  filters: URLSearchParams,
  submitter?: HTMLElement | null,
) {
  const intent = submitter?.dataset.searchIntent;
  const passages = intent === 'passages';
  const query = filters.get('q')?.trim() ?? '';
  const step = searchStep();
  if (!query || (!passages && intent !== 'answer')) {
    clearAnswer();
    context.saveAnswer(step);
    return false;
  }
  context.saveAnswer(step);
  visibleStep = '';
  void answer.lookup(query, {
    ...lookupOptions(filters, step),
    mode: passages ? 'recherche' : undefined,
  });
  return true;
}

function saveReadingPosition(step = visibleStep || searchStep()) {
  context.saveView(
    step,
    window.scrollY,
    visibleStep === step ? answer.opened() : undefined,
  );
}

function clearAnswer() {
  saveReadingPosition();
  visibleStep = '';
  pendingScroll = undefined;
  answer.clear();
}
form.addEventListener('input', clearAnswer);
form.addEventListener('change', (event) => {
  if (
    event.target instanceof HTMLSelectElement ||
    (event.target instanceof HTMLInputElement &&
      event.target.type === 'checkbox')
  )
    clearAnswer();
});
form.addEventListener('reset', clearAnswer);
window.addEventListener('pagehide', () => saveReadingPosition());
window.addEventListener('pageshow', (event) => {
  if (!event.persisted) return;
  context.resume();
  const step = searchStep();
  if (step && !context.read(step)) {
    form.reset();
    forgetButton.hidden = !context.hasEntries();
    return;
  }
  if (!document.querySelector('#answer-panel')?.hasAttribute('hidden')) {
    restoreAnswer(searchView().state);
  }
});

forgetButton.hidden = !context.hasEntries();
forgetButton.addEventListener('click', () => {
  context.clear();
  forgetButton.hidden = true;
  history.replaceState(null, '', '/recherche/');
  form.reset();
  queryInput.focus();
});

const activeFilters = () =>
  filterControls.filter((control) =>
    control instanceof HTMLSelectElement ? control.value : control.checked,
  );
const filterLabel = (control: HTMLSelectElement | HTMLInputElement) =>
  control instanceof HTMLSelectElement
    ? control.selectedOptions[0].text
    : 'Archives 2022';
function clearFilters(controls: ReturnType<typeof activeFilters>) {
  for (const control of controls) {
    if (control instanceof HTMLSelectElement) control.value = '';
    else control.checked = false;
  }
  controls[0]?.dispatchEvent(new Event('change', { bubbles: true }));
  queryInput.focus();
}
let renderedFilters = '';
function renderFilters() {
  const controls = activeFilters();
  const key = new URLSearchParams(
    controls.map(({ name, value }) => [name, value]),
  ).toString();
  if (key === renderedFilters) return;
  renderedFilters = key;
  const chips = controls.map((control) => {
    const label = filterLabel(control);
    const item = el('li');
    const button = el('button', label);
    const close = el('span', '×');
    close.setAttribute('aria-hidden', 'true');
    button.append(close);
    button.type = 'button';
    button.setAttribute('aria-label', 'Retirer le filtre ' + label);
    button.addEventListener('click', () => clearFilters([control]));
    item.append(button);
    return item;
  });
  filterList.replaceChildren(...chips);
  filterList.hidden = !chips.length;
}

function restoreAnswer(filters: URLSearchParams) {
  const step = searchStep();
  const stored = context.read(step);
  pendingScroll = undefined;
  visibleStep = '';
  if (!stored || stored.filters !== serializedFilters(filters)) {
    answer.clear();
    return;
  }
  if (stored.scroll !== undefined) pendingScroll = { step, top: stored.scroll };
  if (stored.answer) {
    visibleStep = step;
    answer.restore(
      stored.answer,
      stored.opened ?? [],
      filters.get('q') ?? '',
      {
        ...lookupOptions(filters, step),
        offset: stored.offset,
        mode: stored.passages ? 'recherche' : undefined,
      },
      () => form.requestSubmit(stored.passages ? passagesButton : answerButton),
    );
  } else answer.clear();
}

function searchView() {
  const state = new URLSearchParams();
  const names = [];
  for (const input of form.querySelectorAll<
    HTMLInputElement | HTMLSelectElement
  >('input[name], select[name]')) {
    if (
      !input.value ||
      (input instanceof HTMLInputElement &&
        input.type === 'checkbox' &&
        !input.checked)
    )
      continue;
    state.set(input.name, input.value);
    names.push(
      input instanceof HTMLSelectElement
        ? input.selectedOptions[0]?.text
        : input.type === 'checkbox'
          ? 'Archives 2022'
          : input.value.trim(),
    );
  }
  if (chartsOnly.checked) {
    state.set('charts', '1');
    names.push('Avec graphique');
  }
  return { state, title: names.filter(Boolean).join(' · ') };
}

saveButton.addEventListener('click', async () => {
  const { state, title } = searchView();
  actionStatus.textContent = await saveView('search', state, title);
});
results.addEventListener('click', (event) => {
  if (!(event.target instanceof HTMLElement)) return;
  if (event.target.closest('[data-clear-search-filters]')) {
    clearFilters(activeFilters());
  } else if (event.target.closest('[data-reset-search]')) {
    form.reset();
    queryInput.focus();
  }
});
const selection = catalogue<SearchEntry>({
  form,
  results,
  count,
  discovery,
  localHistory: true,
  refinement: chartsOnly,
  initialQuery,
  onSubmit: requestAnswer,
  onRestore: restoreAnswer,
  onRemember(step, page, filters) {
    const previous = context.read(visibleStep);
    if (previous) saveReadingPosition(visibleStep);
    context.remember(step, page, filters, previous);
    if (previous?.filters === serializedFilters(filters)) visibleStep = step;
    forgetButton.hidden = !context.hasEntries();
  },
  loadStep(step) {
    const stored = context.read(step);
    if (stored)
      return {
        page: stored.page,
        filters: new URLSearchParams(stored.filters),
      };
  },
  onState(state) {
    renderFilters();
    toolbar.hidden = state === 'discovery';
  },
  onResults(rows, types, chartCount) {
    const initial = discovery.hidden && !searchView().state.size;
    updateChartFilter(
      chartLabel,
      chartCount ??
        (initial ? chartPositions.size : rows.filter(hasChart).length),
    );
    const summary = document.querySelector<HTMLElement>('.search-context')!;
    summary.hidden = !discovery.hidden;
    const query = queryInput.value.trim();
    document.querySelector('#search-context-label')!.textContent = [
      query && '« ' + query + ' »',
      typeSelect.value && typeSelect.selectedOptions[0]?.textContent,
      document.querySelector('#search-count')!.textContent,
    ]
      .filter(Boolean)
      .join(' · ');
    const position = pendingScroll;
    if (position) {
      pendingScroll = undefined;
      requestAnimationFrame(() => {
        if (searchStep() === position.step)
          window.scrollTo({ top: position.top, behavior: 'instant' });
      });
    }
    saveButton.hidden = !savedParameters('search', searchView().state);
    const totals = new Map<string, number>(types);
    if (!types)
      for (const { type } of rows)
        totals.set(type, (totals.get(type) ?? 0) + 1);
    typeNav.replaceChildren();
    if (discovery.hidden && (totals.size > 1 || typeSelect.value)) {
      const options: [string, string][] = typeSelect.value
        ? [['', 'Tous les types de résultats']]
        : [...totals].map(([id, count]) => [
            id,
            `${searchKinds[id] ?? id} · ${count}`,
          ]);
      for (const [id, label] of options) {
        const button = el('button', label, 'button small');
        button.type = 'button';
        button.addEventListener('click', () => {
          typeSelect.value = id;
          typeSelect.dispatchEvent(new Event('change', { bubbles: true }));
        });
        typeNav.append(button);
      }
    }
    typeNav.hidden = !typeNav.childElementCount;
    const filters = typeNav.closest('details')!;
    filters.hidden = typeNav.hidden;
    filters.open = false;
  },
  empty: () => {
    const state = empty.content.cloneNode(true) as DocumentFragment;
    state.querySelector<HTMLButtonElement>(
      '[data-clear-search-filters]',
    )!.hidden = !activeFilters().length;
    if (activeFilters().length)
      state.querySelector('p')!.textContent =
        'Aucun document ne correspond à cette combinaison. Retirez un filtre pour élargir la recherche.';
    return state;
  },
  load: () => publicData<SearchEntry[]>('/api/recherche.json'),
  async lookup(filters) {
    const type = filters.get('type');
    if (
      (type && type !== 'territoire') ||
      [...filters.keys()].some((key) => key !== 'q' && key !== 'type')
    )
      return [];
    return municipalSearch(filters.get('q') ?? '').catch(() => []);
  },
  facetPage:
    document.querySelector('meta[name="polradar-filter"]') &&
    typeof DecompressionStream === 'function'
      ? async (filters, page) => {
          const { filterIndex, filterPage, selection } =
            await import('./filter-data');
          const index = await filterIndex();
          const result = await filterPage<
            { fr: SearchEntry } & Partial<
              Pick<Measure, 'scope' | 'description'>
            >
          >(index, selection(index, filters, chartPositions), page);
          // Filtered measures share their block with the full proposal. The
          // short search excerpt omits its scope and can cut off the figure.
          return {
            ...result,
            rows: result.rows.map(({ fr, scope, description }) =>
              fr.type === 'mesure' && scope
                ? { ...fr, scope, summary: description }
                : fr,
            ),
          };
        }
      : undefined,
  loadPage: compactSearch(chartIds),
  select: (entries, params) => {
    const matches = filterEntries(entries, {
      ...Object.fromEntries(params),
      q: documentaryKeywords(params.get('q') ?? ''),
    });
    return params.get('charts') === '1' ? matches.filter(hasChart) : matches;
  },
  card: (entry) => {
    const article = el('article', undefined, 'advanced-result');
    const symbol = el('span', undefined, 'result-symbol');
    symbol.append(icon(searchIcon(entry.type, entry.theme)));
    const body = el('div');
    const h2 = el('h2');
    const href = sourceDestination(entry.url);
    if (href) {
      const link = anchor(entry.title, href);
      if (href.startsWith('https:')) {
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
      }
      h2.append(link);
    } else {
      h2.textContent = entry.title;
    }
    const summary = entry.summary ?? entry.text;
    const insight = catalogueInsight(entry);
    body.append(
      el('p', searchResultLabel(entry), 'result-meta'),
      h2,
      el(
        'p',
        insight || summary.length <= 220
          ? summary
          : summary.slice(0, 220) + '…',
      ),
    );
    const arrow = el('span', '↗');
    arrow.setAttribute('aria-hidden', 'true');
    article.append(symbol, body);
    if (href) article.append(arrow);
    if (insight) article.append(insight);
    return article;
  },
});
form.inert = false;
const main = document.getElementById('contenu');
document
  .querySelector('a.skip-link[href="#contenu"]')
  ?.addEventListener('click', (event) => {
    if (!main || !searchView().state.size) return;
    event.preventDefault();
    main.focus({ preventScroll: true });
    main.scrollIntoView({ block: 'start' });
  });
for (const button of discovery.querySelectorAll<HTMLButtonElement>(
  '[data-search-example]',
)) {
  button
    .closest('li')
    ?.querySelector<HTMLElement>('[data-example-fallback]')
    ?.setAttribute('hidden', '');
  button.hidden = false;
  button.addEventListener('click', () => {
    queryInput.value = button.dataset.searchExample ?? '';
    queryInput.dispatchEvent(new Event('input', { bubbles: true }));
    queryInput.focus({ preventScroll: true });
  });
}
if (handoff?.intent === 'answer') {
  requestAnswer(new URLSearchParams({ q: handoff.query }), answerButton);
} else if (
  localQuery &&
  localParameters.get('intention-locale') === 'reponse'
) {
  const hint = document.getElementById('search-handoff-status');
  if (hint) {
    hint.hidden = false;
    answerButton.setAttribute('aria-describedby', hint.id);
    answerButton.focus({ preventScroll: true });
    form.addEventListener(
      'submit',
      () => {
        hint.hidden = true;
        answerButton.removeAttribute('aria-describedby');
      },
      { once: true },
    );
  }
}
async function exportSelection(format: 'csv' | 'json') {
  try {
    const rows = await selection();
    if (format === 'csv')
      download(
        exportCsv(rows),
        'text/csv;charset=utf-8',
        'polradar-recherche.csv',
      );
    else
      download(
        JSON.stringify(rows, null, 2),
        'application/json;charset=utf-8',
        'polradar-recherche.json',
      );
  } catch {
    actionStatus.textContent =
      'Export indisponible. Réessayez lorsque l’index sera accessible.';
  }
}
for (const format of ['csv', 'json'] as const)
  document
    .querySelector('#export-' + format)!
    .addEventListener('click', () => void exportSelection(format));
document.querySelector('#search-share')!.addEventListener('click', async () => {
  const shared = new URL(
    searchSelectionPath(searchView().state),
    location.origin,
  );
  const fallback = document.querySelector<HTMLLabelElement>(
    '#search-share-fallback',
  )!;
  fallback.hidden = true;
  try {
    await navigator.clipboard.writeText(shared.href);
    actionStatus.textContent =
      'Lien de recherche copié. Il ouvre l’édition courante.';
  } catch {
    fallback.hidden = false;
    const field = fallback.querySelector('input')!;
    field.value = shared.href;
    field.focus();
    field.select();
    actionStatus.textContent = 'Vous pouvez copier le lien affiché.';
  }
});
