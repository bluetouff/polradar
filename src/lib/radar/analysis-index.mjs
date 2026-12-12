import { combined, scoreOf } from './exploration.mjs';
import { comparableWaves, byDate } from './signal-model.mjs';
import { shiftDay } from './time.mjs';
import { groups, unique, scope, roster, pairing, margin } from './analysis.mjs';

export function documentedStrength(data, raw) {
  const seen = new Set();
  const percent = (v) => Number.isInteger(v) && v >= 0 && v <= 100;
  const bind = (type, group) =>
    group.map((item) => {
      const { id, page, resultPage, sample, values } = item;
      const row = data.rows.find((r) => r.id === id);
      if (
        !row ||
        row.round !== 'premier' ||
        seen.has(type + '/' + id) ||
        !Number.isInteger(page) ||
        page <= 0 ||
        !Number.isInteger(sample) ||
        sample < 1
      )
        throw Error('Tableau de vote invalide ' + id);
      const report = new URL(row.source);
      const origins = {
        firm: ['www.ifopgroup.com', 'www.odoxa.fr'],
        turnout: ['www.sciencespo.fr'],
        loyalty: ['www.commission-des-sondages.fr'],
        abstention: ['www.commission-des-sondages.fr'],
      };
      if (
        !origins[type].includes(report.hostname) ||
        report.protocol !== 'https:' ||
        report.hash !== '#page=' + resultPage ||
        (!['turnout', 'abstention'].includes(type) && sample !== row.sample)
      )
        throw Error('Rapport ou base incohérente ' + id);
      seen.add(type + '/' + id);
      if (type === 'abstention') {
        if (
          !Array.isArray(values) ||
          values.length !== 3 ||
          !values.every(percent) ||
          values.reduce((a, b) => a + b, 0) > 100
        )
          throw Error('Réponses hors choix invalides');
      } else if (type === 'turnout') {
        if (
          !Array.isArray(values) ||
          values.length !== 4 ||
          !values.every(percent) ||
          values.reduce((a, b) => a + b, 0) !== 100
        )
          throw Error('Mobilisation invalide');
      } else {
        const binary = (pair) =>
          pair?.length === 2 &&
          pair.every(percent) &&
          pair[0] + pair[1] === 100;
        if (type === 'firm' && item.total !== null && !binary(item.total))
          throw Error('Total de certitude incohérent');
        if (!Object.keys(values).length) throw Error('Tableau vide');
        for (const [id, vs] of Object.entries(values)) {
          if (
            !scoreOf(row, id) ||
            (type === 'firm'
              ? !binary(vs)
              : vs.length !== 3 || !vs.every((v) => v === null || percent(v)))
          )
            throw Error('Ventilation incohérente ' + id);
        }
      }
      report.hash = 'page=' + page;
      return { ...item, source: report.href };
    });
  const preference = raw.preference;
  if (
    preference.source !==
      'https://www.commission-des-sondages.fr/medias/fichiers/open/2398#page=152' ||
    !percent(preference.none) ||
    !Object.values(preference.values).every(
      (v) => v.length === 2 && v.every(percent) && v[0] <= v[1],
    )
  )
    throw Error('Préférences hors série invalides');
  return {
    firm: bind('firm', raw.firm),
    loyalty: bind('loyalty', raw.loyalty),
    turnout: bind('turnout', raw.turnout),
    abstention: bind('abstention', raw.abstention),
    abstentionColumns: ['abstention', 'blanc-ou-nul', 'sans-reponse'],
    firmColumns: ['certain', 'peut-changer'],
    loyaltyColumns: ['melenchon', 'sonde-emmanuel-macron', 'lepen'],
    turnoutColumns: ['0–5', '6–8', '9', '10'],
    preference:
      preference.published <= data.asOf
        ? {
            ...preference,
            kind: 'preference-hors-intentions',
            columns: ['premier', 'premier-ou-deuxieme'],
          }
        : null,
  };
}

export function pairedEdges(data) {
  return [...groups(comparableWaves(data), (w) => w.aId + '/' + w.bId).values()]
    .map((ws) => ({
      before: ws[0].aId,
      after: ws[0].bId,
      people: unique(ws.map((w) => w.id).filter((id) => id !== combined)),
    }))
    .filter((e) => e.people.length >= 2);
}

