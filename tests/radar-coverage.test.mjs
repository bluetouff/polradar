import test from 'node:test';
import assert from 'node:assert/strict';
import { combined } from '../src/lib/radar/exploration.mjs';
import {
  coverage,
  stability,
  stabilityExample,
  waveLinks,
} from '../src/lib/radar/coverage.mjs';

function proof(id, enquete, institut, liste, qualifie, dansFenetre = true) {
  return {
    id,
    enquete,
    institut,
    liste,
    dansFenetre,
    resultats: liste.map((id) => ({
      id,
      qualifie: id === 'a' ? qualifie : false,
    })),
  };
}
const proofs = [
  proof('1', 'e1', 'Élabe', ['a', 'b', 'c'], true),
  proof('2', 'e1', 'Élabe', ['a', 'b', 'd'], false),
  proof('3', 'e1', 'Élabe', ['a', 'b', 'e'], null),
  proof('4', 'e2', 'Elabe', ['c', 'b', 'a'], null),
  proof('5', 'e3', 'Ifop', ['a', 'b', 'd'], true),
  proof('6', 'e3', 'Ifop', ['c', 'd', combined], false),
  proof('7', 'e4', 'Ifop', ['a', 'b', 'f'], false),
  proof('8', 'e4', 'Ifop', ['f', 'b', 'a'], false),
  proof('9', 'old', 'X', ['a', 'b', 'e'], true, false),
];
const doc = { preuves: proofs, comparaisons: [], mouvements: [] };
test('L’exemple respecte la couverture puis les bascules connues, sans utiliser les archives', () => {
  const candidats = ['b', 'c', 'a', combined].map((id) => ({ id, nom: id }));
  assert.equal(stabilityExample({ ...doc, candidats }).id, 'a');
  assert.equal(
    stabilityExample({ ...doc, candidats, preuves: proofs.slice(-1) }),
    undefined,
  );
  assert.equal(
    stabilityExample({ ...doc, candidats, preuves: proofs.slice(0, 1) }).id,
    'b',
  );
});
const empty = { total: 0, toujours: 0, variable: 0, jamais: 0, indetermine: 0 };

test('Listes, enquêtes et tests ont des dénominateurs différents, sans élargir la fenêtre', () => {
  assert.deepEqual(stability(doc, 'a'), {
    enquetes: { total: 4, toujours: 1, variable: 1, jamais: 1, indetermine: 1 },
    listes: { total: 4, toujours: 0, variable: 1, jamais: 1, indetermine: 2 },
    tests: { total: 7, toujours: 2, variable: 0, jamais: 3, indetermine: 2 },
  });
  assert.equal(coverage(doc).listes, 5);
  assert.deepEqual(coverage(doc, 'a'), {
    listes: 4,
    uniques: 2,
    enquetes: 4,
    observations: 7,
    unInstitut: 3,
    rapprochements: 0,
    partielles: 0,
    vagues: 0,
    pairesInternes: 0,
    sansSerie: 0,
  });
});
test('Le sous-ensemble des listes reste borné aux preuves et dédoublonne les tests', () => {
  const subset = [{ preuves: ['1', '2'] }, { preuves: ['1', '4', '9'] }];
  const selected = stability(doc, 'a', subset);
  assert.deepEqual(selected.enquetes, {
    ...empty,
    total: 2,
    variable: 1,
    indetermine: 1,
  });
  assert.deepEqual(selected.listes, {
    ...empty,
    total: 2,
    jamais: 1,
    indetermine: 1,
  });
  assert.deepEqual(selected.tests, {
    ...empty,
    total: 3,
    toujours: 1,
    jamais: 1,
    indetermine: 1,
  });
  assert.deepEqual(stability(doc, 'a', []).enquetes, empty);
});
test('Une candidature absente ou groupée ne compte ni comme une présence ni comme une exclusion', () => {
  for (const id of ['lepen', 'bardella', combined, 'hors-registre']) {
    assert.deepEqual(stability(doc, id), {
      tests: empty,
      enquetes: empty,
      listes: empty,
    });
    assert.equal(coverage(doc, id).observations, 0);
  }
});
test('Seules les vagues attestées sont reliées et la lecture individuelle exige une évolution mesurée', () => {
  const pair = { a: 'old', b: 'new', candidats: ['a', 'b'] };
  const d = {
    preuves: [
      { id: 'old', fin: '2026-10-10', dansFenetre: false },
      { id: 'new', fin: '2026-11-10', dansFenetre: true },
      { id: 'other', fin: '2026-12-10', dansFenetre: true },
    ].map((p) => ({ ...p, liste: ['a', 'b'], enquete: p.id, institut: 'X' })),
    comparaisons: [
      { ...pair, id: 'series', mode: 'vagues', etat: 'etablie' },
      {
        ...pair,
        id: 'other',
        mode: 'sansSerie',
        etat: 'impossible',
        a: 'new',
        b: 'other',
      },
      { ...pair, id: 'missing', mode: 'vagues', etat: 'impossible' },
      { ...pair, id: 'different', mode: 'instituts', etat: 'etablie' },
      { ...pair, id: 'partial', mode: 'instituts', etat: 'partielle' },
      { ...pair, id: 'same', mode: 'options', etat: 'partielle' },
    ],
    mouvements: [
      { comparaison: 'series', candidat: 'a', etat: 'evolution', ecart: 0 },
      {
        comparaison: 'series',
        candidat: 'b',
        etat: 'indetermine',
        ecart: null,
      },
    ],
  };
  assert.deepEqual(
    waveLinks(d).map((w) => [w.comparison.id, w.comparable]),
    [
      ['other', false],
      ['series', true],
      ['missing', false],
    ],
  );
  assert.equal(waveLinks(d, 'a').find((l) => l.comparable).movement.ecart, 0);
  assert.equal(
    waveLinks(d, 'b').some((l) => l.comparable),
    false,
  );
  assert.equal(waveLinks(d, 'c').length, 0);
  assert.equal(coverage(d).rapprochements, 2);
  assert.equal(coverage(d).partielles, 1);
  assert.equal(coverage(d).sansSerie, 1);
  assert.equal(coverage(d).vagues, 1);
  assert.equal(coverage(d).observations, 2);
});
