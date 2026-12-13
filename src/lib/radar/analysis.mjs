import { currentLead } from './lead.mjs';
import { combined, points, scoreOf } from './exploration.mjs';
import { periodStart, byDate } from './signal-model.mjs';

export const roster = (row) =>
  row.results
    .map((s) => s.id)
    .sort()
    .join('/');
export const pairing = (a, b) => [a, b].sort().join('/');
export const unique = (values) => [...new Set(values)];
export function groups(items, key) {
  const result = new Map();
  for (const item of items) {
    const k = key(item);
    if (!result.has(k)) result.set(k, []);
    result.get(k).push(item);
  }
  return result;
}
export function scope(rows, asOf, days = 30) {
  const since = days ? periodStart(asOf, days) : '';
  return rows
    .filter((r) => r.published <= asOf && r.end <= asOf && r.end >= since)
    .sort(byDate);
}
export function margin(row, a, b) {
  const left = scoreOf(row, a),
    right = scoreOf(row, b);
  return left?.value == null || right?.value == null
    ? null
    : points(right.value, left.value);
}
export const outcome = (n) =>
  n == null ? 'unknown' : n > 0 ? 'a' : n < 0 ? 'b' : 'tie';
const counts = (values) => {
  const result = { a: 0, b: 0, tie: 0, mixed: 0, unknown: 0 };
  for (const value of values) result[value]++;
  return result;
};
export function pairStats(rows, a, b) {
  if (!a || !b || a === b || [a, b].includes(combined))
    throw Error('Duo invalide');
  const items = rows
    .filter((r) => r.round === 'premier' && scoreOf(r, a) && scoreOf(r, b))
    .map((row) => ({ row, gap: margin(row, a, b) }));
  const surveys = [...groups(items, (x) => x.row.survey)].map(([id, tests]) => {
    const states = unique(tests.map((t) => outcome(t.gap)));
    return {
      id,
      tests,
      status: states.includes('unknown')
        ? 'unknown'
        : states.length === 1
          ? states[0]
          : 'mixed',
    };
  });
  return {
    items,
    surveys,
    lists: counts(items.map((x) => outcome(x.gap))),
    studies: counts(surveys.map((s) => s.status)),
    institutes: unique(items.map((x) => x.row.institute)).length,
  };
}

export function restricted(
  rows,
  { institute = '', survey = '', only = '', repeated = false } = {},
) {
  const selected = rows.filter(
    (r) =>
      r.round === 'premier' && r.institute !== institute && r.survey !== survey,
  );
  const reference = only ? rows.find((r) => r.id === only) : null;
  if (only)
    return reference
      ? selected.filter((r) => roster(r) === roster(reference))
      : [];
  if (!repeated) return selected;
  const common = new Set(
    [...groups(selected, roster)]
      .filter(([, rs]) => unique(rs.map((r) => r.survey)).length >= 2)
      .map(([k]) => k),
  );
  return selected.filter((r) => common.has(roster(r)));
}
export function instituteGroups(rows) {
  return [
    ...groups(
      rows.filter((r) => r.round === 'premier'),
      roster,
    ).values(),
  ].filter((rs) => unique(rs.map((r) => r.institute)).length > 1);
}
export function movement(old, now) {
  if (old == null || now == null) return 'unknown';
  if (now === old) return 'stable';
  if (!now) return 'tie';
  if (!old) return 'separation';
  if (Math.sign(old) !== Math.sign(now)) return 'reversal';
  return Math.abs(now) < Math.abs(old) ? 'closing' : 'widening';
}
export function seriesFor(edges, rows, selected, a, b) {
  const result = [];
  for (const edge of edges) {
    if (
      !selected.has(edge.after) ||
      !edge.people.includes(a) ||
      !edge.people.includes(b)
    )
      continue;
    const before = rows.get(edge.before),
      after = rows.get(edge.after);
    const from = margin(before, a, b),
      to = margin(after, a, b);
    if (from == null || to == null) continue;
    result.push({ before, after, from, to, status: movement(from, to) });
  }
  return result.sort((x, y) => byDate(x.after, y.after));
}

