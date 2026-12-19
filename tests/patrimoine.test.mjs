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
    null,
  );
  assert.equal(
    patrimoineNet({
      assets: { cents: 100, observedAt: '2022-01-01' },
      debts: { cents: 137, observedAt: '2022-02-01' },
    }),
    null,
  );
  const amounts = {
    assets: { cents: 100, perimeter: 'declarant' },
    debts: { cents: 137, perimeter: 'declarant' },
  };
  assert.equal(patrimoineNet(amounts, '2022-01-01'), -37);
  assert.equal(
    patrimoineNet(
      { ...amounts, debts: { ...amounts.debts, perimeter: 'communaute' } },
      '2022-01-01',
    ),
    null,
  );
  assert.equal(patrimoineNet(amounts), null);
  assert.equal(patrimoineNet({ net: { cents: 0 } }), 0);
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
  assert.equal(seriesFor('attal', 'net'), undefined);
  assert.equal(seriesFor('philippe', 'debts'), undefined);
  const rows = patrimoineProfiles.find((p) => p.id === 'attal').declarations;
  assert.ok(
    rows.some(
      (r) => r.dateKind === 'depot' && r.amounts.assets && r.amounts.debts,
    ),
  );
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

test('la déclaration de Macron distingue les parts de SCI, les dettes et les revenus', () => {
  const { declarations } = patrimoineProfiles.find(({ id }) => id === 'macron');
  const [declaration] = declarations;
  assert.equal(declaration.id, 'macron-fin-mandat-2026');
  assert.equal(declaration.election, undefined);
  assert.equal(declaration.referenceDate, '2026-11-30');
  assert.equal(declaration.published, '2026-12-19');
  assert.equal(declaration.amounts.sci.cents, 3_000);
  assert.match(
    declaration.amounts.sci.passage,
    /3 % du capital.*2\s300\s000 €/,
  );
  assert.equal(declaration.amounts.debts.cents, 0);
  assert.match(declaration.amounts.debts.passage, /32\s877 € le 5 mai 2025/);
  assert.equal(declaration.amounts.mandateIncome.cents, 97_423_400);
  assert.equal(
    patrimoineNet(declaration.amounts, declaration.referenceDate),
    null,
  );
  assert.deepEqual(declaration.comparable, []);
});
