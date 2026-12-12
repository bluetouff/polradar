import translations from '../data/english-reading-notes.json';
import digital from '../data/english-digital.json';
import budgets from '../data/english-programme-budgets.json';

// Look up the exact wording. A changed passage must never inherit an old translation.
const copies: Record<string, string> = {
  ...translations,
  ...budgets,
  ...digital,
};
export function readingNote(original: string) {
  return Object.hasOwn(copies, original)
    ? { text: copies[original], lang: 'en' as const }
    : { text: original, lang: 'fr' as const };
}
