import {
  forCandidate,
  snapshot,
  compareDays,
  changesThrough,
  readMemory,
  reference,
} from './memory.mjs';
import { shiftDay } from './time.mjs';
import { classify } from './signal-model.mjs';

export const headings = {
  sorties: 'Sorties de période',
  publications: 'Nouveaux tests',
  mixte: 'Renouvellement des tests',
  inchange: 'Même sélection',
};
const dayFormat = new Intl.DateTimeFormat('fr-FR', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
});
export const day = (date) => dayFormat.format(new Date(date + 'T12:00:00Z'));
export const plural = (n, name) => n + ' ' + name + (n > 1 ? 's' : '');
export const ratio = (s) =>
  s.total ? s.yes + ' sur ' + s.total : 'Aucun test';
export const summary = (s) =>
  s.total
    ? [
        s.yes + ' dans les deux premiers',
        s.no + ' au-delà',
        s.unresolved + ' indéterminé' + (s.unresolved > 1 ? 's' : ''),
      ].join(', ')
    : 'Aucun test';
export const path = ({ candidat, depuis, date }, edition = '') =>
  '/radar/evolutions/#' +
  new URLSearchParams({
    vue: 'variations',
    candidat,
    depuis,
    date,
    ...(edition ? { edition } : {}),
  });

