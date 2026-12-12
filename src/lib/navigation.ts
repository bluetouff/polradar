export const groups = [
  {
    id: 'programmes',
    name: 'Programmes',
    icon: 'mesures',
    links: [
      ['/recherche/', 'Rechercher des documents', 'search'],
      ['/demander/', 'Poser une question', 'search'],
      ['/comparer/', 'Comparer les programmes', 'exchange'],
      ['/questions/', 'Toutes les questions', 'layers'],
      ['/mesures/', 'Propositions', 'mesures'],
      ['/themes/', 'Thèmes', 'layers'],
      ['/comparer/retraites/', 'Retraites et droit en vigueur', 'retraites'],
      ['/numerique/', 'Propositions sur le numérique', 'layers'],
      ['/numerique/comparer/', 'Comparatif numérique', 'exchange'],
      ['/numerique/liberte-expression/', 'Liberté d’expression', 'microphone'],
      [
        '/numerique/ce-qui-changerait/',
        'Numérique et droit en vigueur',
        'chiffrement',
      ],
      ['/divergences/', 'Carte des divergences', 'exchange'],
    ],
  },
  {
    id: 'candidats',
    name: 'Candidats',
    icon: 'people',
    links: [
      ['/candidats/', 'Fiches des candidats', 'people'],
      ['/patrimoine/', 'Patrimoine déclaré', 'source'],
      ['/echiquier/', 'Échiquier politique', 'sondages'],
      ['/votes/', 'Propositions et votes passés', 'vote'],
      ['/votes/recherche/', 'Rechercher les votes au Parlement', 'search'],
      ['/evolution/', 'Évolution des propositions', 'historique'],
      ['/suivi/', 'Mon suivi', 'suivi'],
    ],
  },
  {
    id: 'campagne',
    name: 'Campagne',
    icon: 'historique',
    links: [
      ['/breves/', 'Brèves de campagne', 'source'],
      ['/debats/', 'Débats et entretiens', 'microphone'],
      ['/consultations/', 'Réponses aux organisations', 'exchange'],
      ['/campagne/', 'Chronologie', 'historique'],
      ['/agenda/', 'Carte des rendez-vous', 'map-pin'],
      ['/argent-des-campagnes/', 'Argent des campagnes', 'euro'],
      ['/reperes/', 'Calendrier électoral', 'clock'],
      ['/communes/', 'Résultats par commune', 'institutions'],
      ['/territoires/', 'Les chiffres de ma commune', 'map-pin'],
    ],
  },
  {
    id: 'donnees',
    name: 'Données',
    icon: 'sondages',
    links: [
      ['/donnees/', 'Données ouvertes', 'donnees'],
      ['/studio/', 'Studio graphique', 'sondages'],
      ['/statistiques/', 'Le corpus en chiffres', 'donnees'],
      ['/mcp/statistiques/', 'Activité du serveur MCP', 'sondages'],
      ['/mises-a-jour/', 'Mises à jour', 'clock'],
      ['/economie/', 'Indicateurs économiques', 'markets'],
      ['/economie/simulateurs/', 'Mon quotidien', 'fiscalite'],
      [
        '/economie/simulateurs/#outils-de-calcul',
        'Outils de calcul du quotidien',
        'fiscalite',
      ],
      [
        '/economie/finances-publiques/',
        'Comptes publics de référence',
        'fiscalite',
      ],
      ['/economie/declarations/', 'Déclarations et chiffres publics', 'source'],
      ['/sondages/', 'Sondages', 'sondages'],
      ['/radar/', 'Le Radar', 'sondages'],
      ['/sondages/comparer/', 'Comparer les scénarios de sondage', 'exchange'],
      ['/sondages/notices/', 'Notices officielles des sondages', 'source'],
      ['/sondages/enquetes/', 'Autres enquêtes de campagne', 'sondages'],
      ['/marches-predictifs/', 'Marchés prédictifs', 'markets'],
      ['/temps-de-parole/', 'Temps de parole', 'microphone'],
      ['/budget-programmes/', 'Budgets des programmes', 'euro'],
      [
        '/economie/simulateur-budgetaire/',
        'Simulateur des finances publiques',
        'fiscalite',
      ],
      ['/financements/', 'Carte des financements', 'exchange'],
    ],
  },
  {
    id: 'projet',
    name: 'Projet',
    icon: 'source',
    links: [
      ['/presse/', 'Espace presse et partenariats', 'microphone'],
      ['/dossiers/', 'Décryptages', 'source'],
      ['/veille/', 'Veille quotidienne', 'veille'],
      ['/sources/', 'Catalogue des sources', 'source'],
      ['/mcp/', 'Serveur MCP', 'layers'],
      ['/mcp/documentation/', 'Documentation MCP', 'layers'],
      ['/api/', 'API publique', 'donnees'],
      ['/historique/', 'Historique du corpus', 'historique'],
      ['/methode/', 'Méthode', 'check'],
      ['/licences/', 'Licences et crédits', 'source'],
      ['/credits-photos/', 'Crédits photos', 'source'],
      ['/mentions/', 'Mentions légales', 'source'],
      ['/mentions/confidentialite/', 'Confidentialité', 'source'],
      ['/transparence/', 'À propos de Polradar', 'institutions'],
      ['/rss.xml', 'Flux RSS', 'source'],
      ['/en/', 'English', 'source'],
    ],
  },
];

