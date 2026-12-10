export const englishInheritance = {
  id: 'outil-economie-simulateurs-successions',
  title: 'French inheritance tax calculator',
  summary:
    'Estimate French inheritance tax on a child’s share from one parent and compare the documented proposals.',
  originalUrl: '/economie/simulateurs/successions/',
  url: '/en/simulators/inheritance-tax/',
  question: 'fiscalite-transmission-patrimoine',
};

export function isInheritanceCalculatorQuery(question) {
  return /^(?:(?:french|france['’]s) )?inheritance tax(?:es)?(?: calculator)?[?.!]?$/iu.test(
    question.trim().replace(/\s+/gu, ' '),
  );
}
