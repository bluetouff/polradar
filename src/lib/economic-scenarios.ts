export const economicScenariosPath = '/economie/scenarios/';

export const economicScenarios = [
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
