import { combined, scoreOf } from './exploration.mjs';
import { stableId } from './polls.mjs';
import { comparableWaves } from './signal-model.mjs';

export const memoryVersion = 'memoire-premier-tour-v1';
const newest = (a, b) =>
  b.date.localeCompare(a.date) || a.id.localeCompare(b.id);

// Two different observations from one survey are alternatives, never
// successive measurements. Only documented non-overlapping waves may
// support a confirmation or a contradiction through time.
function milestones(data, rows, methods) {
  const events = new Map();
  function record(type, candidat, motif, ...witnesses) {
    if (candidat === combined) return;
    const preuves = witnesses.map((r) => r.id);
    const date = witnesses
      .map((r) => r.published)
      .sort()
      .at(-1);
    const id = stableId('mem', [
      memoryVersion,
      candidat,
      type,
      date,
      preuves,
      witnesses.map((r) => scoreOf(r, candidat).topTwo),
    ]);
    const url =
      '/radar/memoire/#' + new URLSearchParams({ candidat, date, ref: id });
    events.set(id, { id, candidat, date, type, motif, preuves, url });
  }
  for (const row of rows.values()) {
    for (const result of row.results) {
      if (result.topTwo == null)
        record(
          'incertitude',
          result.id,
          'Le résultat ne permet pas de trancher la présence parmi les deux premiers.',
          row,
        );
    }
  }
  for (const pair of data.pairs) {
    const a = rows.get(pair.aId),
      b = rows.get(pair.bId);
    if (
      !a ||
      !b ||
      ['institute', 'survey', 'start', 'end'].some((k) => a[k] !== b[k])
    )
      continue;
    if (
      a.results.length === b.results.length &&
      a.results.every((s) => scoreOf(b, s.id))
    )
      continue;
    for (const result of a.results) {
      const other = scoreOf(b, result.id);
      if (
        result.topTwo == null ||
        other?.topTwo == null ||
        result.topTwo === other.topTwo
      )
        continue;
      record(
        'bascule',
        result.id,
        'Dans les deux premiers sur une seule des deux listes du même sondage.',
        a,
        b,
      );
    }
  }
  for (const { a, b, id, left, right } of comparableWaves(data)) {
    if (
      !rows.has(a.id) ||
      !rows.has(b.id) ||
      left.topTwo == null ||
      right.topTwo == null
    )
      continue;
    const x = methods.get(a.id),
      y = methods.get(b.id);
    if (
      !x.perimetre ||
      !x.critere ||
      x.perimetre !== y.perimetre ||
      x.critere !== y.critere
    )
      continue;
    if (left.topTwo === right.topTwo)
      record(
        'confirmation',
        id,
        right.topTwo
          ? 'Dans les deux premiers sur deux vagues comparables.'
          : 'Hors des deux premiers sur deux vagues comparables.',
        a,
        b,
      );
    else
      record(
        'contradiction',
        id,
        right.topTwo
          ? 'Entrée dans les deux premiers sur la nouvelle vague comparable.'
          : 'Sortie des deux premiers sur la nouvelle vague comparable.',
        a,
        b,
      );
  }
  return [...events.values()].sort(newest);
}

export function buildMemory(data, methods, contexte) {
  const rows = data.rows
    .filter(
      (r) =>
        r.round === 'premier' &&
        r.published <= data.asOf &&
        r.start <= r.end &&
        r.end <= r.published,
    )
    .sort(
      (a, b) =>
        b.published.localeCompare(a.published) || a.id.localeCompare(b.id),
    );
  const names = new Set(rows.flatMap((r) => r.results.map((s) => s.id)));
  const preuves = rows.map((r) => {
    const method = methods.get(r.id);
    if (!method?.questionnaire)
      throw Error('Questionnaire du premier tour indisponible');
    return {
      id: r.id,
      enquete: r.survey,
      institut: r.institute,
      debut: r.start,
      fin: r.end,
      publication: r.published,
      source: r.source,
      questionnaire: method.questionnaire,
      url: r.url,
      titre: r.title,
      resultats: r.results.map((s) => ({
        id: s.id,
        qualifie: s.topTwo,
        rang: s.rank,
        score: s.value,
        sous: s.below,
      })),
    };
  });
  const doc = {
    version: 1,
    sourceCommit: data.sourceCommit,
    asOf: data.asOf,
    methodVersion: memoryVersion,
    debut: preuves.at(-1)?.publication ?? data.asOf,
    jours: 30,
    candidats: data.people
      .filter((p) => p.id !== combined && names.has(p.id))
      .map((p) => ({ id: p.id, nom: p.name })),
    preuves,
    journal: milestones(data, new Map(rows.map((r) => [r.id, r])), methods),
    contexte: contexte
      .filter((e) => e.date <= data.asOf && e.publication <= data.asOf)
      .sort(newest),
    archives: data.archives.map(
      ({ id, asOf, available, availability, url }) => ({
        id,
        asOf,
        available,
        availability,
        url,
      }),
    ),
  };
  if (Buffer.byteLength(JSON.stringify(doc)) > 2 * 1024 * 1024)
    throw Error('Mémoire du premier tour au-delà de 2 Mio');
  return doc;
}
