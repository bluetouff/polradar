import test from 'node:test';
import assert from 'node:assert/strict';
import { rankedResults, combined } from '../src/lib/radar/exploration.mjs';
import {
  parseClaim,
  verifyClaim,
  pathFor,
  pathCoverage,
  withdrawals,
  withdrawalMatches,
  editionState,
} from '../src/lib/radar/paths.mjs';
import {
  verifyTransfers,
  followSignals,
  buildPaths,
} from '../src/lib/radar/path-data.mjs';
import reports from '../src/data/radar-reports.json' with { type: 'json' };

const people = [
  { id: 'a', name: 'A Alpha' },
  { id: 'b', name: 'Bruno Bêta' },
  { id: 'c', name: 'C Gamma' },
];
const row = (id, values, round = 'premier', survey = 'one') => ({
  id,
  round,
  survey,
  institute: 'Institut',
  stamp: id,
  results: rankedResults(
    Object.entries(values).map(([id, v]) => ({
      id,
      percentage: typeof v === 'number' ? v : null,
      below: typeof v === 'string' ? Number(v) : null,
    })),
    round,
  ),
});
test('Les chemins exigent la paire exacte dans la même enquête et conservent les ex æquo', () => {
  const first = row('first', { a: 30, b: 19, c: 18.5 });
  const second = row('second', { b: 44, a: 56 }, 'second');
  const alternative = row('alternative', { a: 53, c: 47 }, 'second');
  const other = { ...second, survey: 'other', id: 'other' };
  const result = pathFor(first, [other, second, alternative]);
  assert.deepEqual(result.duels, ['second']);
  const otherList = { ...first, id: 'third' };
  assert.deepEqual(
    pathCoverage(
      [first, otherList, second, alternative, other],
      [result, pathFor(otherList, [second])],
    ),
    { surveys: 1, withRunoffs: 1, lists: 2, tested: 2, linked: 1, other: 1 },
  );
  assert.equal(result.gap, 0.5);
  const tie = pathFor(row('tie', { a: 30, c: 18, b: 18, d: 18 }), [second]);
  assert.equal(tie.status, 'egalite');
  assert.equal(tie.gap, 0);
  assert.deepEqual(tie.second, ['c', 'b', 'd']);
  assert.deepEqual(tie.duels, []);
  const top = pathFor(row('two', { a: 27, b: 27, c: 14, d: 14 }), [second]);
  assert.deepEqual(top.second, ['a', 'b']);
  assert.deepEqual(top.third, ['c', 'd']);
  assert.deepEqual(top.duels, ['second']);
  const censored = pathFor(row('left', { a: 30, b: 19, c: 18, d: '19' }), [
    second,
  ]);
  assert.equal(censored.gap, null);
  assert.deepEqual(censored.duels, ['second']);
  const unknown = pathFor(row('unknown', { a: 30, b: 19, c: null }), [second]);
  assert.equal(unknown.gap, null);
  assert.deepEqual(unknown.duels, []);
  assert.equal(
    pathFor(row('combo', { [combined]: 35, b: 25, c: 20 }), []).status,
    'groupe',
  );
});
test('Déclarations entières, refus des ambiguïtés et des restrictions implicites', () => {
  assert.deepEqual(
    parseClaim('Bêta est systématiquement qualifié au second tour.', people),
    { id: 'b', claim: 'toujours' },
  );
  assert.deepEqual(
    parseClaim('Bruno Bêta n’est jamais qualifié au second tour', people),
    { id: 'b', claim: 'jamais' },
  );
  assert.deepEqual(
    parseClaim('Beta finishes in the top two at least once', people),
    { id: 'b', claim: 'parfois' },
  );
  for (const q of [
    'Beta est toujours qualifié au second tour selon X',
    'Bêta est presque toujours qualifié au second tour',
    'Bêta ne gagne jamais',
    'Beta always reaches the run-off if Alpha withdraws',
    '<img onerror=alert(1)>',
    'a'.repeat(250),
  ])
    assert.equal(parseClaim(q, people), null);
  assert.equal(
    parseClaim('Beta always reaches the run-off', [
      ...people,
      { id: 'd', name: 'D Beta' },
    ]),
    null,
  );
  const yes = row('yes', { a: 30, b: 19, c: 18 }),
    no = row('no', { a: 30, b: 17, c: 18 }),
    absent = row('absent', { a: 30, c: 18 }),
    tie = row('tie', { a: 30, b: 18, c: 18 });
  assert.deepEqual(verifyClaim([yes, no, absent, tie], 'b', 'toujours'), {
    verdict: 'refuted',
    yes: ['yes'],
    no: ['no'],
    unknown: ['tie'],
    absent: ['absent'],
  });
  assert.equal(verifyClaim([yes, tie], 'b', 'toujours').verdict, 'unknown');
  assert.equal(verifyClaim([yes, tie], 'b', 'parfois').verdict, 'verified');
  assert.equal(verifyClaim([absent], 'b', 'jamais').verdict, 'unknown');
  assert.equal(verifyClaim([no], 'b', 'jamais').verdict, 'verified');
  assert.equal(verifyClaim([no], 'b', 'parfois').verdict, 'refuted');
  assert.throws(() => verifyClaim([yes], combined, 'toujours'));
});
test('Retraits stricts, sens de la paire, seuil non chiffrable, aucune substitution', () => {
  const one = row('one', { a: 35, b: 20, c: 18, d: '1', e: 0.5 });
  const two = row('two', { a: 34, c: 19, d: 1 });
  const other = row('other', { a: 32, c: 21, d: 1 }, 'premier', 'two');
  const swap = row('swap', { a: 34, c: 19, f: 3 });
  const items = withdrawals({
    rows: [one, two, other, swap],
    pairs: [
      { id: 'reverse', aId: 'two', bId: 'one' },
      { id: 'cross', aId: 'one', bId: 'other' },
      { id: 'sub', aId: 'one', bId: 'swap' },
    ],
  });
  assert.equal(items.length, 1);
  assert.deepEqual(
    items[0].changes.map((c) => c.delta),
    [-1, 1, null],
  );
  assert.deepEqual(withdrawalMatches(items, 'one', ['e', 'b']), items);
  assert.deepEqual(withdrawalMatches(items, 'one', ['b']), []);
  assert.deepEqual(withdrawalMatches(items, 'two', ['b', 'e']), []);
});
test('Suivi de la série documentée, comparaison au niveau initial et rupture de méthode', () => {
  const rows = [18, 21, 20, 18, 16, 25].map((n, i) => {
    const day = '2026-01-0' + (i + 1);
    return {
      ...row(String(i), { a: 30, b: n, c: 19 }, 'premier', String(i)),
      start: day,
      end: day,
      published: day,
    };
  });
  rows[5].institute = 'Autre';
  const changes = rows
    .slice(1)
    .map((r, i) => ({ id: 'b', aId: rows[i].id, bId: r.id }));
  const signals = ['variation', 'entree'].map((kind) => ({
    id: kind,
    date: rows[1].published,
    rows: ['0', '1'],
    people: ['b'],
    kind,
  }));
  const [variation, entry] = followSignals(
    { asOf: '2026-01-06', rows, changes },
    signals,
  );
  assert.deepEqual(
    variation.steps.map((s) => s.status),
    ['confirme', 'non-confirme', 'inverse'],
  );
  assert.deepEqual(
    entry.steps.map((s) => s.status),
    ['confirme', 'inverse', 'inverse'],
  );
  assert.equal(entry.days, 3);
  assert.equal(entry.age, 4);
  assert.equal(
    followSignals({ rows, changes: changes.slice(2) }, signals)[0].status,
    'attente',
  );
});
test('Un premier duel est confirmé uniquement par la même paire sur un terrain ultérieur', () => {
  const duel = {
    ...row('d', { a: 51, b: 49 }, 'second'),
    end: '2026-01-10',
    published: '2026-01-11',
  };
  const later = {
    ...duel,
    start: '2026-01-12',
    end: '2026-01-15',
    published: '2026-01-16',
    id: 'after',
    survey: 's2',
  };
  const overlap = { ...later, start: '2026-01-10', id: 'overlap' };
  const s = {
    id: 'event',
    kind: 'duel',
    rows: ['d'],
    date: duel.published,
    people: ['a', 'b'],
  };
  const [track] = followSignals(
    { changes: [], rows: [duel, later, overlap], asOf: '2026-01-16' },
    [s],
  );
  assert.deepEqual(
    track.steps.map((x) => x.rows),
    [['after']],
  );
});
test('Reports conservés avec électorats regroupés, arrondis et absence de valeur', () => {
  assert.equal(reports.length, 14);
  assert.equal(reports.flatMap((t) => t.groups).length, 62);
  assert.deepEqual(
    reports.find((r) => r.id.endsWith('9925-p26')).groups[2].values,
    [59, null, 41],
  );
  const matrix = {
    id: 'match',
    page: 30,
    duelPage: 29,
    finalists: ['a', 'b'],
    groups: [{ first: ['c'], values: [47, 11, 43], sample: null }],
  };
  const survey = {
    ...row('match', { a: 51, b: 49 }, 'second'),
    institute: 'Odoxa',
    source: 'https://www.odoxa.fr/test.pdf#page=29',
  };
  const fixture = { people, rows: [survey] };
  assert.equal(
    verifyTransfers([matrix], fixture)[0].source,
    'https://www.odoxa.fr/test.pdf#page=30',
  );
  for (const group of [
    { first: ['b'] },
    { first: ['x'] },
    { first: ['c', 'c'] },
    { values: [44, 11, 24] },
    { values: [null, -1, 40] },
    { sample: 0 },
  ])
    assert.throws(() =>
      verifyTransfers(
        [{ ...matrix, groups: [{ ...matrix.groups[0], ...group }] }],
        fixture,
      ),
    );
  assert.throws(() => verifyTransfers([{ ...matrix, duelPage: 31 }], fixture));
});
test('Une correction du seul second tour invalide aussi le lien figé', () => {
  const a = row('a', { a: 30, b: 20, c: 18 }),
    b = row('b', { a: 51, b: 49 }, 'second');
  const index = () =>
    buildPaths(
      { rows: [a, b], changes: [], pairs: [], people },
      { signals: [] },
      [],
    ).paths;
  const stamp = index()[0].stamp;
  assert.equal(editionState('a', stamp, index()), 'identique');
  b.stamp = 'new';
  assert.equal(editionState('a', stamp, index()), 'modifie');
  assert.equal(editionState('a', stamp, []), 'retire');
});
