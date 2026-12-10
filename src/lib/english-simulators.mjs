import { englishInheritance } from './english-inheritance.mjs';

export const englishSimulatorPath = '/en/simulators/';
export const frenchSimulatorPath = '/economie/simulateurs/';

const tool = (
  key,
  slug,
  question,
  title,
  summary,
  searches,
  originalUrl = frenchSimulatorPath + key + '/',
) => ({
  key,
  searches,
  presentation: {
    id: 'outil-economie-simulateurs-' + key,
    title,
    summary,
    originalUrl,
    url: englishSimulatorPath + slug + '/',
    question,
  },
});

const debt = {
  key: 'dette',
  searches: [
    'public debt',
    'public debt simulator',
    'debt trajectory',
    'debt to gdp',
    'national debt',
    'debt sustainability',
  ],
  presentation: {
    id: 'outil-economie-scenarios-dette',
    title: 'French public debt scenarios',
    summary:
      'Explore how nominal growth, average interest costs and the primary balance affect the debt-to-GDP ratio over ten years.',
    originalUrl: '/economie/scenarios/dette/',
    url: englishSimulatorPath + 'public-debt/',
    question: 'fiscalite-objectifs-dette-publique',
  },
};
const indexation = {
  key: 'impot-revenu',
  searches: [
    'income tax indexation',
    'tax bracket freeze',
    'income tax bracket freeze',
    'tax bracket indexation',
    'freeze income tax brackets',
  ],
  presentation: {
    id: 'outil-economie-scenarios-impot-revenu',
    title: 'Income tax bracket indexation',
    summary:
      'Compare the enacted thresholds, a freeze and a 2% rise for the same taxable income and one tax share.',
    originalUrl: '/economie/scenarios/impot-revenu/',
    url: englishSimulatorPath + 'income-tax-indexation/',
    question: 'fiscalite-patrimoine-et-revenus',
  },
};
const csgPolicies = {
  key: 'baisses-csg',
  searches: [
    'csg cuts',
    'csg proposals',
    'csg cut',
    'compare csg',
    'payroll csg comparison',
    'payroll contribution cuts',
  ],
  presentation: {
    id: 'outil-economie-scenarios-csg',
    title: 'Compare proposed cuts to payroll CSG',
    summary:
      'See how two documented proposals would change take-home pay before income tax and how much income is taxable.',
    originalUrl: '/economie/scenarios/csg/',
    url: englishSimulatorPath + 'csg-cuts/',
    question: 'fiscalite-csg-salaires',
  },
};

