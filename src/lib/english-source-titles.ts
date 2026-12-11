import titles from '../data/english-source-titles.json';
import programmeTitles from '../data/english-programme-editions.json';

const translations: Record<string, string> = { ...programmeTitles, ...titles };

export function sourceTitle(original: string, language: 'en' | 'fr') {
  return language === 'en' && Object.hasOwn(translations, original)
    ? { text: translations[original], lang: 'en' as const }
    : { text: original, lang: 'fr' as const };
}
