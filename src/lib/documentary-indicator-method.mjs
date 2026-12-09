export const documentaryFacets = {
  age: [
    'Âge de départ',
    'Le texte fixe un âge ou indique explicitement le devenir de l’âge légal.',
  ],
  duree: [
    'Durée de cotisation',
    'Le texte indique un seuil chiffré de cotisation pour le départ ou la liquidation.',
  ],
  acces: [
    'Conditions d’accès',
    'Le texte définit un critère opérationnel d’accès au départ ou une exception.',
  ],
  pension: [
    'Ajustement de la pension',
    'Le texte indique comment un écart aux conditions modifie la pension.',
  ],
  calendrier: [
    'Calendrier',
    'Le texte date l’entrée en vigueur ou décrit un horizon de transition.',
  ],
};

export const documentaryStates = {
  D: 'Documenté',
  M: 'Non trouvé dans les sources examinées',
  R: 'À relire',
  C: 'Contradiction à examiner',
  N: 'Sans objet',
  U: 'Applicabilité à établir',
};

export const transitionKinds = {
  evolution: 'Évolution établie',
  retrait: 'Retrait explicite',
  precision: 'Précision',
  maintien: 'Condition reprise',
  'mise-a-jour-documentaire': 'Enrichissement documentaire',
  'non-comparable': 'Comparaison impossible',
  'a-relire': 'À relire',
};

export const documentaryMethods = {
  repers: {
    id: 'reperes-depart-retraite',
    version: 1,
    url: '/methode/#reperes-documentaires',
  },
  evolution: {
    id: 'transitions-documentaires',
    version: 1,
    url: '/methode/#transitions-documentaires',
  },
};

/** Counts apply to facets of one reviewed version, regardless of source count. */
export function countDocumentaryFacets(facets) {
  const categories = { D: 0, M: 0, R: 0, C: 0, N: 0, U: 0 };
  for (const { state } of facets) categories[state]++;
  const { D, M, R, C, U } = categories;
  const denominator = D + M + R + C;
  const reason = U
    ? 'Applicabilité en cours de qualification.'
    : R
      ? 'Une partie des repères reste à relire.'
      : denominator === 0
        ? 'Aucun repère applicable.'
        : null;
  return {
    status: reason ? 'donnees-insuffisantes' : 'disponible',
    reason,
    value: reason ? null : (100 * D) / denominator,
    numerator: D,
    denominator: U ? null : denominator,
    categories,
  };
}

function endOfDate(value) {
  const date = new Date(value.padEnd(10, '-01') + 'T00:00:00Z');
  if (value.length === 4) date.setUTCFullYear(date.getUTCFullYear() + 1);
  else if (value.length === 7) date.setUTCMonth(date.getUTCMonth() + 1);
  else date.setUTCDate(date.getUTCDate() + 1);
  return date.toISOString().slice(0, 10);
}

export function transitionWindow(date, { start, end }) {
  if (!date || date.kind === 'consultation') return 'date-indeterminee';
  const low =
    date.value +
    (date.value.length === 4 ? '-01-01' : date.value.length === 7 ? '-01' : '');
  const high = endOfDate(low.slice(0, date.value.length));
  if (high <= start || low >= end) return 'hors-fenetre';
  if (low >= start && high <= end) return 'dans-fenetre';
  return 'date-indeterminee';
}

export function countDocumentaryTransitions(tracks, transitions) {
  const examined = new Set();
  const changed = new Set();
  const events = new Set();
  const uncertain = new Set();
  const pending = new Set();
  for (const { id, track, kind, inWindow } of transitions) {
    if (kind === 'a-relire') pending.add(id);
    if (inWindow === 'date-indeterminee') uncertain.add(id);
    if (
      inWindow !== 'dans-fenetre' ||
      ['a-relire', 'non-comparable', 'mise-a-jour-documentaire'].includes(kind)
    )
      continue;
    examined.add(track);
    if (kind === 'evolution' || kind === 'retrait') {
      changed.add(track);
      events.add(id);
    }
  }
  const categories = {
    N: new Set(tracks).size,
    Q: examined.size,
    K: changed.size,
    E: events.size,
    datesIndeterminees: uncertain.size,
    aRelire: pending.size,
  };
  return {
    status: categories.Q ? 'disponible' : 'donnees-insuffisantes',
    reason: categories.Q
      ? null
      : 'Aucune transition politique qualifiée dans cette fenêtre.',
    value: categories.Q ? categories.K : null,
    numerator: null,
    denominator: null,
    categories,
  };
}

export function documentaryDelta(before, after) {
  if (
    !before?.quantity ||
    !after?.quantity ||
    !Number.isFinite(before.value) ||
    !Number.isFinite(after.value) ||
    ![
      'quantity',
      'unit',
      'currency',
      'priceBasis',
      'period',
      'population',
    ].every((key) => before[key] && before[key] === after[key])
  )
    return null;
  return {
    value: after.value - before.value,
    unit: after.unit === 'pourcentage' ? 'points de pourcentage' : after.unit,
    quantity: after.quantity,
    currency: after.currency,
    priceBasis: after.priceBasis,
    period: after.period,
    population: after.population,
  };
}
