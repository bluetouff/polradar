import notes from '../data/english-source-review-notes.json';

const reviewNotes: Record<string, string> = notes;
const checkMessages: Record<string, string> = {
  'Document accessible lors du relevé':
    'The document was accessible during the check.',
  'Document consulté lors de la revue.':
    'The document was consulted during the review.',
  'Document consulté et relu.': 'The document was consulted and reread.',
  'Vidéo disponible : métadonnées YouTube accessibles':
    'The video was available and its YouTube metadata was accessible.',
  'Passage modifié contrôlé dans la source.':
    'The amended passage was checked in the source.',
  'Réponse HTTP 404.': 'The server returned HTTP 404.',
  'Redirection HTTP 307 sans destination.':
    'The server returned an HTTP 307 redirect with no destination.',
  'Rendez-vous relu dans l’annonce officielle.':
    'The event was checked against the official announcement.',
};

export const englishSourceKinds: Record<string, string> = {
  campagne: 'Campaign document',
  parti: 'Party document',
  institution: 'Public institution',
  presse: 'Press',
  archive: 'Archive',
};

export function sourceWatchCopy(original: string, language: 'en' | 'fr') {
  if (language === 'fr') return { text: original, lang: 'fr' };
  const reviewed = Object.hasOwn(reviewNotes, original)
    ? reviewNotes[original]
    : Object.hasOwn(checkMessages, original)
      ? checkMessages[original]
      : undefined;
  return reviewed
    ? { text: reviewed, lang: 'en' }
    : { text: original, lang: 'fr' };
}
