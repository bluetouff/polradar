import { canonicalInstitute } from './institute.mjs';
import { points, scoreOf } from './exploration.mjs';
import { periodStart } from './signal-model.mjs';

export const leadVersion = 'convergence-v2';
const order = (x, y) => (x.id < y.id ? -1 : x.id > y.id ? 1 : 0);

function rosterKey(row) {
  return row.results
    .map((s) => s.id)
    .sort()
    .join('/');
}
function scopeKey(liste, method) {
  return [liste, method.leadScope, method.leadBasis].join(':');
}

// Coverage of the entire first round. This does not select a pair or
// compute a lead. Only currentLead evaluates the latest scores.
export function firstRoundCoverage(data, methods, days = 30) {
  const start = periodStart(data.asOf, days);
  const groups = new Map();
  for (const row of data.rows) {
    if (
      row.round !== 'premier' ||
      row.published > data.asOf ||
      row.end < start ||
      row.end > data.asOf
    )
      continue;
    const method = methods.get(row.id);
    if (!method?.leadScope || !method.leadBasis) continue;
    const key = scopeKey(rosterKey(row), method);
    if (!groups.has(key)) groups.set(key, new Set());
    groups.get(key).add(canonicalInstitute(row.institute));
  }
  return {
    totalPerimetres: groups.size,
    minimumAtteint: [...groups.values()].filter((set) => set.size >= 2).length,
  };
}

// The grouping key is prepared from the reviewed questionnaire at build time.
// The roster is checked independently. An old edition is never proof of equivalence.
export function currentLead(data, rule, methods) {
  const { a, b, days, minimum } = rule;
  const arret = data.asOf;
  const debut = periodStart(arret, days);
  const groups = new Map(),
    horsPerimetre = [];
  for (const row of data.rows) {
    if (
      row.round !== 'premier' ||
      row.published > arret ||
      row.end < debut ||
      row.end > arret ||
      !scoreOf(row, a) ||
      !scoreOf(row, b)
    )
      continue;
    const method = methods.get(row.id);
    if (!method?.leadScope || !method.leadBasis) {
      horsPerimetre.push(row.id);
      continue;
    }
    const liste = rosterKey(row);
    const key = scopeKey(liste, method);
    if (!groups.has(key)) groups.set(key, { liste, method, waves: new Map() });
    const { waves } = groups.get(key);
    const institute = canonicalInstitute(row.institute);
    const last = waves.get(institute);
    if (!last || row.end > last[0].end) waves.set(institute, [row]);
    else if (row.end === last[0].end) last.push(row);
  }
  const groupes = [...groups.keys()].sort().map((key) => {
    const { liste, method, waves } = groups.get(key);
    const totaux = {
      favorables: 0,
      contraires: 0,
      egalites: 0,
      indetermines: 0,
    };
    const instituts = [...waves.keys()].sort().map((institut) => {
      const latest = waves.get(institut).sort(order);
      const scores = new Set();
      const preuves = latest.map((r) => {
        const x = scoreOf(r, a),
          y = scoreOf(r, b);
        const exact =
          x.value != null &&
          y.value != null &&
          x.below == null &&
          y.below == null;
        scores.add(exact ? x.value + '/' + y.value : '?');
        return {
          id: r.id,
          fin: r.end,
          publication: r.published,
          source: r.source,
          ecart: exact ? points(y.value, x.value) : null,
        };
      });
      const conflit = scores.size > 1;
      const n = preuves[0].ecart;
      const sens =
        conflit || n === null
          ? 'indetermines'
          : n > 0
            ? 'favorables'
            : n < 0
              ? 'contraires'
              : 'egalites';
      totaux[sens]++;
      return { institut, sens, conflit, preuves };
    });
    const total = instituts.length;
    const etat =
      total < minimum
        ? 'insuffisant'
        : totaux.favorables === total
          ? 'convergence'
          : totaux.contraires === total
            ? 'contraire'
            : totaux.egalites === total
              ? 'egalite'
              : totaux.indetermines === total
                ? 'indetermine'
                : 'mixte';
    return {
      liste,
      perimetre: method.leadScope,
      critere: method.leadBasis,
      etat,
      total,
      ...totaux,
      instituts,
    };
  });
  const etat =
    groupes.length > 1 ? 'separes' : (groupes[0]?.etat ?? 'insuffisant');
  return {
    methode: leadVersion,
    arret,
    debut,
    minimum,
    a,
    b,
    etat,
    groupes,
    horsPerimetre: horsPerimetre.sort(),
  };
}
