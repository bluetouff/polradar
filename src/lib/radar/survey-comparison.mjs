// Compare published, exact values only. A missing candidacy, an unpublished
// percentage and an upper bound are three different reasons to omit a gap.
/** @param {ReturnType<typeof import('./polls.mjs').scenarioPairs>[number]['results']} results */
export function pairDifferences(results) {
  const exact = results.filter(
    /** @returns {row is typeof row & {a:number, b:number, delta:number}} */
    (row) =>
      row.aStatus === 'exact' &&
      row.bStatus === 'exact' &&
      Number.isFinite(row.a) &&
      Number.isFinite(row.b) &&
      Number.isFinite(row.delta),
  );
  return exact.sort(
    (left, right) =>
      Math.abs(right.delta) - Math.abs(left.delta) ||
      left.name.localeCompare(right.name, 'fr'),
  );
}

/** @param {ReturnType<typeof import('./polls.mjs').scenarioPairs>[number]} pair */
export function listChanges(pair) {
  const exclusive = pair.removed.length + pair.added.length;
  const single = exclusive === 1 ? (pair.removed[0] ?? pair.added[0]) : null;
  const side = (/** @type {'a' | 'b'} */ key) => {
    const status = key === 'a' ? 'aStatus' : 'bStatus';
    const other = key === 'a' ? 'bStatus' : 'aStatus';
    const tested = pair.results.filter((r) => r[status] !== 'non-teste');
    const only = tested
      .filter((r) => r[other] === 'non-teste')
      .sort(
        (a, b) =>
          (b[key] ?? -1) - (a[key] ?? -1) || a.name.localeCompare(b.name, 'fr'),
      )
      .map((r) => r.name);
    return { count: tested.length, only };
  };
  return { single, sides: [side('a'), side('b')] };
}
