import test from 'node:test';
import assert from 'node:assert/strict';
import { rankedResults, combined } from '../src/lib/radar/exploration.mjs';
import {
  classify,
  cellText,
  uncertainText,
  cellReading,
  candidateReading,
  firstRoundPlaces,
  qualificationMap,
  selectRows,
  pairedPositions,
  comparableWaves,
  directions,
  blindSpots,
  periodStart,
} from '../src/lib/radar/signal-model.mjs';
import { buildSignalFeed } from '../src/lib/radar/signal-feed.mjs';
import {
  englishRank,
  englishChange,
} from '../src/lib/radar/signal-english.mjs';
import polls from '../src/data/polls.json' with { type: 'json' };

const people = ['a', 'b', 'c', 'd', combined].map((id) => ({
  id,
  name: id.toUpperCase(),
}));
const doc = (rows, changes = [], pairs = []) => ({
  asOf: '2026-12-11',
  sourceCommit: 'test',
  rows,
  people,
  pairs,
  changes,
});
const row = (id, day, values, extra = {}) => ({
  id,
  stamp: id,
  survey: id,
  round: 'premier',
  start: day,
  end: day,
  published: day,
  institute: 'X',
  url: '/sondages/#enquete=' + id,
  results: rankedResults(
    Object.entries(values).map(([id, percentage]) => ({ id, percentage })),
    'premier',
  ),
  ...extra,
});
const one = row('one', '2026-11-15', { a: 34, b: 25, c: 20 });
const two = row('two', '2026-12-05', { a: 34, b: 21, c: 24 });
const tied = row(
  'tie',
  '2026-12-05',
  { a: 34, b: 25, c: 25 },
  { survey: two.survey },
);
const move = (a, b, id = 'b') => ({
  aId: a.id,
  bId: b.id,
  id,
  delta:
    b.results.find((s) => s.id === id).value -
    a.results.find((s) => s.id === id).value,
  url: '/radar/suivre/' + id + '/',
});
test('Deux scores strictement supérieurs suffisent même si une autre donnée manque', () => {
  const r = row('z', '2026-12-01', { a: 31, b: 24, c: 19, d: null });
  assert.deepEqual(
    r.results.map((v) => [v.rank, v.gap, v.topTwo]),
    [
      [null, null, null],
      [null, null, null],
      [null, null, false],
      [null, null, null],
    ],
  );
  const same = row('t', '2026-12-01', { a: 31, b: 24, c: 24, d: null });
  assert.ok(same.results.every((v) => v.topTwo === null));
  let excluded = 0;
  for (const p of polls.filter(
    (p) => p.round === 'premier' && p.published <= '2026-12-11',
  )) {
    const scores = rankedResults(p.results, p.round);
    for (const v of scores.filter(
      (s) => s.rank === null && s.topTwo === false,
    )) {
      assert.equal(v.gap, null);
      assert.ok(
        scores.filter((s) => s.value != null && s.value > v.value).length >= 2,
      );
      excluded++;
    }
  }
  assert.ok(excluded >= 65);
});
test('Une seule colonne par enquête, dénominateurs propres à chaque personne', () => {
  const alt = { ...one, id: 'alt', survey: two.survey };
  const unseen = row(
    'without',
    two.end,
    { a: 25, c: 23 },
    { survey: two.survey },
  );
  const { surveys, lines } = qualificationMap(
    [one, two, alt, tied, unseen],
    people,
  );
  assert.deepEqual(
    surveys.map((s) => s.rows.length),
    [1, 4],
  );
  const b = lines.find((l) => l.id === 'b');
  assert.equal(b.tests, 2);
  assert.equal(b.qualified, 2);
  assert.deepEqual(
    b.cells.map((c) => cellText(c)),
    ['1 fois sur 1', '1 à 2 sur 3'],
  );
  assert.equal(uncertainText(b.cells[1]), '1 incertain');
  assert.match(cellReading(b.cells[1]), /Classement incertain dans 1 cas/);
  assert.equal(classify([two, tied], 'c').status, 'unknown');
  assert.equal(classify([unseen], 'b').status, 'absent');
  assert.equal(classify([two], 'b').status, 'none');
  assert.equal(classify([one], 'b').status, 'all');
  assert.ok(lines.every((l) => l.id !== combined));
});
test('Aucune présence, absence et rang inconnu ont trois lectures différentes', () => {
  const absent = classify([two], 'd');
  const none = classify([two, two, two], 'b');
  const unknown = classify([tied], 'b');
  assert.equal(cellText(absent), 'Hors liste');
  assert.equal(cellText(none), '0 fois sur 3');
  assert.match(
    cellReading(none),
    /3 scénarios, jamais parmi les deux premiers/,
  );
  assert.equal(cellText(unknown), 'Incertain');
  assert.equal(cellText(unknown, true), 'Unclear');
  assert.equal(uncertainText(unknown, true), '1 scenario');
  assert.equal(uncertainText(none), '');
});

