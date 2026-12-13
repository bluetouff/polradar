import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  analyserPhrase,
  libelleAffirmation,
  lireSelection,
  lienAffirmation,
  verifierAffirmation,
} from '../src/lib/radar/affirmations.mjs';
import {
  deuxieme,
  lecturesPubliees,
  verifierLecture,
} from '../src/lib/radar/affirmations-lectures.mjs';
import { combined, rankedResults } from '../src/lib/radar/exploration.mjs';

const people = [
  { id: 'melenchon', name: 'Jean-Luc Mélenchon' },
  { id: 'lisnard', name: 'David Lisnard' },
  { id: 'philippe', name: 'Édouard Philippe' },
  { id: 'lepen', name: 'Marine Le Pen' },
  { id: 'bardella', name: 'Jordan Bardella' },
  { id: combined, name: 'Candidature groupée' },
];
const edition = 'b'.repeat(40);
const phrase = {
  candidat: 'melenchon',
  frequence: 'toujours',
  jours: 30,
  pivot: 'philippe',
  presence: 'sans',
};
const tendance = { lecture: 'progression', candidat: 'lisnard', jours: 21 };
const accords = { lecture: 'deuxieme', jours: 30 };

test('Une phrase reconnue a une seule interprétation et un lien reproductible', () => {
  for (const [text, attendu] of [
    ['Mélenchon est toujours qualifié lorsque Philippe est absent.', phrase],
    ['Mélenchon toujours qualifié sans Philippe ?', phrase],
    [
      'Jean-Luc Mélenchon est-il toujours dans les deux premiers avec Édouard Philippe ?',
      { ...phrase, presence: 'avec' },
    ],
    ['Lisnard progresse depuis trois semaines.', tendance],
    ['Lisnard progresse-t-il depuis 21 jours ?', tendance],
    ['David Lisnard en hausse sur 3 semaines ?', tendance],
    ['Tous les instituts donnent le même candidat deuxième.', accords],
    [
      'Tous les instituts placent-ils la même personne en deuxième position sur 7 jours ?',
      { ...accords, jours: 7 },
    ],
  ]) {
    const q = analyserPhrase(text, people);
    assert.deepEqual(q, attendu, text);
    const hash = lienAffirmation({ ...q, edition }).split('#')[1];
    assert.deepEqual(lireSelection(hash, people), { ...attendu, edition });
    const libelle = libelleAffirmation(q, people).replace(/ \?$/, '');
    assert.deepEqual(
      analyserPhrase(libelle + ' sur ' + q.jours + ' jours', people),
      attendu,
    );
  }
});

test('Aucune comparaison n’est déduite d’une phrase ambiguë ou de critères incompatibles', () => {
  for (const text of [
    'Mélenchon est toujours qualifié lorsque Mélenchon est absent',
    'Mélenchon est toujours qualifié sans Marine Le Pen et Philippe',
    'Mélenchon est devant Philippe sans Lisnard',
    'Mélenchon est toujours qualifié quand Philippe est peut-être absent',
    'Lisnard ne progresse pas depuis trois semaines',
    'Lisnard progresse dans les 3 semaines',
    'Lisnard progresse depuis trois semaines chez Ifop',
    'Lisnard progresse depuis 22 jours',
    'Presque tous les instituts donnent le même candidat deuxième',
    'Tous les instituts donnent le même candidat deuxième sans Philippe',
  ])
    assert.equal(analyserPhrase(text, people), null, text);
  for (const hash of [
    'candidat=lisnard&pivot=philippe',
    'candidat=lisnard&presence=sans',
    'candidat=melenchon&pivot=melenchon&presence=sans',
    'candidat=lisnard&adversaire=lepen&presence=avec&pivot=philippe',
    'candidat=lisnard&pivot=philippe&presence=sans&presence=avec',
    'lecture=deuxieme&jours=21',
    'lecture=deuxieme&candidat=',
    'lecture=progression&jours=21',
    'lecture=progression&candidat=lisnard&frequence=toujours',
    'lecture=progression&candidat=' + combined,
    'lecture=progression&lecture=deuxieme',
    'lecture=constructor',
  ])
    assert.equal(lireSelection(hash, people), null, hash);
});

