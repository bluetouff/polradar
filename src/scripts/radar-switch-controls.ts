export function enhanceSwitch(root: HTMLElement) {
  const status = root.querySelector<HTMLElement>('.rsw-status')!;
  const body = root.querySelector<HTMLElement>('.rsw-body');
  let serial = 0;
  const run = async (action: string) => {
    const n = ++serial;
    const hash = location.hash;
    if (action === 'link' && body) body.hidden = true;
    status.textContent = 'Vérification des listes…';
    try {
      const { openSwitch } = await import('./radar-switch.mjs');
      const show = await openSwitch(root, hash, action);
      if (n === serial) {
        status.replaceChildren();
        show();
      }
    } catch {
      if (n === serial) {
        if (body && hash.startsWith('#bascule=')) body.hidden = true;
        status.textContent =
          'Comparaison indisponible. Rechargez le Radar pour vérifier l’édition.';
        root.focus();
      }
    }
  };
  for (const button of root.querySelectorAll<HTMLButtonElement>(
    'button[hidden]',
  )) {
    button.hidden = false;
    button.onclick = () =>
      run(button.hasAttribute('data-share') ? 'share' : 'more');
  }
  const restore = () => {
    if (location.hash.startsWith('#bascule=')) void run('link');
    else if (serial) void run('reset');
  };
  root.querySelector('.rsw-tabs')?.addEventListener('click', (event) => {
    const e = event as MouseEvent;
    const a = e.target instanceof Element && e.target.closest('a');
    if (!a || e.metaKey || e.altKey || e.ctrlKey || e.shiftKey) return;
    e.preventDefault();
    if (location.hash !== a.hash) history.pushState(null, '', a.hash);
    void run('pick');
  });
  window.addEventListener('hashchange', restore);
  restore();
}
