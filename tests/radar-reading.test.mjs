import test from 'node:test';
import assert from 'node:assert/strict';
import { rankedResults, combined } from '../src/lib/radar/exploration.mjs';
import { buildUnderstanding } from '../src/lib/radar/understand.mjs';
import {
  countTests,
  pivotGroups,
  readSelection,
} from '../src/lib/radar/reading.mjs';

const day = '2026-12-12';
const people = ['a', 'b', 'c', 'd', 'lepen', 'bardella', combined].map(
  (id) => ({ id, name: id.toUpperCase() }),
);
function poll(id, values, extra = {}) {
  return {
    id,
    survey: id,
    round: 'premier',
    stamp: id,
    institute: 'X',
    start: day,
    end: day,
    published: day,
    results: rankedResults(
      Object.entries(values).map(([id, value]) =>
        typeof value === 'object'
          ? { id, ...value }
          : { id, percentage: value },
      ),
      'premier',
    ),
    ...extra,
  };
}
function register(rows, { methods = {}, pairs = [], changes = [] } = {}) {
  return buildUnderstanding(
    {
      asOf: day,
      methodVersion: 'radar-v2',
      sourceCommit: 'a'.repeat(40),
      rows,
      people,
      pairs,
      changes,
    },
    new Map(
      rows.map(({ id }) => [
        id,
        {
          perimetre: 'x',
          critere: 'exact',
          question: 'Q',
          base: 'B',
          population: 'P',
          recueil: 'R',
          scenario: 'S',
          ...methods[id],
        },
      ]),
    ),
  );
}
const current = poll('b1', { a: 31.5, b: 21, c: 17 });
const previous = poll(
  'a1',
  { a: 30, b: 25, c: 20 },
  { start: '2026-10-28', end: '2026-10-29', published: '2026-10-30' },
);
const change = { id: 'a', aId: previous.id, bId: current.id };