export const englishSimulatorGroups = [
  {
    key: 'revenus',
    title: 'Pay and taxes',
    tools: [
      tool(
        'smic',
        'minimum-wage',
        'travail-salaire-minimum',
        'French minimum wage calculator',
        'Compare proposed take-home pay with the French minimum wage over the months you select.',
        ['minimum wage', 'smic', 'net minimum wage', 'take-home minimum wage'],
      ),
      tool(
        'csg',
        'payroll-csg',
        'fiscalite-csg-salaires',
        'CSG payroll calculator',
        'Find the taxable amount, the CSG deducted from gross pay and the portion deductible for income tax.',
        [
          'csg',
          'payroll csg',
          'csg on salary',
          'csg payroll contributions',
          'social contribution on salary',
        ],
        frenchSimulatorPath + '#calculer-csg',
      ),
      tool(
        'temps-de-travail',
        'working-hours',
        'travail-duree-travail',
        'Working hours calculator',
        'Compare France’s standard working week with proposed hours over a period you choose.',
        [
          'working hours',
          'working week',
          'weekly working hours',
          '35 hour week',
          'working time',
        ],
      ),
      tool(
        'impot-sur-le-revenu',
        'income-tax',
        'fiscalite-patrimoine-et-revenus',
        'French income tax calculator',
        'Apply the 2026 tax bands to your household’s taxable income for 2025.',
        [
          'income tax',
          'calculate income tax',
          'income tax bands',
          '2026 income tax',
          'income tax rates',
        ],
      ),
    ],
  },
  {
    key: 'depenses',
    title: 'Housing and transport costs',
    tools: [
      tool(
        'electricite',
        'electricity-taxes',
        'climat-prix-electricite-menages',
        'Electricity tax calculator',
        'Compare three proposals to cut tax on household electricity under the regulated French tariff.',
        [
          'electricity taxes',
          'electricity tax',
          'electricity bill',
          'electricity vat',
          'household electricity prices',
        ],
      ),
      tool(
        'loyers',
        'rent-increase',
        'logement-regulation-loyers',
        'Rent increase calculator',
        'Apply the French rent index and compare the same rent with proposed freezes or reductions.',
        [
          'rent increase',
          'rent revision',
          'rent index',
          'monthly rent',
          'rent adjustment',
          'rent indexation',
        ],
      ),
      tool(
        'premier-achat-immobilier',
        'first-home',
        'logement-premier-achat',
        'First-home transfer tax calculator',
        'Estimate transfer taxes for a first purchase of an existing main home before age 35.',
        [
          'first home',
          'first home purchase',
          'first-time buyer',
          'property transfer tax',
          'first home transfer tax',
        ],
      ),
      tool(
        'carburants',
        'fuel-prices',
        'climat-prix-carburants-pompe',
        'Fuel price calculator',
        'See how proposed tax cuts and price caps would affect the cost of the same volume of petrol or diesel.',
        [
          'fuel prices',
          'fuel price',
          'fuel tax',
          'petrol price',
          'diesel price',
          'fuel price cap',
        ],
      ),
      tool(
        'abonnement-transports',
        'commuter-pass',
        'climat-tarifs-transports-quotidiens',
        'Commuter pass calculator',
        'Work out what you would pay for a public transport pass after your employer contributes.',
        [
          'commuter pass',
          'commuter pass reimbursement',
          'public transport pass',
          'transport reimbursement',
          'commuting costs',
        ],
      ),
    ],
  },
  {
    key: 'famille',
    title: 'Childcare and healthcare',
    tools: [
      tool(
        'creche',
        'childcare-cost',
        'social-garde-jeunes-enfants',
        'Public nursery cost calculator',
        'Estimate the monthly cost of a public nursery place using the French family benefits fund’s standard scale.',
        [
          'childcare cost',
          'childcare costs',
          'nursery costs',
          'public nursery',
          'daycare cost',
          'creche cost',
          'crèche cost',
        ],
      ),
      tool(
        'allocations-familiales',
        'family-benefits',
        'social-allocations-familiales',
        'Family allowance eligibility calculator',
        'Compare when families qualify under current rules and the documented proposals.',
        [
          'family benefits',
          'family allowance',
          'family allowances',
          'child benefit',
          'child benefits',
        ],
      ),
      tool(
        'consultation-medicale',
        'doctor-visit',
        'sante-remboursement-soins',
        'GP reimbursement calculator',
        'See what you would pay for a GP visit after national health insurance and before supplementary cover.',
        [
          'doctor visit',
          'gp visit',
          'gp reimbursement',
          'doctor visit reimbursement',
          'medical consultation',
          'healthcare reimbursement',
        ],
      ),
    ],
  },
  {
    key: 'avenir',
    title: 'Retirement and inheritance',
    tools: [
      tool(
        'retraite',
        'retirement-age',
        'retraites-conditions-depart',
        'French retirement age calculator',
        'Find the statutory age, the required qualifying quarters and the automatic full-rate age by birth cohort.',
        [
          'retirement age',
          'pension age',
          'statutory retirement age',
          'legal retirement age',
          'retirement age by birth year',
          'when can i retire',
        ],
        frenchSimulatorPath + '#sim-retraite',
      ),
      {
        key: 'successions',
        searches: ['inheritance tax', 'inheritance taxes'],
        presentation: englishInheritance,
      },
    ],
  },
  {
    key: 'public-finances',
    title: 'Public finances',
    tools: [
      {
        key: 'budget',
        searches: [
          'public finances',
          'budget deficit',
          'public spending',
          'public budget',
          'fiscal balance',
        ],
        presentation: {
          id: 'outil-economie-simulateur-budgetaire',
          title: 'French public finances simulator',
          summary:
            'Change public revenue and spending in points of GDP and compare fiscal balances against the same national accounts.',
          originalUrl: '/economie/simulateur-budgetaire/',
          url: englishSimulatorPath + 'public-finances/',
          question: 'fiscalite-objectifs-dette-publique',
        },
      },
      debt,
    ],
  },
  {
    key: 'tax-policy',
    title: 'Tax policy scenarios',
    tools: [indexation, csgPolicies],
  },
];

export const englishSimulatorTools = englishSimulatorGroups.flatMap(
  ({ tools }) => tools,
);
export const englishSimulators = englishSimulatorTools.map(
  ({ presentation }) => presentation,
);

export function englishSimulatorForQuery(question) {
  const subject = question
    .trim()
    .toLowerCase()
    .replace(/\s+/gu, ' ')
    .replace(/[?.!]$/u, '')
    .replace(/^(?:french|france['’]s) /u, '')
    .replace(/ calculator$/u, '');
  return englishSimulatorTools.find(({ searches }) =>
    searches.includes(subject),
  )?.presentation;
}
