import { combined, points, scoreOf } from './exploration.mjs';
import { leadScope, stableId } from './polls.mjs';
import { comparableWaves } from './signal-model.mjs';
import {
  differences,
  fieldText,
  fields,
  formatDay,
  percent,
  pts,
  rankText,
} from './series-review.mjs';

export const seriesVersion = 'series-premier-tour-v1';

export function questionnaireFields(poll, reviewedThrough, questionSource) {
  const scope = leadScope(poll, reviewedThrough);
  return {
    perimetre: scope.leadScope,
    critere: scope.leadBasis,
    population: poll.population,
    recueil: poll.method,
    base: poll.question.base,
    question: poll.question.wording,
    scenario: poll.scenario,
    revue: poll.question.checked,
    questionnaire: questionSource.split('#')[0] + '#page=' + poll.question.page,
    unite: poll.rounding === 'unite',
  };
}

// A family is a literal hypothesis, never an inferred party affiliation.
// Require both a documented label and a unique named option on the ballot.
const families = [
  {
    key: 'droite-centre',
    label: 'Candidature unique de la droite et du centre',
    matches:
      /^(?:Édouard |Gabriel |Bruno |David )?(Philippe|Attal|Retailleau|Lisnard)(?: seul candidat de la droite et du centre|, candidature unique de la droite et du centre| seul dans le bloc droite-centre| seul pour le bloc central et LR)$/u,
    options: ['philippe', 'attal', 'lisnard', 'retailleau'],
  },
  {
    key: 'centre',
    label: 'Candidature unique du centre',
    matches:
      /^(?:Bloc central )?(?:Édouard |Gabriel )?(Philippe|Attal)(?: seul au centre(?:, avec \p{L}+)?| candidat unique du centre| seul)$/u,
    options: ['attal', 'philippe'],
  },
  {
    key: 'gauche-hors-lfi',
    label: 'Gauche unie hors LFI',
    matches:
      /^(?:Raphaël |François |Philippe et |Attal et )?(Glucksmann|Hollande|Ruffin)(?: candidat unique de la gauche hors LFI|, gauche hors LFI unie(?:, avec (?:Bardella|Le Pen))?)$/u,
    options: ['hollande', 'glucksmann', 'ruffin'],
  },
  {
    key: 'gauche-hors-npa',
    label: 'Gauche unie hors NPA',
    matches:
      /^(?:François |Jean-Luc )?(Ruffin|Mélenchon), candidat unique de la gauche hors NPA$/u,
    options: ['ruffin', 'melenchon'],
  },
];

function actor(row, family) {
  const label = fieldText(row.scenario).replace(/^Premier tour · /u, '');
  const surname = label.match(family.matches)?.[1];
  if (
    !surname ||
    (family.key === 'centre' &&
      label.endsWith(' seul') &&
      !label.startsWith('Bloc central '))
  )
    return null;
  const found = family.options.filter((id) => scoreOf(row, id));
  const person = surname === 'Mélenchon' ? 'melenchon' : surname.toLowerCase();
  return found.length === 1 && found[0] === person ? person : null;
}

const order = (a, b) =>
  a.published.localeCompare(b.published) ||
  a.end.localeCompare(b.end) ||
  a.id.localeCompare(b.id);
const roster = (row) => row.results.map((r) => r.id).sort();
const scopeMatches = (a, b) =>
  a.perimetre &&
  a.perimetre === b.perimetre &&
  a.critere &&
  a.critere === b.critere;
const documented = (row) =>
  fields.every(([k]) => fieldText(row[k])) &&
  row.questionnaire &&
  row.perimetre &&
  row.critere;

function decision(a, b, attested) {
  if (!documented(a) || !documented(b))
    return [
      'incomplet',
      'Une partie du questionnaire ou du périmètre manque. Aucune évolution ne peut être établie.',
    ];
  if (attested)
    return [
      'comparable',
      'Seules les candidatures suivies dans les deux vagues permettent de lire un écart.',
    ];
  if (a.survey === b.survey)
    return [
      'variante',
      'Deux hypothèses d’une même enquête ne mesurent pas une évolution dans le temps.',
    ];
  if (a.institute !== b.institute)
    return [
      'distinct',
      'Les instituts sont différents. Leurs mesures restent séparées.',
    ];
  if (roster(a).join('/') !== roster(b).join('/'))
    return [
      'distinct',
      'La liste change. On ne peut pas attribuer les écarts à une évolution de l’opinion.',
    ];
  if (a.end >= b.start)
    return [
      'distinct',
      'Les deux terrains ne se succèdent pas sans chevauchement.',
    ];
  return [
    'distinct',
    scopeMatches(a, b)
      ? 'Ces deux tests ne constituent pas une paire de vagues successives documentée.'
      : 'L’équivalence des protocoles n’est pas établie.',
  ];
}

function questionText(a, b, names) {
  const edits = differences(a, b);
  const x = roster(a),
    y = roster(b);
  const labels = (from, to) =>
    from
      .filter((id) => !to.includes(id))
      .map((id) => names.get(id))
      .join(', ');
  const removed = labels(x, y),
    added = labels(y, x);
  const missing = edits
    .filter((r) => r.status === 'Non renseigné')
    .map((r) => r.label.toLocaleLowerCase('fr'));
  const changed = edits
    .filter((r) => r.status === 'Texte différent')
    .map((r) => r.label.toLocaleLowerCase('fr'));
  return [
    !added && !removed ? 'Même liste.' : 'Listes différentes.',
    removed && 'Seulement dans la première liste, ' + removed + '.',
    added && 'Seulement dans la seconde liste, ' + added + '.',
    missing.length ? 'Champs incomplets, ' + missing.join(', ') + '.' : '',
    changed.length
      ? 'Libellés différents pour ' + changed.join(', ') + '.'
      : !missing.length
        ? 'Les cinq libellés concordent.'
        : '',
  ]
    .filter(Boolean)
    .join(' ');
}