function questionIndex(data, paths, edges, withdrawn, days) {
  const recent = scope(data.rows, data.asOf, days);
  const first = recent.filter((r) => r.round === 'premier');
  const known = first.filter((r) => paths.get(r.id).status === 'connu');
  const runoffs = new Set(
    recent.filter((r) => r.round === 'second').map(roster),
  );
  const open = [];
  function ask(kind, people, rs, extra = {}) {
    if (!rs.length) return;
    open.push({
      kind,
      people,
      rows: unique(rs.map((r) => r.id)),
      surveys: unique(rs.map((r) => r.survey)).length,
      ...extra,
    });
  }
  const top = (r) => paths.get(r.id).leaders;
  for (const [key, rs] of groups(known, (r) => pairing(...top(r))))
    if (!runoffs.has(key)) ask('duel', key.split('/'), rs);
  const byId = new Map(first.map((r) => [r.id, r]));
  const comparisons = data.pairs.filter(
    (p) => byId.has(p.aId) && byId.has(p.bId),
  );
  const grouped = new Map();
  for (const p of comparisons) {
    const a = byId.get(p.aId),
      b = byId.get(p.bId);
    if (
      paths.get(a.id).status !== 'connu' ||
      paths.get(b.id).status !== 'connu' ||
      pairing(...top(a)) === pairing(...top(b))
    )
      continue;
    if (p.added.length + p.removed.length < 2) continue;
    for (const id of [...p.removed, ...p.added]) {
      if (id === combined) continue;
      const ref = scoreOf(a, id) ? a : b;
      const target = ref.results
        .filter((s) => s.id !== id)
        .map((s) => s.id)
        .sort()
        .join('/');
      if (first.some((r) => r.survey === ref.survey && roster(r) === target))
        continue;
      if (!grouped.has(id)) grouped.set(id, []);
      grouped.get(id).push(ref, ref === a ? b : a);
    }
  }
  for (const [id, rs] of grouped) ask('isoler', [id], rs);
  const all = new Map(data.rows.map((r) => [r.id, r]));
  const reversals = new Map();
  for (const edge of edges) {
    const b = byId.get(edge.after),
      a = all.get(edge.before);
    if (!b) continue;
    for (const [i, x] of edge.people.entries())
      for (const y of edge.people.slice(i + 1)) {
        const gap = margin(b, x, y);
        if (
          gap * margin(a, x, y) >= 0 ||
          Math.min(
            scoreOf(b, x).rank ?? Infinity,
            scoreOf(b, y).rank ?? Infinity,
          ) > 3
        )
          continue;
        const key = (gap > 0 ? x + '/' + y : y + '/' + x) + '#' + roster(b);
        if (!reversals.has(key)) reversals.set(key, []);
        reversals.get(key).push([a, b]);
      }
  }
  for (const [key, waves] of reversals)
    if (unique(waves.map(([, r]) => r.institute)).length === 1)
      ask('inversion', key.split('#')[0].split('/'), waves.flat());
  for (const { id, date, source } of withdrawn)
    ask(
      'retrait',
      [id],
      first.filter((r) => r.end < date && scoreOf(r, id)),
      { date, source },
    );
  return open.sort(
    (a, b) =>
      b.surveys - a.surveys ||
      b.rows.length - a.rows.length ||
      a.kind.localeCompare(b.kind),
  );
}

function readings(data, paths, edges) {
  const all = new Map(data.rows.map((r) => [r.id, r]));
  return [...groups([...data.rows].sort(byDate), (r) => r.survey)].map(
    ([id, rs]) => {
      const first = rs.filter((r) => r.round === 'premier'),
        duels = rs.filter((r) => r.round === 'second');
      const known = first
        .map((r) => paths.get(r.id))
        .filter((p) => p.status === 'connu');
      const pairs = unique(known.map((p) => pairing(...p.leaders)));
      const untested = unique(
        known.filter((p) => !p.duels.length).map((p) => pairing(...p.leaders)),
      );
      const newPairs = duels.filter(
        (d) =>
          !data.rows.some(
            (r) =>
              r.round === 'second' &&
              r.published < d.published &&
              roster(r) === roster(d),
          ),
      );
      const comparisons = edges.filter((e) => all.get(e.after).survey === id);
      const unusual = [];
      // Only previously published lists in the preceding 90 days. A range
      // comparison is descriptive and never a significance test.
      for (const r of first) {
        const prior = data.rows.filter(
          (q) =>
            q.round === 'premier' &&
            q.survey !== id &&
            q.published < r.published &&
            q.end < r.start &&
            q.end >= shiftDay(r.start, -90) &&
            roster(q) === roster(r),
        );
        const n = unique(prior.map((q) => q.survey)).length;
        if (n < 2) continue;
        for (const s of r.results) {
          if (s.rank == null || s.rank > 3 || s.id === combined) continue;
          const previous = prior.map((q) => scoreOf(q, s.id).value);
          if (previous.includes(null)) continue;
          const low = Math.min(...previous),
            high = Math.max(...previous);
          if (s.value < low || s.value > high)
            unusual.push({
              person: s.id,
              id: r.id,
              low,
              high,
              prior: prior.map((q) => q.id),
              surveys: n,
            });
        }
      }
      const firstIds = first.map((r) => r.id);
      const pivots = data.pairs
        .filter(
          (p) =>
            firstIds.includes(p.aId) &&
            firstIds.includes(p.bId) &&
            [p.aId, p.bId].every((id) => paths.get(id).status === 'connu') &&
            pairing(...paths.get(p.aId).leaders) !==
              pairing(...paths.get(p.bId).leaders),
        )
        .map((p) => p.id);
      return {
        id,
        rows: rs.map((r) => r.id),
        lists: first.length,
        runoffs: duels.length,
        pairs,
        untested,
        uncertain: first.length - known.length,
        comparisons,
        pivots,
        unusual,
        newPairs: newPairs.map((r) => r.id),
        toRepeat: firstIds.filter(
          (id) => !comparisons.some((e) => e.after === id),
        ),
      };
    },
  );
}

export function buildAnalysis(data, pathData, strength, withdrawn = []) {
  const paths = new Map(pathData.paths.map((p) => [p.id, p]));
  const edges = pairedEdges(data);
  return {
    version: 1,
    sourceCommit: data.sourceCommit,
    asOf: data.asOf,
    methodVersion: data.methodVersion,
    explorer: '/api/radar/explorer.json',
    paths: '/api/radar/parcours.json',
    edges,
    readings: readings(data, paths, edges),
    questions: Object.fromEntries(
      [7, 30, 90].map((days) => [
        days,
        questionIndex(data, paths, edges, withdrawn, days),
      ]),
    ),
    strength: documentedStrength(data, strength),
  };
}
