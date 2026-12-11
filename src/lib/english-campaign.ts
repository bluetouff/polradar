import { createHash } from 'node:crypto';
import translations from '../data/english-campaign-events.json';
import { electionRounds, events } from './data';

type Event = (typeof events)[number];
const dictionary: Record<
  string,
  { from: string; title: string; description: string }
> = translations;

export function englishCampaignEvent(event: Event) {
  if (!Object.hasOwn(dictionary, event.id)) return undefined;
  const { from, title, description } = dictionary[event.id];
  const fingerprint = createHash('sha256')
    .update(
      JSON.stringify([
        event.title,
        event.description,
        event.date,
        event.sources,
      ]),
    )
    .digest('hex');
  return from === fingerprint ? { title, description } : undefined;
}

export function englishCampaignPresentations() {
  return [
    ...events.filter((event) => event.kind === 'past'),
    ...electionRounds,
  ].flatMap((event) => {
    const copy = englishCampaignEvent(event);
    if (!copy) return [];
    return [
      {
        ...event,
        ...copy,
        url:
          event.kind === 'past'
            ? '/en/campaign/#' + event.id
            : '/en/election-calendar/',
      },
    ];
  });
}