export function buildSeries(data, methods, registry) {
  const names = new Map(data.people.map((p) => [p.id, p.name]));
  const rows = new Map(
    data.rows
      .filter(
        (r) =>
          r.round === 'premier' &&
          r.start <= r.end &&
          r.published <= data.asOf &&
          r.end <= r.published,
      )
      .map((r) => [r.id, { ...r, ...methods.get(r.id) }]),
  );
  const used = new Set(),
    pairs = new Map();
  const trends = [],
    groups = [],
    questionnaires = [];
  function link(x, y) {
    if (!x || !y || x.id === y.id) return null;
    const [a, b] = order(x, y) <= 0 ? [x, y] : [y, x];
    const key = a.id + ':' + b.id;
    if (!pairs.has(key)) pairs.set(key, { a, b, candidates: new Set() });
    return pairs.get(key);
  }
  function fact(theme, cle, sources, candidates, etat, titre, constat, limite) {
    const id = stableId('evo', [theme, cle]);
    const preuves = sources.map((r) => r.id);
    for (const item of preuves) used.add(item);
    const candidats = Array.from(new Set(candidates)).filter(
      (c) => c !== combined,
    );
    return {
      id,
      cle,
      theme,
      date: sources.at(-1).published,
      candidats,
      titre,
      constat,
      limite,
      preuves,
      etat,
    };
  }
  // The documented series is authoritative. Never recover a link by a
  // similar title, the same institute or matching names alone.
  for (const w of comparableWaves(data)) {
    const a = rows.get(w.aId),
      b = rows.get(w.bId);
    if (
      !a ||
      !b ||
      w.id === combined ||
      !documented(a) ||
      !documented(b) ||
      !scopeMatches(a, b) ||
      w.left.below != null ||
      w.right.below != null ||
      !Number.isFinite(w.left.value) ||
      !Number.isFinite(w.right.value)
    )
      continue;
    const pair = link(a, b);
    if (!pair || pair.candidates.has(w.id)) continue;
    pair.candidates.add(w.id);
    const change = points(w.left.value, w.right.value);
    const precision =
      change !== 0 && Math.abs(change) < 1 && (a.unite || b.unite);
    trends.push(
      fact(
        'tendance',
        w.id + ':' + a.id + ':' + b.id,
        [a, b],
        [w.id],
        'comparable',
        names.get(w.id) + ' · ' + a.institute,
        'À liste et protocole constants, ' +
          percent(w.left) +
          ' le ' +
          formatDay(a.end) +
          ' puis ' +
          percent(w.right) +
          ' le ' +
          formatDay(b.end) +
          ' (' +
          pts(change) +
          ').',
        precision
          ? 'L’écart est inférieur à la précision des chiffres publiés.'
          : 'Les dates sont les fins de terrain. Cet écart entre deux mesures ne suffit pas à établir un changement d’opinion.',
      ),
    );
  }
  for (const family of families) {
    const members = [...rows.values()]
      .filter((r) => actor(r, family))
      .sort(order);
    const surveys = Map.groupBy(members, (r) => r.survey);
    for (const [survey, items] of surveys) {
      const people = items.map((r) => actor(r, family));
      const results = items.map((r, i) => {
        const id = people[i],
          s = scoreOf(r, id);
        return names.get(id) + ' ' + percent(s) + ' (' + rankText(s, r) + ')';
      });
      const f = fact(
        'genealogie',
        family.key + ':' + survey,
        items,
        people,
        'hypothese',
        family.label + ' · ' + items[0].institute,
        'Publication du ' +
          formatDay(items.at(-1).published) +
          '. ' +
          results.join(', ') +
          '.',
        'Seuls les intitulés explicites sont retenus. Les autres noms et le protocole peuvent varier.',
      );
      groups.push({ ...f, family: family.key, label: family.label, people });
    }
    for (const [i, b] of members.entries())
      for (const a of members.slice(0, i)) link(a, b);
  }
  for (const comparison of registry.comparaisons)
    link(rows.get(comparison.a), rows.get(comparison.b));
  for (const { a, b, candidates } of pairs.values()) {
    const [etat, limite] = decision(a, b, candidates.size > 0);
    const titre =
      a.institute +
      ' · ' +
      formatDay(a.published) +
      ' et ' +
      b.institute +
      ' · ' +
      formatDay(b.published);
    questionnaires.push(
      fact(
        'questionnaires',
        a.id + ':' + b.id,
        [a, b],
        [...roster(a), ...roster(b)],
        etat,
        titre,
        questionText(a, b, names),
        limite,
      ),
    );
  }
  const recent = (x, y) => y.date.localeCompare(x.date);
  // Open the newest pair at the second seat when the rank is unambiguous.
  const second = (f) => {
    const s = scoreOf(rows.get(f.preuves[1]), f.candidats[0]);
    return Number(s.rank === 2 && s.topTwo === true);
  };
  const fiches = [
    ...trends.sort((a, b) => recent(a, b) || second(b) - second(a)),
    ...groups.sort(recent),
    ...questionnaires.sort(recent),
  ];
  const proofs = [...used].map((id) => rows.get(id));
  return {
    version: 1,
    methodVersion: seriesVersion,
    sourceCommit: data.sourceCommit,
    asOf: data.asOf,
    people: data.people,
    fiches,
    proofs,
  };
}

export const publicFacts = (doc) =>
  doc.fiches.map(({ family, label, people, ...fact }) => fact);
