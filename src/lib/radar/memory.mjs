import { classify } from './signal-model.mjs';
import { shiftDay } from './time.mjs';

export const milestones = {
  bascule: 'Bascule',
  confirmation: 'Confirmation',
  contradiction: 'Contradiction',
  incertitude: 'Incertitude',
};
export const statements = {
  all: 'Dans les deux premiers à chaque test',
  mixed: 'Dans les deux premiers selon la liste ou l’enquête',
  none: 'Hors des deux premiers à chaque test',
  unknown: 'Conclusion incertaine',
  absent: 'Aucun test sur la période',
};
const later = (x, y) => (x > y ? x : y);
export const reference = (doc, date) => later(doc.debut, shiftDay(date, -7));
const dayInRange = (doc, date) =>
  /^\d{4}-\d{2}-\d{2}$/.test(date) &&
  date >= doc.debut &&
  date <= doc.asOf &&
  Number.isFinite(Date.parse(date)) &&
  shiftDay(date, 0) === date;

export function readMemory(doc, hash) {
  if (hash.length > 400) return null;
  const params = new URLSearchParams(hash.replace(/^#/, ''));
  for (const [key, value] of params) {
    if (
      !['candidat', 'date', 'depuis', 'edition', 'ref'].includes(key) ||
      !value ||
      params.getAll(key).length !== 1
    )
      return null;
  }
  const { ref = '', edition = '' } = Object.fromEntries(params);
  if (edition && !/^[a-f0-9]{40}$/.test(edition)) return null;
  if (edition && edition !== doc.sourceCommit) return { obsolete: true };
  const item = ref && doc.journal.find((e) => e.id === ref);
  if (ref && !item) return null;
  const date = params.get('date') || item?.date || doc.asOf;
  if (!dayInRange(doc, date)) return null;
  const depuis = params.get('depuis') || reference(doc, date);
  if (!dayInRange(doc, depuis) || depuis > date) return null;
  const candidat =
    params.get('candidat') ||
    item?.candidat ||
    doc.journal.find((j) => j.date <= date && j.type === 'bascule')?.candidat ||
    doc.candidats[0]?.id;
  if (!doc.candidats.some((c) => c.id === candidat)) return null;
  if (item && (item.candidat !== candidat || item.date !== date)) return null;
  return { candidat, date, depuis, ref };
}

export const memoryLink = ({ candidat, date, depuis, ref }, edition = '') =>
  '/radar/memoire/#' +
  new URLSearchParams({
    candidat,
    date,
    ...(depuis ? { depuis } : {}),
    ...(ref ? { ref } : {}),
    ...(edition ? { edition } : {}),
  });

export function forCandidate(doc, candidat) {
  return doc.preuves.flatMap((proof) => {
    const score = proof.resultats.find((s) => s.id === candidat);
    return score
      ? [{ proof, score, results: [{ id: candidat, topTwo: score.qualifie }] }]
      : [];
  });
}

// Publications known by the selected day, with fieldwork ending in
// the last 30 civil days. No individual can inherit a combined option.
export function snapshot(rows, candidat, date) {
  const debut = shiftDay(date, -29);
  const included = rows.filter(
    ({ proof: p }) => p.publication <= date && p.fin >= debut && p.fin <= date,
  );
  return {
    ...classify(included, candidat),
    date,
    debut,
    rows: included,
    surveys: new Set(included.map((r) => r.proof.enquete)).size,
  };
}
export function compareDays(a, b) {
  const missing = (x, y) =>
    x.rows.filter((r) => !y.rows.some((s) => s.proof.id === r.proof.id));
  return { added: missing(b, a), removed: missing(a, b) };
}

// The daily conclusion can change only at publication or expiry. Preserve
// both operations on a single day and avoid attributing expiry to a poll.
export function changesThrough(rows, candidat, date) {
  const dates = new Set();
  for (const { proof: p } of rows) {
    const end = shiftDay(p.fin, 30);
    if (p.publication >= end) continue;
    if (p.publication <= date) dates.add(p.publication);
    if (end <= date) dates.add(end);
  }
  const changes = [];
  for (const day of [...dates].sort()) {
    const current = snapshot(rows, candidat, day);
    const before = snapshot(rows, candidat, shiftDay(day, -1));
    if (current.status !== before.status)
      changes.push({
        date: day,
        status: current.status,
        ...compareDays(before, current),
      });
  }
  return changes.reverse();
}

export function timeline(doc, candidat, end) {
  const rows = forCandidate(doc, candidat);
  const start = later(shiftDay(end, -89), doc.debut);
  const days = [];
  for (let day = start; day <= end; day = shiftDay(day, 1))
    days.push(snapshot(rows, candidat, day));
  return days;
}

// Equal calendar intervals. Heights are counts of tests, never percentages.
export function chart(days) {
  const unit = 900 / days.length;
  const maximum = Math.max(0, ...days.map((d) => d.total));
  const y = (value) => +(175 - (value * 160) / Math.max(1, maximum)).toFixed(2);
  const x = (index) => +((index + 0.5) * unit).toFixed(2);
  const area = (count) =>
    'M0 175' +
    days
      .map((d, i) => 'V' + y(count(d)) + 'H' + +((i + 1) * unit).toFixed(2))
      .join('') +
    'V175Z';
  return {
    maximum,
    x,
    y,
    unit,
    paths: [
      area((d) => d.total),
      area((d) => d.no + d.yes),
      area((d) => d.yes),
    ],
  };
}
