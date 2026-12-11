import translations from '../data/english-senate-documents.json';

const reviewed: Record<string, { source: string; title: string }> =
  translations;

export function senateDocumentTitle(id: string, original: string) {
  const text = reviewed[id];
  return text?.source === original ? text.title : undefined;
}
