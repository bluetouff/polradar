import additionalTitles from '../data/english-source-labels.json' with { type: 'json' };
import titles from '../data/english-source-titles.json' with { type: 'json' };
import programmeTitles from '../data/english-programme-editions.json' with { type: 'json' };

const translations: Record<string, string> = {
  ...additionalTitles,
  ...programmeTitles,
  ...titles,
};

export function sourceTitle(original: string, language: 'en' | 'fr') {
  return language === 'en' && Object.hasOwn(translations, original)
    ? { text: translations[original], lang: 'en' as const }
    : { text: original, lang: 'fr' as const };
}
