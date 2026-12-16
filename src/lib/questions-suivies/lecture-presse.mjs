// Les listes, les mesures et les périmètres ont des dénominateurs différents.
/** @param {import('../radar/citations-data').Lecture} lecture */
export function lecturePresse(lecture) {
  const count = (key) => {
    const n = lecture.effectifs[key];
    if (!Number.isSafeInteger(n) || n < 0)
      throw Error('Effectif de lecture absent ou invalide');
    return n;
  };
  /** @type {[string, number][]} */
  let rows;
  let note;
  let total;
  if (lecture.methode === 'progression-v1') {
    // Une mesure peut être commune à deux paires.
    total = count('mesures');
    const outside = count('horsSerie');
    const pairs = count('paires');
    if (
      outside > total ||
      pairs !== lecture.paires.length ||
      count('hausses') + count('stables') + count('baisses') !== pairs ||
      new Set(lecture.paires.flatMap((p) => [p.avant, p.apres])).size !==
        total - outside
    )
      throw Error('Vagues incompatibles');
    rows = [
      ['Mesures comparées', total - outside],
      ['Hors comparaison', outside],
    ];
    const last = lecture.observations.find(
      (p) => p.id === lecture.paires[0]?.apres,
    );
    if (pairs && !last) throw Error('Vague finale absente');
    note = last
      ? [
          count('hausses') +
            ' en hausse sur ' +
            pairs +
            (pairs === 1 ? ' comparaison.' : ' comparaisons.'),
          'Dernier terrain comparé · ' +
            last.fin.split('-').reverse().join('/'),
        ]
      : ['Aucune paire comparable.', 'Évolution indéterminée.'];
  } else if (lecture.methode === 'deuxieme-v1') {
    total = lecture.groupes.length;
    rows = [
      ['Accord entre instituts', count('accords')],
      ['Désaccord', count('desaccords')],
      ['Classement incertain', count('incertains')],
      ['Un seul institut', count('isoles')],
    ];
    note = [
      total +
        (total === 1 ? ' périmètre' : ' périmètres') +
        ' · ' +
        count('mesures') +
        (count('mesures') === 1 ? ' mesure.' : ' mesures.'),
      lecture.verdict === 'verifie'
        ? 'Unanimité sur le périmètre retenu.'
        : lecture.verdict === 'contredit'
          ? 'Au moins un désaccord documenté.'
          : 'Unanimité indéterminée.',
    ];
  } else if (lecture.methode === 'affirmation-v1') {
    total = count('listes');
    rows = [
      ['Mélenchon devant', count('oui')],
      ['Lisnard devant', count('inverses')],
      ['À égalité', count('egalites')],
      ['Résultat indéterminé', count('indetermines')],
    ];
    const surveys = count('enquetes');
    note = [
      total +
        (total === 1 ? ' liste' : ' listes') +
        ' · ' +
        surveys +
        (surveys === 1 ? ' enquête.' : ' enquêtes.'),
      'Une enquête peut tester plusieurs listes.',
    ];
  } else throw Error('Méthode de lecture non prise en charge');
  if (rows.reduce((n, [, v]) => n + v, 0) !== total)
    throw Error('Dénominateur de lecture incompatible');
  return { rows, note };
}
