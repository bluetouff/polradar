import test from 'node:test';
import assert from 'node:assert/strict';
import { rankedResults, combined } from '../src/lib/radar/exploration.mjs';
import {
  scope,
  margin,
  pairStats,
  restricted,
  instituteGroups,
  seriesFor,
  parseScores,
  matchesScores,
  movement,
  alertRule,
  evaluateRule,
} from '../src/lib/radar/analysis.mjs';
import {
  documentedStrength,
  pairedEdges,
  buildAnalysis,
} from '../src/lib/radar/analysis-index.mjs';
import raw from '../src/data/radar-solidite.json' with { type: 'json' };

const people = [
  { id: 'a', name: 'A Alpha' },
  { id: 'b', name: 'B Bêta' },
  { id: 'lisnard', name: 'David Lisnard' },
  { id: 'melenchon', name: 'Jean-Luc Mélenchon' },
];
const ids = new Set(people.map((p) => p.id));
function row(id, values, day = '2026-12-01', institute = 'X', survey = id) {
  return {
    id,
    survey,
    institute,
    round: 'premier',
    start: day,
    end: day,
    published: day,
    results: rankedResults(
      Object.entries(values).map(([id, value]) =>
        typeof value === 'number'
          ? { id, percentage: value }
          : { id, percentage: null, below: 1 },
      ),
      'premier',
    ),
  };
}
const one = row('one', { a: 30, b: 20, c: 18 });
const two = row('two', { a: 20, b: 30, d: 18 }, one.end, 'X', 'one');
const tie = row('tie', { b: 20, a: 20, c: 18 }, '2026-12-02', 'Y');
const missing = row('missing', { a: 30, b: null, c: 18 });
const right = row('right', { c: 31.1, b: 20.1, a: 20.2 }, '2026-12-05', 'Y');
test('Comparaison en points, égalité, valeurs censurées et désaccord dans une enquête', () => {
  const rows = [one, two, tie, missing, right];
  const stats = pairStats(rows, 'a', 'b');
  assert.deepEqual(stats.lists, { a: 2, b: 1, tie: 1, unknown: 1, mixed: 0 });
  assert.deepEqual(stats.studies, { a: 1, b: 0, tie: 1, unknown: 1, mixed: 1 });
  assert.equal(margin(right, 'a', 'b'), 0.1);
  assert.equal(margin(missing, 'a', 'b'), null);
  assert.throws(() => pairStats(rows, 'a', 'a'));
  assert.throws(() => pairStats(rows, combined, 'a'));
  assert.deepEqual(restricted(rows, { only: 'one', institute: 'X' }), [
    tie,
    right,
  ]);
  assert.deepEqual(restricted(rows, { only: 'missing-id' }), []);
  assert.deepEqual(
    restricted([one, two, tie], { repeated: true, survey: 'tie' }),
    [],
  );
  assert.deepEqual(instituteGroups([one, two, tie]), [[one, tie]]);
  assert.deepEqual(scope([one, tie, right], '2026-12-02', 1), [tie]);
  assert.deepEqual(scope([one, tie, right], '2026-12-02', 0), [tie, one]);
});
test('Mouvement signé uniquement si les deux candidatures partagent la référence', () => {
  const after = row('last', { a: 15, b: 25, c: 18 }, '2026-12-11');
  const data = {
    rows: [one, two, after],
    changes: [
      { id: 'a', aId: 'one', bId: 'last' },
      { id: 'b', aId: 'two', bId: 'last' },
    ],
  };
  assert.equal(pairedEdges(data).length, 0);
  data.changes.push({ id: 'b', aId: 'one', bId: 'last' });
  const result = seriesFor(
    pairedEdges(data),
    new Map(data.rows.map((r) => [r.id, r])),
    new Set(['last']),
    'a',
    'b',
  );
  assert.deepEqual(
    result.map((r) => [r.from, r.to, r.status]),
    [[10, -10, 'reversal']],
  );
  assert.equal(movement(-1, -2), 'widening');
  assert.equal(movement(2, 1), 'closing');
  assert.equal(movement(1, 0), 'tie');
  assert.equal(movement(0, -2), 'separation');
  assert.equal(movement(null, 2), 'unknown');
});
test('Recherche locale, décimales, multiplicité, ambiguïtés et extraits non fiables', () => {
  for (const phrase of [
    'Lisnard 23 %, Mélenchon 21 %',
    '23% pour David Lisnard et 21% pour Jean-Luc Mélenchon',
    'Lisnard est donné à 23 % et Mélenchon à 21 %',
  ]) {
    assert.deepEqual(parseScores(phrase, people), [
      { id: 'lisnard', value: 23 },
      { id: 'melenchon', value: 21 },
    ]);
  }
  assert.deepEqual(parseScores('18,5 % / 19 %', people), [
    { id: '', value: 18.5 },
    { id: '', value: 19 },
  ]);
  assert.ok(matchesScores(tie, parseScores('20 20', people)));
  assert.ok(!matchesScores(one, parseScores('20 20', people)));
  assert.ok(!matchesScores(missing, parseScores('1', people)));
  for (const s of [
    'Alpha 1 % Bêta',
    'Lisnard -23',
    'Lisnard 2027',
    'Lisnard: 10.232 %',
    'Lisnard <1',
    'Lisnard 23 % Lisnard 12 %',
    'Gamma 12',
    '<script>23</script>',
    '101',
    '1 2 3 4 5 6 7 8 9',
    'x'.repeat(501),
  ])
    assert.equal(parseScores(s, people), null, s);
});
test('Alertes rejouées par jour de publication, sans double compte ni confirmation future', () => {
  const rule = alertRule({ kind: 'lead', a: 'a', b: 'b' }, ids);
  const earlier = { ...one, id: 'same' };
  const data = { rows: [one, earlier, two, right], asOf: '2026-12-04' };
  assert.deepEqual(evaluateRule(data, rule), { status: 'waiting', events: [] });
  data.asOf = '2026-12-05';
  let h = evaluateRule(data, rule);
  assert.equal(h.status, 'active');
  assert.equal(h.events.length, 1);
  assert.equal(h.events[0].date, '2026-12-05');
  data.asOf = '2027-01-05';
  h = evaluateRule(data, rule);
  assert.equal(h.status, 'waiting');
  assert.equal(h.events.length, 1);
  assert.equal(alertRule({ kind: 'lead', a: 'a', b: 'a' }, ids), null);
  assert.equal(alertRule({ kind: 'gap', threshold: -1 }, ids), null);
  const late = { ...one, id: 'late', published: '2026-12-12' };
  assert.deepEqual(
    evaluateRule(
      { rows: [late], asOf: late.published },
      alertRule({ kind: 'gap', days: 7 }, ids),
      new Map([[late.id, { gap: 0 }]]),
    ).events,
    [],
  );
  assert.deepEqual(
    alertRule({ kind: 'duel', a: 'b', b: 'a', days: 7 }, ids),
    alertRule({ kind: 'duel', a: 'a', b: 'b' }, ids),
  );
  const paths = new Map([
    [one.id, { gap: 1 }],
    [right.id, { gap: 0 }],
  ]);
  assert.deepEqual(
    evaluateRule(data, alertRule({ kind: 'gap' }, ids), paths).events.map(
      (x) => x.rows,
    ),
    [['right']],
  );
  const duel = {
    ...right,
    round: 'second',
    results: right.results.filter((s) => s.id !== 'c'),
  };
  assert.equal(
    evaluateRule(
      {
        ...data,
        rows: [duel, { ...duel, id: 'again', published: '2026-12-06' }],
      },
      alertRule({ kind: 'duel', a: 'a', b: 'b' }, ids),
    ).events.length,
    1,
  );
  const no = row('no', { a: 5, b: 30, c: 18 }, '2026-12-06');
  const claim = alertRule({ kind: 'claim', a: 'a' }, ids);
  assert.deepEqual(
    evaluateRule({ ...data, rows: [one, no] }, claim).events.map((x) => x.date),
    ['2026-12-06'],
  );
  assert.deepEqual(
    evaluateRule(
      {
        ...data,
        rows: [
          one,
          { ...no, published: one.end, start: one.end, end: one.end },
        ],
      },
      claim,
    ).events,
    [],
  );
});
const evidence = {
  asOf: '2026-12-11',
  rows: ['firm', 'loyalty', 'turnout'].flatMap((kind) =>
    raw[kind].map((e, i) => ({
      ...row(e.id, {}),
      sample: e.sample,
      results: Object.keys(e.values).map((id) => ({ id })),
      source:
        'https://' +
        (kind === 'turnout'
          ? 'www.sciencespo.fr'
          : kind === 'loyalty'
            ? 'www.commission-des-sondages.fr'
            : i === 1
              ? 'www.odoxa.fr'
              : 'www.ifopgroup.com') +
        '/report.pdf#page=' +
        e.resultPage,
    })),
  ),
};
test('Solidité, bases distinctes, origine du rapport et rejet des incohérences', () => {
  const data = documentedStrength(evidence, raw);
  assert.deepEqual(data.firm[0].total, [70, 30]);
  assert.deepEqual(data.abstention[3].values, [5, 8, 0]);
  assert.equal(data.loyalty[0].values.attal[0], null);
  assert.equal(data.preference.kind, 'preference-hors-intentions');
  assert.equal(data.turnout[0].source.endsWith('#page=24'), true);
  for (const edit of [
    (v) => v.firm[0].sample++,
    (v) => v.firm[0].total[0]++,
    (v) => v.loyalty[0].resultPage++,
    (v) => (v.abstention[0].values[0] = -1),
    (v) => v.turnout[0].values[2]++,
    (v) => (v.preference.source = 'javascript:bad'),
  ]) {
    const broken = structuredClone(raw);
    edit(broken);
    assert.throws(() => documentedStrength(evidence, broken));
  }
});
test('Un écart inhabituel exige deux enquêtes antérieures, les questions gardent les seules preuves de la période', () => {
  const recent = row('fresh', { a: 40, b: 34, c: 15 }, '2026-12-07');
  const after = row('future', { a: 42, b: 32, c: 17 }, '2026-12-08');
  const sample = [one, tie, recent, after];
  const all = [
    ...sample,
    ...evidence.rows.map((r) => ({
      ...r,
      survey: r.id,
      start: '2025-01-01',
      end: '2025-01-01',
      published: '2025-01-02',
    })),
  ];
  const base = { asOf: evidence.asOf, rows: all, changes: [], pairs: [] };
  const paths = all.map((r) => ({
    id: r.id,
    status: sample.includes(r) ? 'connu' : 'inconnu',
    leaders: ['a', 'b'],
    duels: [],
  }));
  const doc = buildAnalysis(base, { paths }, raw, [
    { id: 'a', date: '2026-12-07', source: 'https://example.org/' },
  ]);
  const reading = doc.readings.find((r) => r.id === 'fresh');
  assert.equal(reading.unusual.find((x) => x.person === 'a').high, 30);
  assert.deepEqual(doc.questions[30].find((q) => q.kind === 'retrait').rows, [
    'tie',
    'one',
  ]);
  assert.equal(doc.questions[30].find((q) => q.kind === 'duel').surveys, 4);
});
