import { combined, points, scoreOf } from './exploration.mjs';
import { canonicalInstitute } from './institute.mjs';
import { comparableWaves, periodStart } from './signal-model.mjs';
import {
  candidats,
  fenetres,
  libelleAffirmation,
  lienAffirmation,
  lireSelection,
  periodesProgression,
} from './affirmations.mjs';

const nombre = (n, nom, pluriel = nom + 's') =>
  n + ' ' + (n > 1 ? pluriel : nom);
const ordre = (a, b) => (a === b ? 0 : a < b ? -1 : 1);
const recent = (a, b) =>
  ordre(b.end, a.end) || ordre(b.published, a.published) || ordre(a.id, b.id);
export const referenceLecture = ({ lecture, candidat, jours }) =>
  [lecture, candidat, jours].filter(Boolean).join('-');

// Keep the same documented units as the comparable-wave and lead analyses.
// The list of candidates alone cannot establish protocol equivalence.
function perimeter(row, methods) {
  const m = methods.get(row.id);
  if (!m?.leadScope || !m.leadBasis) return null;
  return JSON.stringify([
    row.results.map((r) => r.id).sort(),
    m.leadScope,
    m.leadBasis,
  ]);
}

function progression(data, rows, methods, candidat) {
  const measures = rows.filter((r) => scoreOf(r, candidat));
  const byId = new Map(measures.map((r) => [r.id, r]));
  const pairs = [];
  const seen = new Set();
  for (const { a, b, id, left, right } of comparableWaves(data)) {
    if (id !== candidat || !byId.has(a.id) || !byId.has(b.id)) continue;
    const key = a.id + '/' + b.id;
    const scope = perimeter(a, methods);
    if (
      !scope ||
      scope !== perimeter(b, methods) ||
      seen.has(key) ||
      !Number.isFinite(left.value) ||
      !Number.isFinite(right.value) ||
      left.below != null ||
      right.below != null
    )
      continue;
    seen.add(key);
    pairs.push({
      avant: a.id,
      apres: b.id,
      ecart: points(left.value, right.value),
    });
  }
  pairs.sort(
    (a, b) =>
      recent(byId.get(a.apres), byId.get(b.apres)) || ordre(a.avant, b.avant),
  );
  const total = pairs.length;
  const hausses = pairs.filter((p) => p.ecart > 0).length;
  const stables = pairs.filter((p) => p.ecart === 0).length;
  const baisses = total - hausses - stables;
  const preuves = [...new Set(pairs.flatMap((p) => [p.avant, p.apres]))];
  const derniere = total ? byId.get(pairs[0].apres).end : null;
  const verdict = !total
    ? 'indetermine'
    : hausses === total
      ? 'verifie'
      : !hausses
        ? 'contredit'
        : 'partiel';
  const conclusion = !total
    ? 'Aucune paire de vagues comparables sur la période. ' +
      nombre(measures.length, 'mesure') +
      ' de premier tour.'
    : nombre(hausses, 'hausse') +
      ', ' +
      nombre(stables, 'score stable', 'scores stables') +
      ' et ' +
      nombre(baisses, 'baisse') +
      ' sur ' +
      nombre(total, 'comparaison') +
      '. ' +
      nombre(preuves.length, 'mesure') +
      ' sur ' +
      measures.length +
      ' entrent dans ces comparaisons. Dernière vague comparable le ' +
      derniere.split('-').reverse().join('/') +
      '.';
  const effectifs = {
    hausses,
    stables,
    baisses,
    mesures: measures.length,
    horsSerie: measures.length - preuves.length,
  };
  return {
    methode: 'progression-v1',
    verdict,
    conclusion,
    limites: [
      'Le calcul conserve les vagues du même institut, avec les mêmes candidatures et un périmètre comparable. Les deux terrains doivent se terminer dans la période et ne pas se chevaucher.',
      'Chaque écart décrit deux scores publiés. Une hausse ne démontre ni sa significativité statistique ni sa poursuite depuis la dernière vague.',
    ],
    preuves: total ? preuves : measures.map((r) => r.id),
    effectifs: { ...effectifs, paires: total },
    detail: { ...effectifs, paires: pairs, derniere },
  };
}

// Ranked results already handle censored scores. Tied first or second ranks,
// unknown ranks and collective candidacies cannot identify a unique runner-up.
export function deuxieme(row) {
  const second = row.results.filter((s) => s.rank === 2);
  const s = second[0];
  if (
    second.length !== 1 ||
    s.id === combined ||
    !s.topTwo ||
    !Number.isFinite(s.value) ||
    s.below != null
  )
    return null;
  return s;
}

