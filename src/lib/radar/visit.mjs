import {
  alertRule,
  alertStamp,
  evaluateRule,
  roster,
  scope,
} from './analysis.mjs';
import { combined, scoreOf } from './exploration.mjs';
import { classify, periodStart } from './signal-model.mjs';

// A reference is the previous edition actually opened by the reader. Compare
// identities, not publication dates. This includes late and corrected records.
const validDay = (day) =>
  typeof day === 'string' &&
  /^\d{4}-\d{2}-\d{2}$/.test(day) &&
  Number.isFinite(Date.parse(day)) &&
  new Date(day).toISOString().startsWith(day);

export function readReference(raw) {
  if (raw === null) return null;
  if (raw.length > 1_000_000) throw Error();
  const value = JSON.parse(raw);
  const items = (list, fields, limit = 8192) =>
    Array.isArray(list) &&
    list.length <= limit &&
    list.every(
      (row) =>
        Array.isArray(row) &&
        row.length === fields &&
        row.every((x) => typeof x === 'string' && x.length <= 4096),
    ) &&
    new Set(list.map(([id]) => id)).size === list.length;
  if (
    value?.version !== 1 ||
    !validDay(value.day) ||
    !Number.isSafeInteger(value.at) ||
    value.at < 0 ||
    value.at > 8640000000000000 ||
    !Array.isArray(value.selection) ||
    value.selection.length > 128 ||
    !value.selection.every(
      (id) => typeof id === 'string' && id.length <= 100,
    ) ||
    !items(value.rows, 4) ||
    !items(value.signals, 2) ||
    !items(value.alerts, 3, 16) ||
    (value.positions !== undefined &&
      (!items(value.positions, 2) ||
        !value.positions.every(([, codes]) => /^[10?.]+$/u.test(codes)))) ||
    (value.alertRows !== undefined &&
      (!Array.isArray(value.alertRows) ||
        value.alertRows.length !== value.alerts.length ||
        !value.alertRows.every(
          (ids) =>
            Array.isArray(ids) &&
            ids.length <= 8192 &&
            ids.every((id) => typeof id === 'string' && id.length <= 4096) &&
            new Set(ids).size === ids.length,
        )))
  )
    throw Error();
  return value;
}

export function readRules(raw, people) {
  if (raw === null) return [];
  if (raw.length > 1_000_000) throw Error();
  const items = JSON.parse(raw);
  if (!Array.isArray(items) || items.length > 16) throw Error();
  const ids = new Set(people.map(({ id }) => id));
  return items.map(({ rule }) => {
    const checked = alertRule(rule, ids);
    if (!checked) throw Error();
    return checked;
  });
}

const index = (list) => new Map(list.map((item) => [item.id, item]));

// Each rule has its own basis. Only the latest eligible waves in each
// documented group count for a lead, never the historical triggers.
function alertEvidence(data, rule, reading, observations) {
  if (reading.actuel)
    return reading.actuel.groupes.flatMap((group) =>
      group.instituts.flatMap((i) =>
        i.preuves.map((p) => observations.get(p.id)),
      ),
    );
  if (rule.kind === 'claim')
    return scope(data.rows, data.asOf, rule.days).filter(
      (r) => r.round === 'premier' && scoreOf(r, rule.a),
    );
  const rows = reading.events.flatMap((event) =>
    event.rows.map((id) => observations.get(id)),
  );
  if (rule.kind === 'duel') return rows;
  return scope(rows, data.asOf, rule.days);
}

export async function alertReadings(data, rules, doc, paths) {
  if (!rules.length) return [];
  const methods = index(doc.methods);
  const observations = index(data.rows);
  const path = index(paths.paths);
  return Promise.all(
    rules.map(async (rule) => {
      const { kind, days, ...params } = rule;
      const reading = evaluateRule(data, rule, path, methods);
      const stamp = alertStamp(reading, observations);
      const hash = new Uint8Array(
        await crypto.subtle.digest('SHA-256', new TextEncoder().encode(stamp)),
      );
      // A historical trigger does not establish a current lead. Across
      // distinct scopes only the existence of a converging group matters.
      const current = reading.actuel;
      const state = current
        ? current.groupes.some((group) => group.etat === 'convergence')
          ? 'convergence'
          : current.etat
        : reading.status;
      const query = new URLSearchParams({
        vue: 'alertes',
        regle: kind,
        jours: days,
        ...params,
      });
      return {
        rule,
        state,
        evidence: alertEvidence(data, rule, reading, observations),
        url: '/radar/analyses/#' + query,
        stamp: Array.from(hash, (x) => x.toString(16).padStart(2, '0')).join(
          '',
        ),
      };
    }),
  );
}

