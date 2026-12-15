import { csgExample, salaryCsgRates, salaryExampleLimit } from './csg-paie.mjs';

export const csgScenarioSalaries = [200000, 300000, 400000, 500000];
export const csgScenarioReference = {
  date: '2026-01-01',
  url: 'https://www.service-public.gouv.fr/particuliers/vosdroits/F2302',
};
export const csgScenarioFormula = {
  maxGrossCents: salaryExampleLimit,
  ...salaryCsgRates,
  appelFirstLimitCents: 250000,
  appelSecondLimitCents: 400000,
  appelFirstReliefPermille: 500,
  appelSecondReliefPermille: 250,
};
export const csgPolicySources = {
  attal: {
    measure: 'attal-csg-salaires',
    revision: 2,
    // Revision 5 documents the November maximum. The simulator still models
    // the November statement, before the €3,000 cap specified in revision 4.
    reviewedRevision: 5,
    source: 'attal-restos-modele-social',
    status: 'Déclaration de campagne du 16 novembre 2026',
    treatment: 'simule',
  },
  appel: {
    measure: 'saforcada-reduire-csg-salaires-deux-tranches',
    revision: 2,
    source: 'saforcada-charte-tva',
    fragment: 'page=4',
    author: 'L’Appel au Peuple',
    status: 'Scénario de faisabilité du parti · septembre 2026',
    treatment: 'simule',
  },
  glucksmann: {
    measure: 'glucksmann-csg-salaires',
    revision: 4,
    source: 'glucksmann-entretien-ebra-salaires',
    status: 'Déclaration de campagne du 17 novembre 2026',
    treatment: 'repere',
  },
};

export const csgScenarioSources = {
  payroll: 'https://www.service-public.gouv.fr/particuliers/vosdroits/F2302',
  attal:
    'https://attalpresident.fr/actualites/gabriel-attal-lci-restos-du-coeur-nouveau-modele-social',
  salaryProgram: 'https://attalpresident.fr/programme/mesures/droit-au-brut',
  appel:
    'https://www.davidsaforcada.fr/_downloads/5b6c66d59b5d2db468bba8669f79bf22',
  glucksmann:
    'https://www.dna.fr/elections/2026/11/17/raphael-glucksmann-voter-jean-luc-melenchon-n-a-rien-d-utile-il-perdra-au-second-tour',
};

export const csgScenarioPolicies = /** @type {const} */ ([
  {
    key: 'attal',
    author: 'Gabriel Attal',
    title:
      'Suppression intégrale de la CSG salariale, hypothèse du 16 novembre 2026',
    status:
      'Calcul sur tout le salaire en novembre. Le programme de décembre limite la mesure aux 3 000 premiers euros bruts.',
    measure: '/mesures/attal-csg-salaires/',
    source: csgScenarioSources.attal,
    passage:
      'Partie sur la rémunération du travail, suppression de la CSG sur les salaires',
  },
  {
    key: 'appel',
    author: 'L’Appel au Peuple',
    title: 'Baisse progressive sur deux tranches',
    status: 'Scénario de faisabilité du parti · septembre 2026',
    measure: '/mesures/saforcada-reduire-csg-salaires-deux-tranches/',
    source: csgScenarioSources.appel + '#page=4',
    passage: 'Page 4 · Article 6',
  },
]);

export function csgPolicyExample(gross) {
  const reference = csgExample(gross);
  const {
    appelFirstLimitCents,
    appelSecondLimitCents,
    appelFirstReliefPermille,
    appelSecondReliefPermille,
  } = csgScenarioFormula;
  const firstTranche = Math.min(gross, appelFirstLimitCents);
  const secondTranche = Math.max(
    0,
    Math.min(gross, appelSecondLimitCents) - appelFirstLimitCents,
  );
  // The common CSG base and rates make weighted salary slices equivalent
  // to the corresponding reductions on the contribution for each slice.
  const reducedBaseGross = Math.floor(
    (firstTranche * appelFirstReliefPermille +
      secondTranche * appelSecondReliefPermille +
      500) /
      1000,
  );
  return {
    reference,
    attal: reference,
    appel: csgExample(reducedBaseGross),
  };
}
