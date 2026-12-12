import { scoreOf } from './exploration.mjs';
import { pathFor, withdrawals } from './paths.mjs';
import { comparableWaves, directions } from './signal-model.mjs';
import { digest } from './polls.mjs';

export function verifyTransfers(reports, data) {
  const people = new Set(data.people.map((p) => p.id));
  const seen = new Set();
  return reports.map((matrix) => {
    const { id, page, finalists, groups } = matrix;
    const row = data.rows.find((r) => r.id === id);
    if (
      !row ||
      seen.has(id) ||
      row.institute !== 'Odoxa' ||
      row.round !== 'second' ||
      new URL(row.source).hostname !== 'www.odoxa.fr' ||
      new URL(row.source).hash !== '#page=' + (matrix.duelPage ?? page) ||
      !Number.isInteger(page) ||
      page < 1 ||
      finalists.length !== 2 ||
      new Set(finalists).size !== 2 ||
      !finalists.every((f) => scoreOf(row, f)) ||
      !groups.length
    )
      throw Error('Duel ou page de reports invalide ' + id);
    seen.add(id);
    const voters = new Set(finalists);
    for (const { first, values, sample } of groups) {
      if (
        !first.length ||
        values.length !== 3 ||
        values.some(
          (v) => v !== null && (!Number.isInteger(v) || v < 0 || v > 100),
        ) ||
        (sample !== null && (!Number.isInteger(sample) || sample < 1))
      )
        throw Error('Groupe de reports invalide ' + id);
      const sum = values.reduce((n, x) => n + (x ?? 0), 0);
      if (sum > 101 || (!values.includes(null) && sum < 99))
        throw Error('Total incohérent ' + id);
      for (const name of first) {
        if (voters.has(name) || !people.has(name))
          throw Error('Électorat ambigu ' + id);
        voters.add(name);
      }
    }
    return {
      ...matrix,
      source: new URL('#page=' + page, row.source).href,
      duelSample: row.sample,
    };
  });
}

function grade(kind, a, b, c) {
  if (kind === 'entree' || kind === 'sortie')
    return c.topTwo == null
      ? 'indetermine'
      : c.topTwo === b.topTwo
        ? 'confirme'
        : 'inverse';
  const field = kind === 'ordre' ? 'rank' : 'value';
  if (c[field] == null) return 'indetermine';
  const change = c[field] - a[field];
  return !change
    ? 'non-confirme'
    : Math.sign(change) === Math.sign(b[field] - a[field])
      ? 'confirme'
      : 'inverse';
}

const elapsed = (a, b) => (Date.parse(b) - Date.parse(a)) / 86400000;
export function followSignals(data, signals) {
  const rows = new Map(data.rows.map((r) => [r.id, r]));
  const waves = comparableWaves(data);
  const next = new Map();
  for (const w of waves) {
    const key = w.aId + '/' + w.id;
    if (next.has(key)) throw Error('Suite de série ambiguë ' + key);
    next.set(key, w.b);
  }
  // Follow only successive, attested comparisons. There is no interpolation
  // between institutes, alternative lists, or overlapping fieldwork periods.
  function chain(start, id) {
    const result = [];
    let r = start;
    while (next.has(r.id + '/' + id)) {
      r = next.get(r.id + '/' + id);
      result.push(r);
    }
    return result;
  }
  const samePair = (r, ids) =>
    r.round === 'second' &&
    r.results.length === 2 &&
    ids.every((id) => scoreOf(r, id));
  return signals.map((signal) => {
    const { id, kind, date, people } = signal;
    const person = people[0],
      origins = signal.rows.map((x) => rows.get(x));
    const steps = [];
    const record = (status, evidence) => {
      const day = evidence
        .map((r) => r.published)
        .sort()
        .at(-1);
      if (day > date)
        steps.push({
          date: day,
          days: elapsed(date, day),
          status,
          rows: evidence.map((r) => r.id),
        });
    };
    if (kind === 'duel') {
      // For a first appearance only recurrence of the exact pair is assessed.
      for (const r of data.rows)
        if (
          samePair(r, people) &&
          r.start > origins[0].end &&
          r.survey !== origins[0].survey
        )
          record('confirme', [r]);
    } else if (kind === 'liste') {
      const bySurvey = new Map();
      for (const origin of origins)
        for (const r of chain(origin, person)) {
          if (!bySurvey.has(r.survey)) bySurvey.set(r.survey, []);
          bySurvey.get(r.survey).push([origin, r]);
        }
      for (const pairs of bySurvey.values()) {
        if (pairs.length !== origins.length) continue;
        const values = pairs.map(([a, b]) =>
          scoreOf(b, person).topTwo == null
            ? null
            : scoreOf(a, person).topTwo === scoreOf(b, person).topTwo,
        );
        record(
          values.includes(null)
            ? 'indetermine'
            : values.every(Boolean)
              ? 'confirme'
              : values.every((v) => !v)
                ? 'inverse'
                : 'non-confirme',
          pairs.map(([, r]) => r),
        );
      }
    } else if (kind === 'convergence') {
      const group = (items) =>
        items.find(
          (x) =>
            x.id === person &&
            x.items.every((w) =>
              origins.some((r) => r.institute === w.b.institute),
            ) &&
            new Set(origins.map((r) => r.institute)).size === x.institutes,
        );
      const initial = group(directions(waves, date));
      if (initial)
        for (const day of new Set(waves.map((w) => w.b.published))) {
          if (day <= date) continue;
          const latest = group(directions(waves, day));
          if (
            !latest?.items.some((w) => w.b.published === day) ||
            !latest.items.every((w) =>
              initial.items.some((old) => chain(old.b, person).includes(w.b)),
            )
          )
            continue;
          record(
            !latest.matched
              ? 'non-confirme'
              : initial.direction === latest.direction
                ? 'confirme'
                : 'inverse',
            latest.items.flatMap((w) => [w.a, w.b]),
          );
        }
    } else {
      const [a, b] = origins;
      for (const r of chain(b, person))
        record(
          grade(
            kind,
            scoreOf(a, person),
            scoreOf(b, person),
            scoreOf(r, person),
          ),
          [r],
        );
    }
    steps.sort((a, b) => a.date.localeCompare(b.date));
    const last = steps.at(-1);
    return {
      id,
      status: last?.status ?? 'attente',
      days: last?.days ?? null,
      age: elapsed(date, data.asOf),
      steps,
    };
  });
}

export function buildPaths(data, feed, reports) {
  const runoffs = data.rows.filter((r) => r.round === 'second');
  const byId = new Map(data.rows.map((r) => [r.id, r]));
  const paths = data.rows
    .filter((r) => r.round === 'premier')
    .map((r) => {
      const path = pathFor(r, runoffs);
      const stamp = digest([
        r.stamp,
        ...path.duels.map((id) => byId.get(id).stamp).sort(),
      ]).slice(0, 24);
      return { ...path, stamp };
    });
  return {
    version: 1,
    sourceCommit: data.sourceCommit,
    asOf: data.asOf,
    methodVersion: data.methodVersion,
    explorer: '/api/radar/explorer.json',
    signals: '/api/radar/signaux.json',
    paths,
    followups: followSignals(data, feed.signals),
    withdrawals: withdrawals(data),
    transferColumns: [
      'finalists[0]',
      'finalists[1]',
      'blanc-nul-abstention-nsp',
    ],
    transfers: verifyTransfers(reports, data),
  };
}
