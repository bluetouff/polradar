import { englishPollScenario, englishPollChoice } from '../english-poll-labels';
import { englishPollRecordPath } from '../english-polls';
import { observations } from './data';
import { explorer, explorerEvents } from './explorer-data';
import { chronologyTitle } from './chronology-title';

const polls = new Map(observations.map((p) => [p.id, p]));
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
    title: englishPollScenario(polls.get(row.id)!),
    url: englishPollRecordPath(row.id),
  })),
  pairs: explorer.pairs.map((pair) => ({
    ...pair,
    url: pair.url.replace('/radar/enquetes/', '/en/radar/surveys/'),
  })),
  changes: explorer.changes.map((change) => ({
    ...change,
    url: change.url.replace('/radar/suivre/', '/en/radar/poll-history/'),
  })),
  archives: explorer.archives.map((archive) => ({
    ...archive,
    url: '/en/radar/editions/' + archive.id + '/',
  })),
  events: explorerEvents((event) => chronologyTitle(event, 'en').text),
};
