import assert from 'node:assert/strict';
import test from 'node:test';
import {
  compareDebt,
  debtChart,
  debtHorizon,
  initialDebtAssumptions,
  projectDebt,
} from '../src/lib/debt-scenario.mjs';

const observedDebt = 115.7;
const near = (actual, expected) =>
  assert.ok(Math.abs(actual - expected) < 1e-8);

test('le solde primaire modifie la dette et les taux nominaux agissent sur le ratio hérité', () => {
  const { ratios } = projectDebt(100, {
    growth: 5,
    interest: 2,
    primaryBalance: -3,
  });
  near(ratios[1], 100 * (102 / 105) + 3);

  const flatRates = { growth: 4, interest: 4, primaryBalance: 2 };
  const stableDenominator = projectDebt(100, flatRates);
  assert.equal(stableDenominator.ratios.length, debtHorizon + 1);
  assert.equal(stableDenominator.ratios[debtHorizon], 80);
});

test('le solde primaire stabilisant maintient le ratio initial au terme des dix ans', () => {
  const assumptions = { growth: 3, interest: 4, primaryBalance: 0 };
  const { stabilizingBalance } = projectDebt(observedDebt, assumptions);
  near(stabilizingBalance, observedDebt / 103);
  const { ratios } = projectDebt(observedDebt, {
    ...assumptions,
    primaryBalance: stabilizingBalance,
  });
  ratios.forEach((value) => near(value, observedDebt));
  assert.ok(
    projectDebt(observedDebt, initialDebtAssumptions).stabilizingBalance < 0,
  );
});

test('les sensibilités partagent le même point de départ et varient une hypothèse', () => {
  const { trajectories } = compareDebt(observedDebt, initialDebtAssumptions);
  assert.deepEqual(
    trajectories.map((line) => line[0]),
    Array(4).fill(observedDebt),
  );
  near(trajectories[1][1], observedDebt * (102.5 / 102) + 3);
  near(trajectories[2][1], observedDebt * (103.5 / 103) + 3);
  near(trajectories[3][1], observedDebt * (102.5 / 103) + 2);
  assert.deepEqual(
    trajectories.map((line) => Number(line[debtHorizon].toFixed(1))),
    [139.6, 152.2, 152.1, 129.8],
  );
});

test('les hypothèses hors domaine échouent sans produire de dette négative', () => {
  for (const changes of [
    { growth: -100 },
    { interest: Infinity },
    { primaryBalance: 50 },
  ]) {
    assert.throws(
      () =>
        projectDebt(observedDebt, { ...initialDebtAssumptions, ...changes }),
      RangeError,
    );
  }
});

test('le graphique reste dans son cadre aux bornes des hypothèses affichées', () => {
  for (const assumptions of [
    { growth: 0, interest: 6, primaryBalance: -6 },
    { growth: 6, interest: 0, primaryBalance: 3 },
  ]) {
    const { trajectories } = compareDebt(observedDebt, assumptions);
    const { lines } = debtChart(trajectories);
    for (const line of lines) {
      assert.equal(line.split(' ').length, debtHorizon + 1);
      for (const point of line.split(' ')) {
        const [x, y] = point.split(',').map(Number);
        assert.ok(x >= 68 && x <= 610 && y >= 22 && y <= 206);
      }
    }
  }
});
