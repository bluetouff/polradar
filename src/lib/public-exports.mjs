// Ces chemins désignent uniquement des fichiers publics construits par Polradar.
const datasets = [
  {
    id: 'corpus',
    title: 'Corpus de campagne',
    path: '/api/corpus.json',
    description: 'Propositions, candidatures, sources et versions',
    unit: 'Une fiche par identifiant. Chaque révision est un instantané distinct.',
    provenance:
      'Programmes, entretiens et publications référencés par les fiches.',
    limits:
      'Le champ scope distingue campagne, parti, orientation et archive. Une position de parti garde son auteur collectif.',
    fields: ['candidates', 'sources', 'measures', 'versions', 'polls'],
  },
  {
    id: 'dossiers',
    title: 'Votes et évolutions',
    path: '/api/dossiers.json',
    description: 'Votes nominatifs et évolutions documentées',
    unit: 'Un dossier relie des faits à des références nominatives.',
    provenance: 'Scrutins publics et versions datées de propositions.',
    limits:
      'Le lien traite d’un objet précis. Un vote sur un texte ne résume pas une position sur tout un thème.',
    fields: ['versionDocuments', 'questions', 'votes', 'evolutions'],
  },
  {
    id: 'relations-documentaires',
    title: 'Relations entre les pièces du corpus',
    path: '/api/relations-documentaires.json',
    description:
      'Versions liées à un état précédent, un scrutin, une règle ou un montant',
    unit: 'Une relation qualifiée entre une version et une pièce identifiée.',
    provenance:
      'Versions des fiches, scrutins nominatifs, comparatifs juridiques et chiffrages relus.',
    limits:
      'Chaque rapprochement conserve son périmètre. Une comparaison juridique ne vaut pas constat d’application. La date dépend de la relation.',
    fields: ['sourceCommit', 'edition', 'relations'],
  },
  {
    id: 'radar',
    title: 'Le Radar',
    path: '/api/radar/v1.json',
    description:
      'Sondages comparables, chronologie, préoccupations et évolutions documentées',
    unit: 'Intentions exprimées en pourcentage, écarts en points et durées publiées en secondes.',
    provenance:
      'Registres de Polradar, notices originales de sondage, Arcom et documents de campagne.',
    limits:
      'Les résultats dépendent du périmètre, de la date d’arrêt et de la méthode. Les conditions propres aux données de tiers restent applicables.',
    fields: [
      'sourceCommit',
      'methodVersion',
      'asOf',
      'series',
      'pairs',
      'chronology',
      'priorities',
      'media',
      'archives',
    ],
  },
  {
    id: 'territoires',
    title: 'Données communales',
    path: '/api/territoires.json',
    description: 'Logement social et accès aux généralistes',
    unit: 'Une observation par code Insee et par dispositif.',
    provenance:
      'Inventaire SRU et accessibilité potentielle localisée de la Drees.',
    limits:
      'Les millésimes, champs géographiques et unités diffèrent selon l’indicateur.',
    fields: ['names', 'sru', 'apl', 'definitions'],
  },
  {
    id: 'economie',
    title: 'Indicateurs économiques',
    path: '/api/economie.json',
    description: 'Séries économiques et déclarations examinées',
    unit: 'Une observation datée par série, avec son unité.',
    provenance: 'Producteurs indiqués dans chaque série et sa source.',
    limits:
      'Une révision statistique peut modifier une période ancienne. Lire le millésime et la définition.',
    fields: ['series', 'collectedAt', 'statements'],
  },
  {
    id: 'budgets',
    title: 'Budgets des programmes',
    path: '/api/budgets-programmes.json',
    description: 'Chiffrages et montants déclarés',
    unit: 'Un montant annoncé avec son horizon et sa source.',
    provenance: 'Documents de campagne et publications budgétaires attribués.',
    limits:
      'Un montant annuel et un total pluriannuel ne s’additionnent pas. Une valeur absente reste inconnue.',
    fields: ['entries', 'sources'],
  },
  {
    id: 'simulation-budgetaire',
    title: 'Calcul des scénarios de finances publiques',
    path: '/api/simulation-budgetaire.json',
    description: 'Comptes de référence et exemples de calcul',
    unit: 'Variations en points de PIB et résultats en pourcentage du PIB.',
    provenance: 'Comptes nationaux annuels de l’Insee et calcul Polradar.',
    limits:
      'Les variations illustrent des hypothèses à PIB constant. Les montants de campagne sont documentés séparément.',
    fields: ['version', 'sourceCommit', 'items'],
  },
  {
    id: 'scenarios-economiques',
    title: 'Scénarios économiques des ménages',
    path: '/api/scenarios-economiques.json',
    description:
      'Références, profils et calculs pour l’électricité, la CSG et les retraites',
    unit: 'Centimes, kWh et pourcentages de transmission. Âges en mois et durées en trimestres.',
    provenance:
      'CRE, Service Public, droit en vigueur, documents de campagne et calcul Polradar.',
    limits:
      'Les hypothèses illustrent des effets mécaniques et des chiffrages annoncés distincts. Les paramètres et catégories de chaque simulation sont publiés.',
    fields: ['version', 'sourceCommit', 'electricite', 'csg', 'retraites'],
  },
  {
    id: 'debats',
    title: 'Débats et entretiens',
    path: '/api/debats.json',
    description: 'Interventions reliées à une fiche et à un passage source',
    unit: 'Un passage de prise de parole lié à une version précise.',
    provenance: 'Relectures de débats et entretiens catalogués dans le corpus.',
    limits:
      'Les entrées décrivent les passages relevés. La date indique l’intervention ou la publication selon le champ dateType.',
    fields: ['version', 'sourceCommit', 'items'],
  },
  {
    id: 'agenda',
    title: 'Agenda de campagne',
    path: '/api/agenda.json',
    description: 'Réunions de campagne et dates annoncées de la présidentielle',
    unit: 'Un rendez-vous de campagne ou un tour du scrutin.',
    provenance:
      'Organisateurs des rendez-vous et calendrier électoral annoncé par le gouvernement.',
    limits:
      'Une invitation établit la programmation. La participation effective exige une source distincte.',
    fields: [
      'events',
      'cities',
      'sourceChecks',
      'electionRounds',
      'electionMediaRules',
    ],
  },
  {
    id: 'marches',
    title: 'Marchés prédictifs',
    path: '/api/marches-predictifs.json',
    description: 'Prix observés sur les contrats suivis',
    unit: 'Une observation horodatée par contrat et par opérateur.',
    provenance:
      'Opérateur, question du contrat et horodatage associés à l’observation.',
    limits:
      'Le prix varie avec les échanges et dépend des règles du contrat. Les droits des opérateurs s’appliquent aux données sources.',
    fields: ['providers'],
  },
  {
    id: 'documents',
    title: 'Documents et passages',
    path: '/api/documents.json',
    description: 'Registre documentaire et passages cités dans les fiches',
    unit: 'Une référence avec ses usages, dates et repères.',
    provenance:
      'Catalogue de Polradar et pièces référencées dans les propositions.',
    limits:
      'Un titre ou un lien seul ne permet pas de conclure qu’un programme a été intégralement dépouillé.',
    fields: ['documents', 'coverageUnit'],
  },
  {
    id: 'notices-sondages',
    title: 'Notices et enquêtes documentées',
    path: '/api/notices-sondages.json',
    description:
      'Inventaire de la Commission des sondages et enquêtes avec résultats paginés',
    unit: 'Une notice du registre dans notices, une enquête documentée dans specialStudies.',
    provenance:
      'Notices publiques de la Commission des sondages et rapports des instituts.',
    limits:
      'L’état de lecture des notices relève du registre. Les fiches sans numéro de notice citent le rapport de l’institut et ses pages physiques.',
    fields: ['checkedAt', 'lastSuccessAt', 'notices', 'specialStudies'],
  },
  {
    id: 'qualite-documentaire',
    title: 'Couverture et fraîcheur du corpus',
    path: '/api/qualite-documentaire.json',
    description:
      'Couverture des notices, des scrutins et des sources, par édition',
    unit: 'Un relevé de couverture pour le commit de publication.',
    provenance:
      'Corpus validé, registres institutionnels et journal des collectes de Polradar.',
    limits:
      'Les comptes de couverture portent sur les registres consultés. Les dates du contrôle et celles des données restent distinctes.',
    fields: [
      'sourceCommit',
      'corpusUpdated',
      'candidates',
      'measures',
      'sources',
      'reviewed',
      'polls',
      'parliament',
      'collections',
    ],
  },
  {
    id: 'scenarios-sondages',
    title: 'Comparabilité des scénarios de sondage',
    path: '/api/scenarios-sondages.json',
    description:
      'Listes de candidats testés, comparaisons relues et tests rétrospectifs',
    unit: 'Une hypothèse par tour et liste de candidats, avec ses terrains et instituts.',
    provenance:
      'Tables des résultats et bases des notices publiées par la Commission.',
    limits:
      'Les moyennes portent sur les hypothèses contrôlées. La dispersion publiée est celle des valeurs observées.',
    fields: ['sourceCommit', 'windowDays', 'matrix', 'comparisons', 'backtest'],
  },
  {
    id: 'registre-assemblee',
    title: 'Scrutins de l’Assemblée nationale',
    path: '/api/parlement/assemblee.json',
    description:
      'Scrutins avec une position ou une mise au point nominative documentée',
    unit: 'Un scrutin, avec les positions enregistrées et les éventuelles mises au point.',
    provenance:
      'Archives des XVe, XVIe et XVIIe législatures de l’Assemblée nationale. Le périmètre de chaque édition figure dans sources.',
    limits:
      'Le registre porte sur les personnes et mandats identifiés. Une absence de position enregistrée ne permet pas de déduire une absence en séance.',
    fields: ['scrutins', 'personnes', 'mandats'],
  },
  {
    id: 'recherche-parlementaire',
    title: 'Index parlementaire',
    path: '/api/parlement/recherche.json',
    description:
      'Recherche transversale des scrutins, dépôts, rapports et interventions',
    unit: 'Un acte par identifiant, avec les mentions documentées et le lien institutionnel.',
    provenance:
      'Assemblée nationale, Sénat et Parlement européen. Les répertoires par institution en détaillent les périmètres.',
    limits:
      'Les actes indexés et les scrutins avec une position individuelle sont deux décomptes distincts.',
    fields: ['version', 'empreinte', 'candidats', 'themes', 'actes'],
  },
  {
    id: 'registre-senat',
    title: 'Scrutins du Sénat',
    path: '/api/parlement/archives/senat.json',
    description: 'Votes nominatifs documentés dans les sessions retenues',
    unit: 'Un scrutin avec ses positions, ses éventuelles corrections et son lien institutionnel.',
    provenance: 'Sénat, archives DOSLEG et annuaire des mandats et groupes.',
    limits:
      'Trois sessions ont été examinées. Un sénateur absent des listes nominatives ne reçoit aucune position déduite.',
    fields: [
      'consultation',
      'droits',
      'periodesExaminees',
      'lots',
      'personnes',
      'scrutins',
    ],
  },
  {
    id: 'textes-senat',
    title: 'Propositions de loi, résolutions et rapports du Sénat',
    path: '/api/parlement/textes-senat.json',
    description:
      'Textes parlementaires et rôles de signature établis par DOSLEG',
    unit: 'Un document relié aux signatures nominatives de la sélection.',
    provenance: 'Sénat, base DOSLEG et liens vers les dépôts ou rapports.',
    limits:
      'La date de dépôt, la qualité de signataire et le type de document précisent le rôle tenu. Le lien vers le dépôt permet de lire le texte signé.',
    fields: ['documents'],
  },
  {
    id: 'registre-parlement-europeen',
    title: 'Votes du Parlement européen',
    path: '/api/parlement/archives/parlement-europeen.json',
    description:
      'Décisions mises aux voix par appel nominal dans les séances examinées',
    unit: 'Une décision avec une mention nominative, sa séance et son relevé.',
    provenance: 'Parlement européen, portail Open Data et fiches de mandat.',
    limits:
      'Les séances sont énumérées avec le nombre de décisions examinées. Une séance peut ne comporter aucune mention du député suivi.',
    fields: [
      'consultation',
      'droits',
      'periodesExaminees',
      'lots',
      'personnes',
      'scrutins',
    ],
  },
  {
    id: 'breves',
    title: 'Brèves de campagne',
    path: '/api/documentation/breves.json',
    description: 'Publications éditoriales et signalements documentés',
    unit: 'Une brève datée, reliée au fait d’origine.',
    provenance: 'Rédaction Polradar et publications citées pour chaque fait.',
    limits:
      'La publication sur Polradar, la date documentaire et la date de l’événement sont distinctes. evenement vaut null si la date du fait n’est pas établie.',
    fields: ['items'],
  },
  {
    id: 'droit',
    title: 'Droit en vigueur',
    path: '/api/documentation/droit.json',
    description: 'Droit en vigueur et textes cités',
    unit: 'Une règle documentée dans les comparatifs.',
    provenance: 'Textes et producteurs publics indiqués dans le comparatif.',
    limits:
      'Lire la date de validité et le champ d’application de chaque règle.',
    fields: ['items'],
  },
  {
    id: 'verifications',
    title: 'Vérifications des déclarations',
    path: '/api/documentation/verifications.json',
    description: 'Déclarations examinées et séries de référence',
    unit: 'Une comparaison de périmètres et de chiffres.',
    provenance: 'Déclaration d’origine et producteur de l’indicateur cité.',
    limits:
      'Les dates, les unités et les éventuelles révisions déterminent la comparaison.',
    fields: ['items'],
  },
  {
    id: 'financements',
    title: 'Financements annoncés',
    path: '/api/documentation/financements.json',
    description: 'Enveloppes, dépenses et contributions',
    unit: 'Un schéma documenté avec ses références.',
    provenance: 'Annonces des candidats et de leurs partis.',
    limits:
      'Les affectations sans montant restent distinctes des postes chiffrés.',
    fields: ['items'],
  },
  {
    id: 'arcom',
    title: 'Temps de parole Arcom',
    path: '/api/documentation/arcom.json',
    description: 'Relevés audiovisuels documentés',
    unit: 'Un relevé lié à une période et à un média.',
    provenance: 'Arcom, selon les relevés et unités cités.',
    limits: 'Période et médias couverts conditionnent les comparaisons.',
    fields: ['items'],
  },
  {
    id: 'consultations',
    title: 'Réponses des candidats aux organisations',
    path: '/api/consultations.json',
    description:
      'Réponses écrites comparées au droit, aux textes adoptés et aux objectifs publics.',
    unit: 'Une position par candidature, organisation et sujet.',
    provenance:
      'Questionnaires publiés par les organisations et références institutionnelles citées.',
    limits:
      'Sélection relue. Les changements et questions de relance sont des analyses de Polradar. Une réponse manquante ne vaut ni refus ni opposition.',
    fields: ['items', 'sourceCommit', 'checked'],
  },
  {
    id: 'indicateurs-documentaires',
    title: 'Repères des engagements et évolutions documentées',
    path: '/api/indicateurs-documentaires.json',
    description:
      'Conditions explicites des propositions et transitions qualifiées.',
    unit: 'Une grille par engagement et version, ou une cohorte de transitions examinées.',
    provenance:
      'Corpus Polradar, passages des sources et états de documents relus.',
    limits:
      'La couverture porte sur les grilles, auteurs, textes et dates indiqués. Une valeur null est indisponible.',
    fields: ['items', 'sourceCommit', 'checked'],
  },
  {
    id: 'presentations-en',
    title: 'Présentations documentaires en anglais',
    path: '/api/presentations-en.json',
    description:
      'Traductions des propositions, des questions, des repères éditoriaux et des simulateurs disponibles.',
    unit: 'Une présentation par version, question, grille de repères, évolution examinée ou simulateur traduit.',
    provenance:
      'Corpus et indicateurs documentaires Polradar de la même édition.',
    limits:
      'Les traductions des mesures portent la qualification editorial ou machine. Les passages et citations restent dans leur langue originale.',
    fields: [
      'language',
      'sourceCommit',
      'retirement',
      'retirementLaw',
      'evolution',
      'programmeEvolution',
      'briefs',
      'policies',
      'questions',
      'simulators',
      'consultations',
    ],
  },
  {
    id: 'graphiques',
    title: 'Graphiques intégrables',
    path: '/api/documentation/graphiques.json',
    description: 'Catalogue des liens actualisés et figés',
    unit: 'Un graphique et ses sources.',
    provenance: 'Polradar et producteurs identifiés pour chaque graphique.',
    limits:
      'La licence de la création graphique est distincte des droits sur les données représentées.',
    fields: ['items'],
  },
];

