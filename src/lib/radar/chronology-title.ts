import { events as campaignEvents } from '../data';
import { archiveText } from '../english-radar-archives';
import { englishCampaignEvent } from '../english-campaign';
import { agenda } from '../visual-data';
import agendaCopy from '../../data/english-agenda.json';
const dictionary: Record<string, string> = agendaCopy;
const campaignById = new Map(campaignEvents.map((event) => [event.id, event]));
const meetingsById = new Map(
  agenda.events.map((meeting) => [meeting.id, meeting]),
);
const citiesById = new Map(agenda.cities.map((city) => [city.id, city.name]));
export function chronologyTitle(
  { id, title }: { id: string; title: string },
  language: 'en' | 'fr',
) {
  const english = language === 'en';
  if (english) {
    const event = campaignById.get(id);
    if (event?.title === title) {
      const copy = englishCampaignEvent(event);
      if (copy) return { text: copy.title, language: 'en' };
    }
    const meeting = meetingsById.get(id);
    if (meeting && Object.hasOwn(dictionary, meeting.title)) {
      const city = meeting.city ? citiesById.get(meeting.city) : undefined;
      const location = city ? ' · ' + city : '';
      if (title === meeting.title + location) {
        return { text: dictionary[meeting.title] + location, language: 'en' };
      }
    }
    if (Object.hasOwn(dictionary, title))
      return { text: dictionary[title], language: 'en' };
  }
  return archiveText(title, language);
}
