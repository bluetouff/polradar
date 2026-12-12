import texts from '../data/english-poll-text.json';
import scenarios from '../data/english-poll-scenarios.json';
import type { Poll } from './data';

const families: Record<string, Record<string, string>> = texts;
const scenarioTitles: Record<string, string> = scenarios;
export function englishPollCopy(value: string, group: keyof typeof texts) {
  const dictionary = families[group];
  return Object.hasOwn(dictionary, value)
    ? { text: dictionary[value], language: 'en' }
    : { text: value, language: 'fr' };
}

export function englishPollChoice(name: string) {
  return name === 'Marine Le Pen ou Jordan Bardella'
    ? 'Marine Le Pen or Jordan Bardella'
    : name;
}

export function englishPollMargin(min: number, max: number) {
  if (min === max)
    return min + (min === 1 ? ' percentage point' : ' percentage points');
  return `${min} to ${max} percentage points`;
}

export function englishPollScenarioTitle(original: string) {
  return Object.hasOwn(scenarioTitles, original)
    ? scenarioTitles[original]
    : undefined;
}

export function englishPollScenario(poll: Poll) {
  const reviewed = englishPollScenarioTitle(poll.scenario);
  if (reviewed) return reviewed;
  const names = poll.results
    .map(({ name }) => englishPollChoice(name))
    .sort((a, b) => a.localeCompare(b, 'en'));
  const list =
    names.length > 4
      ? names.slice(0, 3).join(', ') + ' and ' + (names.length - 3) + ' others'
      : new Intl.ListFormat('en-GB').format(names);
  return (poll.round === 'premier' ? 'First round' : 'Run-off') + ' · ' + list;
}

export function englishPollScore(result: Poll['results'][number]) {
  const number = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 20 });
  if (result.below !== undefined)
    return 'Below ' + number.format(result.below) + '%';
  return result.percentage === null
    ? 'Not reported'
    : number.format(result.percentage) + '%';
}
