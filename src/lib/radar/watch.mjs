import { findRows, scoreOf } from './exploration.mjs';
import { watchKey } from './watch-key.mjs';

export const watchModes = ['scenarios', 'candidat', 'liste', 'variation'];
export function watchItems(data, rule) {
  const { mode, id, avec, sans, tour, institut } = rule;
  const index = new Map(data.rows.map((row) => [row.id, row]));
  if (mode === 'variation')
    return data.changes.flatMap((c) => {
      const a = index.get(c.aId),
        b = index.get(c.bId);
      if (c.id !== id || Math.abs(c.delta) <= 2 || !a || !b) return [];
      return [{ row: b, previous: a, change: c, key: 'v' + a.stamp + b.stamp }];
    });
  if (mode === 'liste')
    return data.pairs.flatMap((p) => {
      const a = index.get(p.aId),
        b = index.get(p.bId);
      return p.removed.includes(id) || p.added.includes(id)
        ? [{ row: b, pair: p, key: 'p' + a.stamp + b.stamp }]
        : [];
    });
  const rows =
    mode === 'candidat'
      ? data.rows.filter((r) => scoreOf(r, id))
      : findRows(data.rows, { avec, sans, tour, institut })
          .filter((c) => c.distance === 0)
          .map((c) => c.row);
  return rows.map((row) => ({ row, key: 'r' + row.stamp }));
}
export function readWatches(data) {
  const raw = localStorage.getItem(watchKey);
  if (!raw) return [];
  if (raw.length > 1000000) throw Error('Volume local incorrect');
  const entries = JSON.parse(raw);
  if (!Array.isArray(entries) || entries.length > 16)
    throw Error('Format local incorrect');
  const known = (id) => data.people.some((p) => p.id === id);
  const valid = (list) =>
    Array.isArray(list) && list.length <= 12 && list.every(known);
  return entries.map(({ rule, seen, at }) => {
    const { mode, id, avec, sans, tour, institut } = rule;
    if (
      !watchModes.includes(mode) ||
      !Number.isFinite(at) ||
      !Array.isArray(seen) ||
      seen.length > 4096 ||
      seen.some(
        (s) => typeof s !== 'string' || !/^[rvp][a-f0-9]{20,40}$/.test(s),
      ) ||
      (mode === 'scenarios'
        ? !valid(avec) ||
          !valid(sans) ||
          !['premier', 'second'].includes(tour) ||
          (institut !== '' && !data.rows.some((r) => r.institute === institut))
        : !known(id))
    )
      throw Error('Veille incorrecte');
    return {
      rule:
        mode === 'scenarios'
          ? { mode, avec, sans, tour, institut }
          : { mode, id },
      seen,
      at,
    };
  });
}
export function markSeen(data, rule) {
  return {
    rule,
    seen: watchItems(data, rule).map((item) => item.key),
    at: Date.now(),
  };
}
export function saveWatches(entries) {
  if (entries.length > 16) throw Error('Limite de veille');
  const json = JSON.stringify(entries);
  if (json.length > 1000000) throw Error('Volume local incorrect');
  if (entries.length) localStorage.setItem(watchKey, json);
  else localStorage.removeItem(watchKey);
}
