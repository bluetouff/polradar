import test from 'node:test';
import assert from 'node:assert/strict';
import { rankedResults } from '../src/lib/radar/exploration.mjs';
import { buildUnderstanding } from '../src/lib/radar/understand.mjs';
import {
  switchPairs,
  singleChange,
  readSwitch,
  switchView,
} from '../src/lib/radar/switch.mjs';

const day = '2026-12-10',
  revision = 'f'.repeat(40);
function register() {
  const rows = [
    ['a', { x: 30, y: 20, z: 19.5, p: 15, q: 10 }],
    ['b', { x: 31, y: 19, z: 21, q: 12 }],
    ['c', { x: 33, y: 18, z: 22 }],
    ['d', { x: 32, y: 20, z: 18, p: 12, r: 8 }],
  ].map(([id, scores], i) => ({
    id,
    source: 'https://example.org/p.pdf#page=' + (i + 1),
    round: 'premier',
    survey: 's',
    institute: 'I',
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
      sourceCommit: revision,
      asOf: day,
      rows,
      changes: [],
      people: ['x', 'y', 'z', 'p', 'q', 'r'].map((id) => ({
        id,
        name: 'Prénom ' + id,
      })),
      pairs: ['c', 'd', 'b'].map((bId) => ({ aId: 'a', bId })),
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
test('La paire minimale est choisie parmi les inversions et les options conservent la même référence', () => {
  const doc = register(),
    pairs = switchPairs(doc);
  assert.equal(doc.basculeVersion, 1);
  assert.deepEqual(
    pairs.map((r) => [r.b.proof.id, r.changes, r.flip]),
    [
      ['b', 1, true],
      ['c', 2, true],
      ['d', 2, false],
    ],
  );
  const v = switchView(doc, pairs, pairs[0]);
  assert.equal(v.a.margin, '0,5 point');
  assert.equal(v.b.margin, '2 points');
  assert.deepEqual(
    v.alternatives.map((r) => r.id),
    pairs.map((r) => r.id),
  );
  const inverted = switchView(doc, pairs, pairs[0], true);
  assert.equal(inverted.a.page, '2');
  assert.equal(inverted.delta, 'Avec Prénom p');
  assert.equal(inverted.alternatives[0].url, inverted.url);
  assert.match(switchView(doc, pairs, pairs[2]).delta, /remplace/);
  assert.match(switchView(doc, pairs, pairs[2]).conclusion, /reste deuxième/);
});
test('Les liens de bascule rejouent les deux listes dans le bon sens et refusent les références ambiguës', () => {
  const pairs = switchPairs(register());
  const hash = new URL(pairs[0].url, 'https://example.org').hash;
  assert.equal(readSwitch(hash, revision, pairs).pair.id, pairs[0].id);
  assert.equal(readSwitch(hash + '&inverse=1', revision, pairs).inverse, true);
  assert.equal(readSwitch('#journal', revision, pairs), undefined);
  assert.deepEqual(readSwitch(hash, 'b'.repeat(40), pairs), { obsolete: true });
  for (const tail of [
    '&inverse=2',
    '&x=y',
    '&edition=' + revision,
    '&bascule=reg-123',
    '&inverse=1&inverse=1',
    '&x=' + 'x'.repeat(255),
  ])
    assert.equal(readSwitch(hash + tail, revision, pairs), null);
  assert.equal(readSwitch(hash, revision, []), null);
  assert.equal(readSwitch('#bascule=<script>', revision, pairs), null);
});
test('Un troisième ex æquo, une borne non décisive, une liste ou un terrain incompatible excluent le dessin', () => {
  for (const change of [
    (p) => (p.resultats[3].rang = 3),
    (p) => (p.resultats[1].qualifie = null),
    (p) => (p.resultats[2].score = null),
    (p) => (p.resultats[2].id = 'r'),
    (p) => (p.resultats[2].score = 20),
    (p) => (p.resultats[3].score = null),
    (p) => Object.assign(p.resultats[3], { score: null, sous: 20 }),
    (p) => (p.enquete = 'autre'),
    (p) => (p.fin = '2026-12-11'),
    (p) => (p.dansFenetre = false),
    (p) => (p.institut = 'Autre'),
  ]) {
    const doc = register();
    change(doc.preuves.find((p) => p.id === 'a'));
    assert.equal(switchPairs(doc).length, 0);
  }
  const doc = register();
  Object.assign(doc.preuves.find((p) => p.id === 'a').resultats[3], {
    score: null,
    sous: 19.5,
    rang: null,
  });
  assert.equal(switchPairs(doc).length, 3);
  doc.comparaisons.forEach((c) => (c.etat = 'impossible'));
  assert.equal(switchPairs(doc).length, 0);
});

test('L’ouverture avec et sans un seul nom conserve le sens des listes et exclut les autres bases', () => {
  const doc = register();
  const pair = doc.comparaisons.find((c) => c.a === 'a' && c.b === 'b');
  assert.equal(singleChange(doc).pivot, 'p');
  assert.deepEqual(
    singleChange(doc).sides.map((s) => s.proof.id),
    ['a', 'b'],
  );
  [pair.a, pair.b] = [pair.b, pair.a];
  [pair.retires, pair.ajoutes] = [pair.ajoutes, pair.retires];
  assert.deepEqual(
    singleChange(doc).sides.map((s) => s.proof.id),
    ['a', 'b'],
  );
  for (const field of ['base', 'question', 'population', 'recueil']) {
    pair.differences = ['scenario', field];
    assert.equal(singleChange(doc), null);
  }
  pair.differences = ['scenario'];
  doc.preuves.find((p) => p.id === 'a').dansFenetre = false;
  assert.equal(singleChange(doc), null);
  assert.equal(singleChange({ preuves: [], comparaisons: [] }), null);
});
