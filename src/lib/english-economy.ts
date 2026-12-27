import { economy, economyCollectedAt } from './economy-data';
import { economyGroups } from './economy.mjs';

const descriptions: Record<string, [string, string, string]> = {
  inflation: [
    'Harmonised inflation',
    'The twelve-month change in the harmonised index of consumer prices (HICP), covering all items.',
    '% year on year',
  ],
  'prix-alimentation': [
    'Food prices',
    'The twelve-month change in HICP prices for food and non-alcoholic drinks.',
    '% year on year',
  ],
  'prix-energie': [
    'Energy prices',
    'The twelve-month change in the energy component of the HICP.',
    '% year on year',
  ],
  chomage: [
    'Unemployment rate',
    'The share of the labour force unemployed under the International Labour Organization definition. The monthly series is seasonally adjusted.',
    '% of the labour force',
  ],
  'chomage-jeunes': [
    'Youth unemployment',
    'The share of the labour force aged 15 to 24 that is unemployed. The monthly series is seasonally adjusted.',
    '% of the labour force aged 15 to 24',
  ],
  emploi: [
    'Employment rate, ages 20 to 64',
    'The share of all people aged 20 to 64 who are employed. The quarterly series is seasonally adjusted.',
    '% of people aged 20 to 64',
  ],
  croissance: [
    'GDP growth',
    'The change in real GDP from the previous quarter, adjusted for seasonal and working-day effects.',
    '% quarter on quarter',
  ],
  consommation: [
    'Household consumption',
    'The quarterly change in real final consumption by households and non-profit institutions serving households, adjusted for seasonal and working-day effects.',
    '% quarter on quarter',
  ],
  investissement: [
    'Investment',
    'The quarterly change in real gross fixed capital formation, adjusted for seasonal and working-day effects.',
    '% quarter on quarter',
  ],
  exportations: [
    'Exports of goods and services',
    'The quarterly change in the volume of French exports, adjusted for seasonal and working-day effects.',
    '% quarter on quarter',
  ],
  'dette-publique': [
    'Public debt as a share of GDP',
    'Consolidated gross general government debt at the end of the quarter, under the Maastricht definition, as a share of GDP over the preceding four quarters.',
    '% of GDP',
  ],
  'encours-dette': [
    'Outstanding public debt',
    'Consolidated gross general government debt at the end of the quarter, under the Maastricht definition, in millions of current euros.',
    'million euros',
  ],
  'solde-public': [
    'General government balance',
    'General government net lending or borrowing. A negative value indicates a deficit.',
    '% of GDP',
  ],
  'depenses-publiques': [
    'Government expenditure',
    'Expenditure by the entire general government sector in the national accounts, as a share of GDP.',
    '% of GDP',
  ],
  'recettes-publiques': [
    'Government revenue',
    'Revenue of the entire general government sector in the national accounts, as a share of GDP.',
    '% of GDP',
  ],
  'revenu-reel': [
    'Real disposable income per person',
    'The quarterly change in real gross household disposable income per person, adjusted for seasonal and working-day effects.',
    '% quarter on quarter',
  ],
  'epargne-menages': [
    'Household saving rate',
    'Gross saving as a share of gross disposable income after adjustment for pension entitlements. The quarterly sector accounts are adjusted for seasonal and working-day effects.',
    '% of adjusted gross disposable income',
  ],
  'salaires-horaires': [
    'Hourly wages and salaries',
    'The year-on-year change in nominal wages and salaries per hour worked, covering NACE sectors B to S and adjusted for working-day effects.',
    '% year on year',
  ],
};

const labels = {
  prix: 'Prices',
  emploi: 'Employment',
  activite: 'Economic activity',
  'niveau-de-vie': 'Income and saving',
  finances: 'Public finances',
} as const;

export const englishEconomy = economy.map((row) => {
  const copy = descriptions[row.id];
  if (!copy) throw new Error('Missing English economic indicator: ' + row.id);
  const [title, description, unit] = copy;
  const table = new URL(row.links.table);
  table.searchParams.set('lang', 'en');
  const api = new URL(row.links.api);
  api.searchParams.set('lang', 'EN');
  return {
    ...row,
    title,
    description,
    unit,
    links: { table: table.href, api: api.href },
  };
});

export const englishEconomyGroups = Object.entries(economyGroups).map(
  ([id, group]) => ({
    id,
    icon: group.icon,
    label: labels[id as keyof typeof labels],
    rows: englishEconomy.filter((row) => row.group === id),
  }),
);

export function englishEconomyTitle(id: string) {
  return Object.hasOwn(descriptions, id) ? descriptions[id][0] : undefined;
}

const observationUnits = new Map([
  ['% sur un an', '% year on year'],
  ['% sur un trimestre', '% quarter on quarter'],
  ['% des actifs', '% of the labour force'],
  ['% de la population de cet âge', '% of people in this age group'],
  ['% du revenu disponible', '% of disposable income'],
  ['% du PIB', '% of GDP'],
  ['M€', 'million euros'],
]);

export function englishObservationUnit(unit: string) {
  return observationUnits.get(unit) ?? unit;
}

export const englishFrequency = {
  A: 'Annual',
  M: 'Monthly',
  Q: 'Quarterly',
} as const;

const flags: Record<string, string> = {
  b: 'Break in series',
  d: 'Different definition',
  p: 'Provisional',
  e: 'Estimate',
};

export function englishObservationFlag(raw: string) {
  return raw
    .trim()
    .split(/ +/u)
    .filter(Boolean)
    .map((flag) => flags[flag] ?? 'Eurostat flag ' + flag)
    .join(', ');
}

const timestamp = new Intl.DateTimeFormat('en-GB', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'Europe/Paris',
});

export const englishEconomyCollected = timestamp.format(
  new Date(economyCollectedAt),
);

export function englishEconomyTimestamp(date: string) {
  return timestamp.format(new Date(date));
}
