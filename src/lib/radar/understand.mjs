import { stableId } from './polls.mjs';
import { combined, points, scoreOf } from './exploration.mjs';
import {
  classify,
  comparableWaves,
  periodStart,
  selectRows,
} from './signal-model.mjs';

export const understandingVersion = 'lecture-premier-tour-v1';
const roster = (row) => row.results.map((item) => item.id).sort();
const key = (row) => roster(row).join('/');
const pairKey = (a, b) => [a.id, b.id].sort().join('/');
const exact = (score) =>
  score?.below == null && Number.isFinite(score?.value) ? score.value : null;
const normalize = (s) => s.normalize('NFC').trim().replace(/\s+/gu, ' ');
const url = (vue, ref, candidat) =>
  '/radar/comprendre/#' +
  new URLSearchParams({ vue, ...(candidat ? { candidat } : {}), ref });

// Textual differences indicate which source fields deserve inspection.
// Only the already reviewed scopes and protocols authorize pooling a series.
function register(a, b, mode, methods) {
  const x = methods.get(a.id),
    y = methods.get(b.id);
  const champs = ['population', 'recueil', 'question', 'base', 'scenario'];
  const manquants = champs.filter((k) => !x?.[k] || !y?.[k]);
  const differences = champs.filter(
    (k) => !manquants.includes(k) && normalize(x[k]) !== normalize(y[k]),
  );
  const identique = key(a) === key(b);
  const memePerimetre =
    identique &&
    Boolean(
      x?.perimetre &&
      x.perimetre === y?.perimetre &&
      x.critere &&
      x.critere === y.critere,
    );
  let etat = 'impossible';
  const raisons = [];
  if (
    manquants.length ||
    !x?.perimetre ||
    !y?.perimetre ||
    !x.critere ||
    !y.critere
  ) {
    raisons.push(
      'La documentation disponible ne suffit pas pour rapprocher ces mesures.',
    );
  } else if (mode === 'options') {
    etat = 'partielle';
    raisons.push(
      'Deux listes du même terrain et du même protocole. Leurs écarts ne mesurent ni une évolution ni un transfert de voix.',
    );
  } else if (mode === 'vagues') {
    if (memePerimetre) {
      etat = 'etablie';
      raisons.push(
        'Même institut, même liste et même périmètre documenté. Les terrains sont distincts et ne se chevauchent pas.',
      );
    } else
      raisons.push('La série ne partage pas un périmètre documenté commun.');
  } else if (mode === 'instituts') {
    if (memePerimetre) {
      etat = 'etablie';
      raisons.push(
        'Même liste et même périmètre documenté. Les résultats des instituts restent séparés.',
      );
    } else {
      etat = 'partielle';
      raisons.push(
        'Même liste, sans équivalence établie du protocole. Une différence de libellé ne prouve pas une différence de fond.',
      );
    }
    raisons.push(
      'Deux instituts distincts ne forment pas une série chronologique.',
    );
  } else {
    raisons.push(
      a.end >= b.start
        ? 'Les terrains se chevauchent.'
        : 'Aucune suite de vagues comparables n’est attestée pour ces deux observations.',
    );
  }
  const id = stableId('reg', [mode, a.id, b.id]);
  const candidats = roster(a).filter((c) => c !== combined && scoreOf(b, c));
  return {
    id,
    url: url('comparaisons', id),
    a: a.id,
    b: b.id,
    preuves: [a.id, b.id],
    candidats,
    mode,
    etat,
    raisons,
    identique,
    memePerimetre,
    differences,
    manquants,
    retires: roster(a).filter((c) => !scoreOf(b, c)),
    ajoutes: roster(b).filter((c) => !scoreOf(a, c)),
  };
}

function movements(line, a, b, waves) {
  return line.candidats.map((candidat) => {
    const id = stableId('mvt', [line.id, candidat]);
    const avant = exact(scoreOf(a, candidat)),
      apres = exact(scoreOf(b, candidat));
    const evolution =
      line.mode === 'vagues' && line.etat === 'etablie' && waves?.has(candidat);
    const configuration = line.mode === 'options' && line.etat === 'partielle';
    const manque = avant === null || apres === null;
    const etat = manque
      ? 'indetermine'
      : evolution
        ? 'evolution'
        : configuration
          ? 'configuration'
          : 'indetermine';
    const raisons = manque
      ? [
          'Un score manque ou se situe sous un seuil. Aucun écart numérique ne peut être calculé.',
        ]
      : line.mode === 'vagues' && !evolution
        ? ['Aucune série attestée pour cette candidature.']
        : line.mode === 'instituts'
          ? ['Deux instituts distincts. Aucune évolution mesurable.']
          : configuration
            ? [
                'Même enquête, listes distinctes. Aucun transfert de voix démontré.',
              ]
            : line.raisons;
    return {
      id,
      url: url('mouvements', id, candidat),
      comparaison: line.id,
      a: a.id,
      b: b.id,
      candidat,
      candidats: [candidat],
      preuves: line.preuves,
      avant,
      apres,
      ecart: etat === 'indetermine' ? null : points(avant, apres),
      etat,
      raisons,
    };
  });
}

