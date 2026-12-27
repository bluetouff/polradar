import { domPager } from './pager';
const list = document.querySelector<HTMLElement>('[data-document-list]');
if (list) {
  const root = list.closest<HTMLElement>('[data-paged-results]')!;
  const rows = [
    ...list.querySelectorAll<HTMLElement>('[data-page-item],.measure-row'),
  ];
  const groups = [...list.querySelectorAll<HTMLElement>('[data-page-group]')];
  const filter = list
    .closest('.dossier-picker')
    ?.querySelector<HTMLSelectElement>('[data-vote-candidate]');
  const paginate = domPager(root, restore);
  function restore() {
    const target = document.getElementById(location.hash.slice(1));
    const row =
      target && list!.contains(target)
        ? rows.find(
            (el) => el === target || target.contains(el) || el.contains(target),
          )
        : null;
    const fragment = location.hash.slice(1);
    const candidate =
      root.dataset.language === 'en' && fragment.startsWith('candidate-')
        ? fragment.slice('candidate-'.length)
        : new URLSearchParams(fragment).get('candidat');
    const selected =
      filter &&
      candidate &&
      rows.some((item) => item.dataset.voter === candidate)
        ? candidate
        : '';
    if (filter) filter.value = selected;
    const matches = selected
      ? rows.filter((item) => {
          item.hidden = item.dataset.voter !== selected;
          return !item.hidden;
        })
      : rows;
    paginate(matches, { target: row });
    groups.forEach(
      (group) =>
        (group.hidden = !group.querySelector('.measure-row:not([hidden])')),
    );
    if (row && target) target.scrollIntoView();
  }
  if (filter) {
    filter.closest('label')!.hidden = false;
    filter.addEventListener('change', () => {
      const url = new URL(location.href);
      url.searchParams.delete('page');
      url.hash = filter.value
        ? new URLSearchParams({ candidat: filter.value }).toString()
        : '';
      history.replaceState(null, '', url);
      restore();
    });
  }
  restore();
}
