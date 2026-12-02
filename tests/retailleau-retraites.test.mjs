import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { metricGroups } from '../src/lib/features.mjs';

const read = (file) =>
  JSON.parse(
    readFileSync(new URL('../src/data/' + file + '.json', import.meta.url)),
  );

test('la mesure 108 conserve une édition sourcée et distingue calendrier, plafond et estimation', () => {
  const rows = read('measures');
  const current = rows.find(({ id }) => id === 'retailleau-retraites-1');
  const historical = read('versions').filter(
    ({ measureId }) => measureId === current.id,
  );
  const previous = historical.find(({ number }) => number === 4);
  const edition = historical.find(({ number }) => number === current.revision);
  assert.equal(edition.number, 5);
  assert.equal(previous.snapshot.timing, null);
  assert.equal(edition.snapshot.timing, current.timing);
  assert.match(current.timing, /Droit actuel.*2027.*2031/);
  assert.equal(current.scope, 'campagne');
  for (const [year, value] of [
    [2028, 3],
    [2029, 6],
    [2030, 12],
  ]) {
    const metric = current.metrics.find(
      ({ key }) => key === 'plafond-transition-' + year,
    );
    assert.equal(metric.value, value);
    assert.match(metric.condition, /en hausse comme en baisse/);
    assert.equal(metric.sourceId, 'retailleau-programme-mesure-108');
  }
  const estimate = current.metrics.find(
    ({ key }) => key === 'economies-reforme-ages-2032',
  );
  assert.equal(estimate.value, 9);
  assert.equal(estimate.unit, 'Md€');
  assert.match(estimate.condition, /annoncé par la campagne.*annuel ou cumulé/);
  assert.equal(current.amounts.length, 0);

  const comparison = metricGroups(
    [current, rows.find(({ id }) => id === 'philippe-retraites-1')],
    read('candidates'),
  );
  const opening = comparison.find(({ key }) => key === 'age-depart');
  const retailleau = opening.values.find(
    ({ candidate }) => candidate === 'retailleau',
  );
  assert.match(retailleau.condition, /décote.*14 %/);
});
