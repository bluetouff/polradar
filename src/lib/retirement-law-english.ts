import { englishDate } from './english';
import { englishRetirementPath } from './english-evidence-links.mjs';
import { retirementLaw } from './retirement-law';

export function statutoryAge(months: number) {
  const years = Math.floor(months / 12);
  const rest = months % 12;
  return `${years} years${rest ? ` and ${rest} months` : ''}`;
}

const births: Record<string, string> = {
  '1961-septembre': 'September to December 1961',
  '1962': '1962',
  '1963-mars-1965': 'January 1963 to March 1965',
  '1965-avril': 'April to December 1965',
  '1966': '1966',
  '1967': '1967',
  '1968': '1968',
  '1969-et-apres': '1969 and later',
};

const cohorts = retirementLaw.cohorts.map((row) => {
  const label = births[row.id];
  if (!label) throw Error('Missing English birth cohort: ' + row.id);
  return { ...row, label, age: statutoryAge(row.ageMonths) };
});
const latest = cohorts.at(-1)!;
const rule = retirementLaw.rules[0];
const referenceTitles = new Map([
  [
    'Code de la sécurité sociale · art. L. 161-17-2 et L. 161-17-3',
    'Social Security Code · Articles L. 161-17-2 and L. 161-17-3 on retirement age and qualifying periods',
  ],
  [
    'Code de la sécurité sociale · art. L. 351-8, 1°',
    'Social Security Code · Article L. 351-8, 1° on automatic entitlement to the full rate',
  ],
  [
    'Assurance retraite · âge et durée d’assurance',
    'Assurance retraite · Retirement age and qualifying periods',
  ],
]);
const sources = retirementLaw.sources.map((source) => {
  const label = referenceTitles.get(source.label);
  if (!label) throw Error('Missing English pension reference: ' + source.label);
  return { ...source, label };
});

export const englishRetirementLaw = {
  effectiveFrom: retirementLaw.effectiveFrom,
  checked: retirementLaw.checked,
  cohorts,
  automaticAge: statutoryAge(retirementLaw.automaticAgeMonths),
  automaticAgeMonths: retirementLaw.automaticAgeMonths,
  sources,
  originalUrl: retirementLaw.page,
  record: {
    id: retirementLaw.id + '-1',
    originalTitle: rule.title,
    originalSummary: rule.body,
    sourceId: rule.refs[0].sourceId,
    title: 'Statutory retirement age by year of birth',
    summary: `Under France’s general pension scheme, the statutory retirement age depends on date of birth. For pensions taking effect from ${englishDate(retirementLaw.effectiveFrom)}, it is ${latest.age} for people born on or after ${englishDate(latest.birthFrom + '-01')}. The table gives the age and qualifying quarters for the other cohorts covered.`,
    review: 'editorial',
    url: 'https://polradar.fr' + englishRetirementPath + '#current-law',
  },
};
