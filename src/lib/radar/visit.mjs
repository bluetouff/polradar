import { alertRule, alertStamp, evaluateRule, roster } from './analysis.mjs';
import { combined } from './exploration.mjs';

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
    !items(value.alerts, 3, 16)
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
  return {
    version: 1,
    day: data.asOf,
    at,
    // A missing candidate can return. Dropping the last id would silently
    // subscribe the reader to every candidate when the reference is renewed.
    selection: [...new Set(selection.filter((id) => id !== combined))],
    rows: data.rows.map((r) => [r.id, r.survey, r.stamp, lineup(r)]),
    signals: feed.signals.map((s) => [s.id, signalKey(s)]),
    alerts: readings.map(({ url, state, stamp }) => [url, state, stamp]),
  };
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
    previous.alerts.map(([url, state, stamp]) => [url, { state, stamp }]),
  );
  const alerts = readings.flatMap((item) => {
    const before = oldAlerts.get(item.url);
    return before &&
      (before.stamp !== item.stamp || before.state !== item.state)
      ? [{ ...item, before: before.state }]
      : [];
  });
  return {
    added: [...added.values()],
    updated: [...updated.values()],
    removed: removed.size,
    configurations: [...configurations.values()],
    signals,
    alerts,
  };
}