const lineup = (row) => row.round + '/' + roster(row);
const signalKey = (entry) =>
  JSON.stringify([entry.people, entry.rows.toSorted()]);

export function visitSnapshot(data, feed, readings, selection, at) {
  const saved = new Set(selection.filter((id) => id !== combined));
  // Keep only the qualification flags needed for the previous 30-day
  // comparison, in the order of the roster already present in rows.
  const positions = [];
  for (const r of scope(data.rows, data.asOf)) {
    if (r.round !== 'premier') continue;
    const codes = roster(r)
      .split('/')
      .map((id) => {
        if (id === combined || (saved.size && !saved.has(id))) return '.';
        const { topTwo } = scoreOf(r, id);
        return topTwo == null ? '?' : topTwo ? '1' : '0';
      });
    if (codes.some((c) => c !== '.')) positions.push([r.id, codes.join('')]);
  }
  return {
    version: 1,
    day: data.asOf,
    at,
    // A missing candidate can return. Dropping the last id would silently
    // subscribe the reader to every candidate when the reference is renewed.
    selection: [...saved],
    rows: data.rows.map((r) => [r.id, r.survey, r.stamp, lineup(r)]),
    positions,
    signals: feed.signals.map((s) => [s.id, signalKey(s)]),
    alerts: readings.map(({ url, state, stamp }) => [url, state, stamp]),
    alertRows: readings.map(({ evidence }) => evidence.map((r) => r.id)),
  };
}

const counts = (rows) => ({
  total: rows.length,
  surveys: new Set(rows.map((r) => r.survey)).size,
});

// Reconstruct an older reference without flags only where every relevant
// observation is still identical. Never transplant a corrected score backwards.
function priorPositions(previous, all) {
  const saved = new Set(previous.selection);
  const codes = previous.positions && new Map(previous.positions);
  const rows = [];
  for (const [id, survey, stamp, names] of previous.rows) {
    const [round, ...people] = names.split('/');
    if (round !== 'premier') continue;
    if (!codes) {
      if (saved.size && !people.some((person) => saved.has(person))) continue;
      const row = all.get(id);
      if (row?.stamp !== stamp || row.survey !== survey) return null;
      rows.push(row);
      continue;
    }
    if (!codes.has(id)) continue;
    const flags = codes.get(id);
    if (flags.length !== people.length) throw Error();
    const results = people.flatMap((id, i) => {
      const flag = flags[i];
      if (flag === '.') return [];
      return [{ id, topTwo: flag === '?' ? null : flag === '1' }];
    });
    rows.push({ id, survey, results });
  }
  if (!codes) return scope(rows, previous.day);
  if (rows.length !== codes.size) return null;
  // The explorer's row order may differ from scope() for a single
  // publication. Preserve the same tie-break when choosing an example.
  const resolved = index(rows);
  return [...codes.keys()].map((id) => resolved.get(id));
}

function changesOfBasis(data, all, old, oldSurveys) {
  return (ids, current, days) => {
    const before = new Set(ids);
    const now = index(current);
    const reasons = [];
    for (const id of new Set([...now.keys(), ...before])) {
      const row = all.get(id);
      const prior = old.get(id);
      let reason;
      if (!row) reason = 'missing';
      else if (!prior && before.has(id)) reason = 'other';
      else if (!prior)
        reason = oldSurveys.has(row.survey) ? 'addedList' : 'added';
      else if (row.stamp !== prior) reason = 'revised';
      else if (
        before.has(id) &&
        !now.has(id) &&
        days &&
        row.end < periodStart(data.asOf, days)
      )
        reason = 'expired';
      else if (before.has(id) !== now.has(id)) reason = 'other';
      else continue;
      reasons.push({ reason, row });
    }
    return reasons;
  };
}

