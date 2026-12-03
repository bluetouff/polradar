export const incomeTaxLimit = 250_000;
export const incomeTaxExamples = [17_370, 18_000, 30_000, 60_000];
export const initialTaxableIncome = 30_000;

// BOI-IR-LIQ-20-10, barème 2026 sur les revenus 2025, en euros et pourcentages.
export const incomeBrackets = [
  [11_600, 0],
  [29_579, 11],
  [84_577, 30],
  [181_917, 41],
  [Infinity, 45],
];

// Même taux, limites du barème sur les revenus 2024.
const frozenLimits = [11_497, 29_315, 83_823, 180_294, Infinity];
const frozenBrackets = incomeBrackets.map(([, rate], index) => [
  frozenLimits[index],
  rate,
]);
const indexedBrackets = frozenBrackets.map(([upper, rate]) => [
  Math.round((upper * 102) / 100),
  rate,
]);

export const incomeTaxScenarios = [
  {
    key: 'voted',
    title: 'Barème voté',
    detail: 'Seuils revalorisés de 0,9 %',
    brackets: incomeBrackets,
  },
  {
    key: 'frozen',
    title: 'Gel des seuils',
    detail: 'Seuils des revenus de 2024 conservés',
    brackets: frozenBrackets,
  },
  {
    key: 'indexed',
    title: 'Indexation de 2 %',
    detail: 'Seuils des revenus de 2024 relevés de 2 %',
    brackets: indexedBrackets,
  },
];

export function progressiveTax(taxable, rates) {
  let cents = 0;
  let previous = 0;
  for (const [upper, rate] of rates) {
    cents += (Math.min(taxable, upper) - previous) * rate;
    if (taxable <= upper) break;
    previous = upper;
  }
  return cents;
}

export function compareIncomeTax(income) {
  if (!Number.isSafeInteger(income) || income < 0 || income > incomeTaxLimit)
    throw new RangeError('Revenu net imposable hors du périmètre du scénario.');

  return incomeTaxScenarios.map(({ key, brackets }) => {
    const grossCents = progressiveTax(income, brackets);
    const gross = Math.round(grossCents / 100);
    const discount = Math.min(
      gross,
      Math.max(0, Math.round(897 - (gross * 4525) / 10_000)),
    );
    const net = gross - discount;
    return {
      key,
      grossCents,
      gross,
      discount,
      net,
      collectible: net < 61 ? 0 : net,
    };
  });
}
