import { isDeepStrictEqual } from 'node:util';
import { decimalDifference } from './economy.mjs';

const scope = ({ dataset, frequency, unit, filters }) => [
  dataset,
  frequency,
  unit,
  filters,
];

export function sameEconomyScope(a, b) {
  return isDeepStrictEqual(scope(a), scope(b));
}

function periodEnd(period) {
  const [year, part = '12'] = period.split('-');
  return (
    Number(year) * 12 +
    (part.startsWith('Q') ? Number(part[1]) * 3 : Number(part))
  );
}

export function compareEconomySnapshots(previous, current) {
  const previousDefinitions = new Map(
    previous.config.map((row) => [row.id, row]),
  );
  const previousSeries = new Map(
    previous.snapshot.series.map((row) => [row.id, row.observations]),
  );
  const firstYear = Math.max(previous.snapshot.since, current.snapshot.since);
  const changes = [];
  let differentScope = previous.config.filter(
    ({ id }) => !current.config.some((row) => row.id === id),
  ).length;

  for (const definition of current.config) {
    const { id } = definition;
    const previousDefinition = previousDefinitions.get(id);
    if (
      !previousDefinition ||
      !sameEconomyScope(previousDefinition, definition)
    ) {
      differentScope++;
      continue;
    }
    const before = new Map(
      previousSeries
        .get(id)
        .map(([period, value, flag]) => [period, { value, flag }]),
    );
    const after = new Map(
      current.snapshot.series
        .find((row) => row.id === id)
        .observations.map(([period, value, flag]) => [period, { value, flag }]),
    );
    for (const period of new Set([...after.keys(), ...before.keys()])) {
      if (Number(period.slice(0, 4)) < firstYear) continue;
      const old = before.get(period);
      const next = after.get(period);
      if (old?.value == null && next?.value == null) continue;
      let kind;
      if (old?.value == null) kind = 'new';
      else if (next?.value == null) kind = 'unavailable';
      else if (!/^0(?:\.0+)?$/.test(decimalDifference(next.value, old.value)))
        kind = 'value';
      else if (
        old.flag.trim().replace(/ +/g, ' ') !==
        next.flag.trim().replace(/ +/g, ' ')
      )
        kind = 'status';
      if (kind) changes.push({ definition, period, old, next, kind });
    }
  }

  changes.sort((a, b) => periodEnd(b.period) - periodEnd(a.period));
  return { changes, differentScope };
}

function* economyComparisons(current, history) {
  let later = current;
  for (const earlier of history) {
    const earlierTime = Date.parse(earlier.snapshot.collectedAt);
    const laterTime = Date.parse(later.snapshot.collectedAt);
    if (earlierTime > laterTime) {
      yield null;
      return;
    }
    const { changes, differentScope } = compareEconomySnapshots(earlier, later);
    if (earlierTime === laterTime) {
      if (changes.length || differentScope) {
        yield null;
        return;
      }
      continue;
    }
    yield {
      before: earlier.snapshot.collectedAt,
      after: later.snapshot.collectedAt,
      changes,
      differentScope,
    };
    later = earlier;
  }
}

export function latestEconomyChanges(current, history) {
  let first;
  for (const comparison of economyComparisons(current, history)) {
    if (!comparison) return null;
    if (comparison.changes.length || comparison.differentScope)
      return comparison;
    first = comparison.before;
  }
  return first
    ? {
        before: first,
        after: current.snapshot.collectedAt,
        changes: [],
        differentScope: 0,
      }
    : null;
}

export function economyRevisionHistory(current, history) {
  const revisions = [];
  let first;
  for (const comparison of economyComparisons(current, history)) {
    if (!comparison) break;
    first = comparison.before;
    for (const change of comparison.changes) {
      if (change.kind !== 'new')
        revisions.push({ ...change, collectedAt: comparison.after });
    }
  }
  return first
    ? { first, latest: current.snapshot.collectedAt, revisions }
    : null;
}
