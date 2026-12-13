export const states = {
  confirme: 'Signal confirmé',
  inverse: 'Signal inversé',
  'non-confirme': 'Retour au niveau initial',
  indetermine: 'Résultat indéterminé',
  isole: 'Aucune vague suivante',
};

export const verdicts = {
  verifie: 'Vérifiée',
  contredit: 'Contredite',
  indetermine: 'Indéterminée',
  absent: 'Aucun test',
};

export const causes = {
  publication: 'Nouveaux tests',
  expiration: 'Sorties de période uniquement',
  mixte: 'Ajouts et sorties de période',
};

export const claimTitles = {
  toujours: 'Toujours dans les deux premiers',
  parfois: 'Au moins une fois dans les deux premiers',
  jamais: 'Jamais dans les deux premiers',
};

export const day = (date) => date.split('-').reverse().join('/');
export const days = (n) => n + (n > 1 ? ' jours' : ' jour');
export const rank = (v) =>
  v == null ? 'Rang incertain' : v + (v === 1 ? 'ᵉʳ' : 'ᵉ');
export const score = (v) => v.toLocaleString('fr-FR') + ' %';

export function position(w) {
  if (w.rang === 2 && w.parmiDeux == null) return '2ᵉ ex æquo';
  if (w.rang != null) return rank(w.rang);
  return w.parmiDeux === false
    ? 'Hors des deux premiers'
    : w.parmiDeux === true
      ? 'Dans les deux premiers'
      : 'Rang incertain';
}

export function historyCounts({ oui, non, indetermines }) {
  const count = oui + non + indetermines;
  if (!count) return 'Aucun test sur 30 jours';
  const unit = count > 1 ? ' tests' : ' test';
  return (
    oui +
    ' sur ' +
    count +
    unit +
    ' dans les deux premiers' +
    (indetermines
      ? ', ' +
        indetermines +
        (indetermines > 1 ? ' indéterminés' : ' indéterminé')
      : '')
  );
}

export function linkDuree(ref, edition = '') {
  return (
    '/radar/evolutions/#' +
    new URLSearchParams({ vue: 'duree', ref, ...(edition ? { edition } : {}) })
  );
}

export function readDuree(doc, hash) {
  if (!hash || hash.length > 400) return null;
  const params = new URLSearchParams(hash.replace(/^#/, ''));
  for (const [k, v] of params) {
    if (
      !['vue', 'candidat', 'ref', 'edition'].includes(k) ||
      !v ||
      params.getAll(k).length !== 1
    )
      return null;
  }
  const { vue, candidat, ref, edition } = Object.fromEntries(params);
  if (
    vue !== 'duree' ||
    (edition &&
      (edition !== doc.sourceCommit || !/^[a-f0-9]{40}$/.test(edition)))
  )
    return null;
  const signal = ref && doc.signaux.find((s) => s.id === ref);
  const event = ref && doc.historique.find((e) => e.id === ref);
  const item = signal || event;
  if (ref && (!item || (candidat && candidat !== item.candidat))) return null;
  const person = candidat || item?.candidat || doc.defaut;
  if (!doc.candidats.some((c) => c.id === person)) return null;
  return { person, signal, event };
}