export function selection(doc, hash, initial) {
  if (hash.length > 400) return null;
  const p = new URLSearchParams(hash.replace(/^#/, ''));
  if (
    [...p].some(
      ([key, value]) =>
        !['vue', 'candidat', 'date', 'depuis', 'edition'].includes(key) ||
        p.getAll(key).length !== 1 ||
        !value,
    )
  )
    return null;
  if (p.has('vue') && p.get('vue') !== 'variations') return null;
  p.delete('vue');
  if (
    !p.has('candidat') &&
    !p.has('date') &&
    !p.has('depuis') &&
    !p.has('edition')
  )
    return initial;
  if (!p.has('candidat')) return null;
  return readMemory(doc, p.toString());
}

function explain(name, before, after, out, incoming) {
  if (!before.total && !after.total)
    return 'Aucun test pour ' + name + ' aux deux dates.';
  if (!after.total)
    return 'Plus aucun test de ' + name + ' dans les 30 jours retenus.';
  if (!before.total)
    return name + ' apparaît dans la seconde période uniquement.';
  if (!out.total && !incoming.total)
    return 'Les deux dates retiennent les mêmes tests pour ' + name + '.';
  if (!incoming.total) {
    if (before.yes === 1 && !after.yes)
      return (
        'Le seul test qui plaçait ' +
        name +
        ' parmi les deux premiers sort de la période.'
      );
    if (before.no === 1 && !after.no)
      return (
        'Le seul test qui plaçait ' +
        name +
        ' hors des deux premiers sort de la période.'
      );
    return (
      'Pour ' + name + ', seul le déplacement de la période modifie le bilan.'
    );
  }
  if (!out.total && !before.yes && incoming.yes === 1)
    return 'Un nouveau test place ' + name + ' parmi les deux premiers.';
  if (!out.total && !before.no && incoming.no === 1)
    return 'Un nouveau test place ' + name + ' hors des deux premiers.';
  const diff = after.yes - before.yes;
  if (!after.yes && !before.yes)
    return (
      'Aucun test ne place ' +
      name +
      ' parmi les deux premiers de façon certaine aux deux dates.'
    );
  if (diff === 0)
    return (
      'Autant de tests placent ' +
      name +
      ' parmi les deux premiers aux deux dates.'
    );
  return (
    plural(Math.abs(diff), 'test') +
    ' de ' +
    (diff > 0 ? 'plus' : 'moins') +
    ' ' +
    (Math.abs(diff) > 1 ? 'placent ' : 'place ') +
    name +
    ' parmi les deux premiers.'
  );
}
function detail(before, after, out, added, kept) {
  const n = kept.total;
  const common =
    n > 1
      ? n + ' tests sont communs aux deux dates. '
      : n
        ? 'Un test est commun aux deux dates. '
        : '';
  if (!out.total && !added.total)
    return before.total
      ? 'Le comptage reste identique aux deux dates.'
      : 'L’absence de mesure ne renseigne pas sur le classement.';
  if (!added.total) return common + 'Aucun nouveau test dans le second bilan.';
  if (!out.total)
    return (
      common +
      plural(added.total, 'test') +
      ' dans ' +
      plural(added.surveys, 'enquête') +
      '.'
    );
  const difference = after.yes - before.yes;
  const share = after.yes * before.total - before.yes * after.total;
  if (difference * share < 0)
    return (
      common +
      'La part des tests avec une place dans les deux premiers ' +
      (share < 0 ? 'diminue.' : 'augmente.')
    );
  return (
    common +
    plural(out.total, 'sortie') +
    ' et ' +
    plural(added.total, 'ajout') +
    ' entre les deux bilans.'
  );
}
function group(rows, id) {
  return {
    ...classify(rows, id),
    surveys: new Set(rows.map((r) => r.proof.enquete)).size,
    rows,
  };
}

// Only tests retained on the selected day may enter this conditional calendar.
// A later publication is never used, even when it is already in the corpus.
export function calendar(current, id) {
  const dates = [
    ...new Set(current.rows.map((r) => shiftDay(r.proof.fin, 30))),
  ].sort();
  let prev = current;
  return dates.map((date) => {
    const after = snapshot(current.rows, id, date);
    const removed = group(compareDays(prev, after).removed, id);
    const changed = prev.status !== after.status;
    prev = after;
    return { date, removed, after, changed };
  });
}
export function variation(doc, query) {
  const { candidat: id, depuis, date } = query;
  const name = doc.candidats.find((c) => c.id === id).nom;
  const rows = forCandidate(doc, id);
  const a = snapshot(rows, id, depuis),
    b = snapshot(rows, id, date);
  const { added, removed } = compareDays(a, b);
  const kept = group(
    a.rows.filter((r) => !removed.includes(r)),
    id,
  );
  const out = group(removed, id),
    incoming = group(added, id);
  const other = rows.filter(
    ({ proof: p }) =>
      p.publication > depuis && p.publication <= date && p.fin < b.debut,
  );
  const late = other.filter(
    ({ proof: p }) => p.publication >= shiftDay(p.fin, 30),
  );
  const transient = other.filter((r) => !late.includes(r));
  const cause = added.length
    ? removed.length
      ? 'mixte'
      : 'publications'
    : removed.length
      ? 'sorties'
      : 'inchange';
  return {
    id,
    name,
    a,
    b,
    cause,
    late,
    transient,
    kept,
    out,
    incoming,
    groups: Object.entries({
      Sortis: out,
      Conservés: kept,
      Nouveaux: incoming,
    }),
    title: explain(name, a, b, out, incoming),
    detail: detail(a, b, out, incoming, kept),
    calendar: calendar(b, id),
  };
}

// Pick real examples by rule, independently of names. Prefer the smallest change, then the largest
// continuing coverage when two conclusions change on the same day.
export function examples(doc) {
  const starts = doc.candidats.map(({ id: candidat }) => {
    const rows = forCandidate(doc, candidat);
    const date = doc.asOf,
      depuis = reference(doc, date);
    const b = snapshot(rows, candidat, date),
      a = snapshot(rows, candidat, depuis);
    const { added, removed } = compareDays(a, b);
    return {
      candidat,
      date,
      depuis,
      n: b.total,
      opposed: (b.yes - a.yes) * (b.yes * a.total - a.yes * b.total) < 0,
      mixed: added.length && removed.length,
      changes: changesThrough(rows, candidat, date)
        .filter(
          (c) =>
            c.date > doc.debut &&
            c.status !== 'absent' &&
            !!c.added.length !== !!c.removed.length,
        )
        .map((c) => ({
          date: c.date,
          depuis: shiftDay(c.date, -1),
          candidat,
          entry: !!c.added.length,
          moves: c.added.length + c.removed.length,
          n: snapshot(rows, candidat, c.date).total - c.added.length,
        }))
        .filter((c) => c.n > 0),
    };
  });
  const changes = starts
    .flatMap((s) => s.changes)
    .sort(
      (a, b) =>
        b.date.localeCompare(a.date) ||
        a.moves - b.moves ||
        b.n - a.n ||
        a.candidat.localeCompare(b.candidat),
    );
  const week = starts.sort(
    (a, b) =>
      Number(b.opposed) - Number(a.opposed) ||
      b.n - a.n ||
      a.candidat.localeCompare(b.candidat),
  );
  const picks = [
    changes.find((c) => !c.entry),
    changes.find((c) => c.entry),
    week.find((s) => s.mixed) ?? week[0],
  ].filter(Boolean);
  return picks.map(({ candidat, date, depuis }) => ({
    candidat,
    date,
    depuis,
  }));
}

// A step is one calendar day, regardless of the number of surveys on that day.
// Coordinates leave room inside the viewBox for the strokes and selected dot.
export function staircase(current, steps) {
  if (!current.total) return null;
  const start = Date.parse(current.date);
  const x = (date) => 5 + 13 * ((Date.parse(date) - start) / 86400000);
  const y = (total) => 95 - Math.round((88 * total) / current.total);
  const line =
    'M5 7' +
    steps.map((s) => 'H' + x(s.date) + 'V' + y(s.after.total)).join('') +
    'H395';
  return {
    line,
    fill: line + 'H5Z',
    end: shiftDay(current.date, 30),
    points: steps.map((s) => ({ x: x(s.date), y: y(s.after.total) })),
  };
}
