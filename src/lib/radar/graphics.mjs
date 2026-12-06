const decimal = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2 });
const signed = new Intl.NumberFormat('fr-FR', {
  maximumFractionDigits: 2,
  signDisplay: 'exceptZero',
});

export const percent = (value) => decimal.format(value) + ' %';
export const points = (value) => signed.format(value).replace('-', '−') + ' pt';

export function reading(value, status, threshold) {
  if (value !== null) return percent(value);
  if (status === 'non-teste') return 'Non testé';
  return threshold === null ? 'Non publié' : '< ' + percent(threshold);
}

export function comparisonScale(pairs) {
  const maximum = Math.max(
    0,
    ...pairs.flatMap(({ results }) =>
      results.flatMap(({ a, b }) => [a ?? 0, b ?? 0]),
    ),
  );
  // The domain is fixed across all pairs of this edition and its exports.
  return Math.max(20, Math.ceil(maximum / 10) * 10);
}

export function orderedPairRows(rows) {
  return [...rows].sort(
    (a, b) =>
      Math.max(b.a ?? -1, b.b ?? -1) - Math.max(a.a ?? -1, a.b ?? -1) ||
      a.name.localeCompare(b.name, 'fr'),
  );
}

export function laneX(value, max) {
  return 8 + (224 * value) / max;
}

export function pairLane(row, max) {
  const a = row.a === null ? null : laneX(row.a, max);
  const b = row.b === null ? null : laneX(row.b, max);
  return { a, b };
}
