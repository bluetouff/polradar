import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const groups = JSON.parse(
  readFileSync(
    new URL('../src/data/territoires/economie.json', import.meta.url),
  ),
);
const rows = Object.values(groups).flatMap((group) =>
  Object.values(group.communes),
);
test('les indicateurs économiques gardent leur périmètre et leurs unités', () => {
  assert.equal(Object.keys(groups).length, 101);
  assert.equal(rows.length, 34875);
  for (const [key, n] of Object.entries({
    median: 30794,
    poverty: 5242,
    unemployment: 34851,
    price: 30909,
    debt: 34854,
    revenue: 34854,
    expenses: 34854,
  })) {
    assert.equal(
      rows.filter((row) => Number.isFinite(row[key])).length,
      n,
      key,
    );
  }
  assert.equal(rows.filter((row) => row.poverty === 'C').length, 29512);
  assert.equal(rows.filter((row) => row.median === 'C').length, 3960);
  for (const [dep, group] of Object.entries(groups)) {
    for (const [code, row] of Object.entries(group.communes)) {
      assert.ok(code.startsWith(dep));
      assert.equal('price' in row, row.sales >= 5);
      if ('unemployment' in row)
        assert.ok(row.unemployment >= 0 && row.unemployment <= 100);
      if (typeof row.poverty === 'number')
        assert.ok(row.poverty >= 3 && row.poverty <= 97);
    }
  }
});
test('les codes des DOM, de Corse et les changements de code restent distincts', () => {
  assert.equal(groups['971'].communes['97120'].debt, 2082.29);
  assert.equal(groups['2A'].communes['2A004'].debt, 1243.85);
  assert.equal(groups['49'].communes['49126'].expenses, 986.64);
  assert.equal(groups['49'].communes['49126'].debt, 562.99);
  assert.equal(groups['49'].communes['49126'].sales, 'boundary');
  assert.equal(groups['55'].communes['55039'].debt, undefined);
  assert.equal(groups['2A'].communes['2A001'].debt, 0);
  assert.equal(groups['35'].reference.unemployment, 8.8);
  assert.deepEqual(groups['35'].communes['35238'], {
    median: 25100,
    poverty: 22.7,
    unemployment: 13.8,
    price: 3841,
    sales: 17170,
    revenue: 1558.93,
    expenses: 1480.62,
    debt: 1297.77,
  });
});
