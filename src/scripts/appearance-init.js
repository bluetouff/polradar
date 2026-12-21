(() => {
  let mode;
  try {
    mode = localStorage.getItem('polradar.appearance.v1');
  } catch {
    // Use the system palette when storage is disabled.
  }
  if (mode !== 'dark' && mode !== 'light')
    mode = matchMedia('(prefers-color-scheme: dark)').matches
      ? 'dark'
      : 'light';
  document.documentElement.dataset.appearance = mode;
  document.querySelector('meta[name="color-scheme"]').content = mode;
  document.querySelector('meta[name="theme-color"]').content =
    mode === 'dark' ? '#000000' : '#ffffff';
})();
