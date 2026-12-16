import { libelleAffirmation, verifierAffirmation } from './affirmations.mjs';
import { verifierLecture, deuxieme } from './affirmations-lectures.mjs';
import { shiftDay } from './time.mjs';

const nombre = (n, nom, pluriel = nom + 's') =>
  n + ' ' + (n > 1 ? pluriel : nom);
const score = (r) => {
  if (r?.below != null)
    return 'moins de ' + r.below.toLocaleString('fr-FR') + ' %';
  return r?.value == null
    ? 'score indisponible'
    : r.value.toLocaleString('fr-FR') + ' %';
};

// The day is a cut-off in the current data. Only an explicitly preserved
// publication can be called a citation of a prior edition.
export function relire(data, methods, selection, arret = data.asOf) {
  if (
    !/^\d{4}-\d\d-\d\d$/.test(arret) ||
    arret > data.asOf ||
    shiftDay(arret, 0) !== arret
  )
    throw Error('Date de relecture invalide');
  const scope = { ...data, asOf: arret };
  const rows = new Map(data.rows.map((r) => [r.id, r]));
  const name = (id) => data.people.find((p) => p.id === id).name;
  const piece = (id, etat, description) => {
    const {
      institute,
      survey,
      start,
      end,
      published,
      title,
      source,
      notice,
      stamp,
    } = rows.get(id);
    return {
      id,
      institut: institute,
      enquete: survey,
      debut: start,
      fin: end,
      publication: published,
      titre: title,
      source,
      notice,
      stamp,
      etat,
      description,
    };
  };
  if (selection.lecture) {
    const r = verifierLecture(scope, methods, selection);
    const progression = selection.lecture === 'progression';
    const observations = r.preuves.map((id) => {
      const row = rows.get(id);
      const value = progression
        ? row.results.find((x) => x.id === selection.candidat)
        : deuxieme(row);
      return piece(
        id,
        progression ? 'mesure' : value ? 'deuxieme' : 'indetermine',
        value
          ? name(value.id) + ' · ' + score(value)
          : 'Deuxième place indéterminée',
      );
    });
    return {
      arret,
      debut: r.debut,
      methode: r.methode,
      verdict: r.verdict,
      conclusion: r.conclusion,
      limites: r.limites,
      effectifs: r.effectifs,
      observations,
      paires: r.detail.paires ?? [],
      groupes: r.detail.groupes ?? [],
    };
  }
  const {
    resume: r,
    resultats,
    total,
    methode,
  } = verifierAffirmation(scope, selection);
  const a = name(r.candidat),
    b = r.adversaire ? name(r.adversaire) : '';
  const egalites = r.ecarts?.egalites ?? 0;
  const inverses = r.non - egalites;
  const parts = [
    a +
      (b ? ' devance ' + b : ' figure parmi les deux premiers') +
      ' dans ' +
      r.oui +
      ' des ' +
      nombre(total, 'liste') +
      ' (' +
      nombre(r.enquetes, 'enquête') +
      ').',
  ];
  if (b && inverses)
    parts.push(
      b +
        ' est devant dans ' +
        (inverses === 1 ? 'une liste' : nombre(inverses, 'liste')) +
        '.',
    );
  if (egalites)
    parts.push(
      'Les deux scores sont identiques dans ' +
        (egalites === 1 ? 'une liste' : nombre(egalites, 'liste')) +
        '.',
    );
  if (r.indetermines)
    parts.push(
      'Résultat indéterminé pour ' + nombre(r.indetermines, 'liste') + '.',
    );
  if (!r.verdict || (!total && !r.motif)) throw Error('Conclusion incomplète');
  const observations = resultats.map((x) =>
    piece(
      x.id,
      x.ecart === 0 ? 'egalite' : x.etat,
      a + ' ' + score(x.a) + (b ? ' · ' + b + ' ' + score(x.b) : ''),
    ),
  );
  return {
    arret,
    debut: r.debut,
    methode,
    verdict: r.verdict,
    conclusion: total ? parts.join(' ') : (r.motif ?? ''),
    limites: [
      'Une enquête peut tester plusieurs listes auprès des mêmes personnes. La fréquence observée ne mesure ni une probabilité de qualification ni une tendance de l’opinion.',
      b
        ? 'Seul un score strictement supérieur constitue une avance. Une égalité suffit à contredire « toujours devant ».'
        : 'Une égalité qui empêche de départager les deux premiers reste indéterminée.',
    ],
    effectifs: {
      listes: total,
      enquetes: r.enquetes,
      oui: r.oui,
      non: r.non,
      indetermines: r.indetermines,
      ...(b ? { egalites, inverses } : {}),
    },
    observations,
    paires: [],
    groupes: [],
  };
}