const row = (id, day, scores, institute = 'Ifop') => ({
  id,
  survey: id,
  institute,
  round: 'premier',
  start: day,
  end: day,
  published: day,
  results: rankedResults(
    scores.flatMap((n, i) =>
      n === null
        ? []
        : [
            {
              id: people[i].id,
              ...(typeof n === 'number' ? { percentage: n } : n),
            },
          ],
    ),
    'premier',
  ),
});
const data = (rows, changes = []) => ({
  rows,
  changes,
  people,
  asOf: '2026-12-12',
  sourceCommit: edition,
});
const method = { leadScope: 'commun', leadBasis: 'exact' };
const methods = (rows) =>
  new Map(rows.map(({ id }) => [id, { ...method, id }]));
const today = '2026-12-12';
const debut = '2026-11-22';

test('Présence, absence et candidature groupée ne se confondent pas dans le dénominateur', () => {
  const rows = [
    row('a', today, [6, 13, 22]),
    row('b', today, [18, 19, null, 5]),
    row('c', today, [null, 19, 21]),
    row('d', today, [18, 19, null, null, null, 20]),
  ];
  assert.equal(
    verifierAffirmation(data(rows), { ...phrase, presence: 'avec' }).resume.non,
    1,
  );
  const absent = verifierAffirmation(data(rows), phrase);
  assert.deepEqual(
    absent.resultats.map((r) => r.id),
    ['b', 'd'],
  );
  assert.equal(absent.resume.verdict, 'contredit');
  for (const pivot of ['lepen', 'bardella']) {
    for (const presence of ['avec', 'sans']) {
      const { excluded, resultats } = verifierAffirmation(data(rows), {
        ...phrase,
        pivot,
        presence,
      });
      assert.ok(excluded.includes('d'));
      assert.ok(
        resultats.every(
          (r) => r.liste.includes(pivot) === (presence === 'avec'),
        ),
      );
    }
  }
  assert.equal(
    verifierAffirmation(data([rows[0]]), phrase).resume.verdict,
    'indetermine',
  );
});

const a = row('a', debut, [22, 13, 5]);
const b = row('b', '2026-12-03', [21, 14.5, 5]);
const c = row('c', today, [20, 14, 7]);
const ab = { aId: 'a', bId: 'b', id: 'lisnard' };
const bc = { aId: 'b', bId: 'c', id: 'lisnard' };
const trend = (rows, changes = [ab], scope = methods(rows)) =>
  verifierLecture(data(rows, changes), scope, tendance);

test('Chaque écart est recalculé en points, dédoublonné et justifié par les deux vagues citées', () => {
  const result = trend([b, a, c], [ab, bc, { ...bc, delta: 8 }]);
  assert.equal(result.verdict, 'partiel');
  assert.deepEqual(result.effectifs, {
    hausses: 1,
    stables: 0,
    baisses: 1,
    mesures: 3,
    horsSerie: 0,
    paires: 2,
  });
  assert.equal(result.debut, debut);
  assert.deepEqual(result.detail.paires, [
    { avant: 'b', apres: 'c', ecart: -0.5 },
    { avant: 'a', apres: 'b', ecart: 1.5 },
  ]);
  assert.deepEqual(result.preuves, ['b', 'c', 'a']);
  assert.equal(trend([a, b]).verdict, 'verifie');
  assert.equal(trend([c, b], [bc]).verdict, 'contredit');
  const stable = trend([a, { ...b, results: a.results }]);
  assert.equal(stable.detail.stables, 1);
  assert.equal(stable.verdict, 'contredit');
});

