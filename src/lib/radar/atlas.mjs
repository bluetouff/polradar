import { singlePivot } from './indicators.mjs';
import { switchPairs, switchView } from './switch.mjs';
import { namesOf } from './reading.mjs';
const french = new Intl.DateTimeFormat('fr-FR', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
});

export const readingUrl = (c, rev) => c.url + '&edition=' + rev;

function second(p) {
  const entries = p.resultats.filter(
    (s) => s.rang === 2 && s.qualifie === true,
  );
  return entries.length === 1 ? entries[0] : null;
}

// The original register has no preferred direction for a pair. Always give
// the list containing the selected name the left-hand position.
export function atlas(doc) {
  const names = namesOf(doc);
  const strict = switchPairs(doc);
  const graphs = new Map(strict.map((p) => [p.id, p]));
  const proofs = new Map(
    doc.preuves.filter((p) => p.dansFenetre).map((p) => [p.id, p]),
  );
  const groups = new Map();
  for (const c of doc.comparaisons) {
    const id = singlePivot(c);
    if (!id || !names.has(id)) continue;
    const inverse = c.ajoutes.length === 1;
    const a = proofs.get(inverse ? c.b : c.a),
      b = proofs.get(inverse ? c.a : c.b);
    if (
      !a ||
      !b ||
      a.enquete !== b.enquete ||
      a.institut !== b.institut ||
      a.debut !== b.debut ||
      a.fin !== b.fin ||
      !a.liste.includes(id) ||
      b.liste.includes(id)
    )
      continue;
    const name = names.get(id);
    if (!groups.has(id)) groups.set(id, { id, name, rows: [] });
    const pair = graphs.get(c.id);
    const left = second(a),
      right = second(b);
    const graph = pair ? switchView(doc, strict, pair, inverse) : null;
    groups.get(id).rows.push({
      id: c.id,
      a,
      b,
      graph,
      left,
      right,
      date: french
        .formatRange(new Date(a.debut), new Date(a.fin))
        .replace(/\s*–\s*/u, ' au '),
      proof: readingUrl(c, doc.sourceCommit),
      change: left && right ? left.id !== right.id : null,
    });
  }
  const pivots = [...groups.values()]
    .map((g) => {
      const rows = g.rows.sort(
        (a, b) => b.a.fin.localeCompare(a.a.fin) || a.id.localeCompare(b.id),
      );
      return {
        ...g,
        rows,
        total: new Set(rows.map((r) => r.a.enquete)).size,
        changes: rows.filter((r) => r.change).length,
        unknown: rows.filter((r) => r.change === null).length,
      };
    })
    .sort(
      (a, b) =>
        b.total - a.total ||
        b.changes - a.changes ||
        a.name.localeCompare(b.name, 'fr'),
    );
  const other = strict
    .filter((p) => !singlePivot(p.comparison))
    .map((p) => switchView(doc, strict, p));
  return { pivots, other };
}

export function selection(hash, revision, pivots, candidates) {
  if (!hash || hash === '#') return { pivot: pivots[0] ?? '' };
  if (!hash.startsWith('#') || hash.length > 150) return null;
  const params = new URLSearchParams(hash.slice(1));
  const kind = params.has('candidat') ? 'candidat' : 'pivot';
  for (const key of params.keys()) {
    if (![kind, 'edition'].includes(key) || params.getAll(key).length !== 1)
      return null;
  }
  if (params.has('edition') && params.get('edition') !== revision) return null;
  const id = params.get(kind);
  if (!(kind === 'candidat' ? candidates : pivots).includes(id)) return null;
  return { [kind]: id };
}
