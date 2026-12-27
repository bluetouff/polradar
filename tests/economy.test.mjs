import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import {
  economyCurve,
  economySchema,
  seriesConfigSchema,
  statementsSchema,
  validateEconomy,
  statementResult,
  decimalDifference,
  printedNumber,
} from '../src/lib/economy.mjs';
import {
  compareEconomySnapshots,
  economyRevisionHistory,
  latestEconomyChanges,
  sameEconomyScope,
} from '../src/lib/economy-changes.mjs';

const load = (name) =>
  JSON.parse(
    readFileSync(new URL(`../src/data/${name}.json`, import.meta.url), 'utf8'),
  );
const definitions = seriesConfigSchema.parse(load('economy-series'));
const snapshot = economySchema.parse(load('economy'));
const statements = statementsSchema.parse(load('economic-statements'));

test('les séries publiques ont une définition unique et aucune période postérieure à la collecte', () => {
  assert.deepEqual(validateEconomy(definitions, snapshot, statements), []);
  const changed = structuredClone(snapshot);
  changed.series[0].observations.push(['2099-01', '0', '']);
  assert.ok(
    validateEconomy(definitions, changed, statements).some((error) =>
      /hors champ/.test(error),
    ),
  );
  const missing = structuredClone(snapshot);
  missing.series.pop();
  assert.ok(
    validateEconomy(definitions, missing, statements).some((error) =>
      /incomplet/.test(error),
    ),
  );
});

test('la courbe conserve les lacunes et les zéros observés', () => {
  const chart = economyCurve(
    [
      ['2026-01', '1.2', 'p'],
      ['2026-02', '0.0', ''],
      ['2026-03', null, ''],
      ['2026-04', '-1', ''],
      ['2026-06', '0.3', 'e'],
    ],
    'M',
    400,
    140,
  );
  assert.deepEqual(
    chart.segments.map((points) => points.map((point) => point.value)),
    [['1.2', '0.0'], ['-1'], ['0.3']],
  );
  assert.ok(chart.zero > 0);
  assert.equal(chart.latest.flag, 'e');
});

test('l’arrondi respecte la précision annoncée et les demi-unités de chaque signe', () => {
  for (const [claimed, observed] of [
    ['10', '9.8'],
    ['1.3', '1.25'],
    ['-1.3', '-1.25'],
    ['0', '-0.4'],
  ]) {
    assert.equal(
      statementResult({ assessment: 'arrondi', claimed, observed }).label,
      'Concorde à l’arrondi',
    );
  }
  const invalid = {
    ...statements.find((row) => row.assessment === 'arrondi'),
    claimed: '1.2',
    observed: '1.25',
  };
  assert.ok(
    validateEconomy(definitions, snapshot, [invalid]).some((error) =>
      error.includes(invalid.id),
    ),
  );
});

test('les écarts décimaux se calculent à précision égale et seulement sur un périmètre comparable', () => {
  assert.equal(decimalDifference('115.6', '115.7'), '-0.1');
  assert.equal(decimalDifference('-0.2', '0.09'), '-0.29');
  assert.equal(
    printedNumber('1234567890123.1234567890', 'en-GB'),
    '1,234,567,890,123.1234567890',
  );
  assert.equal(
    statementResult({ assessment: 'perimetre', claimed: '1', observed: '2' })
      .delta,
    null,
  );
  assert.equal(
    statementResult({
      assessment: 'comparable',
      claimed: '5.10',
      observed: '5.1',
    }).tone,
    'match',
  );
  assert.equal(
    statementResult({
      assessment: 'comparable',
      claimed: '5.3',
      observed: '5.1',
    }).tone,
    'gap',
  );
  assert.equal(
    statements.find((row) => row.id === 'mercier-dette-2025').priorReference
      .date,
    '2026-03-27',
  );
});

const inflation = definitions.find(({ id }) => id === 'inflation');
const reading = (day, observations, config = [inflation], since = 2024) => ({
  config,
  snapshot: {
    collectedAt: `2026-03-${day}T08:00:00Z`,
    since,
    series: [{ id: 'inflation', observations }],
  },
});