function convergence(rows, methods) {
  const scopes = new Map(),
    ecartes = [];
  for (const r of rows) {
    const key = perimeter(r, methods);
    if (!key) {
      ecartes.push(r.id);
      continue;
    }
    const institut = canonicalInstitute(r.institute);
    if (!scopes.has(key)) scopes.set(key, new Map());
    const entries = scopes.get(key);
    if (!entries.has(institut)) entries.set(institut, []);
    const last = entries.get(institut);
    // rows are ordered by descending end date. Keep *all* ties.
    if (!last.length || last[0].end === r.end) last.push(r);
  }
  const groupes = [];
  for (const group of scopes.values()) {
    const instituts = [];
    for (const [institut, items] of group) {
      const choices = new Set(items.map((r) => deuxieme(r)?.id ?? null));
      instituts.push({
        institut,
        deuxieme: choices.size === 1 ? [...choices][0] : null,
        preuves: items.map((r) => r.id),
      });
    }
    const distinct = new Set(
      instituts.flatMap((i) => (i.deuxieme ? [i.deuxieme] : [])),
    );
    const statut =
      instituts.length < 2
        ? 'isole'
        : distinct.size > 1
          ? 'desaccord'
          : instituts.some((i) => i.deuxieme === null)
            ? 'incertain'
            : 'accord';
    groupes.push({ statut, instituts });
  }
  const count = (statut) => groupes.filter((g) => g.statut === statut).length;
  const accords = count('accord'),
    desaccords = count('desaccord'),
    incertains = count('incertain'),
    isoles = count('isole');
  const total = accords + desaccords + incertains;
  // A single qualifying counterexample disproves a universal statement.
  // One-institute groups cannot establish agreement or disagreement.
  const secondPlaces = new Set(
    groupes.flatMap((g) => g.instituts.map((i) => i.deuxieme)),
  );
  const divergent =
    accords > 1 && accords === groupes.length && secondPlaces.size > 1;
  const series =
    groupes.find((g) => g.statut === 'desaccord') ??
    groupes.find((g) => g.statut === 'accord');
  const first = series?.instituts.find((i) => i.deuxieme);
  const other = series?.instituts.find(
    (i) =>
      i !== first &&
      i.deuxieme &&
      (series.statut === 'accord' || i.deuxieme !== first.deuxieme),
  );
  const witnesses = first && other ? [first.preuves[0], other.preuves[0]] : [];
  const verdict = desaccords
    ? 'contredit'
    : !total || incertains || isoles || ecartes.length || divergent
      ? 'indetermine'
      : 'verifie';
  const conclusion = !total
    ? 'Aucun périmètre comparable ne réunit deux instituts. Impossible de conclure à l’unanimité.'
    : nombre(accords, 'accord') +
      ', ' +
      nombre(desaccords, 'désaccord') +
      ' et ' +
      nombre(incertains, 'classement incertain', 'classements incertains') +
      ' sur ' +
      nombre(total, 'comparaison') +
      ' entre instituts.' +
      (isoles
        ? ' ' + nombre(isoles, 'périmètre') + ' avec un seul institut.'
        : '') +
      (divergent ? ' La deuxième place diffère selon le périmètre.' : '');
  const effectifs = {
    accords,
    desaccords,
    incertains,
    isoles,
    mesures: rows.length,
  };
  return {
    methode: 'deuxieme-v1',
    verdict,
    conclusion,
    limites: [
      'Même liste et même périmètre documenté. La dernière fin de terrain de chaque institut est retenue, y compris les résultats simultanés.',
      'Une deuxième place ambiguë, une liste isolée ou un périmètre non documenté empêche de confirmer la phrase. Un désaccord établi suffit à la contredire.',
    ],
    preuves: [
      ...new Set([
        ...witnesses,
        ...groupes.flatMap((g) => g.instituts.flatMap((i) => i.preuves)),
        ...ecartes,
      ]),
    ],
    effectifs: { ...effectifs, ecartes: ecartes.length },
    detail: { ...effectifs, groupes, ecartes },
  };
}

export function verifierLecture(data, methods, query) {
  const q = lireSelection(lienAffirmation(query).split('#')[1], data.people);
  if (!q?.lecture || (q.edition && q.edition !== data.sourceCommit))
    throw Error('Sélection ou édition non disponible');
  const debut = periodStart(data.asOf, q.jours);
  const rows = data.rows
    .filter(
      (r) =>
        r.round === 'premier' &&
        r.end >= debut &&
        r.end <= data.asOf &&
        r.published <= data.asOf,
    )
    .sort(recent);
  const result =
    q.lecture === 'progression'
      ? progression(data, rows, methods, q.candidat)
      : convergence(rows, methods);
  return {
    id: referenceLecture(q),
    libelle: libelleAffirmation(q, data.people),
    url:
      'https://polradar.fr' +
      lienAffirmation({ ...q, edition: data.sourceCommit }),
    debut,
    ...result,
  };
}

export function lecturesPubliees(data, analysis) {
  if (
    data.asOf !== analysis.asOf ||
    data.sourceCommit !== analysis.sourceCommit
  )
    throw Error(
      'Les questionnaires et les observations ne sont pas de la même édition.',
    );
  const methods = new Map(analysis.methods.map((m) => [m.id, m]));
  const queries = [
    ...fenetres.map((jours) => ({ lecture: 'deuxieme', jours })),
    ...candidats(data.people).flatMap(({ id: candidat }) =>
      periodesProgression.map((jours) => ({
        lecture: 'progression',
        candidat,
        jours,
      })),
    ),
  ];
  return {
    version: 1,
    sourceCommit: data.sourceCommit,
    asOf: data.asOf,
    questions: queries.map((q) => {
      const { detail, debut, ...summary } = verifierLecture(data, methods, q);
      return summary;
    }),
  };
}