// The excerpt stays on the device. Share only confirmed, canonical score
// filters. Unassigned numbers and names may never be silently discarded.
const fold = (s) =>
  s
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[-’']/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
const aliases = new Map([
  ['lepen', 'le pen'],
  ['sonde-bruno-le-maire', 'le maire'],
  ['dupont-aignan', 'dupont aignan'],
  ['sonde-philippe-de-villiers', 'de villiers'],
  ['villepin', 'de villepin'],
]);
export function parseScores(text, people) {
  if (typeof text !== 'string' || text.length > 500) return null;
  const input = fold(text);
  const terms = new Map();
  for (const p of people) {
    if (p.id === combined) continue;
    const full = fold(p.name);
    for (const form of new Set([
      full,
      aliases.get(p.id) ?? full.split(' ').at(-1),
    ])) {
      if (!/^[a-z ]+$/.test(form)) continue;
      terms.set(
        form,
        terms.has(form) && terms.get(form) !== p.id ? null : p.id,
      );
    }
  }
  const tokens = [...terms.keys()].sort((a, b) => b.length - a.length);
  const names = [
    ...input.matchAll(new RegExp('\\b(' + tokens.join('|') + ')\\b', 'g')),
  ];
  const values = [
    ...input.matchAll(/(?<![\d.,])\d{1,3}(?:[.,]\d{1,2})?(?![\d]|[.,]\d)/g),
  ];
  if (
    !values.length ||
    input
      .replace(/(?<![\d.,])\d{1,3}(?:[.,]\d{1,2})?(?![\d]|[.,]\d)/g, '')
      .match(/\d/) ||
    values.length > 8 ||
    /[<>≤≥±+−]/.test(input) ||
    /-\s*\d/.test(text) ||
    /\d{4,}/.test(input)
  )
    return null;
  const results = [];
  if (names.length === 0 && !/^[\d.,%;/\s]+$/.test(input)) return null;
  if (names.length && names.length !== values.length) return null;
  for (const [i, match] of values.entries()) {
    const value = Number(match[0].replace(',', '.'));
    if (!Number.isFinite(value) || value > 100) return null;
    let id = '';
    if (names.length) {
      const who = names[i];
      id = terms.get(who[0]);
      if (!id || results.some((x) => x.id === id)) return null;
      const before = who.index < match.index;
      const sep = before
        ? input.slice(who.index + who[0].length, match.index)
        : input.slice(match.index + match[0].length, who.index);
      if (
        !/^[\s:%=,]*(?:(?:est|serait|donne|donnee|credite|creditee|is|obtient|recueille|atteint|recolte|avec|a|at|pour|for|sur|gets|with|on)\s*){0,3}$/.test(
          sep.trim(),
        )
      )
        return null;
    }
    results.push({ id, value });
  }
  return results;
}
export function matchesScores(row, filters) {
  if (!filters.length) return false;
  const used = new Set();
  for (const { id, value } of [...filters].sort(
    (a, b) => Number(!!b.id) - Number(!!a.id),
  )) {
    const entry = row.results.find(
      (s) => !used.has(s.id) && (!id || s.id === id) && s.value === value,
    );
    if (!entry) return false;
    used.add(entry.id);
  }
  return true;
}
export function alertRule(raw, ids) {
  const kind = raw?.kind;
  if (!['lead', 'gap', 'duel', 'claim'].includes(kind)) return null;
  const who = raw.a,
    other = raw.b;
  const known = (id) => ids.has(id) && id !== combined;
  const days = Number(raw.days ?? 30);
  if (![7, 30, 90].includes(days)) return null;
  if (kind === 'gap') {
    const threshold = Number(raw.threshold ?? 1);
    return [0.5, 1, 2, 3, 5].includes(threshold)
      ? { kind, threshold, days }
      : null;
  }
  if (!known(who)) return null;
  if (kind === 'claim') {
    const frequency = raw.frequency ?? 'toujours';
    return ['toujours', 'jamais', 'parfois'].includes(frequency)
      ? { kind, a: who, frequency, days }
      : null;
  }
  if (!known(other) || other === who) return null;
  if (kind === 'duel') {
    const [a, b] = [who, other].sort();
    return { kind, a, b, days: 30 };
  }
  const minimum = Number(raw.minimum ?? 2);
  return [2, 3, 4].includes(minimum)
    ? { kind, a: who, b: other, minimum, days }
    : null;
}

export function claimStatus(rows, rule) {
  let yes = false,
    no = false,
    unknown = false;
  for (const r of rows) {
    const s = scoreOf(r, rule.a);
    if (r.round !== 'premier' || !s) continue;
    if (s.topTwo == null) unknown = true;
    else if (s.topTwo) yes = true;
    else no = true;
  }
  if (
    (rule.frequency === 'toujours' && no) ||
    (rule.frequency === 'jamais' && yes)
  )
    return 'refuted';
  if (rule.frequency === 'parfois' && yes) return 'verified';
  if (unknown || (!yes && !no)) return 'unknown';
  return rule.frequency === 'parfois' ? 'refuted' : 'verified';
}
// A rule runs on publication days. At each step only records already
// published are eligible, and the window is defined by fieldwork end.
export function evaluateRule(data, rule, paths, methods) {
  const { kind, a, b, days } = rule;
  const matches = (r) =>
    kind === 'gap'
      ? r.round === 'premier' &&
        r.end >= periodStart(r.published, days) &&
        paths.get(r.id)?.gap != null &&
        paths.get(r.id).gap < rule.threshold
      : kind === 'duel'
        ? r.round === 'second' &&
          r.results.length === 2 &&
          !!scoreOf(r, a) &&
          !!scoreOf(r, b)
        : r.round === 'premier' &&
          !!scoreOf(r, a) &&
          (kind === 'claim' || margin(r, a, b) > 0);
  const rows = data.rows
    .filter((r) => r.published <= data.asOf && matches(r))
    .sort(
      (a, b) =>
        a.published.localeCompare(b.published) || a.id.localeCompare(b.id),
    );
  const events = [];
  const add = (date, items, reason) =>
    events.push({ date, rows: items.map((r) => r.id), reason });
  if (kind === 'gap')
    for (const [date, tests] of groups(rows, (r) => r.published))
      add(date, tests, 'gap');
  if (kind === 'duel' && rows.length)
    add(
      rows[0].published,
      rows.filter((r) => r.published === rows[0].published),
      'duel',
    );
  const qualifying = (rs) =>
    [...groups(rs, roster).values()].filter(
      (g) => unique(g.map((r) => r.institute)).length >= rule.minimum,
    );
  if (kind === 'lead' || kind === 'claim')
    for (const day of unique(rows.map((r) => r.published))) {
      const now = scope(rows, day, days),
        prior = now.filter((r) => r.published < day);
      if (kind === 'claim') {
        if (
          claimStatus(prior, rule) === 'verified' &&
          claimStatus(now, rule) === 'refuted'
        )
          add(day, now, 'claim');
      } else {
        const previous = new Set(qualifying(prior).map((g) => roster(g[0])));
        for (const g of qualifying(now))
          if (!previous.has(roster(g[0]))) add(day, g, 'lead');
      }
    }
  const latest = scope(rows, data.asOf, days);
  const status =
    kind === 'claim'
      ? claimStatus(latest, rule)
      : kind === 'lead'
        ? qualifying(latest).length
          ? 'active'
          : 'waiting'
        : kind === 'duel'
          ? rows.length
            ? 'recorded'
            : 'waiting'
          : latest.length
            ? 'active'
            : 'waiting';
  // status and events are the original publication trigger, not a current lead.
  const history = { status, events: events.reverse() };
  if (kind !== 'lead' || !methods) return history;
  return { ...history, actuel: currentLead(data, rule, methods) };
}

// Go groups by first publication and reverses the timeline. Preserve the v1
// objects used for local acknowledgements, including on co-dated rosters.
export function leadTimeline(events, rows) {
  const key = (id) => rows.get(id).published + '/' + id;
  const compare = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
  return events
    .map((event) => ({
      ...event,
      rows: event.rows.toSorted((a, b) => compare(key(a), key(b))),
    }))
    .sort(
      (a, b) =>
        compare(b.date, a.date) || compare(key(b.rows[0]), key(a.rows[0])),
    );
}

export function alertStamp(history, rows) {
  const stamp = [
    history.status,
    ...history.events.map((e) => [
      e.date,
      e.rows.map((id) => rows.get(id).stamp),
    ]),
  ];
  // Do not change a saved rule. A change to its reading is acknowledged only on request.
  if (history.actuel)
    stamp.push(
      history.actuel.methode,
      history.actuel.groupes.map((g) => [
        g.perimetre,
        g.etat,
        ...g.instituts.flatMap((i) =>
          i.preuves.map((r) => rows.get(r.id).stamp),
        ),
      ]),
    );
  return JSON.stringify(stamp);
}
