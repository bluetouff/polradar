import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (file) =>
  JSON.parse(
    readFileSync(new URL('../src/data/' + file + '.json', import.meta.url)),
  );
const original = new Map(
  read('versions')
    .filter(
      (v) =>
        v.measureId.startsWith('franck-') &&
        v.number === 1 &&
        v.observedOn === '2026-12-17',
    )
    .map((v) => [v.measureId, v.snapshot]),
);

test('La Force Citoyenne conserve les renvois des 23 chapitres sans compter les tableaux comme des mesures', () => {
  const sources = new Map(read('sources').map((row) => [row.id, row.url]));
  const { units } = read('document-coverage').find(
    (section) => section.sourceId === 'franck-programme',
  );
  assert.equal(units.length, 500);
  assert.equal(new Set(units.map((u) => u.id.split('-')[1])).size, 23);
  assert.deepEqual(
    units.filter((u) => !u.measureIds.length).map((u) => u.sourceId),
    ['franck-synthese', 'franck-bilan'],
  );
  assert.equal(original.size, 453);
  assert.deepEqual(
    new Set(units.flatMap((u) => u.measureIds)),
    new Set(original.keys()),
  );
  const linked = new Set();
  for (const [id, row] of original) {
    const individual = row.sourceRefs.find((r) =>
      r.sourceId.startsWith('franck-fiche-'),
    );
    if (individual && id.startsWith('franck-mesure-')) {
      const number = id.slice('franck-mesure-'.length);
      assert.equal(
        sources.get(individual.sourceId),
        'https://france-2027.fr/mesure-id' + number,
      );
      linked.add(number);
    }
    assert.ok(
      row.sourceRefs.some((r) => r.sourceId === 'franck-programme'),
      id,
    );
  }
  assert.equal(linked.size, 358);
});
test('Les unités et les conditions du projet restent attachées aux montants et aux âges', () => {
  const [wage] = original.get('franck-mesure-14').amounts;
  assert.deepEqual(
    [wage.value, wage.basis, wage.period, wage.unit],
    [2000, 'net', 'mois', '€'],
  );
  assert.match(wage.condition, /39 heures/);
  assert.equal(original.get('franck-mesure-29').metrics[0].value, 50000);
  const age = original.get('franck-mesure-240');
  assert.match(age.description, /64 ans/);
  assert.match(age.description, /65 ans/);
  assert.deepEqual(age.metrics, []);
});
