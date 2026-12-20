import { combined, scoreOf } from './exploration.mjs';
import { shiftDay } from './time.mjs';

export const windows = [1, 7, 30, 90];
export const types = {
  entree: 'Entrée dans les deux premiers',
  sortie: 'Sortie des deux premiers',
  ordre: 'Changement de rang',
  variation: 'Variation du score',
  liste: 'Bascule selon la liste',
  duel: 'Premier duel recensé',
  convergence: 'Convergence',
};
export const dateLabel = (day) => day.slice(8) + '/' + day.slice(5, 7);
export const sign = (value) =>
  (value > 0 ? '+' : '') + value.toLocaleString('fr-FR') + ' pt';
export const periodStart = (asOf, days) => shiftDay(asOf, 1 - days);
export const byDate = (a, b) =>
  b.published.localeCompare(a.published) ||
  b.end.localeCompare(a.end) ||
  a.id.localeCompare(b.id);

export function classify(rows, id) {
  const values = rows.map((r) => scoreOf(r, id)).filter(Boolean);
  const yes = values.filter((s) => s.topTwo === true).length;
  const no = values.filter((s) => s.topTwo === false).length;
  const unresolved = values.length - yes - no;
  /** @type {'absent' | 'mixed' | 'unknown' | 'all' | 'none'} */
  const status = !values.length
    ? 'absent'
    : yes && no
      ? 'mixed'
      : unresolved
        ? 'unknown'
        : yes
          ? 'all'
          : 'none';
  return { status, yes, no, unresolved, total: values.length };
}
// A place is counted once per scenario, including when its holder cannot
// be identified. A tie for first leaves neither place uniquely assigned.
/**
 * @param {Array<{results: Array<{id: string, rank: number | null}>}>} rows
 */
export function firstRoundPlaces(rows) {
  return [1, 2].map((rank) => {
    const counts = new Map();
    for (const { results } of rows) {
      const winners = results.filter((r) => r.rank === rank);
      const tied =
        winners.length > 1 ||
        (rank === 2 && results.filter((r) => r.rank === 1).length > 1);
      const id = tied ? null : (winners[0]?.id ?? null);
      const key = id ?? tied;
      const entry = counts.get(key) ?? { id, tied, count: 0 };
      entry.count++;
      counts.set(key, entry);
    }
    return [...counts.values()].sort(
      (a, b) =>
        Number(!a.id) - Number(!b.id) ||
        b.count - a.count ||
        (a.id ?? '').localeCompare(b.id ?? '') ||
        Number(b.tied) - Number(a.tied),
    );
  });
}

export function cellText({ total, yes, unresolved }, en = false) {
  if (!total) return en ? 'Not listed' : 'Hors liste';
  if (total === unresolved) return en ? 'Unclear' : 'Incertain';
  const confirmed = en ? String(yes) : yes + ' fois';
  const range = yes + (en ? '–' : ' à ') + (yes + unresolved);
  return (unresolved ? range : confirmed) + (en ? ' of ' : ' sur ') + total;
}

export function uncertainText({ unresolved, total }, en = false) {
  if (!unresolved) return '';
  if (unresolved === total)
    return total + (en ? ' scenario' : ' scénario') + (total > 1 ? 's' : '');
  if (en) return unresolved + ' unclear';
  return unresolved + (unresolved === 1 ? ' incertain' : ' incertains');
}

export function cellReading(cell, en = false) {
  const { yes, total, unresolved } = cell;
  if (!total)
    return en
      ? 'Not listed in this poll.'
      : 'Ce nom ne figure dans aucun scénario de cette enquête.';
  const plural = total > 1 ? 's' : '';
  if (unresolved === total)
    return en
      ? `Top-two status unknown in ${total} scenario${plural}.`
      : `Classement indéterminé dans ${total} scénario${plural}.`;
  if (en) {
    return (
      `Top two in ${yes} of ${total} scenario${plural} featuring this candidate.` +
      (unresolved ? ` Another ${unresolved} could not be decided.` : '')
    );
  }
  if (!yes && !unresolved)
    return total === 1
      ? 'Hors des deux premiers dans le seul scénario où ce nom est proposé.'
      : `Ce nom figure dans ${total} scénarios, jamais parmi les deux premiers.`;
  return (
    `Parmi les deux premiers ${yes} fois sur ${total} scénario${plural} où ce nom est proposé.` +
    (unresolved ? ` Classement incertain dans ${unresolved} cas.` : '')
  );
}

