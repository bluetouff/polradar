import { stability } from './coverage.mjs';
import { combined, points } from './exploration.mjs';
import { canonicalInstitute } from './institute.mjs';
import { classify } from './signal-model.mjs';
import { podium } from './switch.mjs';

const score = (p, id) => p.resultats.find((s) => s.id === id);
const institute = (p) => canonicalInstitute(p.institut);
const distinctSurveys = (rows) => new Set(rows.map((p) => p.enquete)).size;

function outcome(rows, id) {
  const cell = classify(
    rows.map((p) => ({ results: [{ id, topTwo: score(p, id)?.qualifie }] })),
    id,
  );
  return {
    all: 'toujours',
    none: 'jamais',
    unknown: 'indetermine',
    mixed: 'variable',
    absent: 'absent',
  }[cell.status];
}

// One survey can test many lists. Count each survey only once per institute.
function dependence(rows, id) {
  const institutes = [...new Set(rows.map(institute))];
  return {
    etat: outcome(rows, id),
    instituts: institutes
      .map((nom) => ({
        nom,
        enquetes: distinctSurveys(rows.filter((p) => institute(p) === nom)),
        sans: outcome(
          rows.filter((p) => institute(p) !== nom),
          id,
        ),
      }))
      .sort(
        (a, b) => b.enquetes - a.enquetes || a.nom.localeCompare(b.nom, 'fr'),
      ),
  };
}

function distance(rows, id) {
  const strict = rows
    .map(podium)
    .filter((p) => p?.top[2].id === id)
    .sort((a, b) => a.gap - b.gap);
  const tests = strict.length;
  // Keep the half step for an even number of observations. Gaps are in points.
  const sum = tests
    ? [Math.floor((tests - 1) / 2), Math.floor(tests / 2)].reduce(
        (n, i) => n + Math.round(strict[i].gap * 100),
        0,
      )
    : 0;
  return {
    tests,
    enquetes: distinctSurveys(strict.map((p) => p.proof)),
    mediane: tests ? sum / 200 : null,
    minimum: strict[0]?.gap ?? null,
    maximum: strict.at(-1)?.gap ?? null,
    preuves: strict.map((p) => p.proof.id),
  };
}

// Restrict sensitivity to one change. A swap removes AND adds a name.
export function singlePivot(pair) {
  if (
    pair.mode !== 'options' ||
    pair.etat !== 'partielle' ||
    pair.manquants.length ||
    pair.differences.some((k) => k !== 'scenario')
  )
    return null;
  const names = [...pair.retires, ...pair.ajoutes];
  return names.length === 1 && names[0] !== combined ? names[0] : null;
}
function sensitivity(pairs, id) {
  const counts = () => ({
    paires: 0,
    changementsRang: 0,
    bascules: 0,
    indetermine: 0,
  });
  const all = counts();
  const surveys = new Set();
  /** @type {Map<string, ReturnType<typeof counts> & {
   *   id: string,
   *   comparaisons: string[],
   *   amplitudes: { comparaison: string, points: number | null, rangs: number | null }[],
   *   surveys: Set<string>,
   * }>} */
  const byPivot = new Map();
  for (const { a, b, c } of pairs) {
    const pivot = singlePivot(c);
    if (
      !pivot ||
      a.enquete !== b.enquete ||
      a.debut !== b.debut ||
      a.fin !== b.fin ||
      a.institut !== b.institut
    )
      continue;
    if (!byPivot.has(pivot))
      byPivot.set(pivot, {
        id: pivot,
        ...counts(),
        comparaisons: [],
        amplitudes: [],
        surveys: new Set(),
      });
    const group = byPivot.get(pivot);
    group.comparaisons.push(c.id);
    group.surveys.add(a.enquete);
    surveys.add(a.enquete);
    const x = score(a, id),
      y = score(b, id);
    const uncertain = [x, y].some((s) => s.qualifie == null || s.rang == null);
    group.amplitudes.push({
      comparaison: c.id,
      points:
        x.score == null || y.score == null
          ? null
          : Math.abs(points(x.score, y.score)),
      rangs: uncertain ? null : Math.abs(x.rang - y.rang),
    });
    for (const tally of [all, group]) {
      tally.paires++;
      if (uncertain) tally.indetermine++;
      else {
        if (x.rang !== y.rang) tally.changementsRang++;
        if (x.qualifie !== y.qualifie) tally.bascules++;
      }
    }
  }
  return {
    ...all,
    enquetes: surveys.size,
    pivots: [...byPivot.values()]
      .map(({ surveys: involved, ...group }) => ({
        ...group,
        enquetes: involved.size,
      }))
      .sort(
        (a, b) =>
          b.bascules - a.bascules ||
          b.paires - a.paires ||
          a.id.localeCompare(b.id),
      ),
  };
}

