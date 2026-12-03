import assert from 'node:assert/strict';
import test from 'node:test';
import {
  compareIncomeTax,
  incomeTaxLimit,
  incomeTaxScenarios,
} from '../src/lib/income-tax-scenario.mjs';

const voted = (income) => compareIncomeTax(income)[0];

test('le barème voté taxe seulement la fraction supplémentaire au taux suivant', () => {
  for (const [upper, rate] of [
    [11_600, 11],
    [29_579, 30],
    [84_577, 41],
    [181_917, 45],
  ]) {
    assert.equal(voted(upper + 1).grossCents - voted(upper).grossCents, rate);
  }
  assert.equal(voted(30_000).grossCents, 210_399);
  assert.equal(voted(30_000).gross, 2_104);
});

test('la cotisation brute et la décote sont arrondies séparément à l’euro', () => {
  assert.equal(voted(17_650).grossCents, 66_550);
  assert.equal(voted(17_650).gross, 666);
  assert.equal(voted(20_691).gross, 1_000);
  assert.equal(voted(20_691).discount, 445);
  assert.equal(voted(30_000).discount, 0);
});

test('la décote est plafonnée par le montant brut et le seuil de 61 € est appliqué ensuite', () => {
  assert.equal(voted(12_000).gross, 44);
  assert.equal(voted(12_000).discount, 44);
  assert.equal(voted(12_000).net, 0);
  assert.equal(voted(17_370).net, 25);
  assert.equal(voted(17_370).collectible, 0);
  assert.equal(voted(17_590).net, 60);
  assert.equal(voted(17_590).collectible, 0);
  assert.equal(voted(17_600).collectible, 62);
});

test('les scénarios déplacent les seuils en gardant les taux et la méthode', () => {
  const [, frozen, indexed] = incomeTaxScenarios;
  assert.deepEqual(frozen.brackets, [
    [11_497, 0],
    [29_315, 11],
    [83_823, 30],
    [180_294, 41],
    [Infinity, 45],
  ]);
  assert.deepEqual(indexed.brackets, [
    [11_727, 0],
    [29_901, 11],
    [85_499, 30],
    [183_900, 41],
    [Infinity, 45],
  ]);
  assert.deepEqual(
    compareIncomeTax(30_000).map(({ collectible }) => collectible),
    [2_104, 2_165, 2_029],
  );
});

test('le scénario accepte les bornes et refuse les entrées hors périmètre', () => {
  assert.ok(compareIncomeTax(0).every(({ collectible }) => collectible === 0));
  assert.equal(voted(incomeTaxLimit).collectible, 89_024);
  for (const invalid of [-1, 0.1, incomeTaxLimit + 1, NaN, Infinity, '30000'])
    assert.throws(() => compareIncomeTax(invalid), RangeError);
});
