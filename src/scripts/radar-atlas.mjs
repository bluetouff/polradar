import { selection } from '../lib/radar/atlas.mjs';
const root = document.querySelector('.ba[data-revision]');
if (root) {
  const get = (selector) => root.querySelector(selector);
  const all = (selector) => Array.from(root.querySelectorAll(selector));
  const panels = all('[data-mode]');
  const races = all('[data-pivot]');
  const profiles = all('[data-person]');
  const options = all('[data-choice]');
  const select = get('#ba-person');
  const status = get('[role=status]');
  const error = get('[data-error]');
  if (select) select.parentElement.hidden = false;
  function show(scroll = false) {
    const current = selection(
      location.hash,
      root.dataset.revision,
      races.map((p) => p.dataset.pivot),
      profiles.map((p) => p.dataset.person),
    );
    error.hidden = !!current;
    const mode = current?.candidat ? 'candidat' : 'pivot';
    for (const panel of panels)
      panel.hidden = !current || panel.dataset.mode !== mode;
    const mark = (node, on) =>
      on
        ? node.setAttribute('aria-current', 'true')
        : node.removeAttribute('aria-current');
    for (const nav of all('[data-nav]')) {
      mark(nav, current && nav.dataset.nav === mode);
      if (current && nav.dataset.nav === mode && current[mode])
        nav.hash = mode + '=' + current[mode];
    }
    if (!current) {
      error.focus();
      return;
    }
    for (const tab of options) mark(tab, tab.dataset.choice === current.pivot);
    for (const node of races)
      node.hidden = node.dataset.pivot !== current.pivot;
    for (const node of profiles)
      node.hidden = node.dataset.person !== current.candidat;
    if (current.candidat) select.value = current.candidat;
    const heading = get(
      mode === 'candidat'
        ? '[data-person]:not([hidden]) h2'
        : '[data-pivot]:not([hidden]) h2',
    );
    status.textContent = heading?.innerText ?? '';
    if (scroll) {
      const focus = get(
        mode === 'candidat' ? '#ba-person' : '[data-choice][aria-current]',
      );
      focus?.focus({ preventScroll: true });
      get('.ba-views').scrollIntoView({ block: 'start' });
    }
  }
  const change = (hash, scroll = false) => {
    if (hash !== location.hash) history.pushState(null, '', hash);
    show(scroll);
  };
  root.addEventListener('click', (event) => {
    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.altKey ||
      event.shiftKey
    )
      return;
    const link = event.target.closest('a[href^="#"]');
    if (!link) return;
    event.preventDefault();
    change(link.hash, !link.matches('[data-nav],[data-choice],[data-pin]'));
  });
  select?.addEventListener('change', () => change('#candidat=' + select.value));
  window.addEventListener('hashchange', () => show(true));
  show();
}