test('Le premier et le deuxième sont décomptés séparément sans départager les ex æquo', () => {
  const missing = row('gap', two.end, { a: 31, b: null, c: 12 });
  const firstTie = row('same', two.end, { a: 30, b: 30, c: 15 });
  const rows = [one, two, tied, missing, firstTie];
  const places = firstRoundPlaces(rows);
  assert.deepEqual(places, [
    [
      { id: 'a', tied: false, count: 3 },
      { id: null, tied: true, count: 1 },
      { id: null, tied: false, count: 1 },
    ],
    [
      { id: 'b', tied: false, count: 1 },
      { id: 'c', tied: false, count: 1 },
      { id: null, tied: true, count: 2 },
      { id: null, tied: false, count: 1 },
    ],
  ]);
  assert.deepEqual(firstRoundPlaces(rows.toReversed()), places);
  assert.deepEqual(firstRoundPlaces([]), [[], []]);
  assert.equal(
    firstRoundPlaces([
      row('rn', two.end, { [combined]: 32, a: 15, b: 12 }),
    ])[0][0].id,
    combined,
  );
});

test('Publication tardive et terrain restent séparés sur des jours civils inclusifs', () => {
  const late = { ...one, published: '2026-12-11' };
  const future = { ...two, published: '2026-12-12' };
  const data = doc([late, future, two]);
  assert.deepEqual(selectRows(data, 7), [late, two]);
  assert.deepEqual(selectRows(data, 7, 'end'), [two]);
  assert.deepEqual(selectRows(data, 1), [late]);
  assert.equal(periodStart('2026-03-30', 3), '2026-03-28');
});
test('Une bascule de rang prime sur la variation et reste stable entre deux builds', () => {
  const data = doc([one, two], [move(one, two), move(one, two, 'c')]);
  const f = buildSignalFeed(data);
  assert.deepEqual(
    f.signals.map((e) => e.kind),
    ['entree', 'sortie'],
  );
  assert.deepEqual(
    f.signals,
    buildSignalFeed({ ...data, sourceCommit: 'other' }).signals,
  );
  assert.ok(f.signals.every((e) => e.rows.join(',') === 'one,two'));
  const corrected = buildSignalFeed({
    ...data,
    rows: [one, { ...two, stamp: 'correction' }],
  });
  assert.notEqual(f.signals[0].id, corrected.signals[0].id);
  const exact = row('exact', two.end, { a: 36, b: 24, c: 20 });
  assert.equal(
    buildSignalFeed(doc([one, exact], [move(one, exact, 'a')])).signals.length,
    0,
  );
  const more = row('more', two.end, { a: 36.1, b: 24, c: 20 });
  assert.equal(
    buildSignalFeed(doc([one, more], [move(one, more, 'a')])).signals[0].kind,
    'variation',
  );
});
test('Les paires documentées d’un terrain sont regroupées et les égalités restent sans signal', () => {
  const a = { ...one, survey: two.survey, published: two.published };
  const b = { ...two, id: 'alternative' };
  const pairs = [two, tied, b].map((r) => ({
    aId: a.id,
    bId: r.id,
    id: r.id,
    added: [],
    removed: ['d'],
    url: '/radar/enquetes/x/',
  }));
  const data = doc([a, two, tied, b], [], pairs);
  assert.equal(pairedPositions(data, data.rows, 'b').length, 2);
  const signals = buildSignalFeed(data).signals;
  assert.equal(signals.length, 2);
  assert.ok(
    signals.every(
      (e) =>
        e.kind === 'liste' &&
        e.rows.length === 3 &&
        e.detail.includes('2 comparaisons'),
    ),
  );
  assert.equal(pairedPositions(data, [one, two], 'b').length, 0);
});
test('Convergence stricte, dates proches, liste stable, aucun vote supplémentaire par institut', () => {
  const old = { ...one, id: 'x', survey: 'x', institute: 'Y' },
    recent = { ...two, id: 'y', survey: 'y', institute: 'Y' };
  const data = doc(
    [one, two, old, recent],
    [move(one, two), move(old, recent)],
  );
  const waves = comparableWaves(data);
  const check = (items) => directions(items, data.asOf)[0];
  assert.equal(check([waves[0], waves[0]]), undefined);
  assert.ok(check(waves).matched);
  assert.equal(
    buildSignalFeed(data).signals.filter((e) => e.kind === 'convergence')
      .length,
    1,
  );
  assert.equal(check([...waves, { ...waves[1], delta: 1 }]).matched, false);
  assert.equal(check([...waves, { ...waves[1], delta: 0 }]).matched, false);
  assert.equal(
    check([waves[0], { ...waves[1], a: { ...old, end: '2026-10-30' } }])
      .matched,
    false,
  );
  const y = { ...recent, results: [...recent.results, { id: 'd', value: 1 }] };
  assert.equal(check([waves[0], { ...waves[1], b: y }]).matched, false);
  assert.equal(
    comparableWaves({ ...data, rows: [one, two, old, y] }).length,
    1,
  );
  assert.equal(
    comparableWaves(doc([one, { ...two, start: one.end }], [move(one, two)]))
      .length,
    0,
  );
});
test('Les duels déjà documentés restent connus hors fenêtre et dans les deux sens', () => {
  const old = row('duel', '2026-08-03', { b: 44, a: 56 }, { round: 'second' });
  const next = row(
    'other',
    '2026-08-04',
    { a: 55, b: 45 },
    { round: 'second' },
  );
  const data = doc([
    old,
    next,
    two,
    tied,
    row('d', '2026-08-04', { a: 25, d: 20 }),
  ]);
  const { coverage, never } = blindSpots(data, selectRows(data, 7));
  assert.equal(coverage.find((p) => p.id === 'd').count, 0);
  assert.equal(coverage.find((p) => p.id === 'a').count, 1);
  assert.deepEqual(never, [
    ['a', 'c'],
    ['b', 'c'],
  ]);
  assert.deepEqual(
    buildSignalFeed(data).signals.map((e) => e.rows),
    [['duel']],
  );
});

