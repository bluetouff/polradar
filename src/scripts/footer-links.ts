import { englishFooterColumns, footerColumns } from '../lib/footer-links';

const nav = document.querySelector<HTMLElement>('[data-footer-links]');
if (nav) {
  const columns =
    nav.dataset.footerLinks === 'en' ? englishFooterColumns : footerColumns;
  const groups = columns.map(({ title, icon, links }) => {
    const group = document.createElement('div');
    const heading = document.createElement('h2');
    heading.className = 'menu-' + icon;
    heading.textContent = title;
    const list = document.createElement('div');
    list.className = 'footer-links';
    for (const [href, label, icon] of links) {
      const link = document.createElement('a');
      link.href = href;
      const pictogram = document.createElement('i');
      pictogram.className = 'icon i-' + icon;
      pictogram.setAttribute('aria-hidden', 'true');
      link.append(pictogram, label);
      list.append(link);
    }
    group.append(heading, list);
    return group;
  });
  nav.replaceChildren(...groups);
}
const compact = matchMedia('(max-width: 44rem)');
for (const [index, list] of document
  .querySelectorAll<HTMLElement>('.footer-columns .footer-links')
  .entries()) {
  const title = list.previousElementSibling;
  if (!title) continue;
  const button = document.createElement('button');
  const label = title.textContent;
  button.type = 'button';
  const chevron = document.createElement('i');
  chevron.className = 'icon i-chevron';
  chevron.setAttribute('aria-hidden', 'true');
  button.append(label ?? '', chevron);
  list.id = 'footer-group-' + index;
  button.setAttribute('aria-controls', list.id);
  function toggle(open: boolean) {
    list.hidden = !open;
    button.setAttribute('aria-expanded', String(open));
  }
  function resize() {
    if (compact.matches) title!.replaceChildren(button);
    else title!.textContent = label;
    toggle(
      !compact.matches ||
        list.contains(document.activeElement) ||
        (!!location.hash &&
          list.parentElement?.querySelector('.footer-anchor:target') != null),
    );
  }
  button.addEventListener('click', () => toggle(Boolean(list.hidden)));
  window.addEventListener('hashchange', () => {
    if (list.parentElement?.querySelector('.footer-anchor:target'))
      toggle(true);
  });
  compact.addEventListener('change', resize);
  resize();
}
