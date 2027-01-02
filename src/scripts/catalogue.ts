import { pagePath, pageRange, type PageRange } from '../lib/pagination';
import { DataEditionError } from './data-edition-error';
import { bindPager, focusResults } from './pager';

export interface CataloguePage<T> {
  rows: T[];
  range: PageRange;
  types: [string, number][];
  chartCount?: number;
}

export type CatalogueProgress = 'loading' | 'preparing' | 'searching';
export type CatalogueState =
  | CatalogueProgress
  | 'discovery'
  | 'fallback'
  | 'results'
  | 'empty'
  | 'error'
  | 'incompatible';

interface SearchStep {
  page: number;
  filters: URLSearchParams;
}

const progressMessage: Record<
  'fr' | 'en',
  Record<CatalogueProgress, string>
> = {
  fr: {
    loading: 'Chargement du catalogue…',
    preparing: 'Préparation de l’index…',
    searching: 'Recherche en cours…',
  },
  en: {
    loading: 'Loading the catalogue…',
    preparing: 'Preparing the index…',
    searching: 'Searching…',
  },
};

interface Options<T> {
  form: HTMLFormElement;
  results: HTMLElement;
  count: HTMLElement;
  load: () => Promise<T[]>;
  select: (rows: T[], filters: URLSearchParams) => T[];
  lookup?: (filters: URLSearchParams) => Promise<T[]>;
  facetPage?: (
    filters: URLSearchParams,
    page: string | number | null,
  ) => Promise<CataloguePage<T>>;
  loadPage?: (
    filters: URLSearchParams,
    page: string | number | null,
    onProgress: (progress: CatalogueProgress) => void,
  ) => Promise<CataloguePage<T>>;
  card: (item: T) => HTMLElement;
  noun?: string;
  empty?: () => Node;
  discovery?: HTMLElement;
  refinement?: HTMLInputElement;
  onResults?: (
    rows: T[],
    types?: [string, number][],
    chartCount?: number,
  ) => void;
  onState?: (state: CatalogueState) => void;
  onSubmit?: (
    filters: URLSearchParams,
    submitter?: HTMLElement | null,
  ) => boolean;
  onRestore?: (filters: URLSearchParams) => void;
  onRemember?: (step: string, page: number, filters: URLSearchParams) => void;
  loadStep?: (step: string) => SearchStep | undefined;
  localHistory?: boolean;
  initialQuery?: string;
}
export function catalogue<T>({
  form,
  results,
  count,
  load,
  select,
  lookup,
  loadPage,
  facetPage,
  card,
  noun,
  empty,
  discovery,
  refinement,
  onResults,
  onState,
  onSubmit,
  onRestore,
  onRemember,
  loadStep,
  localHistory = false,
  initialQuery,
}: Options<T>) {
  const root = results.closest<HTMLElement>('[data-paged-results]')!;
  const en = root.dataset.language === 'en';
  const unit = noun ?? (en ? 'result' : 'résultat');
  const base = root.dataset.base!;
  const initial = Number(root.dataset.initialPage);
  const initialTotal = Number(root.dataset.total);
  const initialCards = [...results.children];
  const pagers = root.querySelectorAll<HTMLElement>(':scope > [data-pager]');
  const controls = [...form.elements].filter(
    (el): el is HTMLInputElement | HTMLSelectElement =>
      (el instanceof HTMLInputElement || el instanceof HTMLSelectElement) &&
      Boolean(el.name),
  );
  let pending: Promise<T[]> | undefined;
  let catalogueReady = false;
  let generation = 0;
  let busy = false;
  let displayed = initialCards.length ? 'catalogue' : 'empty';
  let state: CatalogueState | undefined;
  const all = () =>
    (pending ??= load().then(
      (rows) => {
        catalogueReady = true;
        return rows;
      },
      (error) => {
        pending = undefined;
        throw error;
      },
    ));
  function setState(next: CatalogueState, message: string, waiting = false) {
    if (busy !== waiting) {
      busy = waiting;
      results.setAttribute('aria-busy', String(busy));
      for (const pager of pagers) pager.inert = busy;
    }
    const retained = waiting && displayed !== 'empty';
    root.toggleAttribute('data-catalogue-retained', retained);
    if (retained) {
      message +=
        displayed === 'results'
          ? en
            ? ' Showing the previous results.'
            : ' Résultats précédents affichés.'
          : en
            ? ' Showing the unfiltered catalogue.'
            : ' Catalogue non filtré affiché.';
    }
    if (next !== state) {
      state = next;
      root.dataset.catalogueState = state;
      onState?.(state);
    }
    if (count.textContent !== message) count.textContent = message;
  }
  const read = () => {
    const p = new URLSearchParams();
    for (const el of controls) {
      if (el instanceof HTMLInputElement && el.type === 'checkbox') {
        if (el.checked) p.set(el.name, el.value);
      } else if (el.value) p.set(el.name, el.value.slice(0, 200));
    }
    return p;
  };
  // The static chart directory carries the unfiltered page through pagination.
  const returnPages = Number(
    root.querySelector<HTMLElement>('[data-paged-charts]')?.dataset.pages,
  );
  const from = Number(new URLSearchParams(location.search).get('fromPage'));
  const returnQuery =
    Number.isSafeInteger(from) && from > 1 && from <= returnPages
      ? '?fromPage=' + from
      : '';
  const href = (page: number, filters: URLSearchParams, anchor = false) => {
    const p = new URLSearchParams(filters);
    if (p.size) {
      if (page > 1) p.set('page', String(page));
      if (
        !localHistory &&
        refinement &&
        p.get('charts') === '1' &&
        previousPage > 1
      )
        p.set('fromPage', String(previousPage));
      return base + '#' + p;
    }
    return pagePath(base, page) + returnQuery + (anchor ? '#resultats' : '');
  };
  let selection = new URLSearchParams();
  let renderedPage = initial;
  const recent = new Map<string, SearchStep>();
  const remembered = (key: unknown) =>
    localHistory && typeof key === 'string'
      ? loadStep
        ? loadStep(key)
        : recent.get(key)
      : undefined;
  function remember(page: number, filters: URLSearchParams, replace = false) {
    const key = crypto.randomUUID();
    if (!loadStep) {
      recent.set(key, { page, filters });
      if (recent.size > 40) recent.delete(recent.keys().next().value!);
    }
    if (replace) history.replaceState({ searchStep: key }, '', base);
    else history.pushState({ searchStep: key }, '', base);
    onRemember?.(key, page, new URLSearchParams(filters));
  }
  if (localHistory)
    results.addEventListener('click', (event) => {
      if (
        busy ||
        !selection.size ||
        event.defaultPrevented ||
        !(event.target instanceof Element) ||
        !event.target.closest('a[href]')
      )
        return;
      const step = remembered(history.state?.searchStep);
      if (
        step?.page !== renderedPage ||
        step.filters.toString() !== selection.toString()
      )
        remember(renderedPage, selection, true);
    });
  const draw = bindPager(root, (p) => {
    if (busy) return;
    if (localHistory && selection.size) {
      remember(p, selection);
      void show(p, true);
      return;
    }
    const url = href(p, selection, true);
    if (!selection.size) {
      location.assign(url);
      return;
    }
    history.pushState(null, '', url);
    void show(p, true);
  });
  async function show(page: number | string | null, focus = false) {
    const ticket = ++generation;
    const filters = read();
    selection = filters;
    const discover =
      discovery && !filters.size && pageRange(initialTotal, page).page === 1;
    if (discovery) {
      discovery.hidden = !discover;
      root.hidden = Boolean(discover);
    }
    if (discover) {
      results.replaceChildren(...initialCards);
      displayed = initialCards.length ? 'catalogue' : 'empty';
      setState('discovery', '');
      onResults?.([]);
      return;
    }
    try {
      const useInitial =
        !filters.size && pageRange(initialTotal, page).page === initial;
      let compact: CataloguePage<T> | undefined;
      let fallback = false;
      const matches = !useInitial && lookup ? await lookup(filters) : [];
      if (ticket !== generation) return;
      if (!matches.length && !useInitial) {
        if (displayed === 'empty') results.replaceChildren();
        const progress = (phase: CatalogueProgress) => {
          if (ticket === generation)
            setState(phase, progressMessage[en ? 'en' : 'fr'][phase], true);
        };
        if (facetPage && !filters.get('q')) {
          progress('searching');
          compact = await facetPage(filters, page);
        } else if (loadPage) {
          progress('searching');
          try {
            compact = await loadPage(filters, page, progress);
          } catch (error) {
            if (ticket !== generation) return;
            fallback = true;
            setState(
              'fallback',
              error instanceof DataEditionError
                ? en
                  ? 'The index belongs to a different edition. Loading the fallback catalogue…'
                  : 'Index d’une autre édition. Chargement du catalogue de secours…'
                : en
                  ? 'The index is unavailable. Loading the fallback catalogue…'
                  : 'Index indisponible. Chargement du catalogue de secours…',
              true,
            );
          }
        } else progress(catalogueReady ? 'searching' : 'loading');
        if (ticket !== generation) return;
      }
      const entries =
        useInitial || compact || matches.length ? null : await all();
      if (ticket !== generation) return;
      const filtered = matches.length
        ? matches
        : entries === null
          ? null
          : select(entries, filters);
      const range =
        compact?.range ?? pageRange(filtered?.length ?? initialTotal, page);
      renderedPage = range.page;
      const rows = compact?.rows ?? filtered?.slice(range.start, range.end);
      results.replaceChildren(...(rows ? rows.map(card) : initialCards));
      if (!range.total) {
        const fallback = document.createElement('p');
        fallback.className = 'empty-results';
        fallback.textContent = en
          ? 'No results match these filters.'
          : 'Aucun résultat pour ces filtres.';
        results.replaceChildren(empty?.() ?? fallback);
      }
      displayed = range.total
        ? filters.size
          ? 'results'
          : 'catalogue'
        : 'empty';
      const message = range.total
        ? `${range.total} ${unit}${range.total > 1 ? 's' : ''}`
        : en
          ? 'No results'
          : 'Aucun résultat';
      setState(
        range.total ? 'results' : 'empty',
        message +
          (fallback
            ? en
              ? ' · Fallback catalogue'
              : ' · Catalogue de secours'
            : ''),
      );
      onResults?.(filtered ?? [], compact?.types, compact?.chartCount);
      draw(range, (n) =>
        localHistory && filters.size
          ? base + '#resultats'
          : href(n, filters, true),
      );
      if (
        !localHistory &&
        (filters.size ||
          new URLSearchParams(location.hash.slice(1)).has('page')) &&
        location.pathname + location.hash !== href(range.page, filters)
      )
        history.replaceState(null, '', href(range.page, filters));
      if (focus) focusResults(root);
    } catch (error) {
      if (ticket !== generation) return;
      const incompatible = error instanceof DataEditionError;
      selection = new URLSearchParams();
      onResults?.([]);
      results.replaceChildren(...initialCards);
      displayed = initialCards.length ? 'catalogue' : 'empty';
      draw(
        pageRange(initialTotal, initial),
        (n) => pagePath(base, n) + '#resultats',
      );
      setState(
        incompatible ? 'incompatible' : 'error',
        incompatible
          ? en
            ? 'The data belongs to a different edition. Refresh the page or browse the unfiltered catalogue.'
            : 'Les données ne correspondent plus à cette édition. Actualisez la page ou consultez le catalogue non filtré.'
          : en
            ? 'The catalogue could not be loaded. You can still browse the unfiltered catalogue.'
            : 'Impossible de charger le catalogue. Le catalogue non filtré reste consultable.',
      );
    }
  }
  let previousPage = 1;
  function restore() {
    previousPage = 1;
    const key = history.state?.searchStep;
    const stored = remembered(key);
    const params =
      stored?.filters ?? new URLSearchParams(location.hash.slice(1));
    for (const el of controls) {
      if (el instanceof HTMLInputElement && el.type === 'checkbox')
        el.checked = params.get(el.name) === el.value;
      else el.value = (params.get(el.name) ?? '').slice(0, 200);
    }
    if (!localHistory && refinement?.checked)
      previousPage = pageRange(initialTotal, params.get('fromPage')).page;
    onRestore?.(read());
    const pathPage =
      location.pathname.slice(base.length).match(/^page\/(\d+)\/$/)?.[1] ?? '1';
    void show(stored?.page ?? params.get('page') ?? pathPage);
  }
  // A refinement outside the form changes only this list. Restore the
  // reader's page when they return to the complete selection.
  refinement?.addEventListener('change', () => {
    if (refinement.checked) previousPage = renderedPage;
    const page = refinement.checked ? 1 : previousPage;
    if (localHistory) remember(page, read());
    else history.pushState(null, '', href(page, read()));
    void show(page);
  });
  function filter(push: boolean, focus = false) {
    if (refinement && localHistory) refinement.checked = false;
    else previousPage = 1;
    const params = read();
    if (localHistory) {
      if (push) remember(1, params);
      void show(1, focus);
      return;
    }
    const url = href(1, params);
    if (location.pathname + location.hash !== url) {
      const oldHash = new URLSearchParams(location.hash.slice(1));
      if (
        push ||
        !oldHash.has('q') ||
        oldHash.has('page') ||
        location.pathname !== base
      )
        history.pushState(null, '', url);
      else history.replaceState(null, '', url);
    }
    void show(1, focus);
  }
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const filters = read();
    if (localHistory) remember(1, filters);
    const submitted = onSubmit?.(filters, e.submitter) ?? false;
    if (localHistory) void show(1, !submitted);
    else filter(true, !submitted);
  });
  form.addEventListener('input', (e) => {
    if (e.target instanceof HTMLInputElement && e.target.type !== 'checkbox')
      filter(false);
  });
  form.addEventListener('change', (e) => {
    if (
      e.target instanceof HTMLSelectElement ||
      (e.target instanceof HTMLInputElement && e.target.type === 'checkbox')
    )
      filter(true);
  });
  form.addEventListener('reset', () => setTimeout(() => filter(true), 0));
  window.addEventListener('popstate', restore);
  window.addEventListener('hashchange', restore);
  if (localHistory && initialQuery) {
    remember(1, new URLSearchParams({ q: initialQuery }), true);
  }
  restore();
  form.hidden = false;
  form.inert = false;
  return async () => {
    const filters = read();
    const matches = await lookup?.(filters);
    return matches?.length ? matches : select(await all(), filters);
  };
}
