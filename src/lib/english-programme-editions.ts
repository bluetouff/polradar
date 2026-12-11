import titles from '../data/english-programme-editions.json';
import { measures } from './data';
import { englishPolicyDetail } from './english';
import { sourceTitle } from './english-source-titles';

const translations: Record<string, string> = titles;
const reviewed = new Map<string, Set<string>>();
for (const measure of measures) {
  const detail = englishPolicyDetail(measure);
  if (!detail) continue;
  const copies = reviewed.get(measure.edition) ?? new Set<string>();
  copies.add(detail.edition);
  reviewed.set(measure.edition, copies);
}

export function programmeEdition(original: string, language: 'en' | 'fr') {
  if (language === 'en') {
    if (Object.hasOwn(translations, original))
      return { text: translations[original], lang: 'en' as const };
    const copies = reviewed.get(original);
    if (copies?.size === 1)
      return { text: [...copies][0], lang: 'en' as const };
  }
  return sourceTitle(original, language);
}
