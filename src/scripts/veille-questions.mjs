// Seules des empreintes de données publiques sont conservées. Aucune saisie.
const prefix = 'polradar.questions.v1.';
const digest = /^[a-f0-9]{64}$/;
export function decodeState(raw) {
  if (typeof raw !== 'string' || raw.length !== 3 * 64 + 2) return null;
  const fields = raw.split('.');
  return fields.length === 3 && fields.every((f) => digest.test(f))
    ? fields
    : null;
}
export function changeLabel(previous, current) {
  const a = decodeState(previous),
    b = decodeState(current);
  if (!a || !b) return 'Lecture à reprendre';
  if (a[0] !== b[0]) return 'Méthode ou portée à revoir';
  if (a[1] !== b[1]) return 'Réponse à relire';
  if (a[2] !== b[2]) return 'Pièces ou corrections mises à jour';
  return '';
}
export function watchQuestions(root, win) {
  const rows = [...root.querySelectorAll('[data-watch-question]')];
  const list = root.querySelector('[data-watch-list]');
  const status = root.querySelector('[data-watch-status]');
  const clear = root.querySelector('[data-watch-reset]');
  const all = root.querySelector('[data-watch-all]');
  const valid = rows.filter(
    (el) =>
      /^[a-z0-9-]{1,90}$/.test(el.dataset.watchQuestion) &&
      decodeState(el.dataset.state),
  );
  const key = (row) => prefix + row.dataset.watchQuestion;
  const keys = () => {
    const storage = win.localStorage,
      result = [];
    for (let i = 0; i < storage.length; i++) {
      const k = storage.key(i);
      if (k?.startsWith(prefix)) result.push(k);
    }
    return result;
  };
  const failure = () => {
    if (status)
      status.textContent =
        'Suivi indisponible. Vérifiez le stockage de ce navigateur.';
    for (const b of root.querySelectorAll(
      '[data-watch-action],[data-watch-read],[data-watch-reset],[data-watch-all]',
    ))
      b.hidden = true;
  };
  const refresh = () => {
    let active = 0,
      changed = 0;
    for (const el of valid) {
      const prior = win.localStorage.getItem(key(el));
      const watching = prior !== null;
      const label = watching ? changeLabel(prior, el.dataset.state) : '';
      const button = el.querySelector('[data-watch-action]');
      const read = el.querySelector('[data-watch-read]');
      const note = el.querySelector('[data-watch-note]');
      if (watching) active++;
      if (label) changed++;
      if (list) el.hidden = !watching;
      button.hidden = false;
      button.textContent = watching ? 'Ne plus suivre' : 'Suivre';
      button.setAttribute(
        'aria-label',
        button.textContent +
          ' · ' +
          el.querySelector('[data-watch-title]').textContent.trim(),
      );
      if (note) note.textContent = watching ? label || 'Déjà lu' : '';
      if (read) {
        read.hidden = !label;
        read.setAttribute(
          'aria-label',
          'Marquer comme lu · ' +
            el.querySelector('[data-watch-title]').textContent.trim(),
        );
      }
    }
    if (list) {
      const count = keys().length;
      const lost = count - active;
      if (status)
        status.textContent =
          (!active
            ? 'Aucune question suivie ici.'
            : active +
              (active > 1 ? ' questions suivies' : ' question suivie') +
              ' · ' +
              changed +
              ' à relire') +
          (lost > 0
            ? ' · ' +
              lost +
              (lost > 1 ? ' questions indisponibles' : ' question indisponible')
            : '');
      if (clear) clear.hidden = !count;
      if (all) all.hidden = !changed;
    }
  };
  const attempt = (fn) => {
    try {
      const active = root.ownerDocument.activeElement;
      const row = active?.closest('[data-watch-question]');
      fn();
      refresh();
      if (root.contains(active) && active.closest('[hidden]')) {
        const target =
          row && !row.hidden
            ? row.querySelector('[data-watch-action]')
            : status;
        target?.focus();
      }
    } catch {
      failure();
    }
  };
  if (!valid.length && !list) return;
  for (const el of valid) {
    const mark = () => win.localStorage.setItem(key(el), el.dataset.state);
    el.querySelector('[data-watch-action]').addEventListener('click', () =>
      attempt(() => {
        if (win.localStorage.getItem(key(el)) === null) mark();
        else win.localStorage.removeItem(key(el));
      }),
    );
    el.querySelector('[data-watch-read]')?.addEventListener('click', () =>
      attempt(mark),
    );
  }
  clear?.addEventListener('click', () =>
    attempt(() => {
      if (
        win.confirm(
          'Effacer le suivi de toutes les questions sur cet appareil ?',
        )
      )
        for (const k of keys()) win.localStorage.removeItem(k);
    }),
  );
  all?.addEventListener('click', () =>
    attempt(() => {
      for (const el of valid)
        if (win.localStorage.getItem(key(el)) !== null)
          win.localStorage.setItem(key(el), el.dataset.state);
    }),
  );
  win.addEventListener('storage', (e) => {
    if (!e.key || e.key.startsWith(prefix)) attempt(() => {});
  });
  win.addEventListener('pageshow', () => attempt(() => {}));
  attempt(() => {});
}
