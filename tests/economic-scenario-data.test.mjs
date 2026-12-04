import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  csgPolicyExample,
  csgScenarioFormula,
} from '../src/lib/csg-scenarios.mjs';
import { electricityComparison } from '../src/lib/electricity-tax.mjs';
import { economicScenarioData } from '../src/lib/economic-scenario-data.mjs';
import {
  compareIncomeTax,
  incomeTaxLimit,
  incomeTaxReference,
} from '../src/lib/income-tax-scenario.mjs';
import { retirementTargetRows } from '../src/lib/retirement-comparison.mjs';

const read = (name) =>
  JSON.parse(
    readFileSync(new URL('../src/data/' + name + '.json', import.meta.url)),
  );
const dataset = Object.fromEntries(
  ['candidates', 'measures', 'versions', 'sources'].map((name) => [
    name,
    read(name),
  ]),
);
const revision = '5'.repeat(40);
const retirement = read('retirement-comparison');
const exported = economicScenarioData(revision, retirement, dataset);

test('le barème annuel exporté conserve les seuils, la décote et le périmètre Web', () => {
  const definition = exported.impotRevenu;
  assert.equal(definition.date, incomeTaxReference.date);
  assert.equal(definition.incomeYear, 2025);
  assert.equal(definition.taxYear, 2026);
  assert.equal(definition.maxIncomeEuros, incomeTaxLimit);
  assert.deepEqual(definition.sources, incomeTaxReference.sources);
  for (const taxable of [
    0,
    11600,
    11601,
    17595,
    17596,
    30000,
    incomeTaxLimit,
  ]) {
    const collectible = definition.scenarios.map(({ brackets }) => {
      let lower = 0;
      let grossCents = 0;
      for (const { upperEuros, ratePercent } of brackets) {
        const upper = upperEuros ?? incomeTaxLimit;
        grossCents +=
          Math.max(0, Math.min(upper, taxable) - lower) * ratePercent;
        lower = upper;
      }
      const gross = Math.floor((grossCents + 50) / 100);
      const discount = Math.min(
        gross,
        Math.max(
          0,
          Math.floor(
            (definition.discountEuros * 10000 -
              gross * definition.discountRateBasisPoints +
              5000) /
              10000,
          ),
        ),
      );
      const net = gross - discount;
      return net < definition.collectionFloorEuros ? 0 : net;
    });
    assert.deepEqual(
      collectible,
      compareIncomeTax(taxable).map((scenario) => scenario.collectible),
    );
  }
});

test('les coefficients publiés reproduisent la facture affichée au centime', () => {
  const { date, maxAnnualKwh, profiles, policies, budget } =
    exported.electricite;
  assert.equal(exported.sourceCommit, revision);
  assert.equal(date, '2026-08-01');
  for (const profile of profiles) {
    for (const kwh of [0, 1, 200, 2200, 4000, maxAnnualKwh]) {
      for (const share of [0, 7, 50, 93, 100]) {
        const label = `${kwh} kWh · ${profile.kva} kVA · ${share} %`;
        const amounts = profile.rates.map((rate) => {
          // Check independently with exact arithmetic, including halves.
          const denominator = BigInt(rate.denominator) * 100n;
          const total =
            BigInt(kwh) *
            (BigInt(rate.reference) * BigInt(100 - share) +
              BigInt(rate.full) * BigInt(share));
          return Number((total + denominator / 2n) / denominator);
        });
        const page = electricityComparison(profile.kva, kwh, share);
        assert.deepEqual(
          page.alternatives.map(({ amount }) => amount),
          amounts,
          label,
        );
        assert.deepEqual(
          page.alternatives.map(({ measure }) => measure),
          policies.map(({ measure }) => measure),
          label,
        );
      }
    }
  }
  assert.deepEqual([budget.grossBillions, budget.netBillions], [4.6, 3.8]);
  assert.match(budget.source, /#page=47$/);
});

test('le tarif combiné et les deux plages publiées reproduisent le scénario Web', () => {
  const { peakOffPeakProfiles, peakOffPeakTariff } = exported.electricite;
  assert.match(peakOffPeakTariff, /Option_HPHC\.csv$/);
  for (const profile of peakOffPeakProfiles) {
    for (const kwh of [0, 1, 1500, 4000, exported.electricite.maxAnnualKwh]) {
      const offPeakKwh = Math.floor(kwh * 0.6);
      for (const share of [0, 1, 50, 93, 100]) {
        const total = [
          [profile.combinedRate, kwh - offPeakKwh],
          [profile.offPeak.combinedRate, offPeakKwh],
        ].reduce(
          (sum, [rate, volume]) =>
            sum +
            BigInt(volume) *
              (BigInt(rate.reference) * BigInt(100 - share) +
                BigInt(rate.full) * BigInt(share)),
          0n,
        );
        const denominator = 100n * BigInt(profile.combinedRate.denominator);
        const expected =
          Number((total + denominator / 2n) / denominator) +
          profile.annualSubscriptionCents;
        const options = { offPeakKwh, includeSubscription: true };
        assert.equal(
          electricityComparison(profile.kva, kwh, share, options).combined,
          expected,
        );
      }
    }
  }
});

test('les profils CSG et les générations conservent leurs valeurs Web et citations', () => {
  assert.deepEqual(exported.csg.formula, csgScenarioFormula);
  for (const profile of exported.csg.profiles)
    assert.deepEqual(profile, csgPolicyExample(profile.reference.gross));
  assert.equal(exported.csg.policies[1].author, 'L’Appel au Peuple');
  assert.match(exported.csg.policies[1].source, /#page=4$/);
  assert.equal(exported.retraites.effectiveFrom, retirement.effectiveFrom);
  assert.deepEqual(
    exported.retraites.cohorts.map(({ url, ...cohort }) => cohort),
    retirement.cohorts,
  );
  assert.equal(exported.retraites.programmes[2].values[1], null);
  assert.match(
    exported.retraites.programmes[2].values[2].condition,
    /proratisation/,
  );
});

test('les positions de retraite hors graphique gardent la fiche et le passage du Web', () => {
  const rows = retirementTargetRows(dataset);
  const links = rows.flatMap(({ links }) => links);
  assert.equal(exported.retraites.targets.length, links.length);
  for (const [index, target] of exported.retraites.targets.entries()) {
    const link = links[index];
    assert.equal(target.candidate, link.candidate.id);
    assert.equal(target.versionId, link.version.id);
    assert.equal(target.url, link.versionUrl);
    assert.equal(target.sourceUrl, link.sourceUrl);
    assert.equal(target.passage, link.sourcePassage);
  }
  for (const [candidate, expected] of [
    ['arthaud', /60 ans.*37,5 annuités/],
    ['kazib', /55 ans/],
    ['lisnard', /65 ans.*43 ans et demi/],
  ]) {
    const target = exported.retraites.targets.find(
      (row) => row.candidate === candidate,
    );
    assert.match(target.fields.map(({ label }) => label).join(' '), expected);
  }
});
