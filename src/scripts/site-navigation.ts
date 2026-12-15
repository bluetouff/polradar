const directory = document.querySelector<HTMLDetailsElement>('.site-directory');

if (directory) {
  directory.addEventListener('focusout', (event) => {
    if (
      event.relatedTarget instanceof Node &&
      !directory.contains(event.relatedTarget)
    )
      directory.open = false;
  });
  document.addEventListener('click', (event) => {
    if (
      directory.open &&
      event.target instanceof Node &&
      !directory.contains(event.target)
    ) {
      directory.open = false;
    }
  });
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || !directory.open) return;
    const restore = directory.contains(document.activeElement);
    directory.open = false;
    if (restore) directory.querySelector('summary')?.focus();
  });
}
const narrow = matchMedia('(max-width: 44rem)');
for (const panel of document.querySelectorAll<HTMLDetailsElement>(
  'details[data-narrow]',
)) {
  const update = () => {
    panel.open = !narrow.matches || panel.contains(document.activeElement);
  };
  update();
  narrow.addEventListener('change', update);
  const count = panel.querySelector('summary span');
  if (count) {
    const refresh = () => {
      const active = [...panel.querySelectorAll('select')].filter(
        (s) => s.value,
      ).length;
      count.textContent = active ? ' (' + active + ')' : '';
    };
    panel.addEventListener('change', refresh);
    window.addEventListener('pageshow', refresh);
    window.addEventListener('hashchange', refresh);
    refresh();
  }
}
