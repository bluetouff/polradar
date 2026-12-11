export interface ChangeState {
  fields: { label: string; text: string; lang?: 'en' | 'fr' }[];
  sources: {
    label: string;
    url: string;
    locator?: string;
    lang?: 'en' | 'fr';
  }[];
}
export interface Change {
  id: string;
  day: string;
  at: string | null;
  candidate: string;
  themes: string[];
  author: string | null;
  kind: 'mesure' | 'agenda' | 'vote' | 'evolution';
  label: string;
  title: string;
  context: string;
  titleLang?: 'en' | 'fr';
  contextLang?: 'en' | 'fr';
  href: string;
  before: ChangeState | null;
  after: ChangeState | null;
}
const format = (locale: string, timeStyle?: 'short') =>
  new Intl.DateTimeFormat(locale, {
    timeZone: 'Europe/Paris',
    dateStyle: 'medium',
    timeStyle,
  });

const formats = {
  fr: { dateTime: format('fr-FR', 'short'), day: format('fr-FR') },
  en: { dateTime: format('en-GB', 'short'), day: format('en-GB') },
};

export function detailDate(row: Change, language: 'fr' | 'en' = 'fr') {
  const { dateTime, day } = formats[language];
  return row.at
    ? dateTime.format(new Date(row.at)) + ' · Paris'
    : day.format(new Date(row.day + 'T12:00:00Z')) +
        (language === 'en' ? ' · time not recorded' : ' · heure non consignée');
}
