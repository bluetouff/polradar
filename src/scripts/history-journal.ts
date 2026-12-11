import { domPager, listFilters } from './pager';

const journal = document.querySelector<HTMLElement>('#journal-des-fiches');
if (journal) {
  const english = document.documentElement.lang === 'en';
  const form = journal.querySelector<HTMLFormElement>('#journal-filters')!;
  const kind = form.querySelector<HTMLSelectElement>('[name="nature"]')!;
  const candidate = form.querySelector<HTMLSelectElement>(
    '[name="candidature"]',
  )!;
  const total = journal.querySelector<HTMLElement>('#journal-total')!;
  const root = journal.querySelector<HTMLElement>('[data-paged-results]')!;
  const rows = [...root.querySelectorAll<HTMLElement>('[data-page-item]')];

  const restore = listFilters(
    form,
    [
      [kind, 'nature'],
      [candidate, 'candidature'],
    ],
    () => {
      const matches = rows.filter((row) => {
        const visible =
          (!kind.value || row.dataset.kind === kind.value) &&
          (!candidate.value || row.dataset.candidate === candidate.value);
        row.hidden = !visible;
        return visible;
      });
      paginate(matches);
      total.textContent = english
        ? matches.length
          ? `${matches.length} change${matches.length === 1 ? '' : 's'}`
          : 'No changes match these filters'
        : matches.length
          ? `${matches.length} modification${matches.length === 1 ? '' : 's'}`
          : 'Aucune modification dans cette sélection';
    },
  );
  const paginate = domPager(root, restore);
  restore();
}
