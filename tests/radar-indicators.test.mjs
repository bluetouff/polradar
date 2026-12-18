import test from 'node:test';
import assert from 'node:assert/strict';
import { rankedResults, combined } from '../src/lib/radar/exploration.mjs';
import { buildUnderstanding } from '../src/lib/radar/understand.mjs';
import { buildIndicators, singlePivot } from '../src/lib/radar/indicators.mjs';
import { atlas, selection } from '../src/lib/radar/atlas.mjs';

const day = '2026-12-10',
  revision = 'a'.repeat(40);
function register(tie = false) {
  const rows = [
    ['a', { x: 30, y: 20, z: 19.5, p: 12 }],
    ['b', { x: 31, y: 19, z: tie ? 19 : 21 }],
    ['c', { x: 32, y: 18, z: 22, q: 11 }],
  ].map(([id, scores], i) => ({
    id,
    source: 'https://example.org/doc.pdf#page=' + (i + 1),
    round: 'premier',
    survey: 's',
    institute: 'Ifop',
    start: day,
    end: day,
    published: day,
    results: rankedResults(
      Object.entries(scores).map(([id, percentage]) => ({ id, percentage })),
      'premier',
    ),
  }));
  return buildUnderstanding(
    {
      rows,
      asOf: day,
      sourceCommit: revision,
      people: ['x', 'y', 'z', 'p', 'q'].map((id) => ({
        id,
        name: 'Prénom ' + id,
      })),
      changes: [],
      pairs: [
        { aId: 'b', bId: 'a' },
        { aId: 'a', bId: 'c' },
      ],
    },
    new Map(
      rows.map((r) => [
        r.id,
        {
          question: 'Q',
          base: 'B',
          population: 'P',
          recueil: 'R',
          perimetre: 'x',
          critere: 'exact',
          scenario: r.id,
        },
      ]),
    ),
  );
}
const profile = (doc, id) =>
  buildIndicators(doc).candidats.find((p) => p.id === id);
