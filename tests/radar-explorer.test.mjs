import test from 'node:test';
import assert from 'node:assert/strict';
import {
  rankedResults,
  standings,
  findRows,
  changesFor,
  matrix,
  archiveAt,
  points,
} from '../src/lib/radar/exploration.mjs';
import { parseQuestion } from '../src/lib/radar/query.mjs';
import { watchItems } from '../src/lib/radar/watch.mjs';
import polls from '../src/data/polls.json' with { type: 'json' };

const row = (id, results) => ({
  id,
  stamp: id,
  round: 'premier',
  published: '2026-12-08',
  institute: 'Odoxa',
  results: rankedResults(results, 'premier'),
});
const score = (id, percentage, below) => ({ id, percentage, below });
const first = row('first', [
  score('a', 35),
  score('b', 22),
  score('c', 22),
  score('d', null, 1),
]);
const second = row('second', [score('a', 35), score('b', 18), score('c', 25)]);
const third = row('third', [score('a', 35), score('b', 22), score('c', 20)]);
test('Le deuxième score à égalité ne désigne pas deux qualifiés arbitraires', () => {
  assert.deepEqual(
    first.results.map((r) => [r.rank, r.topTwo, r.gap]),
    [
      [1, true, 13],
      [2, null, 0],
      [2, null, 0],
      [null, null, null],
    ],
  );
  const joint = row('tie', [score('a', 25), score('b', 25), score('c', 21)]);
  assert.deepEqual(
    joint.results.map((s) => s.topTwo),
    [true, true, false],
  );
  const unknown = row('missing', [
    score('a', 30),
    score('b', 20),
    score('c', null),
  ]);
  assert.ok(unknown.results.every((r) => r.topTwo === null && r.rank === null));
  assert.equal(points(8.7, 9.1), 0.4);
  const s = standings([first, second, third], 'b');
  assert.deepEqual([s.known, s.top, s.best, s.worst], [2, 1, 2, 3]);
  const pairs = [
    { aId: 'first', bId: 'second' },
    { aId: 'second', bId: 'third' },
  ];
  assert.deepEqual(changesFor(pairs, [first, second, third], 'b'), [pairs[1]]);
});
test('Présence, absence, proximité et bornes de publication sont indépendantes des scores', () => {
  const list = [first, second, third];
  assert.equal(findRows(list, { avec: ['d'] })[0].row, first);
  assert.equal(findRows(list, { sans: ['d'] }).length, 2);
  assert.equal(
    findRows(list, { avec: ['d', 'missing'], sans: ['a'] })[0].distance,
    2,
  );
  assert.equal(findRows(list, { date: '2026-12-07' }).length, 0);
  assert.equal(
    findRows(list, { depuis: '2026-12-08', date: '2026-12-08' }).length,
    3,
  );
  const both = row('combined', [
    score('sonde-le-pen-ou-bardella', 30),
    score('a', 22),
  ]);
  assert.equal(findRows([both], { sans: ['lepen'] }).length, 0);
  const old = row('old', [score('sonde-jordan-bardella', 30), score('a', 22)]);
  assert.equal(findRows([old], { avec: ['bardella'] })[0].distance, 0);
  assert.throws(() =>
    rankedResults(
      [score('sonde-jordan-bardella', 30), score('bardella', 31)],
      'premier',
    ),
  );
});
test('La matrice et la veille préservent les zéros et le seuil strict des variations', () => {
  const pairs = [
    {
      id: 'p',
      removed: ['d'],
      added: [],
      aId: 'first',
      bId: 'second',
      deltas: [
        { id: 'a', delta: 0 },
        { id: 'b', delta: -4 },
      ],
    },
  ];
  const m = matrix(pairs);
  assert.equal(m[0].id, 'b');
  assert.equal(m[1].values.get('p'), 0);
  const data = {
    rows: [first, second, third],
    pairs,
    changes: [
      { id: 'c', aId: 'first', bId: 'second', delta: 3 },
      { id: 'c', aId: 'first', bId: 'third', delta: -2 },
    ],
  };
  assert.equal(watchItems(data, { mode: 'variation', id: 'c' }).length, 1);
  assert.equal(watchItems(data, { mode: 'liste', id: 'd' }).length, 1);
  assert.equal(
    watchItems(data, {
      mode: 'scenarios',
      avec: ['unknown'],
      sans: [],
      tour: 'premier',
    }).length,
    0,
  );
  const archives = [{ available: '2026-12-10', asOf: '2026-12-08' }];
  assert.equal(archiveAt(archives, '2026-12-09'), undefined);
  assert.equal(archiveAt(archives, '2026-12-10'), archives[0]);
});
test('Les trois questions types, les noms ambigus et les duels ont des parcours distincts', () => {
  const people = Array.from(
    new Map(polls.flatMap((p) => p.results.map((r) => [r.id, r.name]))),
    ([id, name]) => ({ id, name }),
  ).filter(
    (p) =>
      ![
        'sonde-jordan-bardella',
        'sonde-olivier-faure',
        'sonde-francois-hollande',
      ].includes(p.id),
  );
  const parse = (q) => parseQuestion(q, people, ['Odoxa']);
  assert.deepEqual(
    parse(
      'Dans quelles hypothèses Édouard Philippe arrive-t-il au second tour ?',
    ),
    { vue: 'classement', candidat: 'philippe' },
  );
  assert.deepEqual(
    parse('Quels instituts ont testé Gabriel Attal sans Édouard Philippe ?'),
    { vue: 'scenarios', avec: 'attal', sans: 'philippe' },
  );
  assert.deepEqual(
    parse(
      'Quels candidats affichent les résultats les plus sensibles à la composition du premier tour ?',
    ),
    { vue: 'sensibilite' },
  );
  assert.deepEqual(parse('Duel Marine Le Pen contre Philippe chez Odoxa'), {
    vue: 'scenarios',
    tour: 'second',
    avec: 'lepen,philippe',
    institut: 'Odoxa',
  });
  assert.equal(parse('Philippe Poutou').avec, 'sonde-philippe-poutou');
  assert.equal(parse('Philippe sans Philippe'), null);
  assert.equal(parse('Un terme absent'), null);
});

