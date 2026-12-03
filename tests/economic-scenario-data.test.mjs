import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { csgPolicyExample } from '../src/lib/csg-scenarios.mjs';
import { electricityComparison } from '../src/lib/electricity-tax.mjs';
import { economicScenarioData } from '../src/lib/economic-scenario-data.mjs';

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

test('les profils CSG et les générations conservent leurs valeurs Web et citations', () => {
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
