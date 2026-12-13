// Classic, same-origin script in the head. Set the palette before first paint.
(() => {
  const key = 'polradar.appearance.v1';
  const root = document.documentElement;
  const system = matchMedia('(prefers-color-scheme: dark)');
  const theme = document.querySelector('meta[name="theme-color"]');
  const scheme = document.querySelector('meta[name="color-scheme"]');
  const en = root.lang === 'en';
  let preference;
  let button;

  function apply() {
    const dark = preference ? preference === 'dark' : system.matches;
    root.dataset.appearance = dark ? 'dark' : 'light';
    scheme.content = root.dataset.appearance;
    theme.content = dark ? '#000000' : '#ffffff';
    if (button) {
      button.setAttribute('aria-pressed', String(dark));
      button.title = dark
        ? en
          ? 'Switch to light mode'
          : 'Passer en mode clair'
        : en
          ? 'Switch to Carbon dark mode'
          : 'Passer en mode sombre Carbone';
    }
  }

  function restore() {
    try {
      const value = localStorage.getItem(key);
      preference = value === 'dark' || value === 'light' ? value : null;
    } catch {
      // Storage may be disabled. Keep this page's selection in memory.
    }
    apply();
  }

  restore();
  system.addEventListener('change', apply);
  window.addEventListener('storage', (event) => {
    if (event.key === key || event.key === null) restore();
  });
  window.addEventListener('pageshow', (event) => {
    if (event.persisted) restore();
  });
  document.addEventListener('DOMContentLoaded', () => {
    button = document.querySelector('.appearance-toggle');
    if (!button) return;
    apply();
    button.addEventListener('click', () => {
      preference = root.dataset.appearance === 'dark' ? 'light' : 'dark';
      apply();
      try {
        localStorage.setItem(key, preference);
      } catch {
        // The switch also works with private storage blocked.
      }
    });
  });
})();
