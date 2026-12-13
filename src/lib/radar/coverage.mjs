import { combined } from './exploration.mjs';
import { canonicalInstitute } from './institute.mjs';
import { classify } from './signal-model.mjs';

const roster = (p) => JSON.stringify([...p.liste].sort());
function groups(rows, key) {
  const result = new Map();
  for (const row of rows) {
    const id = key(row);
    if (!result.has(id)) result.set(id, []);
    result.get(id).push(row);
  }
  return [...result.values()];
}
const inScope = (doc, id) =>
  doc.preuves.filter(
    (p) => p.dansFenetre && (!id || (id !== combined && p.liste.includes(id))),
  );
const survey = (p) => p.enquete;
const institute = (p) => canonicalInstitute(p.institut);

// Count each roster once. A survey may have tested it more than once.
// Only the second endpoint of a reviewed wave has to lie inside the window.
export function coverage(doc, candidat = '') {
  const active = inScope(doc, candidat);
  const lists = groups(active, roster);
  const pairs = doc.comparaisons.filter(
    (c) => !candidat || c.candidats.includes(candidat),
  );
  const between = pairs.filter((c) => c.mode === 'instituts');
  return {
    listes: lists.length,
    uniques: lists.filter((g) => g.every((p) => p.enquete === g[0].enquete))
      .length,
    enquetes: new Set(active.map(survey)).size,
    observations: active.length,
    unInstitut: lists.filter((g) =>
      g.every((p) => institute(p) === institute(g[0])),
    ).length,
    rapprochements: between.length,
    partielles: between.filter((c) => c.etat === 'partielle').length,
    pairesInternes: pairs.filter(
      (c) => c.mode === 'vagues' || c.mode === 'sansSerie',
    ).length,
    vagues: pairs.filter((c) => c.mode === 'vagues' && c.etat === 'etablie')
      .length,
    sansSerie: pairs.filter((c) => c.mode === 'sansSerie').length,
  };
}

// Use the Radar's exact decision rule for the three units of observation.
// A confirmed yes and no can coexist with further inconclusive tests.
export function stability(doc, candidat, configurations = undefined) {
  const ids =
    configurations && new Set(configurations.flatMap((c) => c.preuves));
  const active = inScope(doc, candidat)
    .filter((p) => !ids || ids.has(p.id))
    .map((p) => ({
      liste: p.liste,
      enquete: p.enquete,
      results: p.resultats
        .filter((s) => s.id === candidat)
        .map((s) => ({ id: s.id, topTwo: s.qualifie })),
    }));
  const status = {
    all: 'toujours',
    mixed: 'variable',
    none: 'jamais',
    unknown: 'indetermine',
  };
  const summarize = (items) => {
    const totals = {
      total: 0,
      toujours: 0,
      variable: 0,
      jamais: 0,
      indetermine: 0,
    };
    for (const group of items) {
      const { status: key } = classify(group, candidat);
      if (key === 'absent') continue;
      totals.total++;
      totals[status[key]]++;
    }
    return totals;
  };
  return {
    enquetes: summarize(groups(active, survey)),
    listes: summarize(groups(active, roster)),
    tests: summarize(active.map((p) => [p])),
  };
}

// Break ties among the best documented candidates by the number of surveys
// with both outcomes, then by the existing order in the register.
export function stabilityExample(doc) {
  const candidates = doc.candidats
    .filter((c) => c.id !== combined)
    .map(({ id, nom }) => ({ id, nom, ...stability(doc, id) }))
    .filter((c) => c.listes.total);
  return candidates.sort(
    (a, b) =>
      b.listes.total - a.listes.total ||
      b.enquetes.variable - a.enquetes.variable,
  )[0];
}

// Preserve the register's links. Identical lists, adjacent dates or matching
// labels alone are insufficient evidence of a usable time series.
export function waveLinks(doc, candidat = '') {
  const sources = new Map(doc.preuves.map((p) => [p.id, p]));
  return doc.comparaisons
    .filter(
      (c) =>
        ['vagues', 'sansSerie'].includes(c.mode) &&
        (!candidat || c.candidats.includes(candidat)),
    )
    .map((c) => {
      const a = sources.get(c.a),
        b = sources.get(c.b);
      const reviewed = c.mode === 'vagues' && c.etat === 'etablie';
      const movement =
        candidat &&
        doc.mouvements.find(
          (m) => m.comparaison === c.id && m.candidat === candidat,
        );
      return {
        a,
        b,
        comparison: c,
        comparable: reviewed && (!candidat || movement?.etat === 'evolution'),
        movement: movement || null,
      };
    })
    .sort(
      (x, y) =>
        y.b.fin.localeCompare(x.b.fin) || y.a.fin.localeCompare(x.a.fin),
    );
}
