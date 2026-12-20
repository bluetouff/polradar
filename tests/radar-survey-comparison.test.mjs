import test from 'node:test';
import assert from 'node:assert/strict';
import {
  listChanges,
  pairDifferences,
} from '../src/lib/radar/survey-comparison.mjs';
import { scenarioDisplayTitle } from '../src/lib/radar/presentation.mjs';

const exact = (name, a, b) => ({
  name,
  a,
  b,
  delta: b - a,
  aStatus: 'exact',
  bStatus: 'exact',
});

test('Les écarts conservent le sens, les zéros et les égalités, indépendamment de l’ordre des lignes', () => {
  const rows = [
    exact('B', 0, 3),
    exact('D', 3, 3),
    exact('A', 6, 3),
    exact('C', 0, 0.5),
  ];
  for (const order of [rows, [...rows].reverse()]) {
    const before = [...order];
    assert.deepEqual(
      pairDifferences(order).map((r) => [r.name, r.delta]),
      [
        ['A', -3],
        ['B', 3],
        ['C', 0.5],
        ['D', 0],
      ],
    );
    assert.deepEqual(order, before);
  }
  assert.deepEqual(pairDifferences([]), []);
});

test('Un seuil, une absence et un score inconnu ne deviennent jamais un écart numérique', () => {
  const row = exact('A', 2, 3);
  for (const status of ['sous-le-seuil', 'non-teste', 'non-publie']) {
    assert.deepEqual(
      pairDifferences([
        { ...row, aStatus: status },
        { ...row, bStatus: status },
      ]),
      [],
    );
  }
  for (const key of ['a', 'b', 'delta']) {
    for (const value of [null, undefined, NaN, Infinity]) {
      assert.deepEqual(pairDifferences([{ ...row, [key]: value }]), []);
    }
  }
});

test('Seule une candidature non testée change la composition de la liste', () => {
  const rows = [
    exact('A', 6, 5),
    { name: 'B', a: null, b: 0, aStatus: 'non-publie', bStatus: 'exact' },
    {
      name: 'C',
      a: null,
      b: null,
      aStatus: 'sous-le-seuil',
      bStatus: 'non-teste',
    },
  ];
  assert.deepEqual(listChanges({ results: rows, removed: ['C'], added: [] }), {
    single: 'C',
    sides: [
      { count: 3, only: ['C'] },
      { count: 2, only: [] },
    ],
  });
  const plus = {
    name: 'D',
    a: null,
    b: 2,
    aStatus: 'non-teste',
    bStatus: 'exact',
  };
  assert.deepEqual(
    listChanges({ results: [...rows, plus], removed: ['C'], added: ['D'] }),
    {
      single: null,
      sides: [
        { count: 3, only: ['C'] },
        { count: 3, only: ['D'] },
      ],
    },
  );
});

test('Les listes élargies sont nommées selon leur taille dans les deux langues', () => {
  assert.equal(
    scenarioDisplayTitle('Premier tour · offre élargie', 16),
    'Premier tour · 16 noms proposés',
  );
  assert.equal(
    scenarioDisplayTitle('First round · Expanded field', 16),
    'First round · 16 candidates',
  );
  assert.equal(
    scenarioDisplayTitle('First round · Expanded field', undefined),
    'First round · Expanded field',
  );
  assert.equal(
    scenarioDisplayTitle('First round · Other', 16),
    'First round · Other',
  );
});