test('les changements Eurostat distinguent les nouvelles valeurs, les révisions, les statuts et les retraits', () => {
  const before = reading('01', [
    ['2024-12', '2.5', ''],
    ['2025-02', '1.50', ''],
    ['2025-03', '2.20', 'e'],
    ['2025-04', '0.0', ''],
    ['2025-05', '1.05', 'p'],
    ['2025-06', null, ''],
  ]);
  const after = reading(
    '02',
    [
      ['2025-02', '1.5', ''],
      ['2025-03', '2.2', ''],
      ['2025-04', null, ''],
      ['2025-05', '1.06', 'p'],
      ['2025-06', '0', 'p'],
    ],
    [inflation],
    2025,
  );
  const { changes } = compareEconomySnapshots(before, after);
  assert.deepEqual(
    changes.map(({ period, kind }) => [period, kind]),
    [
      ['2025-06', 'new'],
      ['2025-05', 'value'],
      ['2025-04', 'unavailable'],
      ['2025-03', 'status'],
    ],
  );
  assert.equal(changes[0].next.value, '0');
  assert.equal(changes[1].old.value, '1.05');
  assert.equal(changes[1].next.value, '1.06');
  assert.equal(changes[3].old.flag, 'e');
});

test('le dernier changement garde ses dates malgré les collectes inchangées et respecte le périmètre', () => {
  const before = reading('01', [['2026-01', '3.2', 'e']]);
  const updated = reading('02', [['2026-01', '3.1', '']]);
  const current = reading('03', [['2026-01', '3.1', '']]);
  const change = latestEconomyChanges(current, [current, updated, before]);
  assert.equal(change.before, before.snapshot.collectedAt);
  assert.equal(change.after, updated.snapshot.collectedAt);
  assert.equal(change.changes[0].kind, 'value');
  assert.deepEqual(
    latestEconomyChanges(current, [current, updated]).changes,
    [],
  );
  assert.equal(latestEconomyChanges(current, [current]), null);

  const changedDefinition = reading(
    '03',
    [['2026-01', '3.1', '']],
    [{ ...inflation, filters: { ...inflation.filters, coicop18: 'CP01' } }],
  );
  const scoped = latestEconomyChanges(changedDefinition, [updated, before]);
  assert.equal(scoped.differentScope, 1);
  assert.deepEqual(scoped.changes, []);
  assert.equal(sameEconomyScope(inflation, changedDefinition.config[0]), false);
  assert.equal(
    sameEconomyScope(inflation, { ...inflation, title: 'Nouveau titre' }),
    true,
  );
  assert.equal(
    latestEconomyChanges(changedDefinition, [current, updated]),
    null,
  );
  const correctedInPlace = reading('03', [['2026-01', '3.0', '']]);
  assert.equal(
    latestEconomyChanges(correctedInPlace, [current, updated]),
    null,
  );
  assert.equal(latestEconomyChanges(updated, [current, before]), null);
});

test('l’historique garde chaque révision et la date du relevé qui l’a constatée', () => {
  const first = reading('01', [['2026-01', '3.2', 'e']]);
  const next = reading('02', [
    ['2026-01', '3.1', ''],
    ['2026-02', '3.3', 'p'],
  ]);
  const last = reading('03', [
    ['2026-01', '3.0', ''],
    ['2026-02', '3.3', ''],
  ]);
  const history = economyRevisionHistory(last, [last, next, first]);

  assert.equal(history.first, first.snapshot.collectedAt);
  assert.equal(history.latest, last.snapshot.collectedAt);
  assert.deepEqual(
    history.revisions.map(({ collectedAt, period, old, next, kind }) => [
      collectedAt.slice(8, 10),
      period,
      old.value,
      next.value,
      kind,
    ]),
    [
      ['03', '2026-02', '3.3', '3.3', 'status'],
      ['03', '2026-01', '3.1', '3.0', 'value'],
      ['02', '2026-01', '3.2', '3.1', 'value'],
    ],
  );

  const conflicting = reading('02', [['2026-01', '2.0', '']]);
  const verified = economyRevisionHistory(last, [
    last,
    next,
    conflicting,
    first,
  ]);
  assert.equal(verified.first, next.snapshot.collectedAt);
  assert.equal(verified.revisions.length, 2);
  assert.equal(economyRevisionHistory(next, [conflicting, first]), null);
});
