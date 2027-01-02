import assert from 'node:assert/strict';
import { test } from 'node:test';
import claims from '../src/data/economic-statements.json' with { type: 'json' };
import {
  accountYears,
  fiscalTimeline,
  perHundred,
  radarClaimAvailable,
} from '../src/lib/economy-insights.mjs';

test('le Radar attend la déclaration et les données de chaque carte', () => {
  const selected = (day) =>
    claims
      .filter((row) => radarClaimAvailable(row, day))
      .map((row) => row.id)
      .sort();
  const spending = claims.find(
    (row) => row.id === 'labib-depenses-publiques-2025',
  );
  const deficit = 'juvin-deficit-2025';
  const debt = 'mercier-dette-2025';
  assert.deepEqual(selected('2026-06-08'), []);
  assert.deepEqual(selected('2026-06-09'), [debt]);
  assert.deepEqual(selected('2026-08-27'), [debt]);
  assert.deepEqual(selected('2026-08-28'), [deficit, debt]);
  assert.deepEqual(selected('2026-10-25'), [deficit, debt]);
  assert.deepEqual(selected('2026-10-26'), [deficit, spending.id, debt]);
  for (const change of [
    { id: 'autre-declaration' },
    { indicatorId: 'dette-publique' },
    { assessment: 'perimetre' },
    { unit: 'Md€' },
    { period: 'France · 2019' },
    { statement: { date: null } },
    { statement: { date: '2026-10' } },
    { reference: { date: '2026-10' } },
    { reference: { date: '2026-10-27' } },
  ])
    assert.equal(
      radarClaimAvailable({ ...spending, ...change }, '2026-12-01'),
      false,
    );
});

test('le financement de 100 € utilise les montants Insee non arrondis en part de PIB', () => {
  assert.deepEqual(
    accountYears.map(({ year, covered, gap }) => [year, covered, gap]),
    [
      [2020, 85.52, 14.48],
      [2021, 88.93, 11.07],
      [2022, 91.88, 8.12],
      [2023, 90.55, 9.45],
      [2024, 89.89, 10.11],
      [2025, 91.16, 8.84],
    ],
  );
  for (const { covered, gap } of accountYears) assert.equal(covered + gap, 100);
  assert.deepEqual(perHundred({ spending: 1, revenue: 1, balance: 0 }), {
    covered: 100,
    gap: 0,
  });
  assert.deepEqual(perHundred({ spending: 3, revenue: 2, balance: -1 }), {
    covered: 66.67,
    gap: 33.33,
  });
});

test('la décomposition refuse les données manquantes, hors périmètre ou incohérentes', () => {
  for (const invalid of [undefined, null, NaN, Infinity, '0.5', -1, 0.12345]) {
    assert.throws(() =>
      perHundred({ spending: 1, revenue: invalid, balance: invalid - 1 }),
    );
  }
  for (const invalid of [
    { spending: 0, revenue: 0, balance: 0 },
    { spending: 1, revenue: 2, balance: 1 },
    { spending: 1, revenue: 0.5, balance: -0.49 },
  ])
    assert.throws(() => perHundred(invalid));
});

test('les deux comparaisons portent sur les mêmes années et le même sens de variation', () => {
  const latest = accountYears.at(-1);
  assert.equal(latest.year, 2025);
  for (const first of [accountYears[0], accountYears.at(-2)]) {
    assert.ok(first.values.deficit > latest.values.deficit);
    assert.ok(first.values.debt < latest.values.debt);
  }
});

const debt = claims.find((row) => row.id === 'mercier-dette-2025');
const deficit = claims.find((row) => row.id === 'juvin-deficit-2025');
test('les deux prises de parole sont comparées aux publications disponibles le 9 juin 2026', () => {
  for (const [claim, values, matches] of [
    [debt, ['115.6', '115.7'], false],
    [deficit, ['5.1', '5.1'], true],
  ]) {
    const timeline = fiscalTimeline(claim);
    assert.deepEqual(
      timeline.releases.map((r) => r.date),
      ['2026-03-27', '2026-05-29'],
    );
    assert.deepEqual(
      timeline.releases.map((r) => r.value),
      values,
    );
    assert.equal(timeline.matches, matches);
    assert.equal(timeline.previousEstimate, !matches);
  }
});
test('la frise rejette les mauvaises dates, les mauvaises unités et les références incompatibles', () => {
  for (const change of [
    { id: 'autre-debat' },
    { statement: { ...debt.statement, date: '2026-04-15' } },
    { reference: { ...debt.reference, date: '2026-08' } },
    { priorReference: undefined },
    { period: '2024' },
    { indicatorId: 'solde-public' },
    { unit: 'Md€' },
    { observed: '115.6' },
    { assessment: 'perimetre' },
  ])
    assert.throws(() => fiscalTimeline({ ...debt, ...change }));
});
