export const searchKinds: Record<string, string> = {
  consultation: 'Réponse à une organisation',
  breve: 'Brève de campagne',
  question: 'Question de programme',
  mesure: 'Mesure',
  candidat: 'Candidat',
  theme: 'Thème',
  dossier: 'Dossier',
  source: 'Source',
  sondage: 'Sondage',
  evenement: 'Chronologie',
  vote: 'Scrutins et dossiers de vote',
  evolution: 'Évolution d’une proposition',
  agenda: 'Rendez-vous de campagne',
  verification: 'Déclaration chiffrée',
  repere: 'Repère institutionnel',
  droit: 'Droit en vigueur',
  territoire: 'Données locales',
  indicateur: 'Indicateur économique',
  simulateur: 'Simulateur',
};
export const englishSearchKinds: Record<string, string> = {
  consultation: 'Reply to an organisation',
  breve: 'Campaign brief',
  question: 'Policy question',
  mesure: 'Proposal',
  candidat: 'Candidate',
  theme: 'Topic',
  dossier: 'Dossier',
  source: 'Source',
  sondage: 'Poll',
  evenement: 'Timeline entry',
  vote: 'Roll calls and voting records',
  evolution: 'Programme change',
  agenda: 'Campaign event',
  verification: 'Documented claim',
  repere: 'Institutional guide',
  droit: 'Current law',
  territoire: 'Local data',
  indicateur: 'Economic indicator',
  simulateur: 'Calculator',
};
const icons: Record<string, string> = {
  consultation: 'exchange',
  breve: 'source',
  vote: 'vote',
  evolution: 'historique',
  agenda: 'map-pin',
  verification: 'exchange',
  sondage: 'sondages',
  evenement: 'clock',
  candidat: 'people',
  repere: 'institutions',
  droit: 'securite',
  territoire: 'map-pin',
  indicateur: 'markets',
  simulateur: 'fiscalite',
  source: 'source',
};
export function searchIcon(type: string, theme: string) {
  return type === 'mesure' ? theme : (icons[type] ?? 'layers');
}

export const withdrawnCandidacyLabel = 'Candidature retirée';

export function searchResultLabel(entry: {
  type: string;
  year?: string;
  author?: string;
  withdrawnOn?: string;
}) {
  const label =
    entry.type === 'candidat' && entry.withdrawnOn
      ? withdrawnCandidacyLabel
      : (searchKinds[entry.type] ?? entry.type);
  return [label, entry.author, entry.year].filter(Boolean).join(' · ');
}
