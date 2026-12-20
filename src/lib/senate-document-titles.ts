import translations from '../data/english-senate-documents.json';

const reviewed: Record<string, { source: string; title: string }> =
  translations;

export function senateDocumentTitle(id: string, original: string) {
  const text = reviewed[id];
  return text?.source === original ? text.title : undefined;
}

const englishTypes = new Map([
  ['proposition de loi', 'Member’s bill'],
  [
    'proposition de loi constitutionnelle',
    'Member’s constitutional amendment bill',
  ],
  ['proposition de loi organique', 'Member’s organic bill'],
  [
    "proposition de loi en application de l'article 11",
    'Member’s bill under Article 11 of the Constitution',
  ],
  [
    'modification réglement Sénat',
    'Proposed change to the Senate’s Rules of Procedure',
  ],
  ["commission d'enquête", 'Proposal to set up a committee of inquiry'],
  ['motion référendaire', 'Referendum motion'],
  ['résolution européenne', 'Draft European resolution'],
  [
    "résolution en application de l'article 34-1",
    'Draft resolution under Article 34-1 of the Constitution',
  ],
  ['Avis', 'Opinion'],
  ['Rapport', 'Report'],
  ["Rapport d'information", 'Information report'],
  [
    "Rapport de groupe interparlementaire d'amitié",
    'Interparliamentary friendship group report',
  ],
]);

export function englishSenateDocumentType(original: string) {
  return englishTypes.get(original);
}
