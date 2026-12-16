import type { Etat, Niveau, Cause } from './contrat';
export const avis: Record<Etat, string> = {
  valable: 'Toujours valable',
  nuancer: 'À nuancer',
  contredite: 'Affirmation contredite',
  actualisee: 'Formulation actualisée',
  indeterminee: 'Impossible de trancher',
};
export const priorites: Record<Niveau, string> = {
  verifier: 'À vérifier',
  connaitre: 'À connaître',
  stable: 'Sans incidence',
};
export const origines: Record<Cause, string> = {
  enquete: 'Nouvelle enquête',
  declaration: 'Déclaration',
  programme: 'Programme',
  correction: 'Correction',
  methode: 'Méthode',
  periode: 'Sortie de période',
  vote: 'Vote',
  document: 'Document',
};