const entries = groups
  .flatMap((group) => group.links.map(([url]) => ({ url, group: group.id })))
  .sort((a, b) => b.url.length - a.url.length);

export function navigationFor(path: string, section: string) {
  const entry =
    entries.find(({ url }) => path.startsWith(url)) ??
    entries.find(({ url }) => url === section);
  return {
    current: entry?.url ?? section,
    desk:
      entry?.group ??
      (path.startsWith('/engagements/') ? 'programmes' : 'projet'),
  };
}

export const primaryNavigation = [
  {
    url: '/candidats/',
    label: 'Candidats et programmes',
    sections: [
      '/candidats/',
      '/patrimoine/',
      '/echiquier/',
      '/evolution/',
      '/comparer/',
      '/questions/',
      '/mesures/',
      '/themes/',
      '/numerique/',
      '/divergences/',
      '/engagements/',
      '/budget-programmes/',
      '/financements/',
    ],
  },
  {
    url: '/sondages/',
    label: 'Sondages',
    sections: ['/sondages/', '/marches-predictifs/'],
  },
  { url: '/radar/', label: 'Le Radar', sections: ['/radar/'] },
  {
    url: '/breves/',
    label: 'Campagne',
    sections: [
      '/breves/',
      '/campagne/',
      '/consultations/',
      '/agenda/',
      '/reperes/',
      '/argent-des-campagnes/',
      '/temps-de-parole/',
    ],
  },
  {
    url: '/votes/',
    label: 'Votes et faits',
    sections: ['/votes/', '/economie/declarations/', '/dossiers/'],
  },
  { url: '/suivi/', label: 'Mon suivi', sections: ['/suivi/'] },
];

export const mobileNavigation = [
  { url: '/radar/', label: 'Le Radar', icon: 'sondages' },
  { url: '/recherche/', label: 'Recherche', icon: 'search' },
  { url: '/comparer/', label: 'Comparer', icon: 'columns' },
  { url: '/suivi/', label: 'Mon suivi', icon: 'bookmark' },
];

export const frontNavigation = [
  { url: '/', label: 'À la une' },
  { url: '/candidats/', label: 'Candidats' },
  { url: '/comparer/', label: 'Comparer les programmes' },
  { url: '/sondages/', label: 'Sondages' },
  { url: '/radar/', label: 'Le Radar' },
  { url: '/votes/', label: 'Votes' },
  { url: '/territoires/', label: 'Ma commune' },
];
export const frontShortcuts = [
  { url: '/rubriques/', label: 'Explorer', icon: 'sections' },
  { url: '/comparer/', label: 'Comparer', icon: 'columns' },
  { url: '/sondages/', label: 'Sondages', icon: 'bars' },
  { url: '/suivi/', label: 'Mon suivi', icon: 'bookmark' },
];