// Each list, not each poll, is the unit of observation. A missing candidacy is
// never a negative result. Different questionnaires are not averaged.
function configurationsOf(rows) {
  const groups = new Map();
  for (const r of rows) {
    const k = key(r);
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(r);
  }
  const result = [];
  for (const items of groups.values()) {
    const liste = roster(items[0]);
    const enquetes = new Set(items.map((r) => r.survey)).size;
    for (const candidat of liste) {
      if (candidat === combined) continue;
      const id = stableId('cfg', [candidat, liste]);
      const cell = classify(items, candidat);
      result.push({
        id,
        url: url('configurations', id, candidat),
        candidat,
        candidats: [candidat],
        avec: liste.filter((c) => c !== candidat),
        preuves: items.map((r) => r.id),
        enquetes,
        oui: cell.yes,
        non: cell.no,
        indetermines: cell.unresolved,
        etat: cell.unresolved
          ? 'indetermine'
          : cell.no && cell.yes
            ? 'variable'
            : cell.yes
              ? 'toujours'
              : 'jamais',
        raisons: [
          'Une liste, plusieurs protocoles possibles. Ces tests ne donnent pas une probabilité.',
        ],
      });
    }
  }
  return result;
}

export function buildUnderstanding(data, methods) {
  const jours = 30,
    asOf = data.asOf,
    debut = periodStart(asOf, jours);
  const rows = selectRows(data, jours, 'end').filter(
    (r) => r.round === 'premier',
  );
  const recent = new Map(rows.map((r) => [r.id, r]));
  const included = new Map(recent);
  const comparaisons = [],
    mouvements = [],
    seen = new Set();
  const add = (a, b, mode, waves) => {
    if (seen.has(pairKey(a, b))) return;
    seen.add(pairKey(a, b));
    const pair = register(a, b, mode, methods);
    comparaisons.push(pair);
    mouvements.push(...movements(pair, a, b, waves));
  };
  // Only a reviewed sequence in explorer.changes can establish a time trend.
  // An earlier baseline may precede the window. It is never counted in its coverage.
  const temporal = new Map();
  for (const { a, b, id } of comparableWaves(data)) {
    if (!recent.has(b.id) || a.published > asOf || a.end > asOf) continue;
    included.set(a.id, a);
    const k = pairKey(a, b);
    if (!temporal.has(k)) temporal.set(k, { a, b, people: new Set() });
    temporal.get(k).people.add(id);
  }
  for (const { a, b, people } of temporal.values()) add(a, b, 'vagues', people);
  for (const p of data.pairs) {
    const a = recent.get(p.aId),
      b = recent.get(p.bId);
    if (
      a &&
      b &&
      a.survey === b.survey &&
      a.institute === b.institute &&
      a.start === b.start &&
      a.end === b.end &&
      key(a) !== key(b)
    )
      add(a, b, 'options');
  }
  for (const [i, b] of rows.entries()) {
    for (const a of rows.slice(i + 1)) {
      if (a.survey !== b.survey && key(a) === key(b))
        add(a, b, a.institute === b.institute ? 'sansSerie' : 'instituts');
    }
  }
  const preuves = [...included.values()].map((row) => {
    const info = methods.get(row.id);
    return {
      ...info,
      id: row.id,
      institut: row.institute,
      enquete: row.survey,
      debut: row.start,
      fin: row.end,
      publication: row.published,
      source: row.source,
      notice: row.notice,
      url: row.url,
      effectifUtile: row.sample ?? null,
      empreinte: row.stamp,
      dansFenetre: recent.has(row.id),
      liste: roster(row),
      resultats: row.results.map((s) => ({
        id: s.id,
        score: exact(s),
        sous: s.below ?? null,
        rang: s.rank ?? null,
        qualifie: s.topTwo ?? null,
      })),
    };
  });
  const names = new Set(preuves.flatMap((p) => p.liste));
  const candidats = data.people
    .filter((p) => names.has(p.id))
    .map((p) => ({ id: p.id, nom: p.name }));
  const doc = {
    version: 1,
    basculeVersion: 1,
    sourceCommit: data.sourceCommit,
    asOf,
    methodVersion: understandingVersion,
    radarVersion: data.methodVersion,
    debut,
    jours,
    candidats,
    preuves,
    comparaisons,
    mouvements,
    configurations: configurationsOf(rows),
    couverture: {
      observations: rows.length,
      enquetes: new Set(rows.map((r) => r.survey)).size,
      listes: new Set(rows.map(key)).size,
    },
  };
  if (Buffer.byteLength(JSON.stringify(doc)) > 4 * 1024 * 1024)
    throw Error('Registre du premier tour au-delà de 4 Mio');
  return doc;
}
