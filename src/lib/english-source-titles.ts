import titles from '../data/english-source-titles.json';

const translations: Record<string, string> = titles;

export function sourceTitle(original: string, language: 'en' | 'fr') {
  return language === 'en' && Object.hasOwn(translations, original)
    ? { text: translations[original], lang: 'en' as const }
    : { text: original, lang: 'fr' as const };
}
