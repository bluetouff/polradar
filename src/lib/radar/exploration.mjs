const aliases = new Map([
  ['sonde-jordan-bardella', 'bardella'],
  ['sonde-olivier-faure', 'faure'],
  ['sonde-francois-hollande', 'hollande'],
]);
export const personId = (id) => aliases.get(id) ?? id;
export const combined = 'sonde-le-pen-ou-bardella';
export const points = (a, b) =>
  (Math.round(b * 100) - Math.round(a * 100)) / 100;

// A censored score has an open upper bound. Never assign a zero or
// break a tie at the second seat on the basis of the order in the PDF.
export function rankedResults(results, round) {
  const entries = results.map(({ id, percentage, below }) => ({
    id: personId(id),
    value: below == null ? percentage : null,
    below: below ?? null,
  }));
  if (new Set(entries.map((r) => r.id)).size !== entries.length)
    throw Error('Candidature en double');
  const exact = entries
    .filter((e) => e.value !== null)
    .sort((a, b) => b.value - a.value);
  const missing = entries.filter((e) => e.value === null);
  if (round !== 'premier') return exact.concat(missing);
  const known = (value) =>
    value != null && missing.every((m) => m.below !== null && m.below <= value);
  const second = known(exact[1]?.value) ? exact[1].value : null;
  return exact.concat(missing).map((e) => {
    const rank = known(e.value)
      ? 1 + exact.filter((x) => x.value > e.value).length
      : null;
    const gap =
      second == null || e.value == null ? null : points(second, e.value);
    // Even when a missing value prevents an exact rank, two strictly
    // higher published scores suffice to rule out either of the first seats.
    let topTwo = e.value != null && exact[1]?.value > e.value ? false : null;
    if (gap !== null) {
      if (gap < 0) topTwo = false;
      else if (gap > 0 || exact[2]?.value !== second) topTwo = true;
    }
    return { ...e, rank, gap, topTwo };
  });
}
export function findRows(
  rows,
  {
    tour = 'premier',
    institut = '',
    avec = [],
    sans = [],
    date = '',
    depuis = '',
  },
) {
  const eligible = rows.filter(
    (r) =>
      (!tour || tour === r.round) &&
      (!institut || institut === r.institute) &&
      (!date || r.published <= date) &&
      (!depuis || r.published >= depuis),
  );
  const choices = eligible.flatMap((row) => {
    const ids = new Set(row.results.map((s) => s.id));
    if (
      ids.has(combined) &&
      [...avec, ...sans].some((id) => id === 'lepen' || id === 'bardella')
    )
      return [];
    const missing = avec.filter((id) => !ids.has(id));
    const extra = sans.filter((id) => ids.has(id));
    return [{ row, missing, extra, distance: missing.length + extra.length }];
  });
  const min = choices.reduce((n, x) => Math.min(n, x.distance), Infinity);
  return choices.filter((x) => x.distance === min);
}
export const scoreOf = (row, id) => row.results.find((r) => r.id === id);
export function standings(rows, id) {
  const tested = rows.filter((r) => r.round === 'premier' && scoreOf(r, id));
  const ranks = tested
    .map((row) => scoreOf(row, id).rank)
    .filter((n) => n != null);
  const known = tested.filter((row) => scoreOf(row, id).topTwo != null);
  return {
    tested,
    known: known.length,
    top: known.filter((row) => scoreOf(row, id).topTwo).length,
    best: ranks.length ? Math.min(...ranks) : null,
    worst: ranks.length ? Math.max(...ranks) : null,
  };
}
export function changesFor(pairs, rows, id) {
  const byId = new Map(rows.map((r) => [r.id, r]));
  return pairs.filter((p) => {
    const a = byId.get(p.aId),
      b = byId.get(p.bId);
    if (!a || !b) return false;
    const left = scoreOf(a, id)?.topTwo,
      right = scoreOf(b, id)?.topTwo;
    return left != null && right != null && left !== right;
  });
}
export function matrix(pairs) {
  const counts = new Map();
  for (const p of pairs)
    for (const { id, delta } of p.deltas) {
      const row = counts.get(id) ?? { id, max: 0, count: 0, values: new Map() };
      row.max = Math.max(row.max, Math.abs(delta));
      row.count++;
      row.values.set(p.id, delta);
      counts.set(id, row);
    }
  return [...counts.values()].sort(
    (a, b) => b.max - a.max || b.count - a.count || a.id.localeCompare(b.id),
  );
}
export function archiveAt(archives, day) {
  return archives.find((a) => a.available <= day && a.asOf <= day);
}