function changedPositions(previous, data, all, explain) {
  const prior = priorPositions(previous, all);
  if (!prior) return null;
  const current = scope(data.rows, data.asOf).filter(
    (r) => r.round === 'premier',
  );
  const results = [];
  for (const { id } of data.people) {
    if (
      id === combined ||
      (previous.selection.length && !previous.selection.includes(id))
    )
      continue;
    const tested = (rows) => rows.filter((r) => scoreOf(r, id));
    const old = tested(prior),
      rows = tested(current);
    const before = classify(old, id),
      now = classify(rows, id);
    if (before.status === now.status) continue;
    const previousRows = index(old),
      currentRows = index(rows);
    const result = (row) => (row ? scoreOf(row, id).topTwo : undefined);
    const represented = (summary, flag) =>
      flag === undefined ||
      (flag === null ? summary.unresolved : flag ? summary.yes : summary.no);
    // When the new survey tests several lists, surface a counterexample
    // rather than the first list in the PDF if it repeats the old result.
    const decisive = ({ row }) =>
      row &&
      (!represented(before, result(currentRows.get(row.id))) ||
        !represented(now, result(previousRows.get(row.id))));
    const reasons = explain(
      old.map((r) => r.id),
      rows,
      30,
    )
      .filter(
        ({ reason, row }) =>
          reason !== 'revised' ||
          result(previousRows.get(row.id)) !== result(currentRows.get(row.id)),
      )
      .sort((a, b) => Number(!!decisive(b)) - Number(!!decisive(a)));
    results.push({
      id,
      before: { ...before, ...counts(old) },
      now: { ...now, ...counts(rows) },
      reasons,
    });
  }
  return results;
}

export function visitChanges(previous, data, feed, readings) {
  if (previous.day > data.asOf)
    throw Error('Édition plus ancienne que le repère');
  const saved = new Set(previous.selection);
  const relevant = (people) =>
    !saved.size || people.some((id) => saved.has(id));
  const all = index(data.rows);
  const surveys = new Map(data.rows.map((r) => [r.survey, r]));
  const oldSurveys = new Set(previous.rows.map((r) => r[1]));
  const oldRows = new Map(previous.rows.map(([id, , stamp]) => [id, stamp]));
  const rosters = new Set(previous.rows.map((r) => r[3]));
  const added = new Map(),
    updated = new Map(),
    removed = new Set(),
    configurations = new Map();
  for (const row of data.rows) {
    if (!relevant(row.results.map((r) => r.id))) continue;
    if (!oldSurveys.has(row.survey)) added.set(row.survey, row);
    else if (oldRows.get(row.id) !== row.stamp) updated.set(row.survey, row);
    const key = lineup(row);
    if (!rosters.has(key) && !configurations.has(key))
      configurations.set(key, row);
  }
  for (const [id, survey, stamp, names] of previous.rows) {
    if (
      (all.get(id)?.stamp === stamp && all.get(id)?.survey === survey) ||
      !relevant(names.split('/').slice(1))
    )
      continue;
    if (!surveys.has(survey)) removed.add(survey);
    else updated.set(survey, surveys.get(survey));
  }

  const oldSignals = new Map(previous.signals);
  const priorKeys = new Set(oldSignals.values());
  const signals = feed.signals
    .filter((s) => relevant(s.people) && !oldSignals.has(s.id))
    .map((item) => ({ item, revised: priorKeys.has(signalKey(item)) }));

  const oldAlerts = new Map(
    previous.alerts.map(([url, state, stamp], i) => [
      url,
      { state, stamp, ids: previous.alertRows?.[i] },
    ]),
  );
  const explain = changesOfBasis(data, all, oldRows, oldSurveys);
  const priorSurvey = new Map(previous.rows);
  const alerts = readings.flatMap((item) => {
    const before = oldAlerts.get(item.url);
    if (!before || (before.stamp === item.stamp && before.state === item.state))
      return [];
    const ids = before.ids?.every((id) => priorSurvey.has(id))
      ? before.ids
      : null;
    const days = item.rule.kind === 'duel' ? 0 : item.rule.days;
    return [
      {
        ...item,
        before: before.state,
        now: counts(item.evidence),
        prior:
          ids && counts(ids.map((id) => ({ survey: priorSurvey.get(id) }))),
        reasons: ids ? explain(ids, item.evidence, days) : [],
      },
    ];
  });
  const qualifications = changedPositions(previous, data, all, explain);
  return {
    added: [...added.values()],
    updated: [...updated.values()],
    removed: removed.size,
    configurations: [...configurations.values()],
    signals,
    alerts,
    ...(qualifications?.length ? { qualifications } : {}),
    ...(qualifications === null ? { missingPositions: true } : {}),
  };
}