test('English signals keep the original evidence, IDs, units and ranking uncertainty', () => {
  const data = doc([one, two], [move(one, two), move(one, two, 'c')]);
  const fr = buildSignalFeed(data);
  const en = buildSignalFeed(data, (url) => '/en' + url);
  assert.deepEqual(
    en.signals.map((e) => e.id),
    fr.signals.map((e) => e.id),
  );
  assert.deepEqual(
    en.signals.map((e) => e.rows),
    fr.signals.map((e) => e.rows),
  );
  assert.equal(en.signals[0].headline, 'C · 3rd → 2nd');
  assert.equal(en.signals[0].detail, 'X · 20% → 24%');
  assert.equal(en.signals[0].link, '/en/radar/suivre/c/');
  assert.equal(englishChange(2.5), '+2.5 pp');
  assert.deepEqual(
    [1, 2, 3, 11, 12, 13, 21].map((rank) => englishRank({ rank })),
    ['1st', '2nd', '3rd', '11th', '12th', '13th', '21st'],
  );
  assert.equal(englishRank({ rank: null, topTwo: null }), 'rank unknown');
  assert.equal(
    englishRank({ rank: null, topTwo: false }),
    'outside the top two',
  );
});

test('La phrase par candidat ne décrit une liste par une absence que si cette absence est distinctive', () => {
  const name = (id) => id.toUpperCase();
  const withPivot = row('with', two.end, { a: 34, b: 21, c: 24, d: 4 });
  const absent = row('absent', two.end, { a: 38, c: 26, d: 6 });
  const lists = [withPivot, one, absent];
  assert.equal(
    candidateReading(lists, 'b', 'd', name),
    'B arrive deuxième uniquement dans la liste sans D.',
  );
  assert.equal(
    candidateReading(lists.toReversed(), 'b', 'd', name, true),
    'B comes second only in the scenario without D.',
  );
  assert.equal(
    candidateReading(lists, 'a', 'd', name),
    'A arrive en tête dans les 3 listes où son nom figure.',
  );
  assert.match(
    candidateReading([...lists, two], 'b', 'd', name),
    /1 fois sur 3/,
  );
  assert.match(candidateReading([...lists, tied], 'b', 'd', name), /incertain/);
  assert.match(candidateReading(lists, 'd', 'd', name), /2 scénarios, jamais/);
});
