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
  assert.deepEqual(
    diff.alerts.map((x) => x.reasons.map((p) => p.reason)),
    [['added'], ['expired']],
  );
  assert.deepEqual(diff.alerts[0].prior, { total: 1, surveys: 1 });
  assert.deepEqual(diff.alerts[0].now, { total: 2, surveys: 2 });
  assert.deepEqual(diff.alerts[1].now, { total: 0, surveys: 0 });
  const legacy = { ...snapshot };
  delete legacy.alertRows;
  assert.equal(
    visitChanges(legacy, current, feed, after).alerts[0].prior,
    null,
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
  assert.deepEqual(
    reading.evidence.map((r) => r.id),
    ['xx', 'yy'],
  );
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
    { ...start, positions: [['first', '<a>']] },
    {
      ...start,
      positions: [
        ['first', '1.'],
        ['first', '0.'],
      ],
    },
    { ...start, alertRows: [['first']] },
    { ...start, alerts: [['a', 'b', 'c']], alertRows: [['first', 'first']] },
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

test('Le bilan distingue listes et enquêtes, isole les égalités, masque les candidatures hors sélection', () => {
  assert.deepEqual(start.positions, [['first', '1.']]);
  const uncertain = row('tie', 'three', 'bac');
  uncertain.results[1].topTwo = null;
  const prior = readReference(JSON.stringify(start));
  const now = { ...data, rows: [...data.rows, uncertain] };
  const tie = visitChanges(prior, now, feed, []).qualifications;
  assert.equal(tie.length, 1);
  assert.equal(tie[0].id, 'a');
  assert.deepEqual(tie[0].now, {
    status: 'unknown',
    yes: 1,
    no: 0,
    unresolved: 1,
    total: 2,
    surveys: 2,
  });
  const more = {
    ...now,
    rows: [
      ...now.rows,
      row('third', 'three', 'bca'),
      { ...row('extra', 'two', 'ba'), round: 'second' },
    ],
  };
  const [mix] = visitChanges(prior, more, feed, []).qualifications;
  assert.deepEqual(mix.before, {
    status: 'all',
    yes: 1,
    no: 0,
    unresolved: 0,
    total: 1,
    surveys: 1,
  });
  assert.deepEqual(mix.now, {
    status: 'mixed',
    yes: 1,
    no: 1,
    unresolved: 1,
    total: 3,
    surveys: 2,
  });
  const ref = visitSnapshot(now, feed, [], ['a'], Date.now());
  assert.deepEqual(
    visitChanges(ref, more, feed, []).qualifications[0].reasons.map(
      (r) => r.reason,
    ),
    ['addedList'],
  );
});

test('Un terrain reste inclus trente jours et peut changer la conclusion sans nouvelle publication', () => {
  const end = { ...data, asOf: '2026-12-31' };
  assert.deepEqual(visitChanges(start, end, feed, []), unchanged);
  const expired = visitChanges(start, { ...end, asOf: '2027-01-01' }, feed, []);
  assert.equal(expired.added.length, 0);
  const [change] = expired.qualifications;
  assert.equal(change.before.status, 'all');
  assert.equal(change.now.status, 'absent');
  assert.deepEqual(change.reasons, [{ reason: 'expired', row: data.rows[0] }]);
  const legacy = { ...start };
  delete legacy.positions;
  assert.deepEqual(
    visitChanges(legacy, { ...end, asOf: '2027-01-01' }, feed, []),
    expired,
  );
});

test('La pièce proposée d’abord montre le contre-exemple et non la liste qui répète le constat initial', () => {
  const dataWithCounterexample = {
    ...data,
    rows: [...data.rows, row('a1', 'three', 'abc'), row('a2', 'three', 'bca')],
  };
  const [mix] = visitChanges(
    start,
    dataWithCounterexample,
    feed,
    [],
  ).qualifications;
  assert.equal(mix.now.status, 'mixed');
  assert.deepEqual(
    mix.reasons.map((r) => r.row.id),
    ['a2', 'a1'],
  );
});

test('La migration conserve la même pièce en tête quand plusieurs terrains expirent simultanément', () => {
  const initial = { ...data, rows: [row('z', 'one'), row('a', 'one')] };
  const ref = visitSnapshot(initial, feed, [], ['a'], 1);
  const later = { ...initial, asOf: '2027-01-01' };
  const next = visitChanges(ref, later, feed, []);
  assert.equal(next.qualifications[0].reasons[0].row.id, 'a');
  delete ref.positions;
  assert.deepEqual(next, visitChanges(ref, later, feed, []));
});

test('Une révision et un retrait ne deviennent ni une nouvelle enquête ni une sortie de période', () => {
  const correction = {
    ...data,
    rows: [row('first', 'one', 'bca', 'revision'), data.rows[1]],
  };
  const [revised] = visitChanges(start, correction, feed, []).qualifications;
  assert.equal(revised.before.status, 'all');
  assert.equal(revised.now.status, 'none');
  assert.deepEqual(revised.reasons, [
    { reason: 'revised', row: correction.rows[0] },
  ]);
  const removed = visitChanges(
    start,
    { ...data, rows: [data.rows[1]] },
    feed,
    [],
  );
  assert.deepEqual(removed.qualifications[0].reasons, [
    { reason: 'missing', row: undefined },
  ]);
  const legacy = { ...start };
  delete legacy.positions;
  const unknown = visitChanges(legacy, correction, feed, []);
  assert.equal(unknown.missingPositions, true);
  assert.equal(unknown.qualifications, undefined);
  assert.throws(() =>
    visitChanges({ ...start, positions: [['first', '1']] }, data, feed, []),
  );
});

test('Le bilan ne remplace jamais une première publication de duel par le dernier terrain', async () => {
  const rules = readRules('[{"rule":{"kind":"duel","a":"a","b":"b"}}]', people);
  const prior = {
    ...row('old', 'one'),
    round: 'second',
    published: '2026-03-01',
    end: '2026-02-26',
  };
  const current = { ...row('new', 'two'), round: 'second' };
  const read = (rows) =>
    alertReadings({ ...data, rows }, rules, { methods: [] }, { paths: [] });
  const [reading] = await read([current, prior]);
  assert.equal(reading.state, 'recorded');
  assert.deepEqual(reading.evidence, [prior]);
  const ref = visitSnapshot(
    { ...data, rows: [prior] },
    feed,
    await read([prior]),
    [],
    Date.now(),
  );
  assert.deepEqual(
    visitChanges(ref, { ...data, rows: [prior, current] }, feed, [reading])
      .alerts,
    [],
  );
});