// The register is the authority for comparability. Never join two disconnected
// sequences merely because their lists are identical.
function repetition(pairs, id) {
  const components = new Set(),
    membership = new Map();
  const comparaisons = [];
  for (const { a, b, c } of pairs) {
    if (
      !['vagues', 'instituts'].includes(c.mode) ||
      c.etat !== 'etablie' ||
      !c.memePerimetre ||
      a.enquete === b.enquete ||
      !a.perimetre ||
      a.perimetre !== b.perimetre ||
      !a.critere ||
      a.critere !== b.critere
    )
      continue;
    comparaisons.push(c.id);
    const left = membership.get(a),
      right = membership.get(b);
    const group = left ?? right ?? new Set();
    if (left && right && left !== right) {
      components.delete(right);
      for (const row of right) {
        group.add(row);
        membership.set(row, group);
      }
    }
    components.add(group);
    for (const p of [a, b]) {
      group.add(p);
      membership.set(p, group);
    }
  }
  const result = {
    groupes: components.size,
    constants: 0,
    variables: 0,
    indetermine: 0,
    comparaisons,
  };
  for (const group of components) {
    const state = outcome([...group], id);
    if (state === 'variable') result.variables++;
    else if (state === 'indetermine') result.indetermine++;
    else result.constants++;
  }
  return result;
}

export function buildIndicators(doc) {
  const active = doc.preuves.filter((p) => p.dansFenetre);
  const register = new Map(doc.preuves.map((p) => [p.id, p]));
  const candidats = [];
  for (const { id, nom } of doc.candidats) {
    if (id === combined) continue;
    const rows = active.filter((p) => p.liste.includes(id));
    if (!rows.length) continue;
    const byId = new Map(rows.map((p) => [p.id, p]));
    const pairs = doc.comparaisons
      .filter((c) => byId.has(c.a) && byId.has(c.b))
      .map((c) => ({ a: byId.get(c.a), b: byId.get(c.b), c }));
    // Like waveLinks, permit the documented earlier baseline only for
    // repetition. It is not a test of the current thirty days.
    const baselines = doc.comparaisons
      .filter(
        (c) =>
          c.mode === 'vagues' &&
          c.etat === 'etablie' &&
          byId.has(c.b) &&
          !byId.has(c.a) &&
          register.get(c.a)?.liste.includes(id),
      )
      .map((c) => ({ a: register.get(c.a), b: byId.get(c.b), c }));
    candidats.push({
      id,
      nom,
      url: 'https://polradar.fr/radar/bascules/#candidat=' + id,
      stabilite: stability(doc, id),
      sensibilite: sensitivity(pairs, id),
      reproductibilite: repetition([...pairs, ...baselines], id),
      dependance: dependence(rows, id),
      distance: distance(rows, id),
      preuves: rows.map((p) => p.id),
    });
  }
  return {
    version: 1,
    methodVersion: 'indicateurs-premier-tour-v1',
    sourceCommit: doc.sourceCommit,
    asOf: doc.asOf,
    debut: doc.debut,
    candidats,
  };
}
