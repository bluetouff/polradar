import translations from '../data/english-assets.json';
import { patrimoineMetric, patrimoineDateLabels } from './patrimoine.mjs';

export const assetDirectory = {
  fr: '/patrimoine/',
  en: '/en/asset-declarations/',
};

const dictionaries: Record<
  keyof typeof translations,
  Record<string, string>
> = translations;

export function assetText(
  group: keyof typeof dictionaries,
  original: string,
  language: 'fr' | 'en',
) {
  const copy =
    language === 'en' && Object.hasOwn(dictionaries[group], original)
      ? dictionaries[group][original]
      : undefined;
  return { text: copy ?? original, language: copy ? 'en' : 'fr' };
}

export const assetMetrics = {
  fr: patrimoineMetric,
  en: {
    assets: 'Declared gross assets',
    debts: 'Declared liabilities',
    campaignDebts: 'Declared campaign loans',
    net: 'Declared net assets',
    bank: 'Declared bank balances and cash',
    currentAccount: 'Declared current account balance',
    lifeInsurance: 'Declared life insurance',
    financialInstruments:
      'Declared equity savings plans and securities accounts',
    unlistedHoldings: 'Other declared unlisted holdings',
    mandateIncome: 'Declared income during the period in office',
    property: 'Directly owned property',
    communityProperty: 'Declared marital community property',
    sci: 'Declared shares in property holding companies (SCI)',
  },
};

export const assetDates = {
  fr: patrimoineDateLabels,
  en: {
    situation: 'Position as at',
    signature: 'Declaration signed on',
    depot: 'Declaration filed on',
  },
};
