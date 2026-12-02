import { householdSimulators } from './household-simulators.mjs';

const directoryPath = '/economie/simulateurs/';

function householdTool(id, searchTerms) {
  const simulator = householdSimulators.find((entry) => entry.id === id);
  if (!simulator) throw new Error(`Simulateur du quotidien absent : ${id}`);
  const { title, icon, summary } = simulator;
  return {
    id,
    title,
    icon,
    summary,
    searchTerms,
    href: directoryPath + id + '/',
  };
}

export const everydayToolGroups = [
  {
    id: 'revenus',
    label: 'Vérifier ma paie et mes impôts',
    tools: [
      householdTool('smic', 'calculer mon smic net mensuel'),
      {
        id: 'csg',
        title: 'CSG sur le salaire',
        summary:
          'Calculer la contribution sociale généralisée sur un salaire brut mensuel, avec l’assiette et la part déductible.',
        icon: 'fiscalite',
        href: directoryPath + '#calculer-csg',
        searchTerms: 'calculer la CSG sur ma paie, bulletin de salaire',
      },
      householdTool('temps-de-travail', 'calculer mes heures de travail'),
      householdTool('impot-sur-le-revenu', 'combien vais-je payer d’impôts'),
    ],
  },
  {
    id: 'depenses',
    label: 'Prévoir mon budget logement et transport',
    tools: [
      {
        id: 'electricite',
        title: 'Taxes sur l’électricité',
        summary:
          'Mesurer l’effet de la TVA et de l’accise sur votre facture d’électricité.',
        icon: 'climat',
        href: directoryPath + 'electricite/',
        searchTerms: 'calculer les taxes sur ma consommation de courant en kWh',
      },
      householdTool('loyers', 'calculer la hausse de mon loyer'),
      householdTool(
        'premier-achat-immobilier',
        'estimer les frais de notaire pour mon premier logement',
      ),
      householdTool('carburants', 'combien coûte mon plein d’essence'),
      householdTool(
        'abonnement-transports',
        'remboursement employeur abonnement transports en commun',
      ),
    ],
  },
  {
    id: 'famille',
    label: 'Évaluer mes frais de garde et de santé',
    tools: [
      householdTool('creche', 'combien coûte la garde de mon enfant en crèche'),
      householdTool(
        'allocations-familiales',
        'ai-je droit aux aides de la Caf pour mes enfants',
      ),
      householdTool(
        'consultation-medicale',
        'combien rembourse la sécurité sociale chez le médecin',
      ),
    ],
  },
  {
    id: 'avenir',
    label: 'Préparer ma retraite ou une succession',
    tools: [
      {
        id: 'retraite',
        title: 'Retraite par génération',
        summary:
          'Comparer l’âge de départ, les trimestres et le taux plein dans le régime général.',
        icon: 'retraites',
        href: directoryPath + '#sim-retraite',
        searchTerms:
          'à quel âge puis-je partir à la retraite selon mon année de naissance',
      },
      householdTool('successions', 'calculer les droits sur mon héritage'),
    ],
  },
];

export const everydayTools = everydayToolGroups.flatMap(({ tools }) => tools);
