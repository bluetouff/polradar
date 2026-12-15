import test from 'node:test';
import assert from 'node:assert/strict';
import oracle from './fixtures/radar-lead.json' with { type: 'json' };
import { evaluateRule, leadTimeline } from '../src/lib/radar/analysis.mjs';
import { firstRoundCoverage } from '../src/lib/radar/lead.mjs';
import { leadScope } from '../src/lib/radar/polls.mjs';

test('La couverture compte des instituts distincts à liste et base identiques', () => {
  const row = {
    ...oracle.rows.x1,
    round: 'premier',
    end: '2026-12-10',
    published: '2026-12-10',
    institute: 'Ifop',
  };
  const rows = [
    row,
    { ...row, id: 'alias', institute: 'Ifop-Fiducial' },
    { ...row, id: 'other', institute: 'Elabe' },
    { ...row, id: 'future', published: '2026-12-13', institute: 'Ipsos' },
  ];
  const methods = new Map(
    rows.map((r) => [
      r.id,
      {
        leadScope: 'question',
        leadBasis: r.id === 'other' ? 'autre' : 'inscrits',
      },
    ]),
  );
  const run = () => firstRoundCoverage({ rows, asOf: '2026-12-12' }, methods);
  assert.deepEqual(run(), { totalPerimetres: 2, minimumAtteint: 0 });
  methods.get('other').leadBasis = 'inscrits';
  assert.deepEqual(run(), { totalPerimetres: 1, minimumAtteint: 1 });
  rows[2].results = rows[2].results.slice(1);
  assert.deepEqual(run(), { totalPerimetres: 2, minimumAtteint: 0 });
});
for (const c of oracle.cases)
  test('convergence-v2 · ' + c.id, () => {
    const rows = c.rows.map((id) => oracle.rows[id]);
    const rule = {
      kind: 'lead',
      minimum: 2,
      days: c.days,
      a: c.reverse ? 'b' : 'a',
      b: c.reverse ? 'a' : 'b',
    };
    const methods = new Map(rows.map((r) => [r.id, r]));
    const run = (rows) =>
      evaluateRule({ rows, asOf: c.asOf }, rule, new Map(), methods);
    const result = run(rows),
      { actuel: s } = result;
    assert.deepEqual(run([...rows].reverse()).actuel, s);
    assert.equal(s.etat, c.state);
    assert.equal(s.arret, c.asOf);
    assert.equal(s.methode, 'convergence-v2');
    assert.deepEqual(s.horsPerimetre, c.id === 'non-comparable' ? ['non'] : []);
    assert.deepEqual(
      s.groupes.map((g) => {
        const counts = [g.favorables, g.contraires, g.egalites, g.indetermines];
        assert.equal(
          g.total,
          counts.reduce((a, b) => a + b),
        );
        assert.equal(g.total, g.instituts.length);
        return counts;
      }),
      c.counts,
    );
    assert.equal(
      s.groupes
        .flatMap((g) =>
          g.instituts.flatMap((i) =>
            i.preuves.map((r) => {
              assert.equal(r.source, oracle.rows[r.id].source);
              return r.id + ':' + (r.ecart ?? '?');
            }),
          ),
        )
        .join(' '),
      c.refs,
    );
    if (['initial', 'retournement'].includes(c.id)) {
      assert.equal(result.status, 'active');
      assert.deepEqual(
        result.events.map((e) => [e.date, e.rows.toSorted()]),
        [['2026-12-02', ['x1', 'y1']]],
      );
    }
  });
test('les clés de convergence conservent les conditions exactes et les équivalences revues', () => {
  const poll = {
    id: 'fixture',
    round: 'premier',
    questionKey: 'vote',
    question: { base: 'inscrits', wording: 'vote ?' },
    method: 'internet',
    population: 'adultes',
    scenario: 'A et B',
    results: [{ id: 'a' }, { id: 'b' }],
  };
  const key = (p) => leadScope(p, '2026-12-12').leadScope;
  for (const other of [
    { method: 'téléphone' },
    { population: 'mineurs' },
    { round: 'second' },
    { question: { ...poll.question, base: 'exprimés' } },
    { question: { ...poll.question, wording: 'souhait ?' } },
  ])
    assert.notEqual(key(poll), key({ ...poll, ...other }));
  const reviewed = (wording) =>
    key({
      ...poll,
      question: { ...poll.question, wording, equivalence: { key: 'commun' } },
    });
  assert.equal(reviewed('a'), reviewed('b'));
  assert.equal(key(poll), key({ ...poll, results: poll.results.toReversed() }));
});

test('Deux déclenchements le même jour gardent l’ordre des pièces du MCP sans modifier le suivi', () => {
  const rows = new Map(
    ['x', 'z', 'y', 'a'].map((id, i) => [
      id,
      {
        published: ['2026-12-01', '2026-12-02', '2026-12-02', '2026-12-03'][i],
      },
    ]),
  );
  const events = [
    { date: '2026-12-03', rows: ['a', 'x'] },
    { date: '2026-12-03', rows: ['z', 'y'] },
  ];
  assert.deepEqual(
    leadTimeline(events, rows).map((e) => e.rows),
    [
      ['y', 'z'],
      ['x', 'a'],
    ],
  );
  assert.deepEqual(events[0].rows, ['a', 'x']);
});
