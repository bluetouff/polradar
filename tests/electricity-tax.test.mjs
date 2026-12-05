import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  electricityComparison,
  electricityMixedExample,
  electricityPeakOffPeakProfiles,
  electricityPolicies,
  electricityProfiles,
  maxAnnualKwh,
} from '../src/lib/electricity-tax.mjs';

test('les profils CRE utilisent le tarif publié pour leur puissance', () => {
  const base6 = electricityComparison(6, 2200);
  assert.equal(base6.current, 44022);
  assert.deepEqual(
    base6.alternatives.map((p) => p.amount),
    [39117, 36685, 38703],
  );
  const base9 = electricityComparison(9, 4000);
  assert.equal(base9.current, 79400);
  assert.deepEqual(
    base9.alternatives.map((p) => p.amount),
    [70482, 66167, 69806],
  );
});
test('chaque mesure remplace une taxe une seule fois sur la même base', () => {
  const result = electricityComparison(6, 5000);
  // Accise 30.62 -> 12.04 EUR/MWh, 5 MWh and VAT at 20%.
  assert.equal(result.alternatives[0].difference, 11148);
  // VAT suppressed on 1 000.50 EUR TTC, leaving the existing excise in place.
  assert.equal(result.alternatives[1].amount, 83375);
  // VAT at 5.5% on that same base. This row doesn't include the excise cut.
  assert.equal(result.alternatives[2].amount, 87961);
  for (const change of result.alternatives)
    assert.equal(change.difference, result.current - change.amount);
});
test('aucun abonnement ni substitution d’une valeur absente', () => {
  for (const profile of electricityProfiles) {
    assert.equal(electricityComparison(profile.kva, 0).current, 0);
    assert.ok(
      electricityComparison(profile.kva, 0).alternatives.every(
        (a) => a.amount === 0,
      ),
    );
    assert.equal(electricityComparison(profile.kva, 1).current, 20);
    assert.equal(
      electricityComparison(profile.kva, maxAnnualKwh).current,
      profile.centsPerMwh * 1000,
    );
  }
  for (const n of [
    null,
    undefined,
    NaN,
    -1,
    1.2,
    '12',
    Infinity,
    maxAnnualKwh + 1,
  ])
    assert.equal(electricityComparison(6, n), null);
  assert.equal(electricityComparison(3, 2200).current, 44022);
  assert.equal(electricityComparison(18, 2200), null);
});
test('TVA et accise modifiées interagissent sur une assiette commune', () => {
  assert.deepEqual(electricityMixedExample(), {
    kwh: 2200,
    combinedDifference: 9632,
    separateDifferences: 10224,
  });
  assert.deepEqual(
    electricityComparison(6, 1).alternatives.map((item) => item.amount),
    [18, 17, 18],
  );
});
test('heures creuses et abonnement TTC utilisent la même base pour tous les écarts', () => {
  const options = { offPeakKwh: 1500, includeSubscription: true };
  const atHalf = electricityComparison(36, 4000, 50, options);
  const atFull = electricityComparison(36, 4000, 100, options);
  const consumption = electricityComparison(36, 4000, 100, {
    offPeakKwh: 1500,
  });
  assert.equal(atHalf.subscription, 65069);
  assert.equal(atHalf.current, 142454);
  assert.equal(atHalf.combined, 133858);
  assert.equal(atHalf.combinedDifference, 8596);
  assert.equal(atFull.combinedDifference, 17191);
  assert.equal(atFull.combined - consumption.combined, atFull.subscription);
  assert.deepEqual(
    atFull.alternatives.map(({ difference }) => difference),
    consumption.alternatives.map(({ difference }) => difference),
  );
  const offPeakProfiles = electricityPeakOffPeakProfiles.map(({ kva }) => kva);
  assert.deepEqual(offPeakProfiles, [3, 6, 9, 12, 15, 18, 24, 30, 36]);
  assert.equal(
    electricityComparison(6, 1000, 100, { offPeakKwh: 0 }).current,
    21420,
  );
  assert.equal(
    electricityComparison(6, 1000, 100, { offPeakKwh: 1000 }).current,
    15890,
  );
  assert.equal(electricityComparison(6, 1000, 100, { offPeakKwh: 1001 }), null);
  assert.equal(electricityComparison(6, 1000, 100, { offPeakKwh: -1 }), null);
  assert.equal(
    electricityComparison(6, 0, 100, { includeSubscription: true }).combined,
    19081,
  );
});
test('la transmission reste une fraction du gain sur la facture de référence', () => {
  const zero = electricityComparison(6, 2200, 0);
  const half = electricityComparison(6, 2200, 50);
  const full = electricityComparison(6, 2200, 100);
  assert.deepEqual(
    zero.alternatives.map((item) => item.difference),
    [0, 0, 0],
  );
  assert.deepEqual(
    half.alternatives.map((item) => item.difference),
    [2453, 3668, 2660],
  );
  assert.deepEqual(
    half.alternatives.map((item) => item.fullDifference),
    full.alternatives.map((item) => item.difference),
  );
  assert.deepEqual(full, electricityComparison(6, 2200));
  assert.equal(electricityComparison(6, 2200, -1), null);
  assert.equal(electricityComparison(6, 2200, 101), null);
  assert.equal(electricityComparison(6, 2200, NaN), null);
});
test('les trois signatures renvoient à la fiche et à son document source', () => {
  const rows = JSON.parse(
    readFileSync(new URL('../src/data/measures.json', import.meta.url)),
  );
  for (const p of electricityPolicies) {
    const record = rows.find((r) => r.id === p.measure);
    assert.ok(
      record.sourceRefs.some((s) => s.sourceId === p.source),
      p.measure,
    );
  }
});
