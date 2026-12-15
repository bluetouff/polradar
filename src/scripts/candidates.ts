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
  function update(write = true) {
    const selected = allowed.has(theme.value) ? theme.value : '';
    const selectedStatus = statusFilter.value;
    const terms = normalize(query.value.trim());
    const matchesFilters = (entry: HTMLElement) =>
      (!selectedStatus || entry.dataset.status === selectedStatus) &&
      normalize(entry.dataset.search ?? '').includes(terms);
    let visible = 0,
      documented = 0;
    for (const card of cards) {
      card.hidden = !matchesFilters(card);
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
    const matches = cards.filter((card) => !card.hidden);
    for (const item of withdrawnItems) item.hidden = !matchesFilters(item);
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
      history.replaceState(
        null,
        '',
        location.pathname + (params.size ? '#' + params : ''),
      );
    }
    paginate(matches, { reset: write });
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
  query.addEventListener('input', () => update());
  theme.addEventListener('change', () => update());
  statusFilter.addEventListener('change', () => update());
  restore();
}