export function ecartsLecture(avant, apres) {
  const index = (x) => new Map(x.observations.map((r) => [r.id, r]));
  const a = index(avant),
    b = index(apres);
  const entrees = [],
    sorties = [],
    revisions = [],
    autres = [];
  for (const [id, p] of b) {
    const old = a.get(id);
    if (!old) {
      if (p.publication > avant.arret) entrees.push(id);
      else autres.push(id);
    } else if (
      old.stamp !== p.stamp ||
      old.etat !== p.etat ||
      old.description !== p.description
    )
      revisions.push(id);
  }
  for (const [id, p] of a)
    if (!b.has(id)) {
      if (p.fin < apres.debut) sorties.push(id);
      else autres.push(id);
    }
  return {
    entrees,
    sorties,
    revisions,
    autres,
    verdictModifie: avant.verdict !== apres.verdict,
    methodeModifiee: avant.methode !== apres.methode,
    perimetreModifie:
      JSON.stringify([avant.paires, avant.groupes]) !==
      JSON.stringify([apres.paires, apres.groupes]),
  };
}

export function expliquer(delta) {
  const messages = [];
  if (delta.methodeModifiee) messages.push('La méthode a changé.');
  if (delta.entrees.length)
    messages.push(
      nombre(
        delta.entrees.length,
        'nouvelle liste publiée',
        'nouvelles listes publiées',
      ) + '.',
    );
  if (delta.sorties.length)
    messages.push(
      nombre(
        delta.sorties.length,
        'liste sortie de la période',
        'listes sorties de la période',
      ) + '.',
    );
  if (delta.revisions.length)
    messages.push(
      nombre(delta.revisions.length, 'pièce révisée', 'pièces révisées') + '.',
    );
  if (delta.autres.length)
    messages.push(
      nombre(
        delta.autres.length,
        'autre changement de sélection',
        'autres changements de sélection',
      ) + '.',
    );
  if (delta.perimetreModifie)
    messages.push('Les comparaisons retenues ont changé.');
  return (
    messages.join(' ') ||
    (delta.verdictModifie
      ? 'Conclusion révisée.'
      : 'Même conclusion et mêmes pièces retenues.')
  );
}

export function figer(data, methods, selection, ref, libelle) {
  const question = libelle ?? libelleAffirmation(selection, data.people);
  return {
    ref,
    question,
    selection,
    edition: data.sourceCommit,
    lecture: relire(data, methods, selection),
  };
}

// Scan each closed day, including days when only a list leaves the window.
// Comparing the endpoints alone can miss a verdict that changed twice.
export function premiereBascule(data, methods, selection, debut, fin) {
  if (
    debut > fin ||
    debut < shiftDay(fin, -90) ||
    fin > data.asOf ||
    shiftDay(fin, 0) !== fin
  )
    throw Error('Intervalle de relecture invalide');
  let avant = relire(data, methods, selection, debut);
  for (let d = shiftDay(debut, 1); d <= fin; d = shiftDay(d, 1)) {
    const apres = relire(data, methods, selection, d);
    if (avant.verdict !== apres.verdict) {
      const delta = ecartsLecture(avant, apres);
      return { date: d, avant, apres, delta };
    }
    avant = apres;
  }
  return null;
}
