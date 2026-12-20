import {
  englishPollScenario,
  englishPollChoice,
  englishPollScenarioTitle,
} from '../english-poll-labels';
import { englishPollRecordPath } from '../english-polls';
import { observations } from './data';
import { explorer, explorerEvents } from './explorer-data';
import { chronologyTitle } from './chronology-title';

const polls = new Map(observations.map((p) => [p.id, p]));
const records = new Map(
  explorer.rows.map((row) => [row.url, englishPollRecordPath(row.id)]),
);
export function englishRadarLink(url: string) {
  const path =
    records.get(url) ??
    url
      .replace('/radar/enquetes/', '/en/radar/surveys/')
      .replace('/radar/suivre/', '/en/radar/poll-history/');
  if (!path.startsWith('/en/')) throw Error('Missing English Radar link');
  return path;
}
// Preserve observation stamps across languages so switching language never
// turns previously read results into new ones on a shared local watchlist.
export const englishExplorer = {
  ...explorer,
  people: explorer.people.map((person) => ({
    ...person,
    name: englishPollChoice(person.name),
  })),
  rows: explorer.rows.map((row) => ({
    ...row,
    title:
      englishPollScenarioTitle(row.title) ??
      englishPollScenario(polls.get(row.id)!),
    url: englishRadarLink(row.url),
  })),
  pairs: explorer.pairs.map((pair) => ({
    ...pair,
    url: englishRadarLink(pair.url),
  })),
  changes: explorer.changes.map((change) => ({
    ...change,
    url: englishRadarLink(change.url),
  })),
  archives: explorer.archives.map((archive) => ({
    ...archive,
    url: '/en/radar/editions/' + archive.id + '/',
  })),
  events: explorerEvents((event) => chronologyTitle(event, 'en').text),
};
