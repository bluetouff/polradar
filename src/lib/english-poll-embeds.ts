import { polls } from './data';
import { englishPollObservation, englishPollRecordPath } from './english-polls';
import { englishGraphic } from './english-studio';
import { pollEmbeds } from './poll-graphic.mjs';

export const englishPollEmbeds = pollEmbeds(polls);
export const englishPollEmbedPath = (id: string) =>
  '/en/polls/embed/' + id + '/';
export const englishPollChartPath = (kind: 'series' | 'waves', id: string) =>
  '/en/polls/charts/' + kind + '/' + id + '.svg';
export function englishPollGraphic(id: string) {
  return englishGraphic(englishPollObservation(id), englishPollRecordPath(id));
}
