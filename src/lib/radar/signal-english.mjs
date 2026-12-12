export const englishTypes = {
  entree: 'Moved into the top two',
  sortie: 'Dropped out of the top two',
  ordre: 'Change in rank',
  variation: 'Change in support',
  liste: 'Top two vary by candidate list',
  duel: 'First recorded run-off matchup',
  convergence: 'Pollsters agree on the direction of change',
};
export const englishSymbols = {
  all: 'Always',
  mixed: 'Depends on the list',
  none: 'Never',
  unknown: 'Inconclusive',
  absent: 'Not tested',
};
export const englishSections = {
  carte: 'Top two',
  journal: 'Signal log',
  basculements: 'Rank changes',
  conditions: 'Candidate lists',
  instituts: 'Across pollsters',
  couverture: 'Coverage gaps',
};
const ordinal = new Intl.PluralRules('en-GB', { type: 'ordinal' });
const suffix = { one: 'st', two: 'nd', few: 'rd', other: 'th' };
export function englishRank(s) {
  if (s.rank != null) return s.rank + suffix[ordinal.select(s.rank)];
  if (s.topTwo == null) return 'rank unknown';
  return s.topTwo ? 'in the top two' : 'outside the top two';
}
export const englishChange = (value) =>
  (value > 0 ? '+' : '') + value.toLocaleString('en-GB') + ' pp';
