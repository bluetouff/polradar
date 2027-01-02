import { engagements, measures } from './data';
import { measurePreviews } from './measure-previews';

export const currentDossiers = engagements.filter(
  ({ scope }) => scope !== 'archive',
);
const parents = new Map(currentDossiers.map((row) => [row.id, row.candidate]));
// Use the actual parent of each reviewed version, never a shared topic or author.
export const dossierCharts = Map.groupBy(
  measures.filter(
    (row) =>
      parents.get(row.parentId) === row.candidate &&
      measurePreviews.has('mesure-' + row.id),
  ),
  (row) => row.parentId,
);
export const illustratedDossiers = currentDossiers.filter(({ id }) =>
  dossierCharts.has(id),
);

export function dossierBase(language: 'fr' | 'en', chartsOnly = false) {
  return language === 'en'
    ? '/en/policy-dossiers/' + (chartsOnly ? 'with-charts/' : '')
    : '/engagements/' + (chartsOnly ? 'avec-graphique/' : '');
}
