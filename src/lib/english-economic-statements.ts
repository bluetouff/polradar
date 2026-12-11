import { createHash } from 'node:crypto';
import translations from '../data/english-economic-statements.json';
import { statements } from './economy-data';

type Translation = {
  from: string;
  title: string;
  period: string;
  context: string;
  quote: string;
  speaker?: string;
};
const dictionary: Record<string, Translation> = translations;
const labels: Record<string, string> = {
  'Concorde à l’arrondi': 'Matches when rounded',
  'Périmètre à préciser': 'Scope needs clarification',
  'Chiffre révisé': 'Figure revised',
  Concorde: 'Matches',
  'Écart constaté': 'Difference found',
};
const units: Record<string, string> = {
  '% du PIB': '% of GDP',
  'millions de personnes': 'million people',
  'Md€': '€ billion',
  'pt de PIB': 'percentage points of GDP',
  'par retraité': 'per pensioner',
  logements: 'homes',
  jours: 'days',
  exploitations: 'farms',
  bâtiments: 'buildings',
  opérations: 'schemes',
  réacteurs: 'reactors',
  'demandes de brevet': 'patent applications',
  '€/jour': '€ per day',
};

export function englishEconomicUnit(unit: string) {
  return Object.hasOwn(units, unit) ? units[unit] : unit;
}

export function englishEconomicResult(
  result: (typeof statements)[number]['result'],
) {
  return { ...result, label: labels[result.label] ?? result.label };
}

export function englishEconomicStatement(row: (typeof statements)[number]) {
  if (!Object.hasOwn(dictionary, row.id)) return undefined;
  const { result, ...original } = row;
  const {
    from,
    title,
    period,
    context,
    quote,
    speaker = row.speaker,
  } = dictionary[row.id];
  const fingerprint = createHash('sha256')
    .update(JSON.stringify(original))
    .digest('hex');
  if (from !== fingerprint) return undefined;
  return {
    title,
    period,
    context,
    quote,
    speaker,
    unitLabel: englishEconomicUnit(row.unit),
    result: englishEconomicResult(result),
  };
}

export function englishEconomicStatementPresentations() {
  return statements.flatMap((row) => {
    const copy = englishEconomicStatement(row);
    if (!copy) return [];
    return [
      {
        ...row,
        ...copy,
        originalQuote: row.quote,
        url: '/en/economy/claims/#' + row.id,
      },
    ];
  });
}
