import test from 'node:test';
import assert from 'node:assert/strict';
import {
  visitChanges,
  visitSnapshot,
  readReference,
  readRules,
  alertReadings,
} from '../src/lib/radar/visit.mjs';

const day = '2026-12-12';
const people = ['a', 'b', 'c'].map((id) => ({ id, name: id.toUpperCase() }));
function row(id, survey, ids = 'ab', stamp = id) {
  return {
    id,
    survey,
    stamp,
    published: '2026-12-04',
    end: '2026-12-02',
    round: 'premier',
    results: [...ids].map((id, i) => ({ id, value: 12 - i, topTwo: i < 2 })),
  };
}
const data = {
  asOf: day,
  people,
  rows: [row('first', 'one'), row('other', 'two', 'bc')],
};
const signal = { id: 'sig1', rows: ['first'], people: ['a'] };
const feed = { signals: [signal] };
const start = visitSnapshot(data, feed, [], ['a'], Date.now());
const unchanged = {
  added: [],
  updated: [],
  removed: 0,
  configurations: [],
  signals: [],
  alerts: [],
};

test('Un changement d’édition seul ou une nouvelle ligne hors sélection ne crée pas de signal', () => {
  const prior = readReference(JSON.stringify(start));
  assert.deepEqual(
    visitChanges(
      prior,
      {
        ...data,
        asOf: '2026-12-13',
        rows: [...data.rows, row('third', 'three', 'cb')],
      },
      feed,
      [],
    ),
    unchanged,
  );
  assert.throws(() =>
    visitChanges(prior, { ...data, asOf: '2026-12-11' }, feed, []),
  );
});

test('Une candidature absente reste suivie sans élargir le bilan à toutes les autres', () => {
  const missing = {
    ...data,
    people: people.filter(({ id }) => id !== 'a'),
    rows: [data.rows[1]],
  };
  const none = { signals: [] };
  const ref = visitSnapshot(missing, none, [], start.selection, Date.now());
  assert.deepEqual(ref.selection, ['a']);
  const unrelated = {
    ...missing,
    rows: [...missing.rows, row('new', 'three', 'bc')],
  };
  assert.deepEqual(visitChanges(ref, unrelated, none, []), unchanged);
  assert.equal(visitChanges(ref, data, none, []).added.length, 1);
});

test('Les ajouts antidatés distinguent terrains, configurations, pièces révisées et retraits', () => {
  const current = {
    ...data,
    rows: [
      row('third', 'three', 'ca'),
      row('fourth', 'three', 'ac'),
      row('fifth', 'four', 'ba'),
      row('first', 'one', 'ab', 'changed'),
    ],
  };
  const revised = { ...signal, id: 'sig2' };
  const changes = visitChanges(
    start,
    current,
    { signals: [revised, { ...signal, id: 'excluded', people: ['c'] }] },
    [],
  );
  assert.deepEqual(
    changes.added.map((x) => x.survey),
    ['three', 'four'],
  );
  assert.deepEqual(
    changes.updated.map((x) => x.survey),
    ['one'],
  );
  assert.deepEqual(
    changes.configurations.map((x) => x.id),
    ['third'],
  );
  assert.deepEqual(changes.signals, [{ item: revised, revised: true }]);
  assert.equal(
    visitChanges(start, { ...data, rows: [data.rows[1]] }, feed, []).removed,
    1,
  );
  assert.equal(
    visitChanges(
      start,
      { ...data, rows: [row('first', 'one', 'bc', 'new')] },
      feed,
      [],
    ).updated.length,
    1,
  );
});

test('Le suivi distingue une affirmation réfutée et une condition sortie de la fenêtre', async () => {
  const rules = readRules(
    JSON.stringify([
      { rule: { kind: 'claim', a: 'a', frequency: 'toujours' } },
      { rule: { kind: 'gap', threshold: 1, days: 7 } },
    ]),
    people,
  );
  const doc = { methods: [] },
    paths = { paths: [{ id: 'first', gap: 0.5 }] };
  const priorData = { ...data, asOf: '2026-12-05' };
  const before = await alertReadings(priorData, rules, doc, paths);
  assert.deepEqual(
    before.map((x) => x.state),
    ['verified', 'active'],
  );
  const snapshot = visitSnapshot(priorData, feed, before, [], Date.now());
  const current = { ...data, rows: [...data.rows, row('new', 'three', 'bca')] };
  const after = await alertReadings(current, rules, doc, paths);
  const diff = visitChanges(snapshot, current, feed, after);
  assert.deepEqual(
    diff.alerts.map((x) => [x.before, x.state]),
    [
      ['verified', 'refuted'],
      ['active', 'waiting'],
    ],
  );
  assert.deepEqual(visitChanges(snapshot, priorData, feed, before).alerts, []);
  assert.deepEqual(visitChanges(start, current, feed, after).alerts, []);
});

test('Aucune avance actuelle n’est déduite des déclenchements historiques', async () => {
  const rules = readRules('[{"rule":{"kind":"lead","a":"a","b":"b"}}]', people);
  const current = {
    ...data,
    rows: [
      { ...row('xx', 'x'), institute: 'X' },
      { ...row('yy', 'y'), institute: 'Y' },
    ],
  };
  const methods = current.rows.map((x) => ({
    id: x.id,
    leadBasis: 'exact',
    leadScope: x.id,
  }));
  const [reading] = await alertReadings(
    current,
    rules,
    { methods },
    { paths: [] },
  );
  assert.equal(reading.state, 'separes');
  assert.match(reading.url, /regle=lead/);
});
test('Un repère local invalide reste intact et ne peut pas fournir de lien à la page', () => {
  assert.equal(readReference(null), null);
  for (const value of [
    null,
    {},
    'mémoire',
    { ...start, rows: ['bad'] },
    { ...start, day: '2026-02-31' },
    { ...start, at: 'hier' },
    { ...start, alerts: Array(17).fill(['', '', '']) },
  ])
    assert.throws(() => readReference(JSON.stringify(value)));
  assert.throws(() => readReference(' '.repeat(1_000_001)));
  assert.throws(() =>
    readRules('[{"rule":{"kind":"claim","a":"<script>"}}]', people),
  );
  const previous = {
    ...start,
    alerts: [['https://example.invalid', 'active', 'old']],
  };
  assert.deepEqual(visitChanges(previous, data, feed, []).alerts, []);
});