// A unique list can be described by a missing name only if that description
// singles it out among every scenario in which the candidate was tested.
export function candidateReading(rows, id, pivot, name, en = false) {
  const tested = rows.filter((r) => scoreOf(r, id));
  const cell = classify(tested, id);
  const unique = (row, rank) =>
    scoreOf(row, id)?.rank === rank &&
    row.results.filter((s) => s.rank === rank).length === 1;
  if (cell.total > 1 && !cell.unresolved) {
    if (tested.every((r) => unique(r, 1))) {
      return en
        ? name(id) +
            ' leads in all ' +
            cell.total +
            ' scenarios that include this candidate.'
        : name(id) +
            ' arrive en tête dans les ' +
            cell.total +
            ' listes où son nom figure.';
    }
    const without =
      pivot && pivot !== id && tested.filter((r) => !scoreOf(r, pivot));
    if (cell.yes === 1 && without?.length === 1 && unique(without[0], 2)) {
      return en
        ? name(id) +
            ' comes second only in the scenario without ' +
            name(pivot) +
            '.'
        : name(id) +
            ' arrive deuxième uniquement dans la liste sans ' +
            name(pivot) +
            '.';
    }
  }
  return cellReading(cell, en);
}

export function selectRows(data, days, basis = 'published') {
  const start = periodStart(data.asOf, days);
  return data.rows
    .filter(
      (r) =>
        r.published <= data.asOf && r[basis] >= start && r[basis] <= data.asOf,
    )
    .sort((a, b) => b[basis].localeCompare(a[basis]) || byDate(a, b));
}
/** @param {Array<{id:string, name:string}>} people */
export function qualificationMap(rows, people) {
  const groups = new Map();
  for (const row of rows) {
    if (row.round !== 'premier') continue;
    if (!groups.has(row.survey))
      groups.set(row.survey, {
        id: row.survey,
        institute: row.institute,
        published: row.published,
        end: row.end,
        rows: [],
      });
    groups.get(row.survey).rows.push(row);
  }
  const surveys = [...groups.values()];
  const lines = people
    .filter((p) => p.id !== combined)
    .map((person) => {
      const cells = surveys.map((s) => classify(s.rows, person.id));
      const tests = cells.filter((c) => c.total).length;
      const qualified = cells.filter((c) => c.yes).length;
      return { ...person, tests, qualified, cells };
    })
    .filter((l) => l.tests)
    .sort(
      (a, b) =>
        b.qualified - a.qualified ||
        b.tests - a.tests ||
        a.name.localeCompare(b.name, 'fr'),
    );
  return { surveys, lines };
}

// An observation is a tested lineup. Count each survey only once when
// reporting coverage and keep untested lineups out of the denominator.
export function blindSpots(data, rows) {
  const first = rows.filter((r) => r.round === 'premier');
  const participants = (rs) =>
    new Set(rs.flatMap((r) => r.results.map((s) => s.id)));
  const historical = participants(
    data.rows.filter((r) => r.round === 'premier'),
  );
  const period = participants(first);
  const people = data.people.filter(
    (p) => p.id !== combined && historical.has(p.id),
  );
  const surveyCount = new Set(first.map((r) => r.survey)).size;
  const coverage = people
    .map((p) => {
      const entries = first.filter((r) => scoreOf(r, p.id));
      return {
        ...p,
        count: new Set(entries.map((r) => r.survey)).size,
        rows: entries,
      };
    })
    .sort((a, b) => a.count - b.count || a.name.localeCompare(b.name, 'fr'));
  const never = [];
  const duelKey = (a, b) => [a, b].sort().join('/');
  const duels = new Set(
    data.rows
      .filter((r) => r.round === 'second' && r.results.length === 2)
      .map((r) => duelKey(...r.results.map((s) => s.id))),
  );
  const field = people.filter((p) => period.has(p.id));
  for (const [i, p] of field.entries())
    for (const other of field.slice(i + 1)) {
      if (!duels.has(duelKey(p.id, other.id))) never.push([p.id, other.id]);
    }
  return { surveyCount, coverage, never };
}

