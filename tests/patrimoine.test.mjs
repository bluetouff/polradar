import assert from 'node:assert/strict';
import test from 'node:test';
import {
  patrimoineNet,
  patrimoineProfiles,
  patrimoineSeries,
  validatePatrimoine,
} from '../src/lib/patrimoine.mjs';

test('les montants et les déclarations renvoient à leur personne et au scrutin', () => {
  assert.deepEqual(validatePatrimoine(), []);
  const person = patrimoineProfiles.find(({ id }) => id === 'melenchon');
  const property = person.series.find(({ key }) => key === 'property');
  assert.deepEqual(
    property.points.map(({ date, cents }) => [date, cents]),
    [
      ['2017-01-01', 102700000],
      ['2022-01-01', 137000000],
    ],
  );
});

test('un passif manquant bloque le net et une valeur nulle reste un point', () => {
  assert.equal(patrimoineNet({ assets: { cents: 100 } }), null);
  assert.equal(
    patrimoineNet({ assets: { cents: 100 }, debts: { cents: 137 } }),
    -37,
  );
  assert.equal(
    patrimoineNet({
      assets: { cents: 100, observedAt: '2022-01-01' },
      debts: { cents: 137, observedAt: '2022-02-01' },
    }),
    null,
  );
  const row = (id, referenceDate, cents) => ({
    id,
    referenceDate,
    label: id,
    comparable: ['property'],
    amounts: { property: { cents } },
  });
  const observations = [
    row('dernier', '2022-01-01', 200),
    row('inconnu', '2020-01-01', undefined),
    row('premier', '2017-01-01', 0),
    row('date-inconnue', null, 300),
  ];
  assert.deepEqual(
    patrimoineSeries(observations)[0].points.map(({ cents }) => cents),
    [0, 200],
  );
  assert.deepEqual(
    patrimoineSeries([...observations, row('duplicata', '2022-01-01', 400)]),
    [],
  );
});

test('les évolutions de mandat gardent leur périmètre et leur date de dépôt', () => {
  const seriesFor = (id, key) =>
    patrimoineProfiles
      .find((profile) => profile.id === id)
      .series.find((series) => series.key === key);
  assert.deepEqual(
    seriesFor('attal', 'net').points.map(({ date, cents }) => [date, cents]),
    [
      ['2020-09-02', 78536800],
      ['2022-06-28', 92476100],
      ['2024-03-08', 106825100],
    ],
  );
  assert.equal(seriesFor('attal', 'lifeInsurance').points[0].cents, 91653800);
  assert.deepEqual(
    seriesFor('philippe', 'debts').points.map(({ cents }) => cents),
    [33628100, 61068100],
  );
  assert.equal(seriesFor('chirac', 'property').points[0].cents, 57701953);
});

test('les soldes datés et les prêts de campagne ont leurs propres séries', () => {
  const pointsFor = (id, key) =>
    patrimoineProfiles
      .find((profile) => profile.id === id)
      .series.find((series) => series.key === key)
      .points.map(({ date, cents }) => [date, cents]);
  assert.deepEqual(pointsFor('mitterrand', 'currentAccount'), [
    ['1988-03-07', 7376855],
    ['1995-04-02', 3548769],
  ]);
  assert.deepEqual(pointsFor('poutou', 'bank'), [
    ['2017-02-28', 2266510],
    ['2022-01-01', 9908930],
  ]);
  assert.deepEqual(pointsFor('lepen', 'campaignDebts'), [
    ['2017-01-01', 541500000],
    ['2022-01-01', 1069177500],
  ]);
});