test('Bornes inclusives, sources publiées, scores exacts, terrains disjoints et même série sont tous nécessaires', () => {
  for (const rows of [
    [{ ...a, end: '2026-11-21' }, b],
    [a, { ...b, end: '2026-12-13' }],
    [a, { ...b, published: '2026-12-13' }],
    [a, { ...b, round: 'second' }],
    [a, { ...b, start: debut }],
    [a, { ...b, institute: 'Autre' }],
    [a, { ...b, survey: a.survey }],
    [a, { ...b, results: b.results.slice(0, 2) }],
    [a, row('b', today, [12, { below: 1 }, 2])],
  ])
    assert.equal(trend(rows).verdict, 'indetermine');
  for (const item of [
    { ...method, leadScope: 'autre' },
    { ...method, leadBasis: 'attestation' },
    null,
  ])
    assert.equal(
      trend([a, b], [ab], methods([a, b]).set('b', item)).verdict,
      'indetermine',
    );
  assert.equal(trend([a, b], []).verdict, 'indetermine');
  assert.deepEqual(trend([a, b], []).preuves, ['b', 'a']);
});

const consensus = (rows, scope = methods(rows)) =>
  verifierLecture(data(rows), scope, accords);
const autre = row('autre', today, [11, 8, 7], 'Autre');
const inverse = row('inverse', today, [9, 8, 11], 'Autre');
test('Un contre-exemple entre instituts distincts l’emporte et figure dans les deux premières pièces', () => {
  assert.equal(consensus([a, autre]).verdict, 'verifie');
  const result = consensus([
    a,
    b,
    c,
    inverse,
    { ...autre, institute: 'Tiers' },
  ]);
  assert.equal(result.verdict, 'contredit');
  assert.deepEqual(result.effectifs, {
    accords: 0,
    desaccords: 1,
    incertains: 0,
    isoles: 0,
    mesures: 5,
    ecartes: 0,
  });
  assert.deepEqual(result.preuves.slice(0, 2), ['autre', 'inverse']);
  assert.equal(result.preuves.includes('a'), false);
  assert.equal(
    consensus([c, { ...inverse, institute: 'Ifop-Fiducial' }]).verdict,
    'indetermine',
  );
  assert.equal(consensus([a, autre, inverse]).verdict, 'indetermine');
});

test('Une deuxième place doit être unique, attribuable et comparable', () => {
  for (const scores of [
    [14, 14, 1],
    [14, 12, 12],
    [12, 1, null, null, null, 8],
    [12, { below: 3 }, 1],
  ]) {
    const ambiguous = row('t', today, scores, 'Autre');
    assert.equal(deuxieme(ambiguous), null);
    assert.equal(consensus([a, ambiguous]).verdict, 'indetermine');
  }
  const rows = [a, autre, inverse];
  assert.equal(
    consensus(
      [a, inverse],
      methods(rows).set('inverse', { ...method, leadScope: 'autre' }),
    ).verdict,
    'indetermine',
  );
  assert.equal(consensus(rows, methods([a, autre])).verdict, 'indetermine');
  assert.equal(
    consensus([a, autre, { ...inverse, published: '2026-12-13' }]).verdict,
    'verifie',
  );
  assert.equal(consensus([]).verdict, 'indetermine');
});

test('Le catalogue du MCP partage les références, les limites et les preuves de la page, à édition inchangée', () => {
  const rows = [a, b, c, autre],
    input = data(rows, [ab, bc]);
  const analysis = {
    asOf: input.asOf,
    sourceCommit: edition,
    methods: [...methods(rows).values()],
  };
  const { questions } = lecturesPubliees(input, analysis);
  assert.equal(questions.length, 23);
  for (const query of [accords, tendance]) {
    const { detail, debut, ...summary } = verifierLecture(
      input,
      methods(rows),
      query,
    );
    assert.deepEqual(
      questions.find((q) => q.id === summary.id),
      summary,
    );
    assert.deepEqual(lireSelection(new URL(summary.url).hash, people), {
      ...query,
      edition,
    });
  }
  assert.throws(
    () => lecturesPubliees(input, { ...analysis, asOf: '2026-12-11' }),
    /édition/,
  );
  assert.throws(
    () =>
      lecturesPubliees(input, { ...analysis, sourceCommit: 'a'.repeat(40) }),
    /édition/,
  );
  assert.throws(
    () =>
      verifierLecture(input, methods(rows), {
        ...tendance,
        edition: 'a'.repeat(40),
      }),
    /édition/,
  );
});
