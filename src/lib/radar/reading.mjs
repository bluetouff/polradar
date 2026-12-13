import { combined } from './exploration.mjs';

export const views = ['mouvements', 'comparaisons', 'configurations'];
export const families = {
  mouvements: [
    ['evolution', 'Deux vagues'],
    ['configuration', 'Deux listes d’une enquête'],
    ['indetermine', 'Évolution indéterminée'],
  ],
  comparaisons: [
    ['instituts', 'Entre instituts'],
    ['vagues', 'Vagues comparables'],
    ['options', 'Dans une enquête'],
    ['sansSerie', 'Sans série attestée'],
  ],
  configurations: [
    ['toutes', 'Toutes les listes'],
    ['repetees', 'Plusieurs enquêtes'],
    ['unique', 'Une seule enquête'],
  ],
};
export const family = (vue, line) =>
  vue === 'mouvements'
    ? line.etat
    : vue === 'comparaisons'
      ? line.mode
      : line.enquetes > 1
        ? 'repetees'
        : 'unique';
export const namesOf = (doc) =>
  new Map(doc.candidats.map((c) => [c.id, c.nom]));
export const fmt = (n) => n.toLocaleString('fr-FR');
export const scoreText = (s) =>
  s.sous != null
    ? '< ' + fmt(s.sous) + ' %'
    : s.score == null
      ? 'Non publié'
      : fmt(s.score) + ' %';
export const deltaText = (n) =>
  n == null
    ? 'Indéterminé'
    : (n > 0 ? '+' : '') + fmt(n) + (Math.abs(n) > 1 ? ' points' : ' point');
export const rowLabel = (s) =>
  s.qualifie === true
    ? 'Dans les deux premiers'
    : s.qualifie === false
      ? 'Hors des deux premiers'
      : 'Rang indéterminé';
export const hash = (vue, values = {}) =>
  '#' +
  new URLSearchParams([
    ['vue', vue],
    ...Object.entries(values).filter(([, v]) => v),
  ]);

// Fragment selections never go to the server. An old or malformed citation
// must not silently open the latest example as if it were the same result.
export function readSelection(doc, fragment) {
  const value = fragment.replace(/^#/, '');
  if (value.length > 600) return null;
  const params = new URLSearchParams(
    views.includes(value) ? 'vue=' + value : value,
  );
  const keys = ['vue', 'candidat', 'ref', 'famille', 'pivot', 'edition'];
  for (const [k, v] of params)
    if (!keys.includes(k) || !v || params.getAll(k).length !== 1) return null;
  const {
    vue = 'mouvements',
    ref = '',
    candidat = '',
    famille = '',
    edition = '',
    pivot = '',
  } = Object.fromEntries(params);
  if (!views.includes(vue) || (edition && !/^[a-f0-9]{40}$/.test(edition)))
    return null;
  if (edition && edition !== doc.sourceCommit) return { obsolete: true, vue };
  const known = (id) =>
    id !== combined &&
    doc.candidats.some((c) => c.id === id) &&
    doc.preuves.some((e) => e.dansFenetre && e.liste.includes(id));
  if (
    (candidat && !known(candidat)) ||
    (pivot && (!known(pivot) || vue !== 'configurations')) ||
    (famille && !families[vue].some(([k]) => k === famille))
  )
    return null;
  const line = ref ? doc[vue].find((r) => r.id === ref) : null;
  if (
    ref &&
    (!line ||
      (candidat && !line.candidats.includes(candidat)) ||
      (famille && famille !== 'toutes' && famille !== family(vue, line)))
  )
    return null;
  const person = candidat || line?.candidat || '';
  if (pivot && pivot === person) return null;
  return {
    vue,
    ref,
    candidat: person,
    famille: famille || (line ? family(vue, line) : ''),
    pivot,
  };
}

// Each pivot is counted independently. A combined Le Pen/Bardella entry
// does not prove that either person was present or absent.
export function pivotGroups(rows, pivot) {
  const ambiguous = ['lepen', 'bardella'].includes(pivot);
  const groups = { avec: [], sans: [], incertain: [] };
  for (const line of rows) {
    if (line.avec.includes(pivot)) groups.avec.push(line);
    else if (ambiguous && line.avec.includes(combined))
      groups.incertain.push(line);
    else groups.sans.push(line);
  }
  return groups;
}
export function countTests(rows) {
  const oui = rows.reduce((n, r) => n + r.oui, 0);
  const non = rows.reduce((n, r) => n + r.non, 0);
  const incertain = rows.reduce((n, r) => n + r.indetermines, 0);
  return { oui, non, incertain, total: oui + non + incertain };
}
