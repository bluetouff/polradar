export const englishSearchPath = '/en/search/';
export const englishRetirementPath = '/en/compare/retirement-age/';
export const englishEvolutionPath = '/en/evolution/';
export const englishMethodPath = '/en/method/';

export const retirementComparisonQuestion =
  'What retirement age do Marine Le Pen and Gabriel Attal propose?';
export const nuclearQuestion = 'What do candidates propose on nuclear policy?';
export const nuclearPowerQuestion = 'What are the proposals on nuclear power?';
export const nuclearDeterrenceQuestion =
  'What are the proposals on nuclear deterrence?';

export function englishQuestionPath(question, { revision, search, ask } = {}) {
  const values = new URLSearchParams({ 'q-local': question });
  if (revision) values.set('revision', revision);
  if (search) values.set('mode', 'recherche');
  return (ask ? '/en/ask/' : englishSearchPath) + '#' + values.toString();
}
