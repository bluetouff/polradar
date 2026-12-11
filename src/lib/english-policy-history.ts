import notes from '../data/english-policy-revision-notes.json';

const dictionary: Record<string, string> = notes;
export const englishVersionKinds = {
  import: 'Initial import',
  enrichissement: 'Editorial clarification',
  correction: 'Editorial correction',
  programme: 'Programme change',
} as const;

export function policyRevisionNote(original: string, language: 'en' | 'fr') {
  return language === 'en' && Object.hasOwn(dictionary, original)
    ? { text: dictionary[original], lang: 'en' as const }
    : { text: original, lang: 'fr' as const };
}
