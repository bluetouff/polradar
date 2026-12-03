export const economicScenariosPath = '/economie/scenarios/';

export const economicScenarios = [
  {
    id: 'dette',
    label: 'Dette publique',
    href: '/economie/scenarios/dette/',
    summary:
      'Comparez dix ans de dette selon la croissance, les taux et le solde primaire.',
  },
  {
    id: 'impot-revenu',
    label: 'Impôt sur le revenu',
    href: '/economie/scenarios/impot-revenu/',
    summary:
      'Mesurez l’effet d’un gel ou d’une indexation du barème sur un même revenu imposable.',
  },
  {
    id: 'solde-public',
    label: 'Recettes et dépenses publiques',
    href: '/economie/simulateur-budgetaire/',
    summary:
      'Comparez l’effet de deux variations de recettes et de dépenses sur le solde public.',
  },
  {
    id: 'electricite',
    label: 'Électricité',
    href: '/economie/simulateurs/electricite/',
    summary: 'Testez trois mesures fiscales sur votre consommation.',
  },
  {
    id: 'csg',
    label: 'CSG sur les salaires',
    href: '/economie/scenarios/csg/',
    summary:
      'Comparez le gain avant impôt et la variation du revenu imposable.',
  },
  {
    id: 'retraites',
    label: 'Retraites',
    href: '/comparer/retraites/',
    summary: 'Comparez les âges et les trimestres par génération.',
  },
] as const;