test('English poll searches distinguish rankings, lists and actual run-off polls', () => {
  const people = [
    { id: 'attal', name: 'Gabriel Attal' },
    { id: 'philippe', name: 'Édouard Philippe' },
    { id: 'lepen', name: 'Marine Le Pen' },
    { id: 'sonde-philippe-poutou', name: 'Philippe Poutou' },
  ];
  const parse = (q) => parseQuestion(q, people, ['Odoxa']);
  assert.deepEqual(
    parse('Which polls tested Attal without Philippe?'),
    parse('Qui a testé Attal sans Philippe ?'),
  );
  assert.deepEqual(parse('Does Philippe make the run-off?'), {
    vue: 'classement',
    candidat: 'philippe',
  });
  assert.deepEqual(
    parse('Was Edouard Philippe in the top two without Attal?'),
    { vue: 'classement', candidat: 'philippe', sans: 'attal' },
  );
  assert.deepEqual(
    parse('Whose polling numbers are most sensitive to the candidate list?'),
    { vue: 'sensibilite' },
  );
  assert.deepEqual(parse('Philippe against Le Pen in Odoxa polls'), {
    vue: 'scenarios',
    tour: 'second',
    avec: 'philippe,lepen',
    institut: 'Odoxa',
  });
  assert.deepEqual(parse('Philippe Poutou in the second round'), {
    vue: 'scenarios',
    tour: 'second',
    avec: 'sonde-philippe-poutou',
  });
  assert.equal(parse('Attal without Gabriel Attal'), null);
  assert.equal(parse('How do I read a poll?'), null);
});