export function pairedPositions(data, rows, id) {
  const selected = new Map(rows.map((r) => [r.id, r]));
  return data.pairs
    .flatMap((pair) => {
      const a = selected.get(pair.aId),
        b = selected.get(pair.bId);
      if (
        !a ||
        !b ||
        a.survey !== b.survey ||
        a.round !== 'premier' ||
        b.round !== 'premier'
      )
        return [];
      const left = scoreOf(a, id),
        right = scoreOf(b, id);
      if (left?.topTwo == null || right?.topTwo == null) return [];
      return [
        { pair, a, b, left, right, switches: left.topTwo !== right.topTwo },
      ];
    })
    .sort(
      (x, y) => Number(y.switches) - Number(x.switches) || byDate(x.b, y.b),
    );
}

export function comparableWaves(data) {
  const rows = new Map(data.rows.map((row) => [row.id, row]));
  return data.changes.flatMap((c) => {
    const a = rows.get(c.aId),
      b = rows.get(c.bId);
    if (
      !a ||
      !b ||
      a.round !== 'premier' ||
      b.round !== 'premier' ||
      a.institute !== b.institute ||
      a.survey === b.survey ||
      a.end >= b.start ||
      a.published > b.published ||
      roster(a) !== roster(b)
    )
      return [];
    const left = scoreOf(a, c.id),
      right = scoreOf(b, c.id);
    if (left?.value == null || right?.value == null) return [];
    return [{ ...c, a, b, left, right }];
  });
}

// Compare directions without pooling results. Each institute contributes
// its most recent fieldwork per candidate, including all tied lineups.
const roster = (r) =>
  r.results
    .map((s) => s.id)
    .sort()
    .join('/');
export function directions(waves, day, days = 30, basis = 'published') {
  const groups = new Map(),
    start = periodStart(day, days);
  for (const w of waves) {
    if (w.b.published > day || w.b[basis] < start || w.b[basis] > day) continue;
    if (!groups.has(w.id)) groups.set(w.id, new Map());
    const byInstitute = groups.get(w.id),
      prior = byInstitute.get(w.b.institute);
    if (!prior || prior[0].b.end < w.b.end) byInstitute.set(w.b.institute, [w]);
    else if (prior[0].b.end === w.b.end) prior.push(w);
  }
  const result = [];
  for (const [id, byInstitute] of groups) {
    if (byInstitute.size < 2) continue;
    const items = [...byInstitute.values()].flat();
    const same = new Set(items.map((w) => roster(w.b))).size === 1;
    const aligned = ['a', 'b'].every((k) => {
      const dates = items.map((w) => w[k].end).sort();
      return dates.at(-1) <= shiftDay(dates[0], 14);
    });
    const signs = new Set(items.map((w) => Math.sign(w.delta)));
    const direction = signs.size === 1 ? Math.sign(items[0].delta) : null;
    const matched = same && aligned && (direction === 1 || direction === -1);
    result.push({
      id,
      same,
      aligned,
      direction,
      matched,
      items,
      institutes: byInstitute.size,
    });
  }
  return result.sort(
    (a, b) =>
      Number(b.matched) - Number(a.matched) ||
      Number(!!b.direction) - Number(!!a.direction) ||
      b.institutes - a.institutes ||
      a.id.localeCompare(b.id),
  );
}
