export type PieceVeille = { titre: string; url: string; passage: string };
export type Etat =
  'valable' | 'nuancer' | 'contredite' | 'actualisee' | 'indeterminee';
export type Cause =
  | 'enquete'
  | 'declaration'
  | 'programme'
  | 'correction'
  | 'methode'
  | 'periode'
  | 'vote'
  | 'document';
export type Niveau = 'verifier' | 'connaitre' | 'stable';
export interface Evenement {
  id: string;
  ref: string;
  date: string;
  nature: 'reconstitution' | 'document' | 'edition';
  edition?: string;
  methode?: string;
  limites?: string[];
  causes: Cause[];
  niveau: Niveau;
  etat: Etat;
  avant: string | null;
  apres: string;
  motif: string;
  pieces: PieceVeille[];
}
export interface Sujet {
  ref: string;
  domaine: 'radar' | 'programme';
  candidats: string[];
  question: string;
  url: string;
  date: string;
  etat: Etat;
  reponse: string;
  limites: string[];
  pieces: PieceVeille[];
  methode: string;
}
export interface Registre {
  version: 1;
  sourceCommit: string;
  asOf: string;
  sujets: Sujet[];
  evenements: Evenement[];
}