test('Une seule série attestée permet le calcul, sans réintégrer la référence ancienne dans la carte', () => {
  const d = register([current, previous], { changes: [change] });
  assert.equal(d.comparaisons[0].etat, 'etablie');
  assert.deepEqual(
    d.mouvements.map((m) => [m.candidat, m.etat, m.ecart]),
    [
      ['a', 'evolution', 1.5],
      ['b', 'indetermine', null],
      ['c', 'indetermine', null],
    ],
  );
  assert.deepEqual(
    d.preuves.map((e) => e.dansFenetre),
    [true, false],
  );
  assert.equal(d.couverture.observations, 1);
  assert.ok(
    d.configurations.every(
      (c) => c.enquetes === 1 && c.preuves[0] === current.id,
    ),
  );
  const invalid = register([current, previous], {
    changes: [change],
    methods: { b1: { perimetre: 'y' } },
  });
  assert.equal(invalid.comparaisons[0].etat, 'impossible');
  assert.ok(invalid.mouvements.every((m) => m.ecart === null));
});
test('Les questionnaires sont comparés champ par champ sans inférer une équivalence', () => {
  const other = { ...current, id: 'b2', survey: 'b2', institute: 'Y' };
  const d = register([current, other], {
    methods: {
      b2: {
        perimetre: 'autre',
        base: 'Autre sélection',
        question: 'Autre question',
      },
    },
  });
  const row = d.comparaisons[0];
  assert.equal(row.identique, true);
  assert.equal(row.etat, 'partielle');
  assert.deepEqual(row.differences, ['question', 'base']);
  assert.ok(d.mouvements.every((m) => m.ecart === null));
  const same = register([current, other]);
  assert.equal(same.comparaisons[0].etat, 'etablie');
  assert.ok(same.mouvements.every((m) => m.ecart === null));
  const missing = register([current, other], {
    methods: { b2: { base: null } },
  });
  assert.equal(missing.comparaisons[0].etat, 'impossible');
  assert.deepEqual(missing.comparaisons[0].manquants, ['base']);
});
test('Changement de liste sans effet causal, score censuré et identification des entrants', () => {
  const option = poll(
    'option',
    { b: 19, c: { below: 2 }, d: 21 },
    { survey: current.survey },
  );
  const pairs = [{ aId: current.id, bId: option.id }];
  const d = register([current, option], { pairs });
  assert.deepEqual(d.comparaisons[0].ajoutes, ['d']);
  assert.deepEqual(d.comparaisons[0].retires, ['a']);
  assert.deepEqual(
    d.mouvements.map((m) => [m.candidat, m.etat, m.ecart]),
    [
      ['b', 'configuration', -2],
      ['c', 'indetermine', null],
    ],
  );
  assert.equal(register([current, option]).comparaisons.length, 0);
  assert.equal(
    register([current, { ...option, survey: 'autre' }], { pairs }).comparaisons
      .length,
    0,
  );
});
test('Le jour limite est inclus, le second tour, le futur et les doublons de paire sont exclus', () => {
  const options = [
    { end: '2026-11-12' },
    { end: '2026-11-13' },
    { published: '2026-12-13' },
    { end: '2026-12-13' },
    { round: 'second' },
  ];
  const d = register(
    options.map((v, i) => ({ ...current, id: 'x' + i, ...v })),
  );
  assert.deepEqual(
    d.preuves.map((e) => e.id),
    ['x1'],
  );
  assert.equal(d.debut, '2026-11-13');
  const a = { ...previous, end: day };
  const overlap = register([a, current], { changes: [change] });
  assert.equal(overlap.comparaisons[0].etat, 'impossible');
  assert.ok(overlap.mouvements.every((m) => m.ecart === null));
  const linked = register([previous, current], { changes: [change, change] });
  assert.equal(linked.comparaisons.length, 1);
});
test('Les absences, l’égalité à la deuxième place et les candidatures collectives ne valent pas zéro', () => {
  const rows = [
    current,
    poll('tie', { a: 29, b: 20, c: 20 }),
    poll('solo', { a: 30, b: 24, [combined]: 15 }),
    poll('absence', { a: 22, c: 28, d: 19 }),
  ];
  const d = register(rows);
  const selected = d.configurations.filter((r) => r.candidat === 'b');
  assert.equal(selected.length, 2);
  assert.deepEqual(countTests(selected), {
    oui: 2,
    non: 0,
    incertain: 1,
    total: 3,
  });
  assert.equal(selected.find((r) => r.enquetes === 2).etat, 'indetermine');
  for (const id of ['lepen', 'bardella']) {
    const groups = pivotGroups(selected, id);
    assert.equal(groups.incertain.length, 1);
    assert.equal(groups.avec.length, 0);
    assert.equal(groups.sans.length, 1);
  }
  assert.ok(d.configurations.every((c) => c.candidat !== combined));
});
test('Liens stables vers les trois lectures, sélection incohérente refusée et édition périmée signalée', () => {
  const d = register([previous, current], { changes: [change] });
  for (const vue of ['comparaisons', 'mouvements', 'configurations']) {
    for (const { url, id, candidat } of d[vue]) {
      const selection = readSelection(
        d,
        url.slice(url.indexOf('#')) + '&edition=' + d.sourceCommit,
      );
      assert.equal(selection.vue, vue);
      assert.equal(selection.ref, id);
      if (candidat) assert.equal(selection.candidat, candidat);
    }
  }
  assert.equal(
    readSelection(d, '#vue=mouvements&edition=' + 'b'.repeat(40)).obsolete,
    true,
  );
  for (const invalid of [
    '#__proto__=x',
    '#vue=__proto__',
    '#vue=mouvements&ref=' + d.comparaisons[0].id,
    '#vue=configurations&candidat=a&pivot=a',
    '#vue=comparaisons&vue=mouvements',
    '#candidat=<script>',
    '#ref=' + 'a'.repeat(1024),
    '#edition=0',
    '#vue=mouvements&candidat=b&ref=' + d.mouvements[0].id,
  ]) {
    assert.equal(readSelection(d, invalid), null);
  }
});
