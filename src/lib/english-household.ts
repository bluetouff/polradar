type Reference = [title: string, description: string, source: string];
type NonPolicyComparison = [
  title: string,
  description: string,
  source: string,
  status: string,
];

interface HouseholdCopy {
  result: string;
  fields: Record<string, string>;
  options?: Record<string, Record<string, string>>;
  baseline: Reference;
  policies?: Record<string, string>;
  comparison?: NonPolicyComparison;
  sources?: string[];
  example?: string;
  method: string;
}

export const englishHousehold: Record<string, HouseholdCopy> = {
  'temps-de-travail': {
    result: 'Total hours worked',
    fields: { weeks: 'Weeks worked' },
    baseline: [
      'Statutory working week',
      '35 hours a week for a full-time employee.',
      'Service Public · Working hours',
    ],
    policies: {
      'collovati-travail-semaine-39-heures': '39 hours a week.',
      'herlin-semaine-40-heures': '40 hours a week.',
      'kazib-travail-temps': '28 hours a week with no reduction in pay.',
      'platret-retour-39-heures': '39 hours a week.',
      'franck-mesure-73': '39 hours a week.',
      'agnelli-pr-3531f4': '35 hours a week without an industry agreement.',
    },
    method:
      'Weekly hours are multiplied by the number of weeks worked. The statutory 35-hour week is used as the reference for an adult in full-time private sector employment. Collective agreements, overtime and holidays require a separate calculation.',
  },
  smic: {
    result: 'Total take-home pay',
    fields: { months: 'Months at the same rate of pay' },
    baseline: [
      'Statutory minimum wage',
      'Indicative take-home pay of €1,501.94 per month from 1 December 2026.',
      'Service Public · Minimum wage from 1 December 2026',
    ],
    policies: {
      'arthaud-travail-smic': '€2,200 a month after deductions.',
      'branco-travail-smic-national': '€1,500 a month after deductions.',
      'dupont-aignan-travail-smic': '€1,600 a month after deductions.',
      'kazib-travail-smic': '€2,000 a month after deductions.',
      'melenchon-travail-1': '€1,700 a month after deductions.',
      'ps-travail-smic': '€1,690 a month after deductions.',
      'franck-mesure-14': '€2,000 a month after deductions for a 39-hour week.',
      'roussel-smic-1700-net': '€1,700 a month after deductions.',
    },
    method:
      'The comparison uses the indicative take-home pay for a full-time worker under the standard rules from 1 December 2026. Each scenario multiplies a constant monthly amount by the months selected. Benefits, tax and effects on other wages are outside the calculation.',
  },
  carburants: {
    result: 'Total fuel cost including tax',
    fields: {
      litres: 'Volume in litres',
      price: 'Price per litre including tax (€)',
    },
    baseline: [
      'Entered pump price',
      'Standard VAT of 20%.',
      'Economy Ministry · VAT rates',
    ],
    example:
      'The example uses the national average price for SP95-E10 petrol published by the energy and climate directorate (DGEC) on 20 November 2026.',
    policies: {
      'dupont-aignan-fiscalite-carburant':
        'Target reduction of €0.40 per litre.',
      'zemmour-taxes-carburants':
        'A tax cut of €0.40 per litre if passed on to customers at the pump.',
      'roussel-plafonner-carburants-1-euro-60':
        'A cap of €1.60 per litre for diesel and unleaded petrol.',
      'melenchon-plan-plafonner-prix-carburants-pompe':
        'A temporary cap of €1.70 per litre at the pump.',
      'villepin-encadrer-le-prix-des-carburants-par-la-fiscalite':
        'Proposed range of €1.75 to €2.50 per litre.',
    },
    comparison: [
      'Marine Le Pen',
      'A 5.5% VAT rate for fuel.',
      'National Assembly · Amendment I-635',
      'Amendment rejected on 2 November 2026',
    ],
    sources: ['DGEC · Pump prices on 20 November 2026, page 6'],
    method:
      'Each proposal is applied separately to the same volume. The €0.40 cut assumes the full reduction reaches the pump. The VAT calculation divides the entered price by 1.20 and applies 5.5% to that base. The cap lowers prices above it. For the proposed price range, the calculation assumes the fuel duty would bring any price outside the range to the nearest limit.',
  },
  loyers: {
    result: 'Monthly rent excluding service charges',
    fields: {
      rent: 'Current rent excluding service charges (€)',
      previous: 'Rent reference index for the previous year (IRL)',
      next: 'Rent reference index for the current year (IRL)',
    },
    baseline: [
      'Rent adjustment using the IRL',
      'Applies to a private tenancy with a valid rent review clause.',
      'Service Public · Rent reference index',
    ],
    example:
      'Service Public’s example for a rent of €600 adjusted in July 2026.',
    policies: {
      'collovati-logement-loyers':
        'A target reduction of 30% applied to the entered rent.',
      'kazib-geler-plafonner-loyers': 'A freeze at the entered rent.',
      'melenchon-logement-loyers':
        'A freeze before the proposed rent controls.',
    },
    method:
      'Use index figures for the same quarter and the area where the property is located. The current rent is multiplied by the ratio of the two indices. Some rent increases are prohibited, including for F- or G-rated homes under the conditions set out by Service Public. The freeze and the proposed reduction illustrate their announced effect on the rent entered.',
  },
  'allocations-familiales': {
    result: 'Eligibility under each rule',
    fields: {
      children: 'Dependent children under 20',
      nationality: 'Nationality of the parents and children',
    },
    options: {
      nationality: {
        '2': 'The children and the parents claiming are French nationals',
        '1': 'At least one parent is French and at least one family member in the claim is not',
        '0': 'Neither parent is a French national',
      },
    },
    baseline: [
      'Rules in metropolitan France',
      'At least two dependent children under 20.',
      'Service Public · Family allowances',
    ],
    policies: {
      'becht-allocations-premier-enfant':
        'Family allowances from the first child.',
      'philippe-social-1':
        'A single allowance from the first child, with smaller payments as household income rises.',
      'ecologistes-verser-des-allocations-familiales-de-meme-montant-des-le-premier-enfant':
        'The same amount per child from the first child.',
      'groupe-rn-reserver-les-allocations-familiales-aux-foyers-dont-un-parent-est-francais':
        'An additional requirement for at least one parent to be French.',
      'saforcada-allocation-nationale-premier-enfant':
        'A separate allowance from the first child, for a French child and French claimants.',
    },
    method:
      'The comparison assumes that the applicable residence and legal stay conditions in metropolitan France are met. It varies the number of children and the nationality requirements set out in the texts. The Philippe and Saforcada examples refer to their proposed allowances. Payment amounts depend on the scales and household resources.',
  },
  'impot-sur-le-revenu': {
    result: 'Gross tax under the 2026 bands',
    fields: {
      income: 'Household net taxable income for 2025 (€)',
      shares: 'Number of tax shares',
    },
    options: {
      shares: {
        '1': '1 share · Single person with no children',
        '2': '2 shares · Jointly assessed couple with no children',
      },
    },
    baseline: [
      'Statutory income tax bands',
      'Progressive rates from 0% to 45% on net taxable income.',
      'Service Public · 2026 income tax bands',
    ],
    method:
      'Taxable income is divided by the number of household shares. Each rate applies only to the income in that band. The tax per share is then multiplied by the number of shares. This is the gross amount before the low-income tax adjustment, deductions, tax credits or additional levies.',
  },
  'consultation-medicale': {
    result: 'Out-of-pocket cost before supplementary insurance',
    fields: { fee: 'Fee charged for the appointment (€)' },
    baseline: [
      'Sector 2 GP in the OPTAM fee scheme',
      'National health insurance uses a €30 reference fee and reimburses €19 after the €2 patient charge.',
      'Assurance Maladie · Reimbursement for consultations',
    ],
    comparison: [
      'Sector 2 GP outside the OPTAM fee scheme',
      'National health insurance uses a €23 reference fee and reimburses €14.10 after the €2 patient charge.',
      'Assurance Maladie · Reimbursement for consultations',
      'Metropolitan France rates from 1 January 2026',
    ],
    method:
      'Both examples use the same fee for an appointment at the practice of your registered GP in metropolitan France. The calculation applies reimbursement under the general scheme for an adult liable for the flat €2 patient charge. Supplementary insurance and special schemes depend on your circumstances.',
  },
  'abonnement-transports': {
    result: 'Monthly cost after the employer contribution',
    fields: { price: 'Monthly subscription price (€)' },
    baseline: [
      'Minimum employer contribution in the private sector',
      'The employer reimburses 50% of the eligible pass price.',
      'Service Public · Employer contributions to transport costs',
    ],
    comparison: [
      'Employer contribution of 75%',
      'The 2026 exemption threshold is 75%.',
      'Service Public · Employer contributions to transport costs',
      'Optional contribution',
    ],
    method:
      'The example is for a private sector employee who works at least half-time and commutes with an eligible season ticket. The calculation subtracts the employer contribution, rounded to the nearest cent, from the monthly price. Below half-time, the contribution depends on the hours worked.',
  },
  creche: {
    result: 'Estimated monthly nursery charge',
    fields: {
      resources: 'Monthly resources assessed by the Caf (€)',
      children: 'Dependent children in the household',
      hours: 'Childcare hours billed this month',
    },
    baseline: [
      '2026 Caf scale for group childcare',
      'The hourly rate depends on household resources and the number of dependent children.',
      'Caf · 2026 household contributions',
    ],
    policies: {
      'melenchon-creches-publiques-gratuites':
        'The programme would make places in public nurseries free of charge.',
    },
    method:
      'For a public group childcare place covered by a Caf agreement, the hourly contribution rate is applied to monthly household resources subject to a floor of €814.62 and a national cap of €8,500. The hourly fee is rounded to the nearest cent before multiplying by billed hours. Some providers use a higher cap or none. The estimate uses the standard scale before tax credits and excludes special rates for disability or child protection.',
  },
  'premier-achat-immobilier': {
    result: 'Estimated transfer taxes',
    fields: {
      price: 'Taxable purchase price (€)',
      departmentRate: 'Applicable departmental rate (%)',
    },
    baseline: [
      'Tax on a first purchase of an existing home',
      'Departmental tax, the usual 1.20% municipal tax and the collection charge.',
      'French tax authority · Purchase taxes on existing homes',
    ],
    policies: {
      'philippe-exonerer-de-droits-de-mutation-le-premier-achat-immobilier-avant-35-ans':
        'The programme would waive transfer taxes on a first main home bought before age 35.',
    },
    sources: ['French tax authority · Find your department’s rate'],
    method:
      'For a first purchase of an existing main home before age 35, select the rate where the home is located. The estimate adds the usual municipal tax of 1.20% and a collection charge of 2.37% of the departmental tax. Local relief, the land registration security contribution, disbursements and notary fees are outside the estimate.',
  },
};
