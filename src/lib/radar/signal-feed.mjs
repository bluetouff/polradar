import { englishRank, englishTypes, englishChange } from './signal-english.mjs';
import { createHash } from 'node:crypto';
import { scoreOf, combined } from './exploration.mjs';
import {
  comparableWaves,
  directions,
  sign,
  types,
  byDate,
} from './signal-model.mjs';

const rank = (n) => (n === 1 ? '1er' : n + 'e');
const fingerprint = (value) =>
  createHash('sha256').update(JSON.stringify(value)).digest('hex').slice(0, 24);
const score = (x) => x.value.toLocaleString('fr-FR') + ' %';
const position = (s) =>
  s.rank == null
    ? s.topTwo
      ? 'parmi les deux premiers'
      : 'hors des deux premiers'
    : rank(s.rank);

const percentage = (x) => x.value.toLocaleString('en-GB') + '%';
/** @param {(url:string)=>string} [englishLink] */
export function buildSignalFeed(data, englishLink) {
  const rows = new Map(data.rows.map((row) => [row.id, row]));
  const names = new Map(data.people.map((p) => [p.id, p.name]));
  const events = [];
  // A content identifier survives a rebuild. A corrected observation replaces
  // the old signal and is visible in a subsequent agent diff, even if backdated.
  function emit(kind, people, evidence, headline, detail, link, translated) {
    const unique = [...new Set(evidence)];
    const date = unique
      .map((r) => r.published)
      .sort()
      .at(-1);
    const event = {
      kind,
      date,
      people,
      headline,
      detail,
      link,
      rows: unique.map((r) => r.id),
    };
    const id = fingerprint([event, unique.map((r) => r.stamp)]);
    // The public ID is based on the canonical record in both languages.
    if (englishLink)
      events.push({ id, ...event, ...translated, link: englishLink(link) });
    else events.push({ id, ...event });
  }
  const waves = comparableWaves(data);
  for (const w of waves) {
    const { id, a, b, left, right, delta } = w;
    if (id === combined) continue;
    const crossed =
      left.topTwo != null &&
      right.topTwo != null &&
      left.topTwo !== right.topTwo;
    const moved =
      left.rank != null &&
      right.rank != null &&
      left.rank !== right.rank &&
      Math.min(left.rank, right.rank) <= 3;
    const kind = crossed
      ? right.topTwo
        ? 'entree'
        : 'sortie'
      : moved
        ? 'ordre'
        : Math.abs(delta) > 2
          ? 'variation'
          : null;
    if (!kind) continue;
    const label =
      kind === 'variation'
        ? sign(delta)
        : position(left) + ' → ' + position(right);
    emit(
      kind,
      [id],
      [a, b],
      names.get(id) + ' · ' + label,
      b.institute + ' · ' + score(left) + ' → ' + score(right),
      w.url,
      {
        headline:
          names.get(id) +
          ' · ' +
          (kind === 'variation'
            ? englishChange(delta)
            : englishRank(left) + ' → ' + englishRank(right)),
        detail:
          b.institute + ' · ' + percentage(left) + ' → ' + percentage(right),
      },
    );
  }

  // Coalesce all comparisons for a single person and survey. These are
  // alternatives on one fieldwork, never a chronology of voting intentions.
  const grouped = new Map();
  for (const pair of data.pairs) {
    const a = rows.get(pair.aId),
      b = rows.get(pair.bId);
    if (
      !a ||
      !b ||
      a.survey !== b.survey ||
      a.round !== 'premier' ||
      b.round !== 'premier'
    )
      continue;
    for (const left of a.results) {
      const id = left.id,
        right = scoreOf(b, id);
      if (
        id === combined ||
        left.topTwo == null ||
        right?.topTwo == null ||
        left.topTwo === right.topTwo
      )
        continue;
      const k = JSON.stringify([id, a.survey]);
      if (!grouped.has(k)) grouped.set(k, []);
      grouped.get(k).push({ a, b, id, left, right, pair });
    }
  }
  for (const items of grouped.values()) {
    items.sort(
      (x, y) =>
        x.pair.added.length +
          x.pair.removed.length -
          y.pair.added.length -
          y.pair.removed.length || x.pair.id.localeCompare(y.pair.id),
    );
    const { id, a, pair, left, right } = items[0];
    const evidence = [...new Set(items.flatMap((p) => [p.a, p.b]))];
    const alternatives = [left, right].sort(
      (x, y) => Number(y.topTwo) - Number(x.topTwo),
    );
    emit(
      'liste',
      [id],
      evidence,
      names.get(id) +
        ' · ' +
        alternatives.map(position).join(' ou ') +
        ' selon la liste',
      a.institute +
        ' · ' +
        items.length +
        (items.length === 1
          ? ' comparaison documentée'
          : ' comparaisons documentées'),
      pair.url,
      {
        headline:
          names.get(id) +
          ' · ' +
          alternatives.map(englishRank).join(' or ') +
          ', depending on the candidate list',
        detail:
          a.institute +
          ' · ' +
          items.length +
          (items.length === 1
            ? ' documented comparison'
            : ' documented comparisons'),
      },
    );
  }
  const duels = new Set();
  for (const row of [...data.rows].sort(byDate).reverse()) {
    if (row.round !== 'second' || row.results.length !== 2) continue;
    const ids = row.results.map((s) => s.id).sort();
    const key = ids.join('/');
    if (duels.has(key) || ids.includes(combined)) continue;
    duels.add(key);
    emit(
      'duel',
      ids,
      [row],
      ids.map((id) => names.get(id)).join(' face à '),
      row.institute + ' · premier duel retrouvé dans le corpus',
      row.url,
      {
        headline: ids.map((id) => names.get(id)).join(' vs '),
        detail:
          row.institute + ' · First time this matchup appears in our records',
      },
    );
  }

  // Compute each convergence with only the publications available that day.
  for (const day of new Set(waves.map((w) => w.b.published))) {
    for (const series of directions(waves, day)) {
      if (
        !series.matched ||
        series.id === combined ||
        !series.items.some((w) => w.b.published === day)
      )
        continue;
      const evidence = series.items.flatMap((w) => [w.a, w.b]);
      emit(
        'convergence',
        [series.id],
        evidence,
        names.get(series.id) +
          (series.direction > 0 ? ' · hausse' : ' · baisse') +
          ' chez ' +
          series.institutes +
          ' instituts',
        'Même liste testée, évolutions mesurées séparément.',
        series.items[0].url,
        {
          headline:
            names.get(series.id) +
            ' · ' +
            series.institutes +
            (series.direction > 0
              ? ' pollsters report a rise'
              : ' pollsters report a fall') +
            ' in support',
          detail:
            'Each pollster measured the change separately using the same candidate list.',
        },
      );
    }
  }
  const priority = Object.keys(types);
  events.sort(
    (a, b) =>
      b.date.localeCompare(a.date) ||
      priority.indexOf(a.kind) - priority.indexOf(b.kind) ||
      a.id.localeCompare(b.id),
  );
  if (new Set(events.map((e) => e.id)).size !== events.length)
    throw Error('Signal en double');
  return {
    version: 1,
    sourceCommit: data.sourceCommit,
    asOf: data.asOf,
    kinds: englishLink ? englishTypes : types,
    signals: events,
  };
}