// La licence de l'assemblage ne se substitue pas aux droits sur son contenu.
const editorialIndex = {
  label: 'ODbL 1.0 pour la base originale',
  url: 'https://opendatacommons.org/licenses/odbl/1-0/',
  scope:
    'Sélection, rapprochements et annotations de Polradar. Les documents et données cités gardent les conditions de leur producteur.',
};
const originalWorks = {
  ...editorialIndex,
  scope:
    'Index sous ODbL 1.0. Les articles, illustrations et graphiques originaux de Polradar sont sous CC BY 4.0. Les données et documents cités conservent leurs conditions.',
};
const upstreamData = {
  label: 'Conditions des producteurs',
  url: null,
  scope:
    'Chaque série ou relevé conserve les conditions de son producteur, identifié dans le fichier.',
};
const senateRights = {
  label: 'Licence ouverte du Sénat',
  url: 'https://data.senat.fr/licence/',
  scope:
    'Citer le Sénat. Les liens vers les données d’origine permettent de retrouver la version publiée par le producteur.',
};
const rightsByDataset = new Map([
  [
    'registre-assemblee',
    {
      label: 'Licence Ouverte de l’Assemblée nationale',
      url: 'https://data.assemblee-nationale.fr/licence-ouverte-open-licence',
      scope:
        'Scrutins et mandats publiés par l’Assemblée nationale. Citer l’Assemblée et la version des archives utilisées.',
    },
  ],
  ['registre-senat', senateRights],
  ['textes-senat', senateRights],
  [
    'registre-parlement-europeen',
    {
      label: 'Conditions du Parlement européen',
      url: 'https://data.europarl.europa.eu/en/discover/rules-on-the-european-parliaments-open-data',
      scope:
        'Créditer le Parlement européen. Le fichier conserve les relevés institutionnels et la date de consultation.',
    },
  ],
  ['territoires', upstreamData],
  ['economie', upstreamData],
  ['simulation-budgetaire', upstreamData],
  ['arcom', upstreamData],
  ['marches', upstreamData],
  ['breves', originalWorks],
  ['graphiques', originalWorks],
]);
const senateCreator = { name: 'Sénat', url: 'https://www.senat.fr/' };
const institutionCreators = new Map([
  [
    'registre-assemblee',
    {
      name: 'Assemblée nationale',
      url: 'https://www.assemblee-nationale.fr/',
    },
  ],
  ['registre-senat', senateCreator],
  ['textes-senat', senateCreator],
  [
    'registre-parlement-europeen',
    { name: 'Parlement européen', url: 'https://www.europarl.europa.eu/' },
  ],
]);
const polradarCreator = { name: 'Polradar', url: 'https://polradar.fr/' };

export const publicExports = datasets.map((dataset) => ({
  ...dataset,
  creator: institutionCreators.get(dataset.id) ?? polradarCreator,
  rights: rightsByDataset.get(dataset.id) ?? editorialIndex,
}));

export const dataLicence = {
  originaux: 'ODbL-1.0',
  texte: 'https://opendatacommons.org/licenses/odbl/1-0/',
  conditions: 'https://polradar.fr/licences/',
  matrice: 'https://polradar.fr/api/licences.json',
  oeuvresOriginales: 'CC-BY-4.0',
  tiers:
    'Chaque document, série importée et photographie conserve les conditions de son producteur.',
};
