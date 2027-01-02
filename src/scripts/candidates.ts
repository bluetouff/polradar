import { updateChartFilter } from './search-charts';
import { pageRange } from '../lib/pagination';
import { domPager } from './pager';
const controls = document.querySelector<HTMLElement>(
  '[data-candidate-controls]',
);
if (controls) {
  const language = document.documentElement.lang === 'en' ? 'en' : 'fr';
  const query = controls.querySelector<HTMLInputElement>(
    '[data-candidate-query]',
  )!;
  const theme = controls.querySelector<HTMLSelectElement>(
    '[data-candidate-theme]',
  )!;
  const statusFilter = controls.querySelector<HTMLSelectElement>(
    '[data-candidate-status-filter]',
  )!;
  const status = controls.querySelector<HTMLElement>(
    '[data-candidate-status]',
  )!;
  const cards = [
    ...document.querySelectorAll<HTMLElement>(
      '.candidate-gallery [data-search]',
    ),
  ];
  const chartFilter = controls.querySelector<HTMLLabelElement>(
    '#registry-chart-filter',
  )!;
  const charts = chartFilter.querySelector('input')!;
  let previousPage = 1;
  const withdrawn = document.querySelector<HTMLElement>(
    '[data-withdrawn-registry]',
  )!;
  const withdrawnItems = [
    ...withdrawn.querySelectorAll<HTMLElement>('[data-search]'),
  ];
  const allowedStatuses = new Set(
    [...statusFilter.options].map((option) => option.value),
  );
  const allowed = new Set([...theme.options].map((option) => option.value));
  const normalize = (value: string) =>
    value
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLocaleLowerCase(language);
  const counts = new Map(
    cards.map((card) => [
      card,
      JSON.parse(card.dataset.themeCounts || '{}') as Record<string, number>,
    ]),
  );
  const paginate = domPager(
    document.querySelector<HTMLElement>('[data-paged-results]')!,
    restore,
  );
  function update(write = true, toggle = false) {
    if (write && !toggle) previousPage = 1;
    const selected = allowed.has(theme.value) ? theme.value : '';
    const selectedStatus = statusFilter.value;
    const terms = normalize(query.value.trim());
    const matchesFilters = (entry: HTMLElement) =>
      (!selectedStatus || entry.dataset.status === selectedStatus) &&
      normalize(entry.dataset.search ?? '').includes(terms);
    let visible = 0,
      documented = 0,
      withCharts = 0;
    for (const card of cards) {
      const matches = matchesFilters(card);
      const badge = card.querySelector<HTMLAnchorElement>(
        '[data-chart-themes]',
      );
      const chartCount =
        badge?.dataset
          .chartThemes!.split(' ')
          .filter((id) => !selected || id === selected).length ?? 0;
      if (badge) {
        badge.hidden = !chartCount;
        if (chartCount) {
          const params = new URLSearchParams({
            candidate: badge.dataset.chartCandidate!,
            charts: '1',
          });
          if (selected) params.set('theme', selected);
          badge.href =
            (language === 'en' ? '/en/proposals/' : '/mesures/') + '#' + params;
          const noun = language === 'en' ? 'chart' : 'graphique';
          badge.querySelector('span')!.textContent =
            chartCount + ' ' + noun + (chartCount > 1 ? 's' : '');
        }
      }
      if (matches && chartCount) withCharts++;
      card.hidden = !matches || (charts.checked && !chartCount);
      if (!card.hidden) visible++;
      const count = selected ? counts.get(card)?.[selected] || 0 : 0;
      if (!card.hidden && count > 0) documented++;
      card.dataset.themeMatch = selected && count > 0 ? 'yes' : 'no';
      const label = card.querySelector<HTMLElement>('[data-person-count]')!;
      label.textContent =
        selected && language === 'en'
          ? count
            ? `${count} record${count === 1 ? '' : 's'} on this topic`
            : 'No records on this topic'
          : selected
            ? count
              ? `${count} fiche${count > 1 ? 's' : ''} sur ce thème`
              : 'Thème à documenter'
            : label.dataset.defaultLabel || '';
      const link = card.querySelector<HTMLAnchorElement>('[data-person-link]')!;
      link.href =
        (link.dataset.baseUrl || '/candidats/') +
        (selected && count ? '#theme-' + selected : '');
      card
        .querySelectorAll<HTMLElement>('[data-theme-cell]')
        .forEach((cell) => {
          cell.dataset.active =
            cell.dataset.themeCell === selected ? 'yes' : 'no';
        });
    }
    updateChartFilter(chartFilter, withCharts);
    const matches = cards.filter((card) => !card.hidden);
    for (const item of withdrawnItems)
      item.hidden = charts.checked || !matchesFilters(item);
    const shownWithdrawals = withdrawnItems.filter(
      (item) => !item.hidden,
    ).length;
    withdrawn.hidden = shownWithdrawals === 0;
    const profiles = visible + shownWithdrawals;
    status.textContent =
      language === 'en'
        ? [
            `${profiles} profile${profiles === 1 ? '' : 's'}`,
            selected ? `${documented} with records on this topic` : '',
            shownWithdrawals ? `${shownWithdrawals} withdrawn` : '',
          ]
            .filter(Boolean)
            .join(' · ')
        : `${visible} candidature${visible > 1 ? 's' : ''} en cours${selected ? ` · ${documented} dossier${documented > 1 ? 's' : ''} documenté${documented > 1 ? 's' : ''} sur ce thème` : ''}${shownWithdrawals ? ` · ${shownWithdrawals} candidature${shownWithdrawals > 1 ? 's retirées' : ' retirée'}` : ''}`;
    if (write) {
      const params = new URLSearchParams();
      if (selected) params.set('theme', selected);
      if (selectedStatus) params.set('statut', selectedStatus);
      if (query.value.trim()) params.set('q', query.value.trim().slice(0, 200));
      const url = new URL(location.href);
      url.searchParams.delete('page');
      if (charts.checked) {
        params.set('charts', '1');
        if (previousPage > 1) params.set('fromPage', String(previousPage));
      } else if (toggle && previousPage > 1) {
        url.searchParams.set('page', String(previousPage));
      }
      url.hash = params.toString();
      if (toggle) history.pushState(null, '', url);
      else history.replaceState(null, '', url);
    }
    paginate(matches);
  }
  function restore() {
    const params = new URLSearchParams(location.hash.slice(1));
    const value = params.get('theme') || '';
    theme.value = allowed.has(value) ? value : '';
    const restoredStatus = params.get('statut') ?? '';
    statusFilter.value = allowedStatuses.has(restoredStatus)
      ? restoredStatus
      : '';
    query.value = (params.get('q') || '').slice(0, 200);
    charts.checked = params.get('charts') === '1';
    previousPage = charts.checked
      ? pageRange(cards.length, params.get('fromPage')).page
      : 1;
    update(false);
  }
  controls.hidden = false;
  const views = controls.querySelectorAll<HTMLButtonElement>('[data-layout]');
  for (const button of views) {
    button.addEventListener('click', () => {
      document.getElementById('candidate-list')!.dataset.layout =
        button.dataset.layout;
      for (const view of views)
        view.setAttribute('aria-pressed', String(view === button));
    });
  }
  charts.addEventListener('change', () => {
    if (charts.checked)
      previousPage = pageRange(
        cards.length,
        new URLSearchParams(location.search).get('page'),
      ).page;
    update(true, true);
  });
  query.addEventListener('input', () => update());
  theme.addEventListener('change', () => update());
  statusFilter.addEventListener('change', () => update());
  restore();
}
