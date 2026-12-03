export const initialDebtAssumptions = {
  growth: 3,
  interest: 2.5,
  primaryBalance: -3,
};

export const debtHorizon = 10;

export const debtCases = [
  { id: 'reference', label: 'Hypothèses retenues' },
  { id: 'growth', label: 'Croissance nominale −1 pt' },
  { id: 'interest', label: 'Taux d’intérêt moyen +1 pt' },
  { id: 'primary', label: 'Solde primaire +1 pt' },
];

/**
 * Rates and ratios are expressed in percentage points. The primary balance
 * is positive for a surplus and is measured against each year's nominal GDP.
 * Stock-flow adjustments are zero in this simplified model.
 */
export function projectDebt(debt, { growth, interest, primaryBalance }) {
  if (
    ![debt, growth, interest, primaryBalance].every(Number.isFinite) ||
    debt < 0 ||
    growth <= -100 ||
    interest <= -100
  ) {
    throw new RangeError('Hypothèses de dette invalides');
  }

  const factor = (100 + interest) / (100 + growth);
  const ratios = [debt];
  for (let year = 1; year <= debtHorizon; year++) {
    const ratio = ratios[year - 1] * factor - primaryBalance;
    if (!Number.isFinite(ratio) || ratio < 0) {
      throw new RangeError('Trajectoire hors du domaine du modèle');
    }
    ratios.push(ratio);
  }

  return {
    ratios,
    stabilizingBalance: debt * ((interest - growth) / (100 + growth)),
  };
}

export function compareDebt(debt, assumptions) {
  const { growth, interest, primaryBalance } = assumptions;
  const reference = projectDebt(debt, assumptions);

  return {
    stabilizingBalance: reference.stabilizingBalance,
    trajectories: [
      reference.ratios,
      projectDebt(debt, { ...assumptions, growth: growth - 1 }).ratios,
      projectDebt(debt, { ...assumptions, interest: interest + 1 }).ratios,
      projectDebt(debt, { ...assumptions, primaryBalance: primaryBalance + 1 })
        .ratios,
    ],
  };
}

/** @param {number[][]} trajectories */
export function debtChart(trajectories) {
  const values = trajectories.flat();
  const min = Math.floor(Math.min(...values) / 10) * 10;
  const max = Math.max(min + 10, Math.ceil(Math.max(...values) / 10) * 10);
  return {
    ticks: [max, (min + max) / 2, min],
    lines: trajectories.map((trajectory) =>
      trajectory
        .map((ratio, year) => {
          const x = 68 + (542 * year) / debtHorizon;
          const y = 206 - (184 * (ratio - min)) / (max - min);
          return `${x},${y.toFixed(2)}`;
        })
        .join(' '),
    ),
  };
}