test('Un nom isolé, jamais un remplacement ou un changement de méthode', () => {
  const doc = register();
  const { pivots, other } = atlas(doc);
  assert.equal(pivots.length, 1);
  assert.equal(other.length, 1);
  const [p] = pivots;
  assert.deepEqual([p.id, p.total, p.changes, p.unknown], ['p', 1, 1, 0]);
  const [row] = p.rows;
  assert.equal(row.a.id, 'a');
  assert.equal(row.graph.a.scores[1].id, 'y');
  assert.equal(row.graph.b.scores[1].id, 'z');
  assert.equal(row.graph.a.page, '1');
  assert.ok(row.proof.endsWith('&edition=' + revision));
  const c = doc.comparaisons.find((c) => c.id === row.id);
  for (const invalid of [
    { differences: ['base'] },
    { manquants: ['population'] },
    { mode: 'vagues' },
    { ajoutes: [combined] },
    { etat: 'impossible' },
  ]) {
    assert.equal(singlePivot({ ...c, ...invalid }), null);
  }
  for (const change of [
    { fin: '2026-12-09' },
    { enquete: 'autre' },
    { institut: 'Ipsos' },
    { dansFenetre: false },
  ]) {
    const variant = structuredClone(doc);
    Object.assign(
      variant.preuves.find((p) => p.id === 'a'),
      change,
    );
    assert.equal(atlas(variant).pivots.length, 0);
    assert.equal(profile(variant, 'y').sensibilite.paires, 0);
  }
});
test('Les unités restent distinctes et un classement incertain ne dessine aucune inversion', () => {
  const doc = register();
  const y = profile(doc, 'y');
  assert.deepEqual(
    [
      y.stabilite.listes.total,
      y.stabilite.enquetes.variable,
      y.stabilite.tests.total,
    ],
    [3, 1, 3],
  );
  assert.equal(y.sensibilite.bascules, 1);
  assert.equal(y.sensibilite.changementsRang, 1);
  assert.equal(y.sensibilite.paires, 1);
  assert.equal(y.sensibilite.enquetes, 1);
  assert.deepEqual(y.sensibilite.pivots[0].amplitudes, [
    {
      comparaison: y.sensibilite.pivots[0].comparaisons[0],
      points: 1,
      rangs: 1,
    },
  ]);
  assert.equal(profile(doc, 'p').sensibilite.paires, 0);
  assert.equal(profile(doc, 'p').sensibilite.enquetes, 0);
  assert.equal(y.dependance.instituts[0].sans, 'absent');
  assert.equal(profile(doc, 'x').distance.mediane, null);
  const tied = register(true),
    [p] = atlas(tied).pivots;
  assert.deepEqual([p.changes, p.unknown, p.rows[0].graph], [0, 1, null]);
  assert.equal(profile(tied, 'y').sensibilite.indetermine, 1);
  assert.equal(profile(tied, 'y').sensibilite.bascules, 0);
  assert.equal(
    profile(tied, 'y').sensibilite.pivots[0].amplitudes[0].points,
    1,
  );
  assert.equal(
    profile(tied, 'y').sensibilite.pivots[0].amplitudes[0].rangs,
    null,
  );
  const missing = register();
  const result = missing.preuves
    .find((r) => r.id === 'a')
    .resultats.find((r) => r.id === 'y');
  Object.assign(result, { score: null, sous: 1, rang: null, qualifie: null });
  assert.equal(
    profile(missing, 'y').sensibilite.pivots[0].amplitudes[0].points,
    null,
  );
  assert.equal(profile(tied, 'y').distance.tests, 1);
});
test('Médiane exacte au demi-centième et retrait des marques d’un même institut', () => {
  const doc = register();
  const c = doc.preuves.find((p) => p.id === 'c');
  c.resultats.find((s) => s.id === 'y').score = 18.01;
  c.enquete = 'c';
  c.institut = 'Ifop-Fiducial';
  const a = doc.preuves.find((p) => p.id === 'a');
  a.enquete = 'a';
  a.institut = 'Élabe';
  const y = profile(doc, 'y');
  assert.deepEqual(
    [
      y.distance.tests,
      y.distance.enquetes,
      y.distance.minimum,
      y.distance.mediane,
      y.distance.maximum,
    ],
    [2, 2, 2, 2.995, 3.99],
  );
  assert.deepEqual(y.dependance.instituts, [
    { nom: 'Ifop', enquetes: 2, sans: 'toujours' },
    { nom: 'Elabe', enquetes: 1, sans: 'jamais' },
  ]);
});
test('Une référence antérieure peut établir une série sans gonfler les tests de la fenêtre', () => {
  const doc = register();
  const seed = doc.preuves.find((p) => p.id === 'a');
  doc.preuves = ['a', 'b', 'c', 'd', 'e'].map((id, i) => ({
    ...structuredClone(seed),
    id,
    enquete: id,
    dansFenetre: i !== 0,
    fin: i === 0 ? '2026-10-10' : day,
    critere: i === 4 ? 'autre' : 'exact',
  }));
  const pair = (a, b) => ({
    id: a + b,
    a,
    b,
    mode: 'vagues',
    etat: 'etablie',
    memePerimetre: true,
  });
  doc.comparaisons = [
    pair('a', 'b'),
    pair('c', 'd'),
    pair('d', 'e'),
    { ...pair('b', 'c'), etat: 'partielle' },
  ];
  const y = profile(doc, 'y');
  assert.deepEqual(y.reproductibilite, {
    groupes: 2,
    constants: 2,
    variables: 0,
    indetermine: 0,
    comparaisons: ['cd', 'ab'],
  });
  assert.deepEqual(
    [
      y.stabilite.tests.total,
      y.stabilite.listes.total,
      y.stabilite.enquetes.total,
    ],
    [4, 1, 4],
  );
  assert.ok(!y.preuves.includes('a'));
  doc.comparaisons.push(pair('b', 'd'));
  assert.equal(profile(doc, 'y').reproductibilite.groupes, 1);
  doc.preuves.forEach((p) => (p.dansFenetre = false));
  assert.deepEqual(buildIndicators(doc).candidats, []);
});
test('Un lien de sélection périmé, ambigu ou inconnu n’affiche pas le premier exemple', () => {
  const read = (hash) => selection(hash, revision, ['p'], ['y', 'p']);
  assert.deepEqual(read(''), { pivot: 'p' });
  assert.deepEqual(read('#candidat=y&edition=' + revision), { candidat: 'y' });
  for (const hash of [
    '#candidat=z',
    '#pivot=y',
    '#pivot=p&edition=' + 'f'.repeat(40),
    '#pivot=p&pivot=p',
    '#candidat=y&pivot=p',
    '#pivot=p&x=1',
    '#pivot=%3Cimg%3E',
    'xpivot=p',
    '#edition=' + revision,
    '#' + 'x'.repeat(180),
  ])
    assert.equal(read(hash), null);
});
