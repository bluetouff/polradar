import { domPager, listFilters } from './pager';
import { normalize } from '../lib/features.mjs';

const form = document.querySelector<HTMLFormElement>('#watch-filters')!;
const search = document.querySelector<HTMLInputElement>('#watch-search')!;
const state = document.querySelector<HTMLSelectElement>('#watch-state')!;
const format = document.querySelector<HTMLSelectElement>('#watch-format')!;
const status = document.querySelector<HTMLElement>('#watch-filter-status')!;
const mapCount = document.querySelector<HTMLElement>('#watch-map-count')!;
const empty = document.querySelector<HTMLElement>('#watch-empty')!;
const cards = [
  ...document.querySelectorAll<HTMLElement>('[data-watch-source]'),
];
const cells = new Map(
  [...document.querySelectorAll<HTMLElement>('[data-watch-cell]')].map(
    (cell) => [cell.dataset.watchCell, cell],
  ),
);

const root = document.querySelector<HTMLElement>('[data-paged-results]')!;
const paginate = domPager(root, () => restore());
function render() {
  const query = normalize(search.value.slice(0, 200));
  let visible = 0;
  for (const card of cards) {
    card.hidden = Boolean(
      (state.value && card.dataset.watchStatus !== state.value) ||
      (format.value && card.dataset.watchFormat !== format.value) ||
      (query && !normalize(card.dataset.watchSearch || '').includes(query)),
    );
    if (!card.hidden) visible++;
  }
  const target = document.getElementById(location.hash.slice(1));
  const matches = cards.filter((c) => !c.hidden);
  const range = paginate(matches, { target });
  for (const card of cards)
    cells.get(card.dataset.watchSource)!.hidden = card.hidden;
  if (target && matches.includes(target)) target.scrollIntoView();
  const plural =
    document.documentElement.lang === 'en' ? visible !== 1 : visible > 1;
  const label = `${visible} source${plural ? 's' : ''}`;
  status.textContent = label;
  mapCount.textContent = String(range.end - range.start);
  empty.hidden = visible > 0;
}
const restore = listFilters(
  form,
  [
    [search, 'q'],
    [state, 'etat'],
    [format, 'format'],
  ],
  render,
);
restore();
