import { csgExample } from './csg-paie.mjs';

export const csgScenarioSalaries = [200000, 300000, 400000, 500000];

export function csgPolicyExample(gross) {
  const reference = csgExample(gross);
  const firstTranche = Math.min(gross, 250000);
  const secondTranche = Math.min(Math.max(0, gross - 250000), 150000);
  // The common CSG base and rates make weighted salary slices equivalent
  // to the corresponding reductions on the contribution for each slice.
  const reducedBaseGross = Math.round(firstTranche / 2 + secondTranche / 4);
  return {
    reference,
    attal: reference,
    appel: csgExample(reducedBaseGross),
  };
}
