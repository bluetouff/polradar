import { scoreOf, points } from './exploration.mjs';

export const fields = [
  ['population', 'Population interrogée'],
  ['recueil', 'Mode de recueil'],
  ['base', 'Base de calcul'],
  ['question', 'Question posée'],
  ['scenario', 'Hypothèse testée'],
];
export const fieldText = (value) =>
  value?.normalize('NFC').trim().replace(/\s+/gu, ' ') || '';
const formatter = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2 });
export const percent = (s) =>
  s?.below != null
    ? 'Moins de ' + formatter.format(s.below) + ' %'
    : s?.value == null
      ? 'Non publié'
      : formatter.format(s.value) + ' %';
export const pts = (n) =>
  (n > 0 ? '+' : '') +
  formatter.format(n) +
  (Math.abs(n) > 1 ? ' points' : ' point');
export const rankText = (s, row) =>
  s?.rank == null
    ? 'rang indéterminé'
    : s.rank +
      (s.rank === 1 ? 'ᵉʳ' : 'ᵉ') +
      (row.results.some((t) => s.id !== t.id && t.rank === s.rank)
        ? ' ex æquo'
        : '');
export const formatDay = (d) => d.split('-').reverse().join('/');
export const seriesUrl = (id, edition) =>
  '/radar/evolutions/#' +
  new URLSearchParams({
    vue: 'series',
    ref: id,
    ...(edition ? { edition } : {}),
  });

export function selection(data, hash) {
  if (hash.length > 400) return null;
  const p = new URLSearchParams(hash.replace(/^#/, ''));
  if (p.get('vue') !== 'series') return null;
  for (const [key, value] of p) {
    if (
      !['vue', 'candidat', 'ref', 'edition'].includes(key) ||
      !value ||
      p.getAll(key).length !== 1
    )
      return null;
  }
  if (p.has('edition') && p.get('edition') !== data.sourceCommit) return null;
  return (
    data.fiches.find(
      (f) =>
        (!p.has('ref') || p.get('ref') === f.id) &&
        (!p.has('candidat') || f.candidats.includes(p.get('candidat'))),
    ) ?? null
  );
}

export function differences(a, b) {
  return fields.map(([key, label]) => {
    const left = fieldText(a[key]),
      right = fieldText(b[key]);
    return {
      key,
      label,
      status:
        !left || !right
          ? 'Non renseigné'
          : left === right
            ? 'Identique'
            : 'Texte différent',
    };
  });
}

export function reviewContext(doc) {
  const proofs = new Map(doc.proofs.map((p) => [p.id, p]));
  const names = new Map(doc.people.map((p) => [p.id, p.name]));
  const label = (id) => names.get(id);
  const rows = (f) => f.preuves.map((id) => proofs.get(id));
  const trends = doc.fiches.filter((f) => f.theme === 'tendance');
  const groups = doc.fiches.filter((f) => f.theme === 'genealogie');
  const questions = doc.fiches.filter((f) => f.theme === 'questionnaires');
  const comparison = (a, b) =>
    questions.find(
      (f) => f.preuves.includes(a) && f.preuves.includes(b) && a !== b,
    );
  const observations = (group) =>
    rows(group).map((row, i) => {
      const person = group.people[i];
      return { row, person, s: scoreOf(row, person), group };
    });
  const family = (group) =>
    groups.filter((f) => f.family === group.family).flatMap(observations);
  // When two different options each placed second, show the earliest such
  // pair in separate surveys. A family resemblance never licenses a delta.
  function example(group) {
    const list = family(group).reverse();
    const seconds = list.filter((o) => o.s.rank === 2 && o.s.topTwo === true);
    const first = seconds[0];
    const next = seconds.find(
      (o) => o.person !== first.person && o.group !== first.group,
    );
    if (next) return comparison(first.row.id, next.row.id);
    return list.length < 2
      ? null
      : comparison(list[0].row.id, list.at(-1).row.id);
  }
  const options = (trend) => {
    const [a, b] = rows(trend);
    return trends
      .filter((f) => f.preuves[0] === a.id && f.preuves[1] === b.id)
      .map((f) => {
        const person = f.candidats[0],
          left = scoreOf(a, person),
          right = scoreOf(b, person);
        return {
          id: f.id,
          name: label(person),
          left,
          right,
          change: points(left.value, right.value),
        };
      })
      .sort((x, y) => y.right.value - x.right.value);
  };
  return {
    doc,
    label,
    rows,
    trends,
    groups,
    questions,
    comparison,
    family,
    example,
    options,
  };
}
