// Seules des empreintes de données publiques sont conservées. Aucune saisie.
const prefix = 'polradar.questions.v1.';
const digest = /^[a-f0-9]{64}$/;
export function decodeState(raw) {
  if (typeof raw !== 'string' || ![3 * 65 - 1, 9 * 65 - 1].includes(raw.length))
    return null;
  const fields = raw.split('.');
  return fields.every((f) => digest.test(f)) ? fields : null;
}
const niveaux = {
  verifier: 'À vérifier maintenant',
  connaitre: 'À connaître',
  stable: 'Sans incidence',
};

// Les anciennes lectures ne permettent pas d'identifier une pièce précise.
// En leur présence, conserver un avertissement général.
export function changeDetails(previous, current, radar = false) {
  const a = decodeState(previous),
    b = decodeState(current);
  const changement = (label, niveau = 'verifier', cible = 'verification') => ({
    label,
    niveau,
    cible,
  });
  if (!a || !b) return changement('Lecture à reprendre');
  if (a[0] !== b[0]) return changement('Méthode ou portée à revoir');
  const modifie = (index) => a[index] !== b[index];
  if (a.length === 3 || b.length === 3) {
    if (modifie(1)) return changement('Réponse à relire');
    if (modifie(2))
      return changement('Pièces ou corrections mises à jour', 'connaitre');
    return null;
  }
  if (radar) {
    if (modifie(4)) return changement('Rectification du relevé à vérifier');
    if (modifie(3)) return changement('La conclusion du Radar change');
    if (modifie(5))
      return changement(
        'Les effectifs changent à conclusion identique',
        'connaitre',
      );
    if (modifie(7) || modifie(8))
      return changement('Les comparaisons retenues changent', 'connaitre');
    if (modifie(6))
      return changement('Les observations du Radar changent', 'connaitre');
  } else {
    if (modifie(3)) return changement('La réponse ou ses réserves changent');
    if (modifie(5))
      return changement('Les pièces du vote changent', 'connaitre', 'vote');
    if (modifie(6))
      return changement('Les prises de parole changent', 'connaitre', 'parole');
    if (modifie(4))
      return changement(
        'Les textes ou leurs sources changent',
        'connaitre',
        'textes',
      );
    if (modifie(7))
      return changement(
        'Les critères de suivi changent',
        'connaitre',
        'mandat',
      );
    if (modifie(8))
      return changement(
        'L’historique de la fiche change',
        'connaitre',
        'historique',
      );
  }
  if (modifie(1)) return changement('Réponse à relire');
  if (modifie(2))
    return changement(
      'Repères documentaires actualisés, réponse inchangée',
      'stable',
    );
  return null;
}

export function changeLabel(previous, current) {
  return changeDetails(previous, current)?.label ?? '';
}
export function watchQuestions(root, win) {
  const rows = [...root.querySelectorAll('[data-watch-question]')];
  const list = root.querySelector('[data-watch-list]');
  const status = root.querySelector('[data-watch-status]');
  const clear = root.querySelector('[data-watch-reset]');
  const all = root.querySelector('[data-watch-all]');
  const options = root.querySelector('[data-watch-options]');
  const filter = root.querySelector('[data-watch-filter]');
  const labels = filter ? [...filter.options].map((o) => o.textContent) : [];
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
      '[data-watch-action],[data-watch-read],[data-watch-reset],[data-watch-all],[data-watch-options]',
    ))
      b.hidden = true;
  };
  const refresh = () => {
    let active = 0,
      changed = 0,
      visible = 0;
    const selected = filter?.value || 'toutes';
    const counts = { verifier: 0, connaitre: 0, stable: 0 };
    for (const el of valid) {
      const prior = win.localStorage.getItem(key(el));
      const watching = prior !== null;
      const info = watching
        ? changeDetails(
            prior,
            el.dataset.state,
            el.dataset.watchKind === 'radar',
          )
        : null;
      const label = info ? niveaux[info.niveau] + ' · ' + info.label : '';
      const button = el.querySelector('[data-watch-action]');
      const read = el.querySelector('[data-watch-read]');
      const note = el.querySelector('[data-watch-note]');
      if (watching) active++;
      if (info) {
        counts[info.niveau]++;
        changed++;
      }
      if (list) {
        el.hidden =
          !watching || (selected !== 'toutes' && selected !== info?.niveau);
        if (!el.hidden) visible++;
        el.dataset.niveau = info?.niveau ?? '';
        const answer = el.querySelector('[data-watch-answer]');
        const more = el.querySelector('[data-watch-more]');
        answer.hidden = more.hidden = !info;
        if (info) {
          const cible = el.dataset.sections?.split(' ').includes(info.cible)
            ? info.cible
            : 'verification';
          more.hash = cible;
          more.textContent = {
            verification: 'Vérifier la formulation',
            vote: 'Lire les scrutins',
            parole: 'Voir les interventions',
            textes: 'Comparer les textes',
            mandat: 'Relire les critères',
            historique: 'Voir les versions',
          }[cible];
        }
      }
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
      options.hidden = !active;
      if (!active) filter.value = 'toutes';
      for (const [i, option] of [...filter.options].entries()) {
        const n = option.value === 'toutes' ? active : counts[option.value];
        option.textContent = labels[i] + ' (' + n + ')';
      }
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
            : '') +
          (active && !visible ? ' · Aucun changement pour ce filtre.' : '');
      if (clear) clear.hidden = !count;
      if (all) all.hidden = !changed || selected !== 'toutes';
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
  filter?.addEventListener('change', () => attempt(() => {}));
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
