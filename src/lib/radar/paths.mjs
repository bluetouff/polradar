import { combined, points, scoreOf } from './exploration.mjs';

const ids = (scores) => scores.map((s) => s.id);
const key = (values) => [...values].sort().join('|');

// The second and third *scores* may share a rank. Keep every person tied
// at either score. A censored third score can leave the top two known.
export function pathFor(row, runoffs) {
  const [, second, third] = row.results;
  const gap =
    second?.rank != null && third?.rank != null
      ? points(third.value, second.value)
      : null;
  const at = (score) =>
    score?.rank == null
      ? []
      : ids(row.results.filter((s) => s.value === score.value));
  const leaders = ids(row.results.filter((s) => s.topTwo === true));
  const status = leaders.includes(combined)
    ? 'groupe'
    : leaders.length === 2
      ? 'connu'
      : gap === 0
        ? 'egalite'
        : 'incertain';
  const duels =
    status === 'connu'
      ? runoffs
          .filter(
            (r) =>
              r.round === 'second' &&
              r.survey === row.survey &&
              key(ids(r.results)) === key(leaders),
          )
          .map((r) => r.id)
      : [];
  return {
    id: row.id,
    status,
    leaders,
    duels,
    second: at(second),
    third: at(third),
    gap,
  };
}

// Count a pair once per survey, regardless of how many first-round
// scenarios lead to it. Only a clear, individually named pair is linked.
export function pathCoverage(rows, paths) {
  const first = rows.filter((r) => r.round === 'premier');
  const surveys = new Set(first.map((r) => r.survey));
  const second = rows.filter(
    (r) => r.round === 'second' && surveys.has(r.survey),
  );
  const matched = new Set();
  const byId = new Map(paths.map((p) => [p.id, p]));
  for (const r of first) {
    const path = byId.get(r.id);
    if (path.status === 'connu')
      matched.add(r.survey + '/' + key(path.leaders));
  }
  const tested = new Set(
    second.map((r) => r.survey + '/' + key(ids(r.results))),
  );
  const linked = [...tested].filter((id) => matched.has(id)).length;
  return {
    surveys: surveys.size,
    withRunoffs: new Set(second.map((r) => r.survey)).size,
    lists: first.length,
    tested: tested.size,
    linked,
    other: tested.size - linked,
  };
}

export function withdrawals(data) {
  const rows = new Map(data.rows.map((r) => [r.id, r]));
  return data.pairs.flatMap((p) => {
    const a = rows.get(p.aId),
      b = rows.get(p.bId);
    if (
      !a ||
      !b ||
      a.survey !== b.survey ||
      a.round !== 'premier' ||
      b.round !== 'premier'
    )
      return [];
    const [before, after] =
      a.results.length > b.results.length ? [a, b] : [b, a];
    if (after.results.some((s) => !scoreOf(before, s.id))) return [];
    const without = ids(before.results.filter((s) => !scoreOf(after, s.id)));
    if (!without.length || without.includes(combined)) return [];
    return [
      {
        id: p.id,
        before: before.id,
        after: after.id,
        without,
        changes: after.results.map((s) => {
          const prior = scoreOf(before, s.id);
          return {
            id: s.id,
            delta:
              s.value == null || prior.value == null
                ? null
                : points(prior.value, s.value),
          };
        }),
      },
    ];
  });
}

export function withdrawalMatches(items, id, without) {
  return items.filter(
    (w) => w.before === id && key(w.without) === key(without),
  );
}

const normalize = (text) =>
  text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/[.?!]$/, '')
    .trim();
const forms = {
  toujours:
    /^(?:est (?:toujours|systematiquement) qualifiee? (?:au|pour le) (?:second|deuxieme|2e) tour|(?:est|figure) (?:toujours|systematiquement) (?:dans|parmi) les deux premiers|always (?:reaches the run-?off|finishes in the top two))$/,
  jamais:
    /^(?:n['’]est jamais qualifiee? (?:au|pour le) (?:second|deuxieme|2e) tour|(?:n['’]est|ne figure) jamais (?:dans|parmi) les deux premiers|never (?:reaches the run-?off|finishes in the top two))$/,
  parfois:
    /^(?:est (?:parfois|au moins une fois) qualifiee? (?:au|pour le) (?:second|deuxieme|2e) tour|(?:est|figure) (?:parfois|au moins une fois) (?:dans|parmi) les deux premiers|(?:reaches the run-?off|finishes in the top two) at least once)$/,
};
// Accept only complete statements. In particular, never strip a negation,
// a time restriction, or any other unsupported qualifier.
export function parseClaim(text, people) {
  if (typeof text !== 'string' || text.length > 200) return null;
  const input = normalize(text);
  const hits = [];
  for (const { id, name } of people) {
    if (id === combined) continue;
    const full = normalize(name);
    const surname = full.split(' ').slice(1).join(' ');
    for (const prefix of new Set([full, surname])) {
      if (!prefix || !input.startsWith(prefix + ' ')) continue;
      const predicate = input.slice(prefix.length + 1);
      for (const [claim, re] of Object.entries(forms))
        if (re.test(predicate)) hits.push({ id, claim });
    }
  }
  return hits.length === 1 ? hits[0] : null;
}

export function verifyClaim(rows, id, claim) {
  if (!Object.hasOwn(forms, claim) || id === combined)
    throw Error('Déclaration non prise en charge');
  const groups = { yes: [], no: [], unknown: [], absent: [] };
  for (const r of rows) {
    if (r.round !== 'premier') continue;
    const entry = scoreOf(r, id);
    groups[
      !entry
        ? 'absent'
        : entry.topTwo == null
          ? 'unknown'
          : entry.topTwo
            ? 'yes'
            : 'no'
    ].push(r.id);
  }
  const { yes, no, unknown } = groups;
  const decisive = claim === 'toujours' ? no.length : yes.length;
  const inconclusive = unknown.length > 0 || (!yes.length && !no.length);
  const verdict = decisive
    ? claim === 'parfois'
      ? 'verified'
      : 'refuted'
    : inconclusive
      ? 'unknown'
      : claim === 'parfois'
        ? 'refuted'
        : 'verified';
  return { ...groups, verdict };
}

export function editionState(ref, stamp, items) {
  const item = items.find((i) => i.id === ref);
  return !item ? 'retire' : stamp === item.stamp ? 'identique' : 'modifie';
}
