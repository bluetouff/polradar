export const coalitionProjectSource =
  'ecologistes-projet-protocole-lfi-20261130';
export const coalitionProjectDossiers = ['melenchon', 'tondelier'];
export const coalitionProjectLabel =
  'Projet de coalition LFI et Les Écologistes';
export const coalitionProjectStatus =
  'Texte commun soumis au vote des adhérents écologistes du 10 au 13 décembre 2026 et approuvé par 67 % des suffrages exprimés.';

export function isCoalitionProjectMeasure(measure: {
  scope: string;
  sourceRefs: readonly { sourceId: string }[];
}) {
  return (
    measure.scope === 'parti' &&
    measure.sourceRefs.some(
      ({ sourceId }) => sourceId === coalitionProjectSource,
    )
  );
}
