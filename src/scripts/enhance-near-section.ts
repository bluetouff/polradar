export function enhanceNearSection(
  section: HTMLElement,
  target: RegExp,
  enhance: () => Promise<void>,
) {
  let loading = false;
  const load = async () => {
    if (loading) return;
    loading = true;
    try {
      await enhance();
      observer?.disconnect();
      window.removeEventListener('hashchange', onHash);
      section.removeEventListener('focusin', load);
    } catch {
      loading = false;
    }
  };
  const onHash = () => {
    if (target.test(location.hash)) void load();
  };
  const observer =
    'IntersectionObserver' in window
      ? new IntersectionObserver(
          (entries) => {
            if (entries.some(({ isIntersecting }) => isIntersecting))
              void load();
          },
          { rootMargin: '480px' },
        )
      : null;
  observer?.observe(section);
  section.addEventListener('focusin', load);
  window.addEventListener('hashchange', onHash);
  if (!observer || target.test(location.hash)) void load();
}
