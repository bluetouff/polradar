import { attributionLabel } from './attribution.mjs';
import { candidates, measureById, sourceById, themes, versions } from './data';
import { positionDivergences } from './divergence-data';
import { digitalLawSections } from './digital-law-data';
import { technicalFreshness } from './source-freshness';
import {
  retirementQuestionReviews,
  reviewedRetirementQuestion,
} from './retirement-question-review';

export function latestSourceCheck(id: string) {
  return technicalFreshness.get(id);
}

const examinedDocuments: Record<
  string,
  { candidate: string; sourceId: string; checked: string; locator: string }[]
> = {
  'retraites-conditions-depart': [
    {
      candidate: 'villepin',
      sourceId: 'villepin-chapitre-153',
      checked: '2026-11-25',
      locator:
        'Chapitre 16, proposition 161. Le texte prévoit une concertation et ne fixe ni âge de départ ni durée de cotisation.',
    },
  ],
  'mobilite-territoires': [
    {
      candidate: 'collovati',
      sourceId: 'collovati-projet-2027',
      checked: '2026-11-23',
      locator:
        'Programme, mesures par ministère. La lecture du projet n’a pas livré de dispositif de transport de proximité.',
    },
    {
      candidate: 'polony',
      sourceId: 'polony-vision',
      checked: '2026-11-23',
      locator:
        'Ma vision pour la France, déclaration de campagne. Pas de dispositif de transport local identifié dans ce document.',
    },
  ],
  'numerique-signalement-cyber': [
    {
      candidate: 'retailleau',
      sourceId: 'retailleau-vauban-numerique',
      checked: '2026-11-22',
      locator:
        'Plan Vauban, engagement sur les administrations et hôpitaux et pilotage par l’ANSSI.',
    },
    {
      candidate: 'melenchon',
      sourceId: 'lfi-numerique',
      checked: '2026-11-22',
      locator:
        'Chapitre 7, passages sur les fuites de données, la formation et la transmission à des tiers.',
    },
    {
      candidate: 'dupont-aignan',
      sourceId: 'dlf-cybersecurite-etat',
      checked: '2026-11-22',
      locator:
        'Communiqué du 25 août 2026. Le rapport annuel demandé au Parlement porte sur la sécurité des ministères.',
    },
    {
      candidate: 'attal',
      sourceId: 'renaissance-convention-regalien',
      checked: '2026-11-22',
      locator:
        'Convention de Renaissance, proposition 25, p. 24. Elle porte sur le guichet des victimes, distinct de la notification obligatoire par les organismes.',
    },
    {
      candidate: 'glucksmann',
      sourceId: 'ps-projet-2027-securites',
      checked: '2026-11-22',
      locator:
        'Projet du PS, section « Cybersécurité : une nouvelle frontière », sur le service public de prévention.',
    },
    {
      candidate: 'ruffin',
      sourceId: 'ruffin-numerique',
      checked: '2026-11-22',
      locator:
        'Cahier numérique, passages sur les données de l’État et les conditions d’hébergement.',
    },
  ],
  'numerique-acces-communications': [
    {
      candidate: 'melenchon',
      sourceId: 'lfi-numerique',
      checked: '2026-11-22',
      locator:
        'Chapitre 7. Le droit constitutionnel au chiffrement proposé ne précise ni les agents habilités ni les conditions d’une réquisition.',
    },
    {
      candidate: 'dupont-aignan',
      sourceId: 'dlf-cybersecurite-etat',
      checked: '2026-11-22',
      locator:
        'Point sur les communications sécurisées. L’obligation proposée vise l’équipement en outils souverains des personnels sensibles.',
    },
    {
      candidate: 'retailleau',
      sourceId: 'retailleau-vauban-numerique',
      checked: '2026-11-22',
      locator:
        'Mesure présidentielle sur les cyberattaques. Son intervention comme ministre en mars 2025 figure dans le dossier parlementaire.',
    },
  ],
  'numerique-courtiers': [
    {
      candidate: 'melenchon',
      sourceId: 'lfi-numerique',
      checked: '2026-11-22',
      locator:
        'Le chapitre 7 aborde la transmission de données sensibles à des tiers et le consentement au traitement.',
    },
  ],
  'numerique-identite-numerique': [
    {
      candidate: 'dupont-aignan',
      sourceId: 'dlf-cybersecurite-etat',
      checked: '2026-11-22',
      locator:
        'Les paragraphes sur l’euro numérique et les données de l’État portent sur d’autres usages.',
    },
  ],
  'numerique-portabilite': [
    {
      candidate: 'glucksmann',
      sourceId: 'ps-projet-2027-vivre-libres',
      checked: '2026-11-22',
      locator:
        'Volet sur les grandes plateformes et la transparence de leurs algorithmes. La portabilité des droits sociaux relève d’un autre chapitre.',
    },
  ],
  'numerique-hebergement-sante': [
    {
      candidate: 'melenchon',
      sourceId: 'lfi-plan-sante-detail-2027',
      checked: '2026-11-26',
      locator:
        'Plan santé, section 3.2.14. Le passage insiste sur la confidentialité et les risques de dépendance des services. Il ne donne pas de nouvelle exigence pour les hébergeurs.',
    },
    {
      candidate: 'retailleau',
      sourceId: 'retailleau-vauban-numerique',
      checked: '2026-11-22',
      locator:
        'La fiche Vauban traite de la sécurité des hôpitaux et des hébergements sensibles, sans préciser une nouvelle règle pour les hébergeurs de données de santé.',
    },
    {
      candidate: 'philippe',
      sourceId: 'philippe-sante-2026',
      checked: '2026-11-26',
      locator:
        'Le programme prévoit un assistant médical hébergé en France. La réponse porte sur cet outil et ne détaille pas les règles pour les hébergeurs de données de santé.',
    },
  ],
  'fiscalite-csg-salaires': [
    {
      candidate: 'lepen',
      sourceId: 'lepen-plan-redressement-budgetaire-2026',
      checked: '2026-11-27',
      locator:
        'Présentation de la trajectoire du 6 octobre, passages sur les baisses de prélèvements. Aucun taux de CSG sur les revenus du travail n’y est donné.',
    },
    {
      candidate: 'philippe',
      sourceId: 'philippe-travail',
      checked: '2026-11-27',
      locator:
        'Volet travail et salaires. Les passages sur le salaire net et les heures travaillées décrivent notamment des exonérations de cotisations. Le taux de CSG sur les revenus du travail n’est pas précisé.',
    },
    {
      candidate: 'cheve',
      sourceId: 'cheve-remontee-citoyenne',
      checked: '2026-11-20',
      locator:
        'Projet de remontée citoyenne, 22 pages. Le document décrit une organisation des contributions citoyennes.',
    },
    {
      candidate: 'egger',
      sourceId: 'egger-programme-2027',
      checked: '2026-11-20',
      locator:
        'Programme présidentiel de Solution Démocratique, 28 pages. Examen du texte du programme.',
    },
  ],
  'logement-regulation-loyers': [
    {
      candidate: 'lisnard',
      sourceId: 'lisnard-entretien-logement-2025',
      checked: '2026-11-26',
      locator:
        'Entretien sur le logement. Le passage préconise de revoir la loi Alur et la fiscalité locative, sans indiquer le sort des plafonds de loyers.',
    },
    {
      candidate: 'lepen',
      sourceId: 'rn-lettre-logement-2026',
      checked: '2026-11-20',
      locator:
        'Lettre ouverte du 21 septembre aux professionnels de l’immobilier. Elle traite notamment de la construction, du logement social, de la rénovation et de l’accès à la propriété.',
    },
  ],
  'statuts-outre-mer': [
    {
      candidate: 'lepen',
      sourceId: 'rn-rouge-forum-outre-mer-2026',
      checked: '2026-11-27',
      locator:
        'Réponse au MEDEF de Nouvelle-Calédonie. André Rougé, mandaté par Marine Le Pen, donne la priorité aux mesures économiques et sociales. Aucun processus de choix du statut n’est détaillé dans ce passage.',
    },
    {
      candidate: 'glucksmann',
      sourceId: 'place-publique-acte-i-pdf-officiel',
      checked: '2026-11-26',
      locator:
        'Acte I, chantier 33, passage sur la Nouvelle-Calédonie. Le mouvement prévoit une reprise du dialogue dans l’esprit de l’accord de Nouméa, sans procédure de choix du statut.',
    },
    {
      candidate: 'philippe',
      sourceId: 'philippe-programme-13',
      checked: '2026-11-26',
      locator:
        'Volet outre-mer. Le chapitre détaille notamment les mesures pour Mayotte et les moyens maritimes. Il ne prévoit pas de procédure de choix du statut des territoires.',
    },
  ],
  'retraites-regimes-particuliers': [
    {
      candidate: 'delmur',
      sourceId: 'delmur-programme-2027-livret',
      checked: '2026-11-28',
      locator:
        'p. 18, Retraites, pénibilité et équilibre entre les carrières. Le chapitre ne prévoit aucune réforme des régimes spéciaux.',
    },
    {
      candidate: 'lepen',
      sourceId: 'lepen-retraites-document-24-novembre',
      checked: '2026-11-26',
      locator:
        'Présentation du 24 novembre, répartition et capitalisation. Le document précise le dispositif carrières longues et plusieurs règles de cotisation. Il ne détaille pas le sort des régimes spéciaux.',
    },
    {
      candidate: 'philippe',
      sourceId: 'philippe-pension',
      checked: '2026-11-26',
      locator:
        'Volet retraites. Les conditions de départ selon les métiers et le pilier de capitalisation sont détaillés. Le document ne précise pas la transition des régimes spéciaux.',
    },
    {
      candidate: 'glucksmann',
      sourceId: 'place-publique-acte-i-pdf-officiel',
      checked: '2026-11-26',
      locator:
        'Acte I, chantier 25 sur la protection sociale, page 53 du PDF. Le texte prévoit une convergence des régimes de Sécurité sociale et la prise en compte des spécificités professionnelles. Il ne détaille pas les régimes spéciaux de retraite.',
    },
  ],
  'retraites-penibilite': [
    {
      candidate: 'lepen',
      sourceId: 'lepen-retraites-document-24-novembre',
      checked: '2026-11-27',
      locator:
        'Présentation du régime par répartition. Le passage critique la complexité des critères de pénibilité et maintient les carrières longues lorsqu’elles sont plus favorables. Il ne définit pas de nouvel âge de départ selon la pénibilité.',
    },
    {
      candidate: 'melenchon',
      sourceId: 'lfi-plan-sante-detail-2027',
      checked: '2026-11-27',
      locator:
        'Section 2.6 sur la santé au travail. Elle énumère des expositions et contraintes dont les droits à la retraite tiendraient compte. Aucun âge réduit ni barème de départ anticipé n’est fixé dans cette section.',
    },
  ],
  'logement-obligations-parc-social': [
    {
      candidate: 'philippe',
      sourceId: 'philippe-programme-12',
      checked: '2026-11-26',
      locator:
        'Volet logement, réponse sur les pouvoirs des maires. Il prévoit de leur confier les attributions de logements sociaux. Le passage ne fixe pas les obligations de construction des communes.',
    },
  ],
  'regroupement-familial': [
    {
      candidate: 'glucksmann',
      sourceId: 'place-publique-acte-i-pdf-officiel',
      checked: '2026-11-26',
      locator:
        'Acte I, chantier sur la politique migratoire, accueil, voies légales et séjour. Le passage ne fixe pas de conditions propres au regroupement familial.',
    },
    {
      candidate: 'melenchon',
      sourceId: 'melenchon-programme-14',
      checked: '2026-11-26',
      locator:
        'Chapitre sur les discriminations et l’immigration. Les conditions de séjour et de régularisation y figurent. Le texte ne précise pas de règle de regroupement familial.',
    },
  ],
  'education-eleves-par-classe': [
    {
      candidate: 'lisnard',
      sourceId: 'lisnard-ecole',
      checked: '2026-11-26',
      locator:
        'Volet éducation, passages sur l’autonomie des écoles et les classes d’excellence. Ce document ne fixe pas de nombre maximal d’élèves par classe.',
    },
  ],
  'numerique-publicite': [
    {
      candidate: 'melenchon',
      sourceId: 'lfi-numerique',
      checked: '2026-11-26',
      locator:
        'Chapitre 7, lutte contre la collecte abusive et les fuites de données. Le traitement des données personnelles est abordé sans régime spécial pour le ciblage publicitaire.',
    },
  ],
  'numerique-cloud-sensible': [
    {
      candidate: 'philippe',
      sourceId: 'philippe-ia',
      checked: '2026-11-26',
      locator:
        'Volet intelligence artificielle. Il propose des capacités européennes de calcul et d’infrastructure sans préciser de qualification pour le cloud sensible de l’État.',
    },
  ],
  'climat-avenir-eolien': [
    {
      candidate: 'philippe',
      sourceId: 'philippe-programme-5',
      checked: '2026-11-27',
      locator:
        'Volet énergie, réponse sur les renouvelables. Le candidat prévoit leur développement aux côtés du nucléaire. Aucun projet de parc éolien ni objectif propre à cette filière n’y figure.',
    },
  ],
  'handicap-accompagnement-ecole': [
    {
      candidate: 'lisnard',
      sourceId: 'lisnard-entretien-destinee-education',
      checked: '2026-11-27',
      locator:
        'Section sur l’inclusion scolaire. Le compte rendu propose de développer les ULIS. Il ne détaille ni les contrats ni le statut des accompagnants.',
    },
  ],
  'travail-demarches-entreprises': [
    {
      candidate: 'glucksmann',
      sourceId: 'place-publique-acte-i-pdf-officiel',
      checked: '2026-11-27',
      locator:
        'Acte I, chantier 17, page 41 du PDF. Place publique prévoit des accompagnements ciblés pour certaines TPE et PME. Le passage ne désigne pas de formalité administrative à simplifier.',
    },
  ],
  'institutions-contributions-citoyennes': [
    {
      candidate: 'philippe',
      sourceId: 'philippe-programme-5',
      checked: '2026-11-27',
      locator:
        'Formulaire de contribution en fin de volet énergie. La campagne sollicite des avis et prévoit une synthèse. Ce formulaire ne décrit pas un droit d’initiative ouvert aux citoyens après l’élection.',
    },
  ],
  'numerique-compagnons-ia': [
    {
      candidate: 'philippe',
      sourceId: 'philippe-ia',
      checked: '2026-11-27',
      locator:
        'Réponse sur la protection des enfants. Elle porte sur les contenus illicites générés par IA et la responsabilité des plateformes. Les agents conversationnels destinés aux mineurs n’y sont pas traités.',
    },
  ],
  'numerique-decisions-automatisees': [
    {
      candidate: 'philippe',
      sourceId: 'philippe-ia',
      checked: '2026-11-27',
      locator:
        'Réponse sur l’utilisation de l’IA par l’État. Le volet porte sur le traitement de démarches simples. Les garanties de recours à l’encontre des décisions individuelles automatisées ne sont pas précisées.',
    },
  ],
  'numerique-demarches-en-ligne': [
    {
      candidate: 'glucksmann',
      sourceId: 'place-publique-acte-i-pdf-officiel',
      checked: '2026-11-27',
      locator:
        'Acte I, chantier 25, page 53 du PDF. Le dossier social unique est destiné à ouvrir automatiquement des droits. Les guichets décrits sont physiques. Le passage ne définit pas de service de dépôt en ligne.',
    },
    {
      candidate: 'philippe',
      sourceId: 'philippe-ia',
      checked: '2026-11-27',
      locator:
        'Le volet prévoit le traitement de démarches simples à l’aide de l’IA. Il ne précise pas le guichet numérique par lequel les usagers déposeraient leurs demandes.',
    },
  ],
  'numerique-reversibilite-cloud': [
    {
      candidate: 'philippe',
      sourceId: 'philippe-ia',
      checked: '2026-11-27',
      locator:
        'Pacte européen de puissance numérique, infrastructures et zones d’accélération. Le traitement des contrats de sortie et de la migration entre hébergeurs reste à préciser.',
    },
  ],
  'aide-ukraine': [
    {
      candidate: 'delmur',
      sourceId: 'delmur-programme-2027-livret',
      checked: '2026-11-28',
      locator:
        'p. 23, Défense, armées, Europe et politique internationale. Le chapitre ne traite pas de l’aide française à l’Ukraine.',
    },
  ],
  'europe-negociation-ukraine': [
    {
      candidate: 'delmur',
      sourceId: 'delmur-programme-2027-livret',
      checked: '2026-11-28',
      locator:
        'p. 23, Diplomatie et Relations internationales. Le chapitre ne mentionne ni la guerre en Ukraine ni une proposition de négociation.',
    },
  ],
  'france-otan': [
    {
      candidate: 'delmur',
      sourceId: 'delmur-programme-2027-livret',
      checked: '2026-11-28',
      locator:
        'p. 23, Défense nationale et Relations internationales. Le chapitre donne des objectifs d’indépendance mais ne précise aucune position sur la participation à l’OTAN.',
    },
  ],
  'retraites-financement-regimes': [
    {
      candidate: 'delmur',
      sourceId: 'delmur-programme-2027-livret',
      checked: '2026-11-28',
      locator:
        'p. 18, Retraites, pénibilité et équilibre entre les carrières. Le chapitre traite de la pénibilité, du droit de continuer son activité et de la pension minimale sans proposition de mode de financement.',
    },
  ],
  'retraites-pension-de-reversion': [
    {
      candidate: 'delmur',
      sourceId: 'delmur-programme-2027-livret',
      checked: '2026-11-28',
      locator:
        'p. 18, Retraites, pénibilité et équilibre entre les carrières. Le chapitre ne traite pas des pensions de réversion.',
    },
  ],
  'climat-production-nucleaire': [
    {
      candidate: 'delmur',
      sourceId: 'delmur-programme-2027-livret',
      checked: '2026-11-28',
      locator:
        'p. 18–20, Énergie et écologie. Le parti annonce un tarif social et un bonus d’économie d’énergie. Aucune option de production nucléaire n’est décrite.',
    },
  ],
  'travail-duree-travail': [
    {
      candidate: 'delmur',
      sourceId: 'delmur-programme-2027-livret',
      checked: '2026-11-28',
      locator:
        'p. 19–20, Revenus des travailleurs et Chômage. Le programme propose une prime de risque et un revenu pour les pompiers volontaires. Il ne fixe pas de durée générale du travail dans ces chapitres.',
    },
  ],
  'europe-accord-mercosur': [
    {
      candidate: 'delmur',
      sourceId: 'delmur-programme-2027-livret',
      checked: '2026-11-28',
      locator:
        'p. 22–23, Commerce extérieur, Europe et souveraineté. Le document n’énonce aucune position sur l’accord UE–Mercosur.',
    },
  ],
};
const labels: Record<string, string> = {
  'soins-de-proximite': 'Comment rapprocher les soins des habitants ?',
  'mobilite-territoires': 'Comment se déplacer au quotidien en milieu rural ?',
  'handicap-accompagnement-ecole':
    'Quel statut pour les accompagnants des élèves en situation de handicap ?',
  'statuts-outre-mer':
    'Comment les territoires ultramarins pourraient-ils choisir leur statut ?',
  'logement-offre-bati':
    'Comment produire des logements ou remettre le bâti en usage ?',
  'regularisation-sejour':
    'Qui pourrait obtenir une régularisation de séjour ?',
  'regroupement-familial':
    'À quelles conditions une famille pourrait-elle rejoindre un proche en France ?',
  'sante-remboursement-soins':
    'Quelle part des frais de santé resterait à payer ?',
  'social-garde-jeunes-enfants':
    'Comment financer la garde des jeunes enfants et accéder à une crèche ?',
  'retraites-conditions-depart':
    'À quel âge et après combien de cotisations partir à la retraite ?',
  'retraites-protection-revenus': 'Comment les pensions évolueraient-elles ?',
  'retraites-financement-regimes':
    'Quelle place pour la répartition et la capitalisation ?',
  'travail-salaire-minimum':
    'Que proposent les candidats pour les salariés au SMIC ?',
  'travail-duree-travail': 'Qui pourrait modifier la durée du travail ?',
  'institutions-declenchement-referendum':
    'Qui pourrait déclencher un référendum ?',
  'climat-production-nucleaire':
    'Quelle place donner au nucléaire dans la production électrique ?',
  'logement-regulation-loyers':
    'Faut-il encadrer les loyers et à quelles conditions ?',
  'sante-installation-medecins':
    'Comment faire venir des médecins dans les déserts médicaux ?',
  'education-acces-etudes':
    'Comment décider des admissions dans le supérieur ?',
  'institutions-logiciels-publics':
    'Quels logiciels choisir pour les administrations ?',
  'fiscalite-transmission-patrimoine':
    'Comment taxer les donations et les successions ?',
  'climat-prix-energie': 'Comment agir sur le prix de l’énergie ?',
  'logement-obligations-parc-social':
    'Quelles obligations de logement social pour les communes ?',
  'institutions-ecrire-constitution':
    'Qui pourrait rédiger ou réviser la Constitution ?',
  'europe-participation-union':
    'Quelle relation entre la France et l’Union européenne ?',
  'travail-demarches-entreprises':
    'Quelles démarches simplifier pour les entreprises ?',
  'institutions-contributions-citoyennes':
    'Comment les citoyens pourraient-ils proposer une décision ?',
  'climat-avenir-eolien': 'Faut-il construire de nouvelles éoliennes ?',
  'climat-eau-potable':
    'Comment garantir l’accès à l’eau potable et rénover les réseaux ?',
  'fiscalite-csg-salaires':
    'Faut-il baisser ou supprimer la CSG sur les revenus du travail ?',
};
const additions: Definition[] = [
  {
    id: 'climat-prix-electricite-menages',
    theme: 'climat',
    title: 'Que proposent les candidats sur la facture d’électricité ?',
    terms:
      'prix électricité facture courant ménages tarif réglementé consommation abonnement taxes TVA accise chèque énergie',
    versions: [
      'dupont-aignan-climat-electricite-v2',
      'branco-voie-moduler-tarifs-energie-et-minimum-vital-v1',
      'delmur-tarif-social-energie-v1',
      'dubuisson-electricite-accises-cta-tva-v1',
      'glucksmann-moratoire-hausses-taxes-electricite-v1',
      'lepen-climat-tva-energie-v2',
      'lepen-renegocier-prix-electricite-europe-v3',
      'labib-fiscalite-tva-progressivite-v1',
      'mikolajczak-fiscalite-accise-electricite-v1',
      'melenchon-retablir-tarifs-reglementes-energie-couts-production-v1',
      'melenchon-social-premiere-tranche-v2',
      'mourguy-udg-supprimer-abonnements-eau-electricite-v1',
      'mourguy-udg-volume-minimal-eau-electricite-gratuit-v2',
      'retailleau-stabiliser-le-prix-de-lelectricite-par-un-contrat-a-double-sens-v1',
      'retailleau-lci-baisser-electricite-equivalent-deux-mois-v1',
      'roussel-programme-baisser-gaz-electricite-trente-pour-cent-v2',
      'roussel-novembre-tva-energie-55-v2',
      'saforcada-prix-electricite-fonde-couts-francais-v1',
      'tinland-tva-energie-5-5-v1',
      'villepin-rapprocher-les-factures-delectricite-du-cout-de-production-du-parc-francais-v2',
      'zemmour-supprimer-accise-electricite-v1',
      'ps-climat-tarifs-reglementes-v1',
      'ecologistes-revoir-les-taxes-sur-lelectricite-et-le-gaz-v1',
    ],
    relatedByVersion: {
      'attal-stabilite-prix-electricite-v1':
        'Le plan sur l’intelligence artificielle traite du prix payé par les entreprises et les centres de calcul.',
      'roussel-sortir-marche-europeen-electricite-v2':
        'Le texte traite de l’organisation du marché et du maintien des interconnexions. Le tarif payé par les ménages reste à préciser.',
    },
    related: {
      label: 'Simuler les mesures sur sa facture d’électricité',
      href: '/economie/simulateurs/electricite/',
    },
  },
  {
    id: 'climat-prix-carburants-pompe',
    theme: 'climat',
    title: 'Que proposent les candidats sur le prix des carburants ?',
    terms:
      'prix du plein carburants pompe gazole essence sans plomb diesel litre TVA accise taxes plafonnement aide déplacements',
    versions: [
      'arthaud-climat-carburant-coutant-v2',
      'arthaud-sopposer-baisse-taxes-carburants-v1',
      'asselineau-baisser-taxe-produits-petroliers-v1',
      'becht-envisager-baisse-ticpe-carburants-v1',
      'bonnal-augmenter-taxes-carburants-v1',
      'collovati-pas-taxe-supplementaire-carburants-v1',
      'dupont-aignan-fiscalite-carburant-v3',
      'lepen-climat-tva-energie-v2',
      'groupe-rn-baisser-accise-carburants-en-crise-v1',
      'lisnard-nov29-suspension-cee-carburants-six-mois-v1',
      'lalanne-fiscalite-taxes-carburants-v1',
      'marchal-accord-operateurs-carburants-v1',
      'melenchon-plan-plafonner-prix-carburants-pompe-v1',
      'philippe-nov28-doubler-laide-aux-carburants-pour-les-menages-les-plus-exposes-v1',
      'polony-taxe-flottante-produits-petroliers-v1',
      'retailleau-lci-suspendre-cee-tant-que-carburants-chers-v1',
      'roussel-plafonner-carburants-1-euro-60-v2',
      'villepin-encadrer-le-prix-des-carburants-par-la-fiscalite-v1',
      'zemmour-supprimer-certificats-economies-energie-carburants-v1',
      'patriotes-reduire-accise-carburants-20-centimes-v1',
      'patriotes-tva-carburants-55-sortie-ue-v1',
    ],
    related: {
      label: 'Comparer les plafonds et les taxes pour un plein',
      href: '/economie/simulateurs/carburants/',
    },
  },
  {
    id: 'social-prix-alimentation',
    theme: 'social',
    title: 'Comment agir sur le prix des courses et l’accès à l’alimentation ?',
    terms:
      'prix des courses du quotidien panier alimentaire pouvoir achat alimentation premiers prix TVA produits de première nécessité fruits légumes distribution',
    versions: [
      'lepen-passer-tva-zero-panier-alimentation-hygiene-v1',
      'melenchon-programme-plafonner-prix-alimentaires-et-marges-intermediaires-v1',
      'melenchon-bloquer-le-prix-de-cinq-fruits-et-legumes-de-saison-v1',
      'roussel-novembre-bloquer-prix-alimentaires-v1',
      'roussel-bfmtv-reguler-marges-transformation-distribution-alimentaire-v1',
      'branco-voie-tva-luxe-aliments-transformes-v1',
      'dupont-aignan-double-prix-fruits-legumes-v1',
      'mikolajczak-social-alimentation-v1',
      'glucksmann-fonds-social-europeen-aide-alimentaire-5-pourcent-v1',
      'glucksmann-ppj-credit-alimentaire-50-euros-jeunes-v1',
      'polony-outre-mer-aide-fret-produits-essentiels-v1',
      'tinland-tva-necessite-luxe-v1',
      'villepin-chronique-conserver-tva-reduite-produits-essentiels-v1',
    ],
    explanations: {
      'polony-outre-mer-aide-fret-produits-essentiels-v1':
        'Cette proposition vise l’outre-mer et porte sur le coût du fret.',
      'dupont-aignan-double-prix-fruits-legumes-v1':
        'Le double affichage compare le prix payé au producteur et le prix en rayon. L’effet sur le prix de vente reste à établir.',
      'mikolajczak-social-alimentation-v1':
        'Cette expérimentation concerne l’accès à l’alimentation. Son effet dépendrait du dispositif local.',
    },
  },
  {
    id: 'social-allocations-familiales',
    theme: 'social',
    title:
      'Qui toucherait les allocations familiales et à quelles conditions ?',
    terms:
      'allocations familiales caf dès le premier enfant nombre enfants nationalité revenus majoration âge montant revenu familial droits',
    versions: [
      'becht-allocations-premier-enfant-v1',
      'philippe-social-1-v4',
      'ecologistes-verser-des-allocations-familiales-de-meme-montant-des-le-premier-enfant-v1',
      'groupe-rn-reserver-les-allocations-familiales-aux-foyers-dont-un-parent-est-francais-v1',
      'saforcada-allocation-nationale-premier-enfant-v1',
      'dlf-allocations-universelles-v1',
      'dlf-allocations-assiduite-scolaire-v1',
      'darboux-renforcer-allocations-familiales-v1',
      'hatchikian-allocations-premier-enfant-130-v1',
      'hatchikian-plafonner-aides-trois-enfants-v1',
      'lepen-reserver-allocations-familiales-citoyens-francais-v1',
      'lepen-supprimer-allocations-familiales-familles-recidivistes-v1',
      'melenchon-majoration-familiale-retour-14-ans-v1',
      'roussel-secu-allocation-des-premier-enfant-v1',
      'collovati-prestations-francais-v1',
      'zemmour-nationalite-prestations-non-contributives-v2',
      'retailleau-instaurer-un-revenu-familial-de-240-euros-par-mois-et-par-enfant-mineur-v1',
      'retailleau-doubler-le-revenu-familial-pour-le-troisieme-enfant-v1',
      'dupont-aignan-revaloriser-les-allocations-familiales-puis-les-indexer-sur-linflation-v1',
      'saforcada-charte-majorations-aides-entree-adolescence-v1',
      'tinland-soutien-financier-familles-v1',
    ],
    explanations: {
      'retailleau-instaurer-un-revenu-familial-de-240-euros-par-mois-et-par-enfant-mineur-v1':
        'Le revenu familial proposé remplacerait les allocations familiales et d’autres prestations.',
      'retailleau-doubler-le-revenu-familial-pour-le-troisieme-enfant-v1':
        'Le doublement concerne le revenu familial proposé, qui remplacerait plusieurs aides.',
    },
    related: {
      label: 'Tester les conditions d’ouverture',
      href: '/economie/simulateurs/allocations-familiales/',
    },
  },
  {
    id: 'climat-tarifs-transports-quotidiens',
    theme: 'climat',
    title: 'Que proposent les candidats sur le prix des transports publics ?',
    terms:
      'tarifs des transports quotidiens prix bus métro tramway train ter tgv abonnement domicile travail prise en charge gratuité mobilité',
    versions: [
      'roussel-mobilites-renforcer-prise-en-charge-abonnements-v1',
      'ecologistes-creer-un-abonnement-climat-mensuel-pour-les-transports-collectifs-v2',
      'place-publique-ticket-climat-transports-quotidiens-v1',
      'branco-voie-credit-citoyen-transport-v1',
      'tinland-bus-tramways-gratuits-v1',
      'lalanne-climat-transports-gratuits-v1',
      'marchal-transports-gratuits-residents-v1',
      'roussel-aller-vers-la-gratuite-des-ter-et-des-transports-en-commun-v1',
      'roussel-gratuite-transports-metropoles-v1',
      'roussel-baisse-prix-tgv-ter-v1',
      'darboux-transports-publics-gratuits-etudiants-v1',
      'saforcada-fonds-mobilite-jeunes-v1',
      'attal-social-2-v2',
      'ps-encadrer-les-variations-en-temps-reel-du-prix-des-billets-de-tgv-v1',
      'roussel-reduire-de-30-le-prix-des-billets-de-train-v1',
      'lepen-trajets-train-gratuits-jeunes-heures-creuses-v1',
      'melenchon-supprimer-tarification-algorithmique-billets-train-v1',
      'melenchon-accorder-des-reductions-aux-familles-monoparentales-v1',
      'branco-voie-financer-transports-collectifs-renforcer-pass-rail-v1',
      'glucksmann-pass-mobilite-jeunes-v1',
      'villepin-relier-chaque-prefecture-a-ses-sous-prefectures-par-un-service-quotidien-v1',
      'darboux-transports-scolaires-gratuits-v1',
    ],
    related: {
      label: 'Calculer le coût de son abonnement domicile–travail',
      href: '/economie/simulateurs/abonnement-transports/',
    },
  },
  {
    id: 'fiscalite-financer-dette-aupres-francais',
    theme: 'fiscalite',
    title:
      'Faut-il privilégier les prêteurs français pour financer la dette publique ?',
    terms:
      'dette publique financement emprunt épargne ménages prêteurs français ressortissants résidents souscripteurs nationaux',
    versions: [
      'riner-financer-dette-principalement-aupres-francais-v1',
      'asselineau-fiscalite-emprunt-national-v2',
    ],
  },
  {
    id: 'europe-transparence-et-controle-aide-ukraine',
    theme: 'europe',
    title:
      'Quelles garanties de transparence et de contrôle pour l’aide française à l’Ukraine ?',
    terms:
      'transparence contrôle usage aide financière militaire fonds dépenses armes livraisons ukrainiennes Ukraine',
    versions: [
      'riner-rendre-transparent-usage-aide-financiere-ukraine-v1',
      'roussel-pcf-controler-usage-armes-livrees-ukraine-v1',
    ],
  },
  {
    id: 'travail-refonte-code-travail',
    theme: 'travail',
    title: 'Comment réécrire et simplifier le Code du travail ?',
    terms:
      'code travail simplification réécriture droit du travail règles du travail protection salariés',
    versions: [
      'lisnard-franceinfo-reecrire-droit-travail-protections-lisibles-v1',
      'retailleau-travail-code-v1',
      'tinland-simplifier-code-travail-v1',
      'zemmour-ramener-code-travail-cent-pages-avec-ia-v1',
    ],
  },
  {
    id: 'agriculture-controles-importations',
    theme: 'agriculture',
    title: 'Comment contrôler les normes des importations agricoles ?',
    terms:
      'contrôles importations agricoles alimentaires produits tiers normes douanes réciprocité frontières',
    versions: [
      'retailleau-lr-agriculture-reserver-moitie-controles-aux-importations-v1',
      'lisnard-clauses-miroirs-agriculture-v2',
      'tonin-proteger-production-agricole-importations-normes-v1',
    ],
  },
  {
    id: 'securite-politique-freres-musulmans',
    theme: 'securite',
    title: 'Quelle politique à l’égard des Frères musulmans ?',
    terms:
      'Frères musulmans islamisme politique organisations affiliées interdiction loi',
    versions: [
      'philippe-orientation-combattre-freres-musulmans-organisations-affiliees-v1',
      'platret-interdiction-freres-musulmans-v1',
    ],
  },
  {
    id: 'europe-consultation-aide-ukraine',
    theme: 'europe',
    title:
      'Faut-il consulter les Français sur la poursuite de l’aide à l’Ukraine ?',
    terms: 'consultation Français référendum continuation soutien aide Ukraine',
    versions: [
      'riner-consulter-francais-poursuite-aide-ukraine-v2',
      'asselineau-consulter-francais-referendum-soutien-ukraine-v1',
    ],
  },
  {
    id: 'education-exception-culturelle',
    theme: 'education',
    title:
      'Comment protéger l’exception culturelle dans les accords commerciaux ?',
    terms:
      'exception culturelle accords libre-échange territorialité droit auteur œuvres culture',
    versions: [
      'place-publique-droit-auteur-accords-echange-exception-culturelle-v1',
    ],
  },
  {
    id: 'institutions-lutte-derives-sectaires',
    theme: 'institutions',
    title: 'Comment lutter contre les dérives sectaires ?',
    terms: 'Miviludes dérives sectaires sectes prévention pratiques sectaires',
    versions: [
      'place-publique-renforcer-miviludes-pratiques-sectaires-v1',
      'ecologistes-renforcer-la-mission-de-lutte-contre-les-derives-sectaires-v1',
      'melenchon-retablir-autonomie-miviludes-v1',
    ],
  },
  {
    id: 'institutions-rite-majorite',
    theme: 'institutions',
    title: 'Faut-il créer un rite civique à la majorité ?',
    terms:
      'rite civique rite républicain rite passage majorité jeunes cérémonie',
    versions: ['place-publique-etudier-rite-republicain-majorite-v1'],
  },
  {
    id: 'education-sport-feminin-parasport',
    theme: 'education',
    title: 'Comment faciliter l’accès au sport féminin et au parasport ?',
    terms:
      'sport féminin parasport handicap équipements sportifs rénovation diffusion',
    versions: [
      'place-publique-conditionner-renovation-equipements-sport-feminin-parasport-v1',
    ],
  },
  {
    id: 'education-gouvernance-federations-sportives',
    theme: 'education',
    title: 'Quelles règles pour la gouvernance des fédérations sportives ?',
    terms:
      'fédérations sportives sport transparence gouvernance pouvoirs licenciés',
    versions: [
      'place-publique-pouvoirs-federations-sportives-transparence-v1',
      'melenchon-federations-sportives-licencies-v1',
      'ps-assurer-la-parite-dans-les-instances-des-federations-sportives-v1',
    ],
  },
  {
    id: 'travail-conge-menstruel',
    theme: 'travail',
    title: 'Faut-il instaurer un congé menstruel ?',
    terms:
      'congé menstruel règles douloureuses syndrome menstruel télétravail symptômes',
    versions: [
      'place-publique-instaurer-conge-menstruel-et-teletravail-v1',
      'delmur-conge-menstruel-v1',
    ],
  },
  {
    id: 'climat-zones-faibles-emissions',
    theme: 'climat',
    title:
      'Faut-il maintenir, modifier ou supprimer les zones à faibles émissions ?',
    terms:
      'zones à faibles émissions zfe zfe-m critair crit’air vignette restrictions circulation',
    versions: [
      'groupe-rn-abolir-zones-faibles-emissions-v1',
      'branco-voie-abolir-zones-faibles-emissions-v1',
      'melenchon-moratoire-zfe-criteres-actuels-v1',
    ],
  },
  {
    id: 'education-notation-eleves',
    theme: 'education',
    title: 'Faut-il rétablir les notes chiffrées à l’école ?',
    terms: 'notes chiffrées à l’école notation élèves évaluation compétences',
    versions: [
      'lisnard-retablir-notes-chiffrees-ecole-v1',
      'retailleau-education-2-v1',
      'dlf-notes-chiffrees-competences-livret-v1',
    ],
  },
  {
    id: 'logement-accession-propriete',
    theme: 'logement',
    title: 'Quels objectifs et quels leviers pour l’accès à la propriété ?',
    terms:
      'accession propriété logements propriétaires ménages devenir propriétaire achat immobilier',
    versions: [
      'dupont-aignan-pap-viser-75-pour-cent-menages-proprietaires-v1',
      'glucksmann-renforcer-pret-a-taux-zero-acces-propriete-v1',
      'glucksmann-developper-bail-reel-solidaire-acces-propriete-v1',
      'bouamrane-baisser-tva-construction-accession-v1',
      'attal-ref-faciliter-achat-logement-social-locataire-v1',
    ],
  },
  {
    id: 'fiscalite-pole-public-bancaire',
    theme: 'fiscalite',
    title: 'Comment organiser un pôle public bancaire ?',
    terms:
      'pôle public bancaire conseil de coordination financement Bpifrance épargne SFIL conditions de prêt',
    versions: [
      'melenchon-pole-bancaire-prendre-des-participations-strategiques-v1',
      'melenchon-pole-bancaire-acheter-des-obligations-v1',
      'melenchon-pole-bancaire-equilibre-financier-et-activites-sans-recettes-v1',
      'melenchon-pole-bancaire-renforcer-les-financements-de-la-sfil-v1',
      'melenchon-pole-bancaire-doubler-les-financements-annuels-v1',
      'melenchon-pole-bancaire-installer-un-conseil-de-coordination-v1',
      'melenchon-pole-bancaire-renforcer-le-controle-parlementaire-v1',
      'melenchon-pole-bancaire-rendre-financements-publics-et-decisions-motivees-v1',
    ],
  },
  {
    id: 'travail-independants-protection-patrimoine',
    theme: 'travail',
    title: 'Comment protéger le patrimoine des indépendants en difficulté ?',
    terms:
      'faillite indépendant travailleur non salarié dette sociale patrimoine personnel Urssaf',
    versions: [
      'retailleau-lci-proteger-patrimoine-independant-dette-sociale-v1',
    ],
  },
  {
    id: 'travail-statut-microentreprise',
    theme: 'travail',
    title: 'Quelles règles pour les micro-entreprises ?',
    terms:
      'micro entreprise microentreprise artisans autoentrepreneur statut embauche apprentissage garantie décennale',
    versions: [
      'retailleau-lci-appliquer-memes-regles-meme-metier-statuts-v1',
      'retailleau-lci-reserver-microentreprise-demarrage-sans-embauche-v1',
    ],
  },
  {
    id: 'fiscalite-controle-flux-capitaux',
    theme: 'fiscalite',
    title: 'Comment encadrer les transferts et investissements de capitaux ?',
    terms:
      'flux transferts capitaux investissements étrangers sorties contrôle financier spéculation',
    versions: [
      'hatchikian-enregistrement-transferts-etranger-50000-francs-v1',
      'hatchikian-taxer-sorties-non-productives-capitaux-v1',
      'hatchikian-quotas-temporaires-sorties-capitaux-v1',
      'hatchikian-creer-autorite-investissements-etrangers-strategiques-v1',
    ],
  },
  {
    id: 'institutions-nationalisations-secteurs-strategiques',
    theme: 'institutions',
    title: 'Quels secteurs et entreprises placer sous contrôle public ?',
    terms:
      'nationaliser nationalisation participation publique entreprises secteurs stratégiques propriété contrôle',
    versions: [
      'hatchikian-classer-actifs-par-niveau-controle-public-v1',
      'hatchikian-financer-nationalisations-par-monnaie-ou-obligations-v1',
      'hatchikian-indemniser-actionnaires-nationalisation-valeur-comptable-v1',
      'hatchikian-agence-nationale-gestion-actifs-strategiques-v1',
      'hatchikian-nationaliser-groupes-energie-et-reseaux-v1',
      'hatchikian-ports-aeroports-sous-controle-public-v1',
      'hatchikian-etat-majoritaire-orange-operateurs-infrastructures-v1',
      'hatchikian-nationaliser-hopitaux-reference-pharmacie-vitale-v1',
    ],
  },
  {
    id: 'europe-arbitrages-commerciaux',
    theme: 'europe',
    title:
      'Comment régler les différends internationaux entre États et investisseurs ?',
    terms:
      'traité arbitrage investisseur juridiction différend tribunal arbitrage privé investissement nationalisation',
    versions: [
      'hatchikian-juridictions-francaises-ou-commissions-arbitrage-nationalisations-v1',
    ],
  },
  {
    id: 'europe-organisation-mondiale-commerce',
    theme: 'europe',
    title:
      'Quelle place donner à la France dans l’Organisation mondiale du commerce ?',
    terms:
      'OMC organisation mondiale commerce accords multilatéraux retrait droits douane protection marché',
    versions: ['hatchikian-retirer-france-omc-v1'],
  },
  {
    id: 'travail-contrats-precarite',
    theme: 'travail',
    title: 'Comment encadrer les contrats courts ?',
    terms:
      'CDD contrat durée déterminée CDI emploi contrats courts emploi précarité',
    versions: ['hatchikian-convertir-contrats-courts-cdi-v1'],
  },
  {
    id: 'europe-cooperation-sante',
    theme: 'europe',
    title: 'Quelles coopérations internationales mener en matière de santé ?',
    terms:
      'OMS organisation mondiale de la santé traité pandémie coopération internationale bilatérale santé',
    versions: [
      'hatchikian-retirer-france-oms-v1',
      'ps-hes-vih-retablir-contribution-francaise-fonds-mondial-v1',
    ],
  },
  {
    id: 'numerique-mecanismes-addictifs',
    theme: 'numerique',
    title:
      'Quelles règles pour les mécanismes addictifs dans les jeux, réseaux et applications ?',
    terms:
      'jeu vidéo réseaux sociaux récompenses addiction notifications boîtes à butin loot boxes',
    versions: [
      'hatchikian-interdire-services-numeriques-mecanismes-addictifs-v1',
    ],
  },
  {
    id: 'numerique-temps-ecran-mineurs',
    theme: 'numerique',
    title: 'Comment encadrer le temps d’écran des mineurs ?',
    terms:
      'temps écran enfants mineurs limites usage santé prévention numérique',
    versions: ['hatchikian-encadrer-temps-ecran-mineurs-v1'],
  },
  {
    id: 'sante-vaccination-organisation',
    theme: 'sante',
    title: 'Comment organiser la vaccination ?',
    terms:
      'vaccination obligations calendrier vaccinal commission scientifique pédiatrique enfants prévention',
    versions: [
      'hatchikian-reexaminer-calendrier-vaccinal-pediatrique-v1',
      'attal-unicancer-vaccination-hpv-obligatoire-v1',
    ],
  },
  {
    id: 'sante-gouvernance-sanitaire',
    theme: 'sante',
    title: 'Comment organiser la décision et l’expertise en santé publique ?',
    terms:
      'veille sanitaire santé publique agences institut expert prévention expertise indépendante',
    versions: [
      'hatchikian-institut-national-sante-publique-francais-v1',
      'hatchikian-mettre-fin-financement-prive-agences-sanitaires-v1',
      'hatchikian-publier-conflits-interets-etudes-publiques-v1',
    ],
  },
  {
    id: 'education-financement-prive',
    theme: 'education',
    title: 'Comment financer l’enseignement privé sous contrat ?',
    terms:
      'éducation école enseignement privé sous contrat financement public enseignants subvention salaire',
    versions: ['hatchikian-fin-financement-prive-sous-contrat-v1'],
  },
  {
    id: 'institutions-agences-autorites',
    theme: 'institutions',
    title:
      'Quelles agences et autorités publiques conserver, fusionner ou supprimer ?',
    terms:
      'agence état autorité administrative indépendante agence publique fusion fermeture suppression audit consultation transfert missions',
    versions: [
      'hatchikian-audit-agences-cour-comptes-citoyens-v1',
      'hatchikian-supprimer-hatvp-cour-des-comptes-v1',
      'hatchikian-dgfip-tresor-mutualisation-v1',
    ],
  },
  {
    id: 'agriculture-regles-abattage',
    theme: 'agriculture',
    title: 'Quelles règles pour l’abattage des animaux ?',
    terms: 'bien être animal abattage étourdissement préalable abattoir label',
    versions: [
      'hatchikian-installations-abattage-etourdissement-label-tracable-v1',
    ],
  },
  {
    id: 'numerique-conservation-connexion',
    theme: 'numerique',
    title: 'Quelles données de connexion conserver et pour combien de temps ?',
    terms:
      'conservation générale connexions journaux opérateurs Internet métadonnées données Internet principe durée',
    versions: [
      'hatchikian-supprimer-obligation-conservation-generalisee-donnees-internet-v1',
    ],
  },
  {
    id: 'securite-controles-routiers',
    theme: 'securite',
    title:
      'Comment contrôler la vitesse sur les routes et traiter les contraventions ?',
    terms:
      'sécurité routière radars vitesse contrôle routier ANTAI contraventions amendes forces ordre',
    versions: [
      'hatchikian-remplacer-radars-automatiques-controles-humains-v1',
      'hatchikian-dissoudre-antai-transfert-ministere-interieur-v1',
    ],
  },
  {
    id: 'securite-fichiers-et-effacement',
    theme: 'securite',
    title:
      'Quelles règles pour les fichiers policiers et l’effacement des données ?',
    terms:
      'fichiers police biométrie TAJ TES FNAEG effacement fichiers politiques',
    versions: [
      'hatchikian-supprimer-fichier-central-tes-puce-stockage-local-v1',
      'hatchikian-effacer-taj-apres-non-lieu-ou-relaxe-v1',
      'hatchikian-limiter-fnaeg-crimes-graves-v1',
      'hatchikian-supprimer-fichages-s-g-j-v1',
    ],
  },
  {
    id: 'numerique-compteurs-connectes',
    theme: 'numerique',
    title: 'Les usagers pourraient-ils refuser un compteur connecté ?',
    terms:
      'Linky Gazpar compteur connecté droit au refus volontariat données consommation',
    versions: ['hatchikian-permettre-refus-compteurs-linky-gazpar-v1'],
  },
  {
    id: 'fiscalite-acces-argent-liquide',
    theme: 'fiscalite',
    title: 'Quelles garanties pour les paiements en espèces ?',
    terms:
      'argent liquide cash espèces paiements billets monnaie acceptation droit',
    versions: ['hatchikian-proteger-especes-constitution-et-acceptation-v1'],
  },
  {
    id: 'institutions-publicite-presence-elus',
    theme: 'institutions',
    title: 'Comment publier l’activité et la présence des élus ?',
    terms:
      'publication présence temps parlement vote absent citoyen données ouvertes',
    versions: [
      'hatchikian-publier-presence-elus-et-sanctionner-absences-v1',
      'hatchikian-rapports-trimestriels-votes-et-activite-elus-v1',
    ],
  },
  {
    id: 'education-instruction-en-famille',
    theme: 'education',
    title: 'Quelles règles pour l’instruction en famille ?',
    terms:
      'instruction en famille IEF instruction à domicile déclaration autorisation contrôle pédagogique',
    versions: [
      'hatchikian-ief-declaration-annuelle-controle-biennal-v1',
      'hatchikian-ief-garantie-constitutionnelle-v1',
      'hatchikian-ief-liberte-methodes-evaluation-v1',
    ],
  },
  {
    id: 'institutions-organisation-scrutin',
    theme: 'institutions',
    title: 'Comment organiser le vote et le dépouillement des élections ?',
    terms:
      'scrutin bureau vote blanc résultat dépouillement surveillance machine à voter vote électronique papier urne recomptage bulletins',
    versions: [
      'hatchikian-retour-bulletin-papier-depouillement-v1',
      'hatchikian-resultats-locaux-portail-national-v1',
      'hatchikian-observateurs-citoyens-scrutins-v1',
      'hatchikian-vote-blanc-rejouer-election-v1',
      'hatchikian-recomptage-local-demande-citoyenne-v1',
      'hatchikian-conserver-bulletins-vote-un-an-v1',
    ],
  },
  {
    id: 'institutions-information-electorale',
    theme: 'institutions',
    title:
      'Quelles règles pour les sondages et le financement pendant la campagne électorale ?',
    terms:
      'sondage méthode publication campagne élection présidentielle plafond dépenses financement transparence cabinets',
    versions: [
      'hatchikian-publier-methodologie-sondages-v1',
      'hatchikian-plafond-campagne-presidentielle-deux-millions-v1',
      'hatchikian-campagnes-interdire-conseil-etranger-v1',
    ],
  },
  {
    id: 'europe-justice-internationale',
    theme: 'europe',
    title: 'Comment prévenir, enquêter et juger les crimes internationaux ?',
    terms:
      'justice internationale CPI CIJ crimes de guerre crimes contre humanité enquêteurs Eurojust Europol ONU violences sexuelles victimes soutien',
    versions: [
      'ps-international-doubler-effectifs-enqueteurs-internationaux-v1',
      'ps-international-ouvrir-centres-violences-sexuelles-guerre-v1',
      'ps-augmenter-la-contribution-francaise-aux-deux-cours-internationales-de-la-haye-v1',
      'ps-international-aider-procureurs-documenter-crimes-guerre-v1',
      'ps-international-financer-execution-arrets-cij-v1',
    ],
  },
  {
    id: 'europe-indo-pacifique',
    theme: 'europe',
    title:
      'Quelle stratégie pour la France et l’Union européenne dans l’Indo-Pacifique ?',
    terms:
      'Indo Pacifique indo-pacifique coopération Etats insulaires territoires ultramarins Chine Australie désescalade diplomatie',
    versions: ['ps-international-construire-strategie-indo-pacifique-v1'],
  },
  {
    id: 'climat-transition-carburants',
    theme: 'climat',
    title: 'Quels carburants de substitution développer ?',
    terms:
      'carburants biogaz BioGNV biométhane gaz naturel véhicules transport routier biodiesel essence diesel bioéthanol',
    versions: [
      'ncho-biognv-recyclage-agricole-v1',
      'tondelier-tourisme-taxer-kerosene-aviation-v1',
    ],
  },
  {
    id: 'europe-diplomatie-moyen-orient',
    theme: 'europe',
    title: 'Quelle diplomatie française au Moyen-Orient ?',
    terms:
      'diplomatie Moyen-Orient neutralité relations coopération paix cessez-le-feu Proche-Orient',
    versions: ['ncho-neutralite-moyen-orient-v1'],
  },
  {
    id: 'institutions-parrainages-presidentiels',
    theme: 'institutions',
    title: 'Faut-il changer les règles des parrainages présidentiels ?',
    terms:
      'parrainage élection présidentielle signatures élus candidature indépendante partis accès au scrutin',
    versions: ['ncho-parrainages-hors-parti-v1'],
  },
  {
    id: 'logement-habitat-indigne',
    theme: 'logement',
    title:
      'Comment lutter contre l’habitat indigne et les marchands de sommeil ?',
    terms:
      'logement insalubre indigne marchands de sommeil sanctions contrôle décence',
    versions: ['ncho-sanctions-marchands-sommeil-v1'],
  },
  {
    id: 'logement-logement-etudiant',
    theme: 'logement',
    title: 'Comment améliorer l’accès au logement étudiant ?',
    terms:
      'étudiants logement parc universitaire Crous garant garantie loyers résidences',
    versions: [
      'ncho-garantie-etat-logement-etudiant-v1',
      'darboux-logements-etudiants-50000-v1',
    ],
  },
  {
    id: 'securite-violences-intrafamiliales',
    theme: 'securite',
    title:
      'Quelle prise en charge pour les victimes de violences intrafamiliales ?',
    terms:
      'violence intrafamiliale domestique conjugale victimes famille violences femmes hommes enfants prise en charge',
    versions: ['ncho-accompagner-victimes-violences-intrafamiliales-v1'],
  },
  {
    id: 'fiscalite-remboursement-tva-menages',
    theme: 'fiscalite',
    title: 'Comment alléger la TVA payée par les ménages ?',
    terms:
      'TVA taxe valeur ajoutée ménages remboursement restituer annuel particuliers pouvoir achat',
    versions: ['darboux-rembourser-partie-tva-particuliers-v1'],
  },
  {
    id: 'fiscalite-objectifs-dette-publique',
    theme: 'fiscalite',
    title: 'Quels objectifs donner à la dette publique ?',
    terms: 'dette publique désendettement PIB pourcentage échéance',
    versions: ['darboux-ramener-dette-sous-100-pib-puis-60-v1'],
  },
  {
    id: 'institutions-biens-communs',
    theme: 'institutions',
    title: 'Quels services et ressources protéger comme biens communs ?',
    terms:
      'biens communs inaliénables eau énergie santé éducation services publics propriété collective',
    versions: ['darboux-rendre-inalienables-eau-energie-sante-education-v1'],
  },
  {
    id: 'institutions-transparence-decisions-publiques',
    theme: 'institutions',
    title: 'Comment rendre les décisions publiques transparentes ?',
    terms:
      'données ouvertes open data transparence traçabilité décisions gouvernement rendre compte',
    versions: [
      'darboux-donnees-ouvertes-tracabilite-v1',
      'tonin-rendre-publics-votes-decisions-financements-v1',
    ],
  },
  {
    id: 'institutions-concertation-reformes',
    theme: 'institutions',
    title:
      'Comment associer les acteurs du débat public à la préparation des réformes ?',
    terms:
      'conférence nationale concertation multi-partite réforme plan action',
    versions: ['darboux-conference-pluripartite-v1'],
  },
  {
    id: 'logement-droit-constitution',
    theme: 'logement',
    title: 'Quelle place pour le droit au logement dans la Constitution ?',
    terms: 'droit logement constitution droit fondamental',
    versions: ['darboux-garantir-droit-logement-v1'],
  },
  {
    id: 'fiscalite-transactions-financieres',
    theme: 'fiscalite',
    title: 'Comment taxer les transactions financières ?',
    terms: 'transactions financières taxe opérations financières marchés',
    versions: ['darboux-taxer-transactions-financieres-v1'],
  },
  {
    id: 'institutions-pouvoir-legislatif',
    theme: 'institutions',
    title:
      'Comment répartir le pouvoir de faire la loi entre le gouvernement et le Parlement ?',
    terms:
      'loi pouvoir législatif ordonnances procédures législatives parlement exécutif',
    versions: ['darboux-encadrer-ordonnances-v1'],
  },
  {
    id: 'institutions-vote-blanc',
    theme: 'institutions',
    title: 'Comment compter les votes blancs ?',
    terms: 'vote blanc suffrages exprimés comptabiliser reconnaissance',
    versions: ['darboux-compter-vote-blanc-v1'],
  },
  {
    id: 'numerique-vie-privee-donnees',
    theme: 'numerique',
    title:
      'Comment protéger le droit à la vie privée et les données personnelles ?',
    terms:
      'données personnelles vie privée protection droit numérique collecte constitution',
    versions: [
      'darboux-protection-donnees-constitution-v1',
      'attal-unicancer-donnees-sante-chercheurs-trente-jours-v1',
    ],
  },
  {
    id: 'numerique-droit-deconnexion',
    theme: 'numerique',
    title: 'Quelles garanties donner au droit à la déconnexion numérique ?',
    terms: 'déconnexion numérique travail horaires droit constitution santé',
    versions: ['darboux-deconnexion-constitution-v1'],
  },
  {
    id: 'social-protection-risques',
    theme: 'social',
    title: 'Quels risques la Sécurité sociale devrait-elle couvrir ?',
    terms:
      'assurance maladie sécurité sociale protection vieillesse logement formation dépendance soins intégrale universelle',
    versions: ['darboux-securite-sociale-integrale-v1'],
  },
  {
    id: 'europe-defense-commune',
    theme: 'europe',
    title: 'Comment organiser et financer une défense européenne commune ?',
    terms:
      'union européenne Europe coopération défense européenne armée budget commun géants du numérique consolidation industrie armement capacités militaires doctrine',
    versions: [
      'darboux-budget-europeen-defense-100-milliards-v1',
      'darboux-fusion-forces-industrielles-defense-europe-v1',
      'darboux-doctrine-defense-commune-europe-v1',
    ],
  },
  {
    id: 'travail-statut-artistes',
    theme: 'travail',
    title:
      'Quelles protections pour les artistes et les intermittents du spectacle ?',
    terms:
      'statut des artistes intermittents 507 heures producteurs du spectacle',
    versions: [
      'villepin-chronique-medecine-travail-artistes-v1',
      'villepin-chronique-maintenir-507-heures-intermittents-v1',
      'villepin-chronique-valider-40-heures-recherche-artistes-v1',
      'villepin-chronique-lissage-fiscal-cooperatif-artistes-v1',
      'villepin-chronique-cotisation-grands-groupes-revenus-culture-v1',
      'villepin-chronique-portabilite-droits-auteurs-clause-conscience-v1',
      'villepin-chronique-emplois-mediateurs-culturels-v1',
    ],
  },
  {
    id: 'europe-marche-epargne',
    theme: 'europe',
    title:
      'Comment organiser l’épargne et les marchés financiers à l’échelle européenne ?',
    terms:
      'épargne européenne marchés financiers européens ESMA union des capitaux',
    versions: [
      'villepin-chronique-participation-volontaire-union-epargne-v1',
      'villepin-chronique-supervision-financiere-partagee-avec-aemf-v1',
      'lisnard-nov26-marche-europeen-capitaux-innovation-v1',
    ],
  },
  {
    id: 'travail-gouvernance-multinationales-europe',
    theme: 'travail',
    title:
      'Quels droits pour les salariés dans la gouvernance des multinationales ?',
    terms:
      'comité d’entreprise européen multinationale salariés au conseil d’administration gouvernance',
    versions: ['villepin-chronique-renforcer-comites-entreprise-europeens-v1'],
  },
  {
    id: 'institutions-regulation-sondages-electoraux',
    theme: 'institutions',
    title: 'Quelles règles pour publier des sondages électoraux ?',
    terms:
      'sondages intentions de vote candidats publication interdiction redressement intervalle transparence',
    versions: [
      'melenchon-programme-interdire-sondages-avant-candidatures-et-avant-scrutin-v1',
      'melenchon-programme-publier-redressements-et-intervalles-sondages-v1',
    ],
  },
  {
    id: 'travail-frais-bancaires-professionnels',
    theme: 'travail',
    title: 'Quelles limites aux frais bancaires des entreprises ?',
    terms:
      'frais bancaires paiements carte commerçants plafonnement entreprises frais transaction',
    versions: [
      'melenchon-programme-plafonner-frais-bancaires-paiements-carte-entreprises-v1',
    ],
  },
  {
    id: 'europe-israel-palestine',
    theme: 'europe',
    title: 'Quelle action diplomatique pour Israël et la Palestine ?',
    terms:
      'Israël Palestine Gaza Cisjordanie colonisation deux États accord UE-Israël cessez-le-feu',
    versions: [
      'place-publique-position-suspendre-association-ue-israel-v1',
      'place-publique-position-sanctionner-acteurs-colonisation-en-cisjordanie-v1',
      'place-publique-position-soutenir-presse-et-organisations-independantes-v1',
      'ps-international-exiger-cessez-le-feu-gaza-v1',
      'ps-international-embargo-exportations-armes-israel-v1',
      'ps-international-soutenir-procedures-cpi-cij-israel-palestine-v1',
      'ps-soutenir-une-solution-a-deux-etats-pour-israel-et-la-palestine-v1',
    ],
  },
  {
    id: 'logement-justice-delais',
    theme: 'logement',
    title: 'Quels délais pour les décisions de justice sur le logement ?',
    terms:
      'contentieux du logement délai tribunal logement juge logement justice du logement délai',
    versions: ['villepin-synthese-justice-logement-trois-mois-v1'],
  },
  {
    id: 'fiscalite-regles-nouveaux-impots',
    theme: 'fiscalite',
    title: 'Quelles règles pour créer un nouvel impôt ou une niche fiscale ?',
    terms:
      'création impôt niche fiscale majorité des trois cinquièmes Constitution fiscale',
    versions: ['villepin-synthese-majorite-trois-cinquiemes-impots-niches-v1'],
  },
  {
    id: 'travail-partage-participation-dividendes',
    theme: 'travail',
    title:
      'Comment répartir les bénéfices entre la participation des salariés et les dividendes ?',
    terms:
      'participation des salariés dividendes partage des bénéfices participation aux résultats',
    versions: ['villepin-synthese-participation-euro-deux-dividendes-v1'],
  },
  {
    id: 'europe-paix-israel-palestine',
    theme: 'europe',
    title:
      'Quelles initiatives diplomatiques pour Israël et les territoires palestiniens ?',
    terms: 'Gaza Cisjordanie Israël Palestine sanctions initiative de paix',
    versions: [
      'villepin-synthese-sanctions-graduees-gaza-cisjordanie-v1',
      'lassalle-evoquer-discussions-israel-palestiniens-v1',
    ],
  },
  {
    id: 'climat-production-chaleur-renouvelable',
    theme: 'climat',
    title: 'Quelle place pour la chaleur renouvelable et la géothermie ?',
    terms:
      'géothermie chaleur renouvelable réseau de chaleur production de chaleur',
    versions: ['retailleau-2026-developper-geothermie-adaptation-v1'],
  },
  {
    id: 'securite-incendies-secours',
    theme: 'securite',
    title: 'Comment organiser les secours et lutter contre les incendies ?',
    terms:
      'sécurité civile sapeurs-pompiers feux de forêt incendies Canadairs débroussaillage',
    versions: [
      'retailleau-2026-saisir-parlement-securite-civile-beauvau-v1',
      'retailleau-2026-revoir-conditions-volontaires-employeurs-v1',
      'retailleau-2026-redefinir-missions-operationnelles-pompiers-v1',
      'retailleau-2026-financement-securite-civile-avec-departements-v1',
      'retailleau-2026-renforcer-application-debroussaillage-v1',
      'retailleau-2026-financer-avions-francais-feux-maintenir-canadairs-v1',
    ],
  },
  {
    id: 'fiscalite-bareme-kilometrique',
    theme: 'fiscalite',
    title: 'Comment adapter le barème kilométrique ?',
    terms:
      'barème kilométrique frais de voiture trajets domicile-travail frais professionnels',
    versions: ['retailleau-2026-revaloriser-bareme-kilometrique-v1'],
  },
  {
    id: 'institutions-laicite-et-neutralite',
    theme: 'institutions',
    title:
      'Quelles règles de laïcité ou de neutralité dans les services publics et le sport ?',
    terms:
      'laïcité neutralité voile signes religieux sorties scolaires université sport',
    versions: ['retailleau-2026-voile-competitions-sorties-universites-v1'],
  },
  {
    id: 'sante-indemnites-arrets-travail',
    theme: 'sante',
    title: 'Quelles règles pour les arrêts maladie et leurs indemnités ?',
    terms:
      'arrêts maladie arrêts de travail jour de carence indemnités journalières durée des arrêts prescription d’arrêts maladie contrôle des arrêts',
    versions: [
      'retailleau-comptes-trois-jours-carence-fonction-publique-v1',
      'philippe-controler-arrets-maladie-sur-signalement-v1',
      'retailleau-comptes-reexaminer-arrets-maladie-trois-six-mois-v1',
      'retailleau-comptes-mettre-sous-accord-prealable-prescripteurs-atypiques-v1',
      'retailleau-comptes-encadrer-prescription-renouvellement-arrets-v1',
      'retailleau-comptes-arreter-a-trois-jours-arret-teleconsultation-v1',
      'retailleau-comptes-jour-carence-prive-non-rachetable-v1',
    ],
  },
  {
    id: 'social-organisation-caisses-securite-sociale',
    theme: 'social',
    title:
      'Comment organiser les caisses et la gestion de la Sécurité sociale ?',
    terms:
      'caisses de Sécurité sociale gestion de la Sécurité sociale caisses locales assurance maladie et caisses regroupement des caisses guichet social unique',
    versions: [
      'retailleau-comptes-substitution-etat-recouvrement-defaillant-v1',
      'retailleau-comptes-registre-national-fraudes-sociales-v1',
      'retailleau-comptes-fusionner-reseaux-caisses-regionales-guichet-v1',
      'retailleau-comptes-indexer-dotations-gestion-caisses-resultats-v1',
      'retailleau-comptes-ne-remplacer-un-depart-sur-deux-caisses-v1',
      'retailleau-comptes-dossier-unique-et-prescription-dematerialisee-caisses-v1',
    ],
  },
  {
    id: 'logement-urbanisme-et-permis',
    theme: 'logement',
    title: 'Comment délivrer les permis et autorisations de construire ?',
    terms:
      'urbanisme permis de construire PLU autorisation d’urbanisme enquête publique délai d’instruction',
    versions: [
      'retailleau-lr-logement-alleger-compatibilite-plu-schemas-superieurs-v1',
      'retailleau-lr-logement-faire-attester-conformite-technique-maitre-ouvrage-v1',
      'retailleau-lr-logement-instruction-urbanisme-calendrier-commun-v1',
      'retailleau-lr-logement-silence-vaut-accord-autorisation-logement-v1',
      'retailleau-lr-logement-enquete-publique-unique-construction-v1',
      'retailleau-lr-logement-maire-signature-permis-intercommunal-v1',
      'retailleau-lr-logement-simplifier-evaluation-hors-site-v1',
      'retailleau-lr-logement-contrats-trajectoire-bassins-vie-v1',
      'attal-ref-renforcer-incitations-maires-construction-logements-v1',
    ],
  },
  {
    id: 'logement-recours-urbanisme',
    theme: 'logement',
    title:
      'Quelles règles et quels délais pour contester un permis de construire ?',
    terms:
      'recours d’urbanisme recours contre un permis contentieux d’urbanisme intérêt à agir consignation purge du permis',
    versions: [
      'retailleau-lr-logement-subordonner-recours-urbanisme-impact-significatif-v1',
      'retailleau-lr-logement-consignation-financiere-recours-urbanisme-v1',
      'retailleau-lr-logement-juger-litiges-urbanisme-prioritairement-v1',
      'retailleau-lr-logement-raccourcir-delais-remise-cause-permis-v1',
    ],
  },
  {
    id: 'logement-regles-parc-locatif-prive',
    theme: 'logement',
    title:
      'Quelles règles appliquer aux propriétaires et aux logements locatifs privés ?',
    terms:
      'parc locatif privé bailleur location nue investissement locatif logement indigne permis de louer permis de diviser',
    versions: [
      'retailleau-lr-logement-pfu-option-bailleur-patrimoine-amorti-v1',
      'retailleau-lr-logement-stabiliser-fiscalite-bailleur-dix-ans-v1',
      'retailleau-lr-logement-permis-diviser-logements-zones-tendues-v1',
      'retailleau-lr-logement-substitution-prefet-interdiction-louer-indignite-v1',
      'retailleau-lr-logement-refuser-colocations-multiples-indignes-v1',
      'roussel-programme-compenser-surfaces-locations-touristiques-v2',
    ],
  },
  {
    id: 'logement-impayes-et-expulsions',
    theme: 'logement',
    title:
      'Comment traiter les impayés de loyer et les décisions d’expulsion ?',
    terms:
      'impayés de loyer dette locative expulsion locative référé expulsion indemnisation du propriétaire',
    versions: [
      'retailleau-lr-logement-contravention-impaye-loyer-v1',
      'retailleau-lr-logement-referes-expulsion-dette-locative-v1',
      'retailleau-lr-logement-indemniser-loyer-si-expulsion-inexecutee-v1',
    ],
  },
  {
    id: 'logement-droit-au-logement-opposable',
    theme: 'logement',
    title: 'Quel avenir pour le droit au logement opposable ?',
    terms:
      'droit au logement opposable DALO relogement solution de logement priorité relogement',
    versions: [
      'retailleau-lr-logement-remplacer-dalo-par-droit-solution-logement-v1',
      'retailleau-lr-logement-sortir-dalo-apres-refus-solution-adaptee-v1',
      'retailleau-lr-logement-restituer-maires-contingent-prefectoral-dalo-v1',
    ],
  },
  {
    id: 'logement-financement-parc-social',
    theme: 'logement',
    title: 'Comment financer la construction et le parc de logements sociaux ?',
    terms:
      'financement HLM financement du logement social bailleurs sociaux foncières construction de logements sociaux',
    versions: [
      'retailleau-lr-logement-interdire-vente-a-perte-chaque-logement-social-v1',
      'retailleau-lr-logement-financer-hlm-foncieres-titres-subordonnes-v1',
      'roussel-campagne-produire-200000-logements-sociaux-par-an-v2',
    ],
  },
  {
    id: 'securite-protection-enfance',
    theme: 'securite',
    title:
      'Comment la justice traiterait-elle les violences sexuelles commises sur des enfants ?',
    terms:
      'violences sexuelles sur mineurs pédocriminalité peines priorité judiciaire',
    versions: [
      'patriotes-projet-protection-enfant-priorite-justice-v1',
      'patriotes-projet-aggraver-peines-agressions-sexuelles-enfants-v1',
    ],
  },
  {
    id: 'travail-emploi-outre-mer',
    theme: 'travail',
    title: 'Comment soutenir l’emploi et la formation dans les outre-mer ?',
    terms:
      'emploi local outre-mer formation professionnelle ultramarine industries ultramarines',
    versions: [
      'polony-outre-mer-delais-paiement-publics-tresorerie-v1',
      'polony-outre-mer-doter-contrats-developpement-productif-v1',
      'polony-guyane-pole-biotechnologies-amazoniennes-v1',
      'polony-outre-mer-alleger-cotisations-heures-supplementaires-v1',
      'polony-outre-mer-premier-cdi-experimentation-v1',
      'polony-outre-mer-lycees-pro-apprentissage-filiere-locale-v1',
      'polony-outre-mer-renforcer-filiere-agricole-locale-v2',
      'polony-outre-mer-moderniser-transformation-peche-v1',
      'polony-outre-mer-entretien-naval-former-techniciens-v1',
      'patriotes-projet-outre-mer-formation-emploi-industries-v1',
    ],
  },
  {
    id: 'fiscalite-tva-consommation',
    theme: 'fiscalite',
    title: 'Faut-il modifier la TVA sur la consommation ?',
    terms:
      'TVA taxe sur la valeur ajoutée consommation impôt indirect suppression taxe taux taux réduit produits services',
    versions: [
      'arthaud-conditionner-suppression-tva-compensation-bourgeoisie-v1',
      'glucksmann-ppj-tva-produits-sains-et-boissons-sucrees-v1',
    ],
  },
  {
    id: 'social-precarite-alimentaire',
    theme: 'social',
    title: 'Comment donner accès à une alimentation abordable ?',
    terms:
      'précarité alimentaire repas jeunes alimentation saine crédit alimentaire chèques sécurité sociale alimentation',
    versions: ['glucksmann-ppj-credit-alimentaire-50-euros-jeunes-v1'],
  },
  {
    id: 'social-protection-enfance',
    theme: 'social',
    title: 'Comment améliorer la protection de l’enfance ?',
    terms:
      'aide sociale à l’enfance ASE accueil placement suivi signalement enfants mineurs maltraitance',
    versions: [
      'place-publique-coordination-etat-departements-protection-enfance-v2',
      'glucksmann-place-publique-simplifier-circuit-signalement-enfance-v1',
      'polony-projet-parquet-national-et-filiere-crimes-sexuels-v1',
      'polony-projet-former-professionnels-protection-enfance-v1',
    ],
  },
  {
    id: 'social-lutte-solitude',
    theme: 'social',
    title: 'Comment prévenir la solitude et l’isolement ?',
    terms:
      'solitude isolement lien social isolées isolés prescription sociale isolement rural jeunes personnes âgées',
    versions: [
      'tondelier-solitude-organiser-equipes-itinerantes-et-pmi-mobiles-v1',
      'tondelier-solitude-former-professions-reperage-isolement-v1',
      'tondelier-solitude-campagnes-de-stigmatisation-solitude-v1',
      'tondelier-solitude-portail-national-lutte-solitude-v1',
      'tondelier-solitude-indicateurs-lien-social-observatoires-v1',
      'tondelier-solitude-pair-aidance-et-ecoute-professions-isolees-v1',
      'ecologistes-creer-une-delegation-interministerielle-contre-la-solitude-v1',
      'ecologistes-autoriser-la-prescription-dactivites-collectives-contre-lisolement-v1',
    ],
  },
  {
    id: 'climat-qualite-air',
    theme: 'climat',
    title: 'Comment surveiller et améliorer la qualité de l’air ?',
    terms:
      'qualité air pollution pollution atmosphérique air intérieur particules fines ultrafines pesticides PFAS surveillance détecteurs',
    versions: [
      'tondelier-sante-environnementale-surveillance-air-pfas-v1',
      'tondelier-sante-environnementale-prevention-air-interieur-v1',
    ],
  },
  {
    id: 'climat-bruit-environnement',
    theme: 'climat',
    title: 'Comment réduire le bruit dans les lieux de vie ?',
    terms:
      'bruit pollution sonore nuisance calme silence sonore observatoire carte décibels cantine crèche urbain',
    versions: [
      'tondelier-sante-environnementale-observatoires-regionaux-bruit-v1',
      'tondelier-sante-environnementale-amenager-zones-calmes-v1',
      'tondelier-sante-environnementale-bruit-cantines-creches-v1',
    ],
  },
  {
    id: 'institutions-organisation-gouvernement',
    theme: 'institutions',
    title:
      'Comment organiser le gouvernement et le lancement des premières réformes ?',
    terms:
      'organisation du gouvernement composition du gouvernement nombre de ministres premiers jours du mandat méthode de gouvernement session extraordinaire du Parlement',
    versions: [
      'lisnard-gouvernement-quinze-ministres-v1',
      'retailleau-former-un-gouvernement-de-quinze-ministres-v1',
      'retailleau-dissoudre-assemblee-15-mai-legislatives-juin-2027-v1',
      'lisnard-session-extraordinaire-parlement-ete-2027-v1',
      'tonin-prevoir-mandat-unique-executif-v1',
    ],
  },
  {
    id: 'education-neutralite-religieuse',
    theme: 'education',
    title:
      'Quelles obligations de neutralité religieuse à l’école et dans l’enseignement supérieur ?',
    terms:
      'neutralité religieuse laïcité accompagnateurs scolaires sorties scolaires voile à l’université',
    versions: [
      'lisnard-neutralite-religieuse-accompagnants-sorties-scolaires-v1',
      'fauvergue-ecole-appliquer-interdiction-signes-ostensibles-v1',
    ],
  },
  {
    id: 'education-violences-protection-etablissements',
    theme: 'education',
    title:
      'Comment protéger les élèves et les personnels contre les violences dans les établissements ?',
    terms:
      'violences scolaires violences à l’école protection des enseignants protection fonctionnelle sécurité des établissements élèves exclus',
    versions: [
      'lepen-rn-protection-fonctionnelle-automatique-violences-scolaires-v1',
      'lepen-rn-plainte-administration-enseignant-agresse-v1',
      'lepen-rn-videosurveillance-secondaire-et-abords-v1',
      'lepen-rn-accueil-departemental-eleves-exclus-v1',
      'lepen-rn-suspendre-bourses-perturbations-scolaires-graves-v1',
      'lepen-rn-retablir-postes-enseignement-supprimes-v1',
    ],
  },
  {
    id: 'fiscalite-assurance-risque-emeutes',
    theme: 'fiscalite',
    title:
      'Comment financer l’indemnisation des dégâts causés par des émeutes ?',
    terms:
      'assurance émeutes taxe émeutes surprime assurance indemnisation des émeutes fonds émeutes',
    versions: ['lepen-rn-rejeter-surprime-assurances-emeutes-v1'],
  },
  {
    id: 'institutions-droit-vote-municipales-etrangers',
    theme: 'institutions',
    title:
      'Faut-il ouvrir le vote et l’éligibilité aux municipales aux résidents étrangers hors UE ?',
    terms:
      'droit de vote des étrangers éligibilité des étrangers vote des résidents étrangers citoyenneté locale',
    versions: ['lepen-rn-maintenir-regles-vote-municipal-etrangers-hors-ue-v1'],
  },
  {
    id: 'numerique-liberte-expression-moderation',
    theme: 'numerique',
    title:
      'Comment concilier la modération des contenus en ligne et la liberté d’expression ?',
    terms:
      'liberté d’expression en ligne modération des contenus signalement des contenus censure sur internet Arcom',
    versions: ['lepen-rn-abandonner-coalition-signalement-contenus-arcom-v1'],
  },
  {
    id: 'climat-stockage-electricite',
    theme: 'climat',
    title: 'Comment stocker l’électricité et gérer la demande ?',
    terms:
      'batterie sodium ion réseau réserve stockage électrique flexibilité consommation',
    versions: [
      'saforcada-charte-soutenir-stockage-stationnaire-sodium-ion-v1',
      'saforcada-charte-gerer-demande-electricite-par-contrats-volontaires-v1',
    ],
  },
  {
    id: 'climat-urbanisation-sols',
    theme: 'climat',
    title:
      'Comment limiter l’artificialisation des sols et adapter les règles aux communes ?',
    terms:
      'sols artificialisés friche rural densification désimperméabilisation foncier urbanisme',
    versions: [
      'saforcada-charte-adapter-sobriete-fonciere-et-justifier-grands-projets-v1',
    ],
  },
  {
    id: 'climat-responsabilite-pollution',
    theme: 'climat',
    title:
      'Qui doit prévenir, réparer et financer les dommages liés à la pollution ?',
    terms:
      'pollueur payeur prévention réparation déchets producteurs indemnisation contrôles',
    versions: [
      'saforcada-charte-faire-prendre-en-charge-remise-en-etat-au-pollueur-v1',
      'saforcada-charte-faire-financer-economie-dechets-aux-producteurs-v1',
    ],
  },
  {
    id: 'logement-criteres-attribution-social',
    theme: 'logement',
    title:
      'Comment attribuer les logements sociaux et traiter les demandes de mutation ?',
    terms:
      'logement social attribution revenus demande mutation sous occupation critères délais',
    versions: [
      'saforcada-charte-suivre-attributions-et-mutations-logements-sociaux-v1',
    ],
  },
  {
    id: 'social-lutte-fraude-et-erreur',
    theme: 'social',
    title:
      'Comment distinguer la fraude sociale de l’erreur et recouvrer les sommes dues ?',
    terms:
      'prestations trop perçu contrôle fraude erreur bonne foi recouvrement allocataire employeur',
    versions: [
      'saforcada-charte-distinguer-fraude-volontaire-et-erreur-de-bonne-foi-v1',
    ],
  },
  {
    id: 'fiscalite-recettes-affectees-evaluation',
    theme: 'fiscalite',
    title:
      'Comment suivre et contrôler les recettes affectées à des dépenses précises ?',
    terms:
      'rendement brut net recettes affectées compensation double compte suivi indicateurs fiscalité',
    versions: [
      'saforcada-charte-publier-rendement-net-et-incidence-contribution-importations-v1',
      'saforcada-charte-inscrire-recette-contribution-une-seule-fois-v1',
    ],
  },
  {
    id: 'travail-reprise-entreprise-salaries',
    theme: 'travail',
    title:
      'Comment permettre aux salariés de reprendre leur entreprise ou leur site ?',
    terms:
      'reprise salariés rachat cession transmission offre viable financement garantie prêt',
    versions: [
      'saforcada-charte-garantir-financement-et-delai-offre-reprise-par-salaries-v1',
      'saforcada-faciliter-transmission-entreprises-productives-v1',
    ],
  },
  {
    id: 'travail-actionnariat-salarie',
    theme: 'travail',
    title:
      'Quelle place donner à l’actionnariat salarié dans les entreprises ?',
    terms:
      'actionnariat salarié participation épargne actions fonds capital droits vote',
    versions: [
      'saforcada-charte-creer-pacte-participation-trois-niveaux-v1',
      'saforcada-charte-faciliter-acces-capital-salarie-sans-apport-important-v1',
      'saforcada-charte-reduction-avantage-apres-cession-speculative-titres-salaries-v1',
      'saforcada-charte-proposer-pacte-complet-entreprises-etat-actionnaire-v1',
      'saforcada-laisser-choisir-versement-epargne-participation-v1',
      'saforcada-donner-majorite-au-personnel-dans-fonds-capital-salarie-v1',
      'saforcada-offrir-option-diversifiee-epargne-salariale-v1',
      'saforcada-elire-representants-deliberatifs-pacte-participation-v1',
    ],
  },
  {
    id: 'europe-politique-spatiale',
    theme: 'europe',
    title:
      'Que proposent les candidats pour la politique spatiale et les lanceurs ?',
    terms:
      'espace spatial lanceurs satellites CNES Guyane recherche lanceur indépendance',
    versions: [
      'saforcada-charte-programmer-capacites-spatiales-et-lanceurs-v1',
    ],
  },
  {
    id: 'climat-souverainete-alimentaire',
    theme: 'climat',
    title:
      'Comment assurer l’approvisionnement alimentaire et les capacités agricoles ?',
    terms:
      'alimentation agriculture crise stocks importations volumes production autonomie filières réserve',
    versions: [
      'saforcada-charte-fixer-cibles-production-et-seuils-securite-par-denree-v1',
      'saforcada-charte-tester-plan-national-continuite-alimentaire-v1',
      'saforcada-charte-prioriser-approvisionnement-aliments-grave-penurie-v1',
      'saforcada-charte-adopter-plan-souverainete-alimentaire-par-territoire-ultramarin-v1',
      'saforcada-stocks-tournants-intrants-produits-agricoles-essentiels-v1',
    ],
  },
  {
    id: 'climat-foncier-agricole-transmission',
    theme: 'climat',
    title:
      'Comment protéger le foncier agricole et faciliter la transmission des exploitations ?',
    terms:
      'SAFER terres agricoles parcelles foncier installation agriculteurs transmission ferme bâtiments réserve',
    versions: [
      'saforcada-charte-inventorier-terres-et-fermes-sans-repreneur-v1',
      'saforcada-controler-prises-controle-indirectes-foncier-agricole-v1',
      'saforcada-diagnostic-guichet-installation-transmission-agricole-v1',
    ],
  },
  {
    id: 'climat-reparation-machines-agricoles',
    theme: 'climat',
    title:
      'Quelles garanties pour réparer les équipements agricoles et garder accès à leurs logiciels ?',
    terms:
      'tracteur machines outils pièces réparation données compatibilité abonnement agriculture',
    versions: [
      'saforcada-charte-garantir-reparation-acces-donnees-machines-agricoles-v1',
    ],
  },
  {
    id: 'immigration-procedure-asile',
    theme: 'immigration',
    title: 'Où et comment déposer une demande d’asile ?',
    terms:
      'asile protection demande ambassade consulat frontière réfugié recours garanties pôles examen examiner étranger hors territoire',
    versions: ['saforcada-asile-ambassades-consulats-v2'],
  },
  {
    id: 'institutions-droit-vote-nationalite',
    theme: 'institutions',
    title:
      'Quelles conditions de nationalité pour voter ou se présenter à une élection ?',
    terms:
      'citoyenneté française européen vote éligibilité municipal élection nationalité résident',
    versions: [
      'saforcada-charte-reserver-vote-et-eligibilite-aux-citoyens-francais-v1',
    ],
  },
  {
    id: 'securite-droits-defense-et-presomption',
    theme: 'securite',
    title:
      'Quelles garanties pour la présomption d’innocence et les droits de la défense ?',
    terms:
      'présomption innocence avocat défense preuve prévenu suspect mesure sûreté',
    versions: [
      'saforcada-charte-reexaminer-mesures-de-surete-avant-jugement-v1',
    ],
  },
  {
    id: 'securite-protection-temoins-alertes',
    theme: 'securite',
    title: 'Comment protéger les témoins, victimes et lanceurs d’alerte ?',
    terms:
      'témoin lanceur alerte représailles bonnes foi signalement justice restaurative',
    versions: [
      'saforcada-charte-proteger-temoins-et-lanceurs-alerte-des-represailles-v1',
      'saforcada-charte-assurer-information-victimes-et-justice-restaurative-avec-consentement-v1',
    ],
  },
  {
    id: 'travail-foncier-industriel',
    theme: 'travail',
    title: 'Comment trouver du foncier pour les projets industriels ?',
    terms:
      'foncier industriel friche dépollution réindustrialisation usine parcelle industrielle terrain extension production artificialisation portage',
    versions: [
      'retailleau-lr-foncier-bonus-malus-requalification-friches-v1',
      'retailleau-lr-foncier-reconnaitre-interet-public-friches-v1',
      'retailleau-lr-foncier-portage-societes-regionales-et-nationale-v1',
      'retailleau-lr-foncier-objectifs-friches-et-extensions-v1',
      'retailleau-lr-foncier-mutualiser-expertise-depollution-v1',
      'retailleau-lr-foncier-orienter-tse-vers-foncier-economique-v1',
      'retailleau-lr-foncier-exempter-extension-inventaires-hors-espace-sensible-v1',
    ],
  },
  {
    id: 'travail-rupture-contrat',
    theme: 'travail',
    title:
      'Quelles règles pour le licenciement et la rupture du contrat de travail ?',
    terms:
      'licenciement rupture contrat arrêt maladie désorganisation inaptitude médecine travail motif procédure préavis',
    versions: [
      'retailleau-lr-code-socle-licenciement-arret-maladie-v1',
      'retailleau-lr-code-socle-inaptitude-sauf-origine-professionnelle-v1',
    ],
  },
  {
    id: 'numerique-infrastructures-territoires',
    theme: 'numerique',
    title:
      'Comment développer les infrastructures numériques dans les territoires ?',
    terms:
      'infrastructures numériques équipement rural territoires réseaux fibre investissement territoires desserte réseau couverture accès internet',
    versions: [
      'polony-outre-mer-reduire-surcouts-telecoms-v1',
      'groupe-rn-france-entreprend-infrastructures-numeriques-repartir-activites-v1',
    ],
  },
  {
    id: 'logement-financement-propriete',
    theme: 'logement',
    title: 'Comment financer l’achat de sa résidence principale ?',
    terms:
      'crédit immobilier prêt taux portabilité transfert achat résidence principale accession bancaire banque emprunt',
    versions: [
      'retailleau-campagne-transfert-credit-entre-logements-familles-v1',
    ],
  },
  {
    id: 'europe-traite-souverainete',
    theme: 'europe',
    title:
      'Comment contrôler la négociation, la ratification et l’application des traités ?',
    terms:
      'accords constitution contrôle traités extradition ratification souveraineté réciprocité révision retrait',
    versions: [
      'saforcada-charte-traites-clauses-revision-retrait-v1',
      'saforcada-charte-reecrire-article-55-hierarchie-traites-v1',
      'saforcada-charte-inventorier-traites-dans-six-mois-v1',
      'saforcada-charte-controler-clauses-arbitrage-international-v1',
      'saforcada-charte-proteger-personnes-et-donnees-lois-extraterritoriales-v1',
      'saforcada-charte-evaluer-reciprocite-accords-internationaux-v1',
    ],
  },
  {
    id: 'europe-presence-diplomatique',
    theme: 'europe',
    title:
      'Quelles priorités pour la diplomatie française et la protection des ressortissants ?',
    terms:
      'consulaire ressortissants ambassades conseil sécurité ONU représentation réseau diplomatique',
    versions: [
      'saforcada-charte-maintenir-reseau-consulaire-diplomatique-universel-v1',
      'saforcada-charte-conserver-siege-francais-veto-onu-v1',
      'saforcada-charte-maintenir-plans-consulaires-et-assistance-v1',
      'fauvergue-differer-dialogue-algerie-autres-pays-maghreb-v1',
    ],
  },
  {
    id: 'europe-reserve-condition-militaire',
    theme: 'europe',
    title:
      'Comment organiser la réserve et améliorer la condition des militaires ?',
    terms:
      'gendarmerie défense territoriale réserve service volontaire militaires solde équipement entraînement famille blessés carrière',
    versions: [
      'saforcada-charte-deux-echelons-reserve-militaire-v1',
      'saforcada-charte-gendarmerie-pivot-defense-territoire-v1',
      'saforcada-charte-compenser-employeurs-reservistes-v1',
      'saforcada-charte-ameliorer-solde-carrieres-et-accompagnement-familles-militaires-v1',
      'saforcada-charte-referent-reconversion-et-soins-blesses-militaires-v1',
      'saforcada-charte-ouvrir-preparations-militaires-volontaires-lycees-universites-v1',
    ],
  },
  {
    id: 'sante-droits-des-patients',
    theme: 'sante',
    title: 'Quels droits garantir aux patients et à leurs représentants ?',
    terms:
      'consentement dossier médical information patients représentants usagers directives',
    versions: ['saforcada-charte-droits-patients-et-representants-v1'],
  },
  {
    id: 'sante-conditions-des-soignants',
    theme: 'sante',
    title: 'Quelles conditions de travail pour les soignants ?',
    terms:
      'rémunération soignants gardes stages astreintes qualification délégation sécurité',
    versions: [
      'saforcada-charte-reconnaitre-contraintes-services-soins-v1',
      'saforcada-charte-partage-taches-cliniques-certifie-v1',
      'saforcada-charte-proteger-professionnels-sante-apres-violence-v1',
    ],
  },
  {
    id: 'sante-prevention-suicide-addictions',
    theme: 'sante',
    title: 'Comment prévenir le suicide et prendre en charge les addictions ?',
    terms:
      'crise prévention addictions alcool tabac réduction risques tentative',
    versions: [
      'saforcada-charte-suivi-apres-tentative-suicide-v1',
      'saforcada-charte-reduction-des-risques-addictions-v1',
    ],
  },
  {
    id: 'sante-ehpad-qualite',
    theme: 'sante',
    title: 'Quelles garanties de qualité dans les Ehpad ?',
    terms: 'ehpad maison retraite contrôles effectifs médecin fonds publics',
    versions: ['saforcada-charte-publier-effectifs-et-fonds-publics-ehpad-v1'],
  },
  {
    id: 'sante-ia-decision-clinique',
    theme: 'sante',
    title: 'Quelles règles encadrent l’IA dans les décisions de soin ?',
    terms:
      'intelligence artificielle algorithmique diagnostic imagerie explicabilité',
    versions: [
      'saforcada-charte-controle-humain-decisions-ia-medicale-v1',
      'attal-unicancer-compagnon-medical-ia-v1',
    ],
  },
  {
    id: 'sante-fraude-assurance-maladie',
    theme: 'sante',
    title: 'Comment contrôler la fraude à l’Assurance maladie ?',
    terms:
      'contrôles facturation assurance maladie fraude erreur indus remboursement soins',
    versions: ['saforcada-charte-controles-cibles-fraude-et-droit-erreur-v1'],
  },
  {
    id: 'justice-familiale',
    theme: 'securite',
    title: 'Comment organiser la justice familiale et protéger les enfants ?',
    terms:
      'résidence autorité parentale pensions justice familiale médiation garde placement',
    versions: [
      'saforcada-charte-entendre-enfant-selon-age-v1',
      'saforcada-charte-accelerer-justice-familiale-et-mediation-sure-v1',
    ],
  },
  {
    id: 'sante-pma-gpa-bioethique',
    theme: 'sante',
    title: 'Quelles règles pour la PMA et la gestation pour autrui ?',
    terms:
      'PMA GPA procréation médicalement assistée bioéthique gestation pour autrui filiation',
    versions: ['saforcada-charte-encadrement-pma-et-interdiction-gpa-v1'],
  },
  {
    id: 'logement-adapter-logement-famille',
    theme: 'logement',
    title: 'Comment aider les familles à accéder à un logement adapté ?',
    terms:
      'suroccupation taille logement famille parents mutation parc social naissance',
    versions: [
      'saforcada-charte-faciliter-mutation-logement-apres-naissance-v1',
    ],
  },
  {
    id: 'travail-vie-professionnelle-famille',
    theme: 'travail',
    title: 'Comment faciliter la conciliation entre vie familiale et travail ?',
    terms:
      'parentalité horaires télétravail congés enfant malade déconnexion garde accord entreprise',
    versions: ['saforcada-charte-accords-entreprise-horaires-familles-v1'],
  },
  {
    id: 'education-outils-numeriques-scolaires',
    theme: 'education',
    title:
      'Quels outils numériques employer dans les écoles et les établissements ?',
    terms:
      'logiciels cloud éducatif données élèves mineurs fournisseur modèles outils pédagogiques interopérabilité',
    versions: [
      'saforcada-charte-outils-educatifs-souverains-et-protection-mineurs-v1',
    ],
  },
  {
    id: 'institutions-modes-de-scrutin-citoyen',
    theme: 'institutions',
    title: 'Comment les citoyens voteraient-ils sur les propositions ?',
    terms:
      'vote échelle oui non référendum consultation résultat scrutin ODANIE',
    versions: [
      'revillon-apreval-options-vote-oui-non-ou-echelle-v1',
      'revillon-apreval-soumettre-aussi-projet-societe-global-au-vote-v1',
    ],
  },
  {
    id: 'institutions-transparence-delegation-vote',
    theme: 'institutions',
    title: 'Qui pourrait voir les délégations de vote ?',
    terms:
      'publicité transparence compte citoyen chaîne délégation relais soutien graphe révocation',
    versions: [
      'revillon-apreval-visualiser-publiquement-chaines-de-soutien-v1',
    ],
  },
  {
    id: 'fiscalite-institutions-monetaires',
    theme: 'fiscalite',
    title:
      'Comment organiser la politique monétaire et le financement du Trésor ?',
    terms:
      'Banque de France gouvernorat circuit Trésor avances contrôle des capitaux changes objectif inflation',
    versions: [
      'branco-voie-gouverneur-banque-france-elu-circuit-tresor-v1',
      'branco-voie-controle-changes-capitaux-v1',
      'branco-voie-relever-objectifs-inflation-v1',
      'branco-lettre-juvin-devaluer-monnaie-v1',
    ],
  },
  {
    id: 'fiscalite-regulation-bancaire-financiere',
    theme: 'fiscalite',
    title: 'Comment encadrer les banques et les marchés financiers ?',
    terms:
      'banques dépôt affaires autorité marchés financiers frais bancaires finance fonds SWIFT séparation spéculation registre bénéficiaires',
    versions: [
      'branco-voie-renforcer-services-bancaires-gratuits-v1',
      'branco-voie-reformer-mifid-ii-v1',
      'branco-voie-alternative-swift-paiements-v1',
      'branco-voie-separer-banques-depot-affaires-v1',
      'branco-voie-fonds-regles-prudentielles-concurrence-v1',
      'branco-voie-interdire-placement-speculatif-matieres-agricoles-v1',
      'branco-voie-rattacher-amf-defenseur-peuples-v1',
      'branco-voie-controle-frais-bancaires-plafonds-v1',
    ],
  },
  {
    id: 'fiscalite-declaration-comptabilite',
    theme: 'fiscalite',
    title: 'Comment organiser les déclarations et la comptabilité fiscales ?',
    terms:
      'démarches impôts comptabilité fiscale déclaration recettes dépenses virement identifiant',
    versions: [
      'branco-voie-service-public-comptabilite-v1',
      'branco-voie-classification-fiscale-operations-bancaires-v1',
      'branco-voie-identifiant-contribuable-paiements-v1',
      'branco-voie-declarations-fiscales-sociales-integrees-v1',
      'branco-voie-publication-revenus-fiscaux-v1',
      'branco-voie-automatiser-collecte-tva-banques-v1',
    ],
  },
  {
    id: 'numerique-souverainete-industrielle',
    theme: 'numerique',
    title:
      'Comment développer des capacités industrielles et des infrastructures numériques souveraines ?',
    terms:
      'souveraineté numérique télécoms semi-conducteurs stockage robots fonderie photonique standard composants',
    versions: [
      'branco-voie-exproprier-operateurs-telephonie-internet-v1',
      'branco-voie-normalisation-numerique-capacites-nationales-v1',
      'branco-voie-plan-independance-numerique-vingt-ans-v1',
      'branco-voie-rearmement-telecoms-par-acquisitions-v1',
      'branco-voie-creer-filiere-robotique-v1',
      'branco-voie-plan-calcul-stmicro-riscv-v1',
      'branco-voie-maitrise-composants-logiciels-intermediaires-v1',
      'branco-voie-tsmc-filiere-euv-v1',
      'branco-voie-poles-numeriques-toulouse-lorraine-v1',
      'branco-stockage-souverain-v1',
      'branco-corps-etat-logiciel-v1',
      'branco-creer-un-corps-public-specialise-dans-les-telecommunications-v1',
      'branco-reunir-les-reseaux-et-les-telecommunications-sous-un-operateur-unique-v1',
      'branco-developper-avec-eutelsat-et-arianespace-une-offre-concurrente-de-starlink-v1',
      'lisnard-commande-publique-champions-technologiques-v1',
      'lisnard-marsily-maitriser-routeurs-modeles-ia-v1',
    ],
  },
  {
    id: 'numerique-droits-et-plateformes',
    theme: 'numerique',
    title:
      'Quels droits et quelles obligations pour les plateformes et les utilisateurs ?',
    terms:
      'droits des utilisateurs données interopérabilité plateforme transparence alternatives habeas corpus',
    versions: [
      'branco-voie-habeas-corpus-numerique-v1',
      'branco-voie-reclamer-compensation-donnees-pour-llm-v1',
      'branco-transparence-algorithmes-sociaux-v1',
      'branco-interessement-donnees-personnelles-v1',
      'branco-interop-plateformes-v1',
    ],
  },
  {
    id: 'securite-politiques-penales-procedure',
    theme: 'securite',
    title:
      'Quelles garanties et règles pour les enquêtes et les procédures pénales ?',
    terms:
      'garde à vue prescription enquête juge magistrat poursuite preuve commission rogatoire audience procédure parquet publicité',
    versions: [
      'branco-voie-retablir-procedure-droit-commun-antiterrorisme-v1',
      'branco-voie-normaliser-procedures-trafics-stupefiants-v1',
      'branco-voie-renforcer-role-parties-instruction-prealable-v1',
      'branco-voie-rapport-faits-criminels-juge-instruction-v1',
      'branco-voie-fin-intime-conviction-magistrats-v1',
      'branco-voie-interdire-conclusions-ecrites-penal-v1',
      'branco-voie-publier-peines-casier-judiciaire-v1',
      'branco-voie-sanctionner-violations-confidentialite-procedure-v1',
      'branco-voie-autoriser-consultation-dossiers-penaux-apres-procedure-v1',
      'branco-voie-lois-orientation-penale-cinq-ans-v1',
      'branco-voie-prescription-trois-ans-delits-dix-ans-crimes-v1',
      'branco-voie-retablir-instructions-individuelles-publier-v1',
      'branco-voie-nullite-depassement-delais-interlocutoires-v1',
      'branco-voie-limiter-constitution-partie-civile-v1',
      'branco-voie-plafonner-garde-a-vue-v1',
      'branco-voie-expertises-psy-double-aveugle-v1',
      'branco-voie-proteger-mouvements-syndicaux-politiques-procedures-speciales-v1',
      'branco-voie-sanctionner-calomnies-faux-temoignages-referes-v1',
      'branco-voie-abroger-harcelement-infraction-autonome-v1',
      'branco-voie-jury-citoyen-sanctions-violations-droits-parties-v1',
      'branco-voie-garantir-droit-appel-judiciaire-v1',
      'branco-voie-publier-dossiers-action-publique-affaires-signalees-v1',
      'branco-voie-appel-defenseur-peuples-decisions-judiciaires-v1',
      'fauvergue-reponse-justice-des-premiere-infraction-v1',
    ],
  },
  {
    id: 'europe-francophonie-cooperations',
    theme: 'europe',
    title: 'Quelles alliances et institutions pour la Francophonie ?',
    terms:
      'Francophonie Union Pays Francophones BRICS OIF coopération diplomatie',
    versions: [
      'branco-voie-creer-union-pays-francophones-v1',
      'branco-voie-integrer-brics-union-francophone-v1',
      'branco-voie-investir-francophonie-enseignement-recherche-v1',
    ],
  },
  {
    id: 'institutions-regulation-audiovisuel',
    theme: 'institutions',
    title:
      'Comment réglementer les médias audiovisuels et les plateformes de vidéo ?',
    terms:
      'audiovisuel fréquences télévision diffusion arcom vidéo demande cinéma chronologie production',
    versions: [
      'branco-voie-obligations-production-diffusion-acteurs-etrangers-v1',
      'branco-voie-reformer-arcom-sanction-presse-ecrite-v1',
      'branco-voie-revoir-frequences-autorisation-vod-v1',
      'branco-voie-reformer-chronologie-medias-v1',
      'branco-voie-internaliser-production-audiovisuel-public-v1',
    ],
  },
  {
    id: 'logement-aides-et-attribution',
    theme: 'logement',
    title:
      'Quelles aides au logement et quelles conditions d’attribution dans le parc social ?',
    terms:
      'APL aides personnelles logement locataire éligibilité attribution logement social délai bail HLM',
    versions: [
      'branco-voie-supprimer-aides-logement-et-dispositifs-action-logement-v1',
      'branco-voie-etat-logement-social-attribution-un-an-et-bail-v1',
    ],
  },
  {
    id: 'climat-politique-energetique',
    theme: 'climat',
    title:
      'Comment organiser les marchés, les infrastructures et les aides dans l’énergie ?',
    terms:
      'électricité marché européen soutien local renouvelables hydroélectricité stockage hydrocarbures mines',
    versions: [
      'roussel-sortir-marche-europeen-electricite-v2',
      'branco-voie-conditionner-aides-energies-alternatives-fabrication-locale-v1',
      'branco-voie-arreter-privatisation-hydroelectricite-v1',
      'branco-voie-stocker-electricite-limiter-ecretement-v1',
      'branco-voie-electrifier-derniers-usages-fossiles-v1',
      'branco-voie-relancer-exploration-hydrocarbures-guyane-v1',
      'branco-lettre-juvin-reorienter-investissements-electricite-v1',
      'branco-lettre-juvin-reorienter-accords-hydrocarbures-v1',
    ],
  },
  {
    id: 'institutions-election-financement-campagnes',
    theme: 'institutions',
    title:
      'Comment organiser les élections, les campagnes et leur financement ?',
    terms:
      'vote obligatoire blanc listes électorales parrainages présidentielle durée sondages compte campagne financement scrutin',
    versions: [
      'branco-voie-creer-conge-republicain-candidatures-v1',
      'branco-voie-inscription-automatique-listes-et-vote-obligatoire-v1',
      'branco-voie-banque-publique-financement-vie-politique-v1',
      'branco-voie-prendre-en-compte-vote-blanc-et-nul-v1',
      'branco-voie-parrainages-citoyens-plus-soutien-maires-v1',
      'branco-voie-campagne-presidentielle-plus-longue-egalite-parole-v1',
      'branco-voie-interdire-sondages-un-an-presidentielle-v1',
      'branco-voie-institut-public-unique-sondages-v1',
    ],
  },
  {
    id: 'securite-politique-prostitution',
    theme: 'securite',
    title:
      'Quelles règles pour la prostitution et la lutte contre le proxénétisme ?',
    terms:
      'prostitution maisons closes proxénétisme clients traite législation santé',
    versions: ['branco-voie-referendum-statut-prostitution-options-v1'],
  },
  {
    id: 'institutions-transparence-probite',
    theme: 'institutions',
    title:
      'Comment contrôler la probité et la transparence des responsables publics ?',
    terms:
      "déclarations de patrimoine agendas conflits d'intérêts contrôle probité corruption enquêtes",
    versions: [
      'branco-voie-comite-poursuites-atteintes-biens-publics-v1',
      'branco-voie-mettre-sous-sequestre-archives-communications-elus-v1',
      'branco-voie-publier-agendas-gouvernement-elus-v1',
      'mlekuz-interdire-avantages-offerts-constituants-v1',
    ],
  },
  {
    id: 'agriculture-controles-exploitations',
    theme: 'agriculture',
    title:
      'Comment contrôler les exploitations et instruire les projets agricoles ?',
    terms:
      'contrôles agricoles exploitation sanction présomption de bonne foi contentieux recours autorisation projet agricole',
    versions: [
      'retailleau-lr-agriculture-presomption-bonne-foi-controles-v1',
      'retailleau-lr-agriculture-resserrer-recours-projets-agricoles-v1',
      'polony-projet-guichet-unique-controles-coordonnes-agricoles-v1',
    ],
  },
  {
    id: 'agriculture-information-alimentaire',
    theme: 'agriculture',
    title:
      'Quelles informations sur l’origine et la composition des aliments ?',
    terms:
      'étiquetage origine ingrédients composition dénomination alimentaire viande information consommateur',
    versions: [
      'retailleau-lr-agriculture-etiqueter-origine-ingredients-10-pour-cent-v1',
      'retailleau-lr-agriculture-reserver-denominations-elevage-v1',
    ],
  },
  {
    id: 'agriculture-aides-pac',
    theme: 'agriculture',
    title:
      'Comment répartir et verser les aides de la politique agricole commune ?',
    terms:
      'PAC aides directes forfait petits agriculteurs dégressivité hectares versement investissement plan stratégique national',
    versions: [
      'philippot-social-agriculture-v2',
      'retailleau-lr-agriculture-relever-seuil-degressivite-aides-v1',
      'retailleau-lr-agriculture-relever-forfait-petites-fermes-v1',
      'retailleau-lr-agriculture-verser-aides-investissement-par-anticipation-v1',
      'retailleau-lr-agriculture-fixer-objectifs-production-par-filiere-v1',
      'polony-projet-garantir-revenu-agricole-smic-v1',
      'lassalle-evoquer-quatre-milliards-campagnes-agriculture-v1',
    ],
  },
  {
    id: 'travail-sante-au-travail',
    theme: 'travail',
    title: 'Quelles obligations de santé et de sécurité au travail ?',
    terms:
      'obligation sécurité prévention risques professionnels conditions travail obligation de moyens résultat employeur salariés',
    versions: [
      'retailleau-lr-industrie-obligation-moyens-securite-v1',
      'retailleau-lr-normes-aligner-procedures-desamiantage-v1',
      'retailleau-lr-normes-permettre-visites-embauche-medecine-ville-v1',
      'retailleau-lr-normes-aligner-limites-exposition-poussieres-bois-v1',
      'retailleau-lr-normes-geler-valeurs-limites-exposition-nationales-v1',
      'retailleau-lr-normes-espacer-verification-equipements-pression-v1',
      'retailleau-lr-normes-limiter-surtransposition-atex-v1',
      'retailleau-lr-normes-libre-choix-centre-sante-travail-v1',
      'retailleau-lr-normes-passeport-securite-quinze-jours-v1',
    ],
  },
  {
    id: 'logement-attribution-et-occupation',
    theme: 'logement',
    title:
      'Comment attribuer les logements sociaux et organiser leur occupation ?',
    terms:
      'HLM attribution parc social Action Logement contingent préfectoral locataires occupation taille ménage mobilité parc social',
    versions: [
      'retailleau-lr-famille-ramener-contingent-action-logement-cinq-pour-cent-v1',
      'retailleau-lr-famille-reexaminer-situation-locataires-hlm-cinq-ans-v1',
      'retailleau-lr-famille-maintenir-loyer-metre-carre-plus-petit-hlm-v1',
    ],
  },
  {
    id: 'travail-obligations-effectif-entreprise',
    theme: 'travail',
    title:
      'Quelles obligations pour les entreprises selon leur nombre de salariés ?',
    terms:
      'seuils effectifs salariés entreprises employeur CSE comité économique social base de données économiques BDESE déclaration seuil',
    versions: [
      'retailleau-lr-normes-simplifier-nombre-elus-cse-v1',
      'retailleau-lr-normes-generaliser-tese-cesu-paie-tpe-v2',
      'retailleau-lr-normes-unifier-calcul-effectifs-sur-douze-mois-v1',
    ],
  },
  {
    id: 'institutions-egalite-genre',
    theme: 'institutions',
    title:
      'Comment prendre en compte l’égalité femmes-hommes dans les administrations et les budgets ?',
    terms:
      'titres féminisation documents officiels budgets genre égalité femmes hommes sexisme nom conjoint',
    versions: [
      'melenchon-feminisme-feminiser-titres-textes-officiels-v1',
      'melenchon-feminisme-supprimer-categories-sexe-documents-officiels-v1',
      'melenchon-feminisme-respect-choix-nom-femmes-mariees-v1',
    ],
  },
  {
    id: 'securite-prostitution-et-traite',
    theme: 'securite',
    title:
      'Comment protéger les personnes exposées à la prostitution et à la traite ?',
    terms:
      'prostitution traite proxénétisme parcours de sortie AFIS accompagnement victimes',
    versions: [
      'melenchon-feminisme-renforcer-parcours-sortie-prostitution-v1',
      'melenchon-feminisme-abroger-incriminations-entraide-prostitution-v1',
      'melenchon-feminisme-former-soignants-violences-prostitution-v1',
      'melenchon-feminisme-etendre-protection-victimes-proxenetisme-v1',
    ],
  },
  {
    id: 'sante-droits-reproductifs',
    theme: 'sante',
    title:
      'Comment améliorer l’accès aux soins reproductifs et après la naissance ?',
    terms:
      'contraception gynécologie PMA congélation ovocytes post-partum grossesse accouchement endométriose syndrome SOPK',
    versions: [
      'melenchon-feminisme-soutenir-contraception-masculine-v1',
      'melenchon-feminisme-prevenir-depression-postpartum-v1',
      'melenchon-feminisme-autoriser-diagnostic-preimplantatoire-aneuploidies-v1',
      'melenchon-feminisme-informer-congelation-ovocytes-v1',
      'melenchon-feminisme-ouvrir-centres-publics-congelation-ovocytes-v1',
      'melenchon-feminisme-recherche-gynecologie-endometriose-sopk-v1',
      'melenchon-ruralites-consultations-pma-hopitaux-proximite-v1',
    ],
  },
  {
    id: 'securite-lutte-antiterroriste',
    theme: 'securite',
    title: 'Quelles règles et quels moyens pour lutter contre le terrorisme ?',
    terms:
      'lutte antiterroriste terrorisme financement état urgence libertés forces enquête',
    versions: [
      'melenchon-livre-financement-terrorisme-poursuites-v1',
      'melenchon-livre-evaluer-et-abroger-dispositions-etat-urgence-v1',
      'fauvergue-contester-retour-combattants-francais-detenus-syrie-v1',
      'fauvergue-strategie-commune-antiterroriste-long-terme-v1',
      'fauvergue-associer-controles-identite-et-frontieres-v1',
      'fauvergue-plus-de-renseignement-algorithmique-enquete-v1',
    ],
  },
  {
    id: 'sante-prevention-pandemies',
    theme: 'sante',
    title: 'Comment se préparer aux épidémies et aux pandémies ?',
    terms:
      'pandémie épidémie préparation catastrophes naturelles santé publique',
    versions: [
      'melenchon-livre-reconnaitre-pandemies-catastrophes-naturelles-v1',
    ],
  },
  {
    id: 'institutions-politique-spatiale',
    theme: 'institutions',
    title: 'Quelle politique pour les activités spatiales ?',
    terms:
      'espace politique spatiale CNES satellites exploration traité Lune orbite',
    versions: [
      'melenchon-livre-confier-maitrise-oeuvre-spatiale-cnes-v1',
      'melenchon-livre-participer-aux-missions-systeme-solaire-v1',
      'melenchon-livre-ratifier-traite-lune-regles-non-appropriation-v1',
      'melenchon-livre-planifier-transition-industrie-spatiale-v1',
    ],
  },
  {
    id: 'securite-violences-discriminatoires',
    theme: 'securite',
    title:
      'Comment lutter contre les violences et discriminations liées au genre ou à l’orientation sexuelle ?',
    terms:
      'homophobie transphobie LGBT thérapies de conversion égalité non-discrimination',
    versions: [
      'melenchon-livre-appliquer-interdiction-therapies-conversion-v1',
    ],
  },
  {
    id: 'institutions-droit-vote',
    theme: 'institutions',
    title: 'Qui pourrait voter aux élections ?',
    terms:
      'droit de vote élections locales étrangers âge électeur vote scrutin citoyens',
    versions: ['melenchon-livre-vote-etrangers-elections-locales-v1'],
  },
  {
    id: 'institutions-commemorations',
    theme: 'institutions',
    title: 'Quelles dates et quels actes de commémoration ?',
    terms:
      'commémoration historique jours fériés mémoire reconnaissance esclavage',
    versions: [
      'melenchon-livre-faire-du-4-fevrier-jour-ferie-memoire-esclavage-v1',
    ],
  },
  {
    id: 'europe-francophonie',
    theme: 'europe',
    title: 'Quels projets pour la coopération francophone ?',
    terms:
      'francophonie francophone langue français médias audiovisuel culture coopération échanges',
    versions: [
      'melenchon-livre-renforcer-medias-audiovisuels-francophones-v1',
      'melenchon-livre-recreer-scenes-culturelles-francophones-v1',
    ],
  },
  {
    id: 'social-lien-rural',
    theme: 'social',
    title: 'Comment lutter contre l’isolement en milieu rural ?',
    terms:
      'isolement solitude visites agriculteurs lieux intergénérationnels cafés associatifs campagnes',
    versions: [
      'melenchon-ruralites-redeployer-espaces-gratuite-v1',
      'melenchon-ruralites-lieux-intergenerationnels-cafes-associatifs-v1',
      'melenchon-visites-a-domicile-et-reseaux-voisinage-contre-isolement-rural-v1',
    ],
  },
  {
    id: 'education-maillage-rural',
    theme: 'education',
    title: 'Comment préserver l’offre scolaire dans les campagnes ?',
    terms:
      'ruralités classe unique trajet scolaire lycées écoles rurales carte scolaire fermetures',
    versions: [
      'melenchon-ruralites-diversifier-options-lycees-ruraux-v1',
      'melenchon-maintenir-ecoles-rurales-classe-unique-v1',
      'lisnard-classes-rurales-plusieurs-niveaux-v1',
      'place-publique-freiner-fermetures-ecoles-rurales-v1',
    ],
  },
  {
    id: 'numerique-acces-internet',
    theme: 'numerique',
    title: 'Comment étendre l’accès à Internet et au réseau mobile ?',
    terms: 'fibre couverture mobile réseau internet zones blanches accès Wi-Fi',
    versions: [
      'polony-outre-mer-reduire-surcouts-telecoms-v1',
      'melenchon-ruralites-reseaux-mobiles-ruraux-controle-public-v1',
      'dlf-mobile-zones-blanches-penalites-v1',
      'melenchon-ouvrir-wifi-public-gratuit-ruralites-v1',
    ],
  },
  {
    id: 'travail-commerce-rural',
    theme: 'travail',
    title:
      'Comment soutenir les commerces et l’activité économique dans les villages ?',
    terms:
      'commerces marchés villages campagnes ruralité grandes surfaces coworking proximité',
    versions: [
      'melenchon-ruralites-critere-zan-nouvelles-grandes-surfaces-v1',
      'melenchon-ruralites-espaces-travail-partages-proximite-v1',
      'melenchon-ruralites-marches-ruraux-priorite-producteurs-artisans-v1',
      'melenchon-aider-installation-commerces-villages-v1',
    ],
  },
  {
    id: 'travail-tourisme-rural',
    theme: 'travail',
    title: 'Comment organiser le tourisme dans les campagnes ?',
    terms:
      'tourisme saisonniers auberges offices tourisme sites naturels ruralités',
    versions: [
      'melenchon-ruralites-offices-tourisme-mutualises-v1',
      'melenchon-ruralites-logement-droits-travailleurs-saisonniers-v1',
      'melenchon-ruralites-auberges-jeunesse-ruralites-v1',
      'melenchon-ruralites-organiser-acces-sites-naturels-touristiques-v1',
    ],
  },
  {
    id: 'retraites-organisation-regimes-solidarite',
    theme: 'retraites',
    title:
      'Comment organiser les régimes de retraite et financer la solidarité ?',
    terms:
      'caisses de retraite régime public privé solidarité nationale part non contributive non assurantielle cotisations fusion harmonisation financement pensions',
    versions: [
      'branco-retraites-aligner-regimes-et-taux-de-retour-v1',
      'branco-retraites-rendre-visible-part-solidarite-v1',
      'branco-retraites-fusionner-caisses-publiques-et-privees-v1',
      'attal-compte-individuel-droits-retraite-v1',
    ],
  },
  {
    id: 'climat-littoraux',
    theme: 'climat',
    title: 'Comment protéger et adapter le littoral ?',
    terms:
      'littoral côtes recul trait de côte érosion sargasses aires côtières',
    versions: [
      'melenchon-preserver-et-evaluer-loi-littoral-v1',
      'melenchon-prioriser-logement-residents-littoral-v1',
      'melenchon-fonds-national-erosion-cotiere-v1',
      'melenchon-retablir-financement-conservatoire-du-littoral-v1',
      'melenchon-ports-a-sec-cales-publiques-nettoyage-v1',
    ],
  },
  {
    id: 'climat-aires-marines',
    theme: 'climat',
    title: 'Quelles protections pour les espaces et les espèces marines ?',
    terms:
      'aires marines protégées littoral biodiversité marine réserves poissons',
    versions: [
      'melenchon-objectif-proteger-30-pourcent-espace-maritime-v1',
      'melenchon-evaluer-et-connecter-aires-marines-protegees-v1',
      'melenchon-exclure-capture-et-industrie-reserves-marines-v1',
      'melenchon-creer-reserves-marines-clipperton-et-taaf-v1',
      'melenchon-limiter-trafic-aux-abords-aires-marines-v1',
      'melenchon-interdire-ancrage-plaisance-habitats-sensibles-v1',
    ],
  },
  {
    id: 'climat-transport-maritime',
    theme: 'climat',
    title: 'Comment organiser et décarboner le transport maritime ?',
    terms: 'ports fret maritime navires flotte chantiers navals décarbonation',
    versions: [
      'melenchon-flecher-recettes-ets-transport-maritime-v1',
      'melenchon-electrifier-quais-ports-2030-v1',
      'melenchon-ouvrir-lignes-cargo-voile-ports-secondaires-v1',
      'melenchon-plan-ecologique-zones-industrialo-portuaires-v1',
      'melenchon-plan-national-fret-fluvial-portuaire-cabotage-v1',
      'melenchon-renforcer-fret-ferroviaire-fluvial-axe-rhone-v1',
      'melenchon-achever-chatiere-port-havre-v1',
      'melenchon-programme-conversion-navires-existants-v1',
      'melenchon-conditionner-aides-navires-construction-france-et-decarbonation-v1',
      'melenchon-flotte-strategique-million-tonnes-sous-pavillon-francais-v1',
      'melenchon-prime-remplacement-navires-plus-30-ans-v1',
    ],
  },
  {
    id: 'travail-metiers-mer',
    theme: 'travail',
    title: 'Comment former et protéger les professionnels de la mer ?',
    terms:
      'pêcheurs marins ports qualifications métiers de la mer marine marchande',
    versions: [
      'melenchon-defendre-pavillon-francais-remorquage-lamanage-v1',
      'melenchon-plan-egalite-metiers-mer-v1',
      'melenchon-universite-francophone-metiers-de-la-mer-v1',
      'melenchon-developper-decouverte-peche-tourisme-v1',
      'melenchon-financer-renouvellement-sauvetage-snsm-v1',
      'melenchon-creer-erasmus-mer-v1',
      'melenchon-nationaliser-atelier-reparation-navale-brest-v1',
      'melenchon-statut-intermittent-reparation-navale-v1',
      'melenchon-pavillon-francais-premier-registre-liaisons-financees-v1',
      'melenchon-guichet-unique-pavillon-premier-registre-v1',
      'melenchon-coordonner-controle-dreets-dirm-travail-maritime-v1',
      'melenchon-encadrer-recrutement-marins-etrangers-v1',
    ],
  },
  {
    id: 'europe-cooperation-ocean',
    theme: 'europe',
    title: 'Quelles coopérations internationales pour protéger les océans ?',
    terms: 'haute mer océans coopérations maritimes traités diplomatie',
    versions: [
      'melenchon-demander-zones-maritimes-vulnerables-omi-v1',
      'melenchon-proscrire-exploitation-sous-marine-arctique-v1',
      'melenchon-appuyer-aires-protegees-arctique-ocean-austral-v1',
      'melenchon-enceinte-internationale-conflits-arctique-v1',
      'melenchon-fonds-international-reconversion-activites-polluantes-v1',
      'melenchon-reserver-cabotage-europeen-premier-registre-v1',
    ],
  },
  {
    id: 'education-recherche-maritime',
    theme: 'education',
    title: 'Quels moyens pour les sciences de la mer ?',
    terms:
      'chercheurs océans recherche scientifique marine Ifremer Argo recherche polaire',
    versions: [
      'melenchon-institut-ocean-universite-nations-unies-v1',
      'melenchon-renforcer-financement-ifremer-v1',
      'melenchon-renover-outils-scientifiques-maritimes-v1',
      'melenchon-soutenir-recherche-medicale-inserm-organismes-marins-v1',
      'melenchon-appuyer-reseau-balises-argo-v1',
      'melenchon-garantir-flotte-oceanographique-plein-temps-v1',
      'melenchon-remplacer-atalante-par-navire-hybride-v1',
      'melenchon-renouveler-engins-recherche-grands-fonds-2035-v1',
    ],
  },
  {
    id: 'climat-energies-marines',
    theme: 'climat',
    title: 'Quelles énergies renouvelables déployer en mer ?',
    terms: 'offshore hydrolien énergie marine renouvelable éolien en mer',
    versions: [
      'melenchon-atteindre-5-gw-hydrolien-2050-v1',
      'melenchon-actualiser-cartographie-maritime-dix-ans-v1',
      'melenchon-independance-etudes-energies-marines-v1',
      'melenchon-anticiper-etudes-etat-sites-energies-marines-v1',
      'melenchon-energies-marines-adaptees-outre-mer-v1',
      'melenchon-projets-pilotes-energies-marines-et-stockage-v1',
      'melenchon-constituer-base-industrielle-energies-renouvelables-v1',
    ],
  },
  {
    id: 'education-gouvernance-ecoles',
    theme: 'education',
    title: 'Quelles décisions confier aux écoles, collèges et lycées ?',
    terms:
      'autonomie gouvernance évaluation établissements programmes carte scolaire',
    versions: [
      'philippe-education-2-v4',
      'retailleau-lr-rh-enseignants-rectorats-v1',
      'retailleau-lr-regrouper-ecoles-autour-college-v1',
      'retailleau-lr-suppression-conseil-superieur-programmes-v1',
      'retailleau-lr-certification-publique-ecoles-v1',
      'retailleau-lr-education-prioritaire-contrats-cinq-ans-v1',
    ],
  },
  {
    id: 'education-recrutement-enseignants',
    theme: 'education',
    title: 'Comment recruter et former les enseignants ?',
    terms:
      'professeurs concours recrutement académie formation continue première affectation',
    versions: [
      'retailleau-lr-concours-academiques-sauf-agregation-v1',
      'retailleau-lr-ecole-normale-professorat-academie-v1',
      'retailleau-lr-recrutement-ecole-professionnels-experience-v1',
      'retailleau-lr-formation-continue-second-degre-v1',
    ],
  },
  {
    id: 'education-enseignement-professionnel',
    theme: 'education',
    title:
      'Comment organiser la voie professionnelle et l’apprentissage à l’école ?',
    terms:
      'voie professionnelle apprentissage alternance CFA lycées professionnels',
    versions: [
      'retailleau-lr-transfert-lycees-professionnels-regions-v1',
      'retailleau-lr-passage-entreprise-diplomes-professionnels-v1',
      'lisnard-ne-coordonner-lycees-professionnels-centres-apprentissage-v1',
      'attal-ffb-adapter-filieres-lycees-professionnels-v1',
    ],
  },
  {
    id: 'education-inclusion-scolaire',
    theme: 'education',
    title: 'Comment accueillir les élèves en situation de handicap à l’école ?',
    terms:
      'inclusion handicap scolarité enfants autistes dys unités médico-sociales',
    versions: [
      'retailleau-lr-ouverture-classes-dys-autisme-v1',
      'retailleau-lr-unites-medico-sociales-dans-ecoles-v1',
      'polony-handicap-ouvrir-places-ulis-ime-v1',
      'polony-handicap-sport-adapte-ecole-v1',
    ],
  },
  {
    id: 'numerique-espaces-donnees',
    theme: 'institutions',
    title:
      'Comment organiser le partage des données entre acteurs publics et privés ?',
    terms:
      'espaces de données sectoriels partage souveraineté industrie santé EuroDatas',
    versions: [
      'retailleau-lr-espaces-souverains-donnees-sectoriels-v1',
      'retailleau-lr-eurodatas-espaces-sectoriels-v1',
      'attal-unicancer-donnees-sante-chercheurs-trente-jours-v1',
    ],
  },
  {
    id: 'numerique-services-publics',
    theme: 'institutions',
    title:
      'Quel rôle donner à l’intelligence artificielle et aux données dans les services publics ?',
    terms:
      'IA numérisation administrations démarches instruction données publiques transformation',
    versions: [
      'retailleau-lr-utiliser-ia-instruction-controles-publics-v1',
      'retailleau-lr-ministere-plein-exercice-ia-v1',
      'retailleau-lr-budget-numerique-interministeriel-v1',
      'lisnard-ne-donnees-appui-decisions-publiques-v1',
      'cheve-prevoir-standards-communs-pour-relier-administrations-v1',
    ],
  },
  {
    id: 'numerique-videosurveillance',
    theme: 'securite',
    title: 'Quels usages autoriser pour la vidéosurveillance automatisée ?',
    terms:
      'vidéosurveillance caméras IA vision artificielle analyse vidéo reconnaissance faciale',
    versions: ['retailleau-lr-encadrer-video-intelligente-securite-secours-v1'],
  },
  {
    id: 'travail-financement-entreprises',
    theme: 'travail',
    title: 'Comment financer les entreprises et leurs investissements ?',
    terms:
      'capital investissement financement épargne entreprises fonds propres garanties',
    versions: ['retailleau-lr-epargne-longue-ia-bpifrance-v1'],
  },
  {
    id: 'securite-polices-territoriales',
    theme: 'securite',
    title: 'Quels pouvoirs donner aux polices locales ?',
    terms:
      'police municipale territoriale judiciaire officiers recrutement collectivités',
    versions: [
      'lisnard-ne-police-territoriale-recrutement-externe-v1',
      'lisnard-ne-corps-officiers-ministere-public-police-territoriale-v1',
    ],
  },
  {
    id: 'institutions-fiscalite-locale',
    theme: 'fiscalite',
    title: 'Quelles recettes fiscales donner aux collectivités ?',
    terms:
      'impôts locaux recettes autonomie fiscale compensation collectivités',
    versions: ['lisnard-ne-etudier-part-locale-impot-societes-v1'],
  },
  {
    id: 'institutions-services-mode-gestion',
    theme: 'institutions',
    title: 'Qui doit gérer les services publics locaux ?',
    terms:
      'services publics régie délégation gestion privé secteur associatif collectivités',
    versions: ['lisnard-ne-delegation-prive-qualite-service-public-v1'],
  },
  {
    id: 'climat-puits-carbone',
    theme: 'climat',
    title: 'Comment préserver et développer les puits de carbone ?',
    terms: 'carbone stockage forêt sols océans captation puits',
    versions: ['lisnard-ne-programme-international-fixation-carbone-v1'],
  },
  {
    id: 'europe-cooperation-climat',
    theme: 'europe',
    title:
      'Quelles actions climatiques et environnementales mener avec les autres pays ?',
    terms:
      'coopération internationale climat émissions pollution diplomatie environnement',
    versions: [
      'lisnard-ne-cooperation-reduction-emissions-pollutions-sources-v1',
    ],
  },
  {
    id: 'climat-hydrogene',
    theme: 'climat',
    title: 'Quelle place donner à l’hydrogène et aux piles à combustible ?',
    terms:
      'hydrogène électrolyse piles combustible industrie production équipements',
    versions: ['lisnard-ne-developper-equipements-hydrogene-methanol-v1'],
  },
  {
    id: 'fiscalite-epargne',
    theme: 'fiscalite',
    title: 'Quelle fiscalité et quelles garanties pour l’épargne des ménages ?',
    terms: 'fiscalité de l’épargne ponction sur l’épargne assurance vie',
    versions: [
      'attal-nov28-fiscalite-assurance-vie-stable-v1',
      'attal-nov28-preserver-epargne-des-francais-v1',
    ],
  },
  {
    id: 'fiscalite-depenses-publiques',
    theme: 'fiscalite',
    title: 'Comment répartir l’effort de réduction des dépenses publiques ?',
    terms:
      'économies budgétaires baisse des dépenses publiques budgets ministériels dépenses des collectivités',
    versions: [
      'attal-nov28-sanctuariser-budgets-regaliens-v1',
      'philippe-nov28-exiger-de-letat-et-des-collectivites-un-quart-de-leffort-de-redressement-an-v1',
      'tonin-reduire-depenses-non-essentielles-avant-hausse-impots-v1',
    ],
  },
  {
    id: 'education-orientation-metiers',
    theme: 'education',
    title:
      'Comment préparer l’orientation des élèves et leur entrée dans la vie active ?',
    terms:
      'orientation scolaire découverte des métiers lycée professionnel insertion des jeunes',
    versions: [
      'attal-nov28-entrer-plus-tot-vie-active-v1',
      'attal-nov28-contrat-entreprise-lyceen-professionnel-v1',
      'attal-nov28-parcours-orientation-eleves-v1',
      'attal-ffb-adapter-filieres-lycees-professionnels-v1',
      'polony-projet-decouvrir-technique-arts-fabrication-au-college-v1',
      'polony-projet-rendre-secondaire-plus-souple-entre-filieres-v1',
    ],
  },
  {
    id: 'securite-justice-mineurs',
    theme: 'securite',
    title:
      'Quelles règles appliquer aux mineurs et aux parents dans la justice pénale ?',
    terms: 'justice des mineurs excuse de minorité responsabilité des parents',
    versions: [
      'attal-nov28-excuse-de-minorite-attenuee-v1',
      'attal-nov28-responsabilite-deux-parents-mineurs-v1',
      'lisnard-excuse-minorite-attenuation-20-v1',
      'lisnard-creer-etablissements-disciplinaires-fermes-v2',
      'retailleau-courtes-peines-premier-delit-grave-mineurs-v1',
    ],
  },
  {
    id: 'securite-occupation-sans-droit',
    theme: 'securite',
    title: 'Comment traiter les occupations illégales de terrains ?',
    terms:
      'occupation de terrain évacuation de terrain gens du voyage convoi de caravanes',
    versions: [
      'attal-nov28-juge-statue-sous-quarante-huit-heures-v1',
      'attal-nov28-registre-national-grands-convois-v1',
      'attal-nov28-renforts-zones-grand-passage-v1',
    ],
  },
  {
    id: 'climat-matieres-premieres-recyclage',
    theme: 'climat',
    title: 'Comment réduire la dépendance aux matières premières critiques ?',
    terms:
      'matières premières critiques lithium recyclage des métaux raffinage des terres rares',
    versions: [
      'attal-nov28-premiere-economie-circulaire-v1',
      'attal-nov28-lithium-massif-central-alsace-v1',
      'lepen-diversifier-approvisionnements-metaux-critiques-v1',
    ],
  },
  {
    id: 'climat-ressource-en-eau',
    theme: 'climat',
    title: 'Comment gérer la ressource en eau face à la sécheresse ?',
    terms:
      'restriction d’eau sécheresse stockage de l’eau réserve d’eau agricole',
    versions: [
      'attal-nov28-sanctions-alertes-secheresse-v1',
      'lisnard-entretien-ouvrages-seuils-vannes-v1',
      'lisnard-accelerer-autorisations-retenues-agricoles-v1',
      'polony-reutiliser-stocker-eau-renover-reseaux-v3',
      'polony-projet-securiser-eau-potable-prioritaire-v1',
    ],
  },
  {
    id: 'education-evaluation-diplomes',
    theme: 'education',
    title: 'Comment organiser l’évaluation et les examens nationaux ?',
    terms: 'baccalauréat épreuves terminales contrôle continu examen national',
    versions: ['attal-nov28-epreuves-terminales-bac-v1'],
  },
  {
    id: 'travail-sante-securite',
    theme: 'travail',
    title: 'Comment prévenir les accidents du travail ?',
    terms: 'accident du travail sécurité des salariés risques professionnels',
    versions: ['attal-nov28-diviser-par-deux-accidents-du-travail-v1'],
  },
  {
    id: 'sante-infertilite',
    theme: 'sante',
    title: 'Que proposent les candidats au sujet de l’infertilité ?',
    terms: 'infertilité fertilité santé reproductive',
    versions: ['attal-nov28-infertilite-au-coeur-du-debat-v1'],
  },
  {
    id: 'logement-premier-achat',
    theme: 'logement',
    title: 'Comment faciliter l’achat d’un premier logement ?',
    terms:
      'accès à la propriété premier achat crédit immobilier primo-accédant',
    versions: [
      'attal-lci-revoir-la-maniere-dont-les-banques-evaluent-la-capacite-demprunt-immobilier-v1',
      'retailleau-etendre-ptz-primo-accedants-sans-zonage-v1',
    ],
  },
  {
    id: 'sante-sante-mentale',
    theme: 'sante',
    title: 'Comment garantir l’accès des jeunes aux soins de santé mentale ?',
    terms:
      'santé mentale des jeunes entretien psychologique consultation psychologique bilan psychologique',
    versions: [
      'polony-psychiatrie-inciter-installation-zones-sous-dotees-v1',
      'polony-psychiatrie-remunerer-pairs-aidants-v1',
      'polony-psychiatrie-transition-jeunes-16-25-ans-v1',
      'renaissance-pouvoir-consulter-un-professionnel-de-sante-mentale-deux-fois-avant-ses-18-v1',
    ],
  },
  {
    id: 'securite-violences-sexistes',
    theme: 'securite',
    title:
      'Comment combattre les violences sexistes et sexuelles et accompagner les victimes ?',
    terms:
      'violences sexistes violences sexuelles victimes de violences dépôt de plainte',
    versions: [
      'renaissance-preparer-une-loi-cadre-contre-les-violences-sexistes-et-sexuelles-v1',
      'renaissance-creer-des-centres-daccueil-permanent-pour-les-victimes-de-violences-sexuell-v1',
      'renaissance-donner-acces-a-un-avocat-de-permanence-des-le-depot-de-plainte-pour-certain-v1',
      'renaissance-informer-systematiquement-les-victimes-avant-la-liberation-de-lauteur-de-vi-v1',
      'ps-loi-integrale-budget-trois-milliards-v1',
      'ps-loi-integrale-reintroduire-protection-femmes-etrangeres-v1',
      'ps-loi-integrale-creer-juridictions-specialisees-v1',
      'ps-loi-integrale-entretiens-annuels-eleves-v1',
      'ps-loi-integrale-certificats-honorabilite-mineurs-v1',
      'ps-loi-integrale-conge-demarches-violences-v1',
      'ps-loi-integrale-renforcer-unites-medico-judiciaires-v1',
      'ps-loi-integrale-inclure-violences-economiques-definition-legale-v1',
    ],
  },
  {
    id: 'securite-reinsertion-prison',
    theme: 'securite',
    title: 'Comment préparer la réinsertion et prévenir la récidive ?',
    terms:
      'réinsertion récidive formation des détenus sortie de prison justice restaurative',
    versions: [
      'renaissance-developper-les-centres-de-formation-dapprentis-adosses-aux-prisons-v1',
      'renaissance-accompagner-les-detenus-trois-a-six-mois-avant-leur-liberation-v1',
      'renaissance-developper-la-justice-restaurative-v1',
    ],
  },
  {
    id: 'securite-cybercriminalite',
    theme: 'numerique',
    title: 'Comment organiser la lutte judiciaire contre la cybercriminalité ?',
    terms:
      'cybercriminalité parquet cyber justice numérique poursuivre les cyberdélits',
    versions: [
      'renaissance-transformer-la-section-judiciaire-specialisee-j3-en-parquet-national-cyber-v1',
    ],
  },
  {
    id: 'education-universites',
    theme: 'education',
    title:
      'Quelles règles pour la gouvernance et le contrôle des établissements du supérieur ?',
    terms:
      'autonomie universitaire enseignement supérieur privé contrat des universités accréditation de formations',
    versions: [
      'renaissance-renforcer-le-controle-des-formations-privees-lucratives-de-lenseignement-su-v1',
      'renaissance-renforcer-lautonomie-universitaire-avec-des-contrats-de-financement-de-cinq-v1',
      'attal-orienter-nouvelles-places-superieur-avec-partenaires-sociaux-v1',
    ],
  },
  {
    id: 'education-recherche',
    theme: 'education',
    title: 'Comment organiser et financer la recherche publique ?',
    terms:
      'recherche publique laboratoire universitaire agence nationale de la recherche financement de la recherche',
    versions: [
      'renaissance-confier-la-gestion-des-laboratoires-universitaires-aux-universites-dimplant-v1',
      'renaissance-financer-les-petits-projets-de-recherche-directement-par-les-universites-ou-v1',
      'renaissance-autoriser-les-chercheurs-a-utiliser-les-ressources-universitaires-en-echang-v1',
      'attal-unicancer-guichet-unique-essais-cliniques-v1',
      'attal-unicancer-donnees-sante-chercheurs-trente-jours-v1',
    ],
  },
  {
    id: 'numerique-regulation-ia',
    theme: 'numerique',
    title:
      'Comment réglementer l’intelligence artificielle en Europe et dans le monde ?',
    terms:
      'régulation de l’IA réglementation de l’intelligence artificielle cadre européen de l’IA règles internationales de l’IA',
    versions: [
      'philippe-nov28-simplifier-le-cadre-juridique-europeen-de-lia-v1',
      'philippe-nov28-negocier-une-regulation-internationale-de-lintelligence-artificielle-v1',
    ],
  },
  {
    id: 'fiscalite-credit-emploi-a-domicile',
    theme: 'fiscalite',
    title:
      'Quel crédit d’impôt pour l’emploi à domicile et les services à la personne ?',
    terms:
      'crédit d’impôt à domicile services à la personne salarié à domicile avance immédiate',
    versions: [
      'retailleau-maintenir-credit-impot-domicile-cinq-ans-v1',
      'polony-credit-impot-domicile-taux-modules-v2',
      'philippe-nov28-maintenir-a-50-le-credit-dimpot-pour-lemploi-dun-salarie-a-domicile-v1',
    ],
  },
  {
    id: 'climat-renovation-batiments-publics',
    theme: 'climat',
    title: 'Comment rénover et adapter les bâtiments publics et tertiaires ?',
    terms:
      'rénovation thermique des bâtiments publics performance énergétique du tertiaire',
    versions: [
      'batho-renouveler-actee-renovation-batiments-publics-v1',
      'melenchon-soutien-renovation-tertiaire-tpe-pme-v1',
      'melenchon-renovation-canicule-ecoles-ehpad-hopitaux-v1',
      'polony-projet-adapter-batiments-chaleur-pompes-reversibles-v1',
    ],
  },
  {
    id: 'travail-formation-professionnelle',
    theme: 'travail',
    title:
      'Comment former aux nouveaux métiers et soutenir les reconversions ?',
    terms:
      'formation professionnelle reconversion professionnelle formation des salariés',
    versions: [
      'melenchon-former-250-mille-renovation-bas-carbone-v1',
      'melenchon-10-millions-constructeurs-formation-automobile-v1',
      'melenchon-diplomes-filiere-polytechnique-automobile-v1',
      'melenchon-plan-formation-bts-metiers-textile-v1',
      'place-publique-former-techniciens-reparation-objets-v1',
      'lisnard-reformer-acces-financements-formation-v1',
      'retailleau-apprentissage-des-quatorze-ans-v1',
      'retailleau-adapter-contenu-local-formation-branches-v1',
      'retailleau-suramortir-equipements-lycees-professionnels-v1',
    ],
  },
  {
    id: 'climat-mobilite-electrique',
    theme: 'climat',
    title: 'Comment développer la mobilité électrique ?',
    terms: 'voitures électriques véhicules électriques mobilité électrique',
    versions: [
      'roussel-rmc-aide-achat-voiture-electrique-produite-en-france-v1',
      'melenchon-conversion-vehicules-electriques-2-millions-v1',
      'melenchon-categorie-europeenne-petits-vehicules-36m-v1',
      'melenchon-flottes-entreprises-achats-electriques-90-v1',
      'melenchon-service-public-location-vehicules-14-million-v1',
      'melenchon-bonus-voitures-electriques-moins-30-mille-v1',
      'melenchon-bornes-de-recharge-logements-collectifs-v1',
      'place-publique-flottes-entreprises-collectivites-electriques-v1',
    ],
  },
  {
    id: 'travail-conges-payes-calendrier',
    theme: 'travail',
    title: 'Qui fixerait le calendrier des congés payés ?',
    terms: 'calendrier des congés payés congé principal',
    versions: ['lisnard-liberer-calendrier-conge-principal-v1'],
  },
  {
    id: 'sante-industrie-produits-medicaux',
    theme: 'sante',
    title: 'Quelles règles pour les dispositifs médicaux et les laboratoires ?',
    terms:
      'homologation des dispositifs médicaux accréditation des laboratoires',
    versions: [
      'lisnard-allegements-homologation-dispositifs-v1',
      'lisnard-encadrer-accreditation-laboratoires-v1',
    ],
  },
  {
    id: 'sante-urgences',
    theme: 'sante',
    title: 'Comment organiser les secours et les urgences ?',
    terms: 'SAMU secours d’urgence services d’incendie et de secours',
    versions: ['lisnard-clarifier-repartition-samu-sdis-v1'],
  },
  {
    id: 'retraites-pension-de-reversion',
    theme: 'retraites',
    title: 'Quelles règles pour la pension de réversion ?',
    terms: 'pension de réversion pensions de réversion',
    versions: ['lisnard-supprimer-certificat-annuel-non-remariage-v1'],
  },
  {
    id: 'institutions-normes-evaluation',
    theme: 'institutions',
    title: 'Comment réviser et évaluer les normes ?',
    terms:
      'simplification des normes évaluation des normes règles contradictoires',
    versions: [
      'lisnard-rescrit-normes-contradictoires-v1',
      'lisnard-controle-pme-veto-contradictions-normes-v1',
      'lisnard-rapport-annuel-regles-contradictoires-v1',
      'lisnard-recours-juger-utilite-norme-v1',
      'lisnard-mesurer-effet-nouvelles-normes-croissance-v1',
    ],
  },
  {
    id: 'retraites-cumul-emploi',
    theme: 'retraites',
    title: 'Comment cumuler un emploi et une pension de retraite ?',
    terms: 'cumul emploi retraite retraités qui travaillent',
    versions: ['retailleau-unifier-cumul-et-surcharge-apres-age-legal-v1'],
  },
  {
    id: 'sante-expositions-environnementales',
    theme: 'sante',
    title: 'Comment prendre en charge les personnes exposées à des polluants ?',
    terms:
      'chlordécone exposition à des polluants indemnisation environnementale',
    versions: ['lepen-outremer-indemniser-chlordecone-v1'],
  },
  {
    id: 'travail-indemnisation-chomage',
    theme: 'travail',
    title:
      'Qui devrait être indemnisé au chômage, à quel niveau et pendant combien de temps ?',
    terms:
      'assurance-chômage durée d’indemnisation allocation chômage rupture conventionnelle dégressivité',
    versions: [
      'zemmour-chomage-indemnisation-un-an-v1',
      'zemmour-chomage-trois-mois-travail-un-mois-indemnisation-v1',
      'zemmour-chomage-exclure-ruptures-conventionnelles-v1',
      'tondelier-livret-maintien-salaire-deux-ans-secteurs-climat-v1',
    ],
  },
  {
    id: 'fiscalite-accises-tabac',
    theme: 'fiscalite',
    title: 'Comment taxer le tabac et encadrer l’évolution des prix ?',
    terms:
      'prix du tabac accise sur le tabac taxe sur le tabac indexation du tabac',
    versions: ['lepen-geler-prix-tabac-desindexer-v1'],
  },
  {
    id: 'logement-protection-contre-squats',
    theme: 'logement',
    title: 'Comment traiter les occupations sans droit d’un logement ?',
    terms:
      'squat occupation de logement droit de propriété expulsion de squatteurs',
    versions: ['zemmour-renforcer-reponse-squats-v1'],
  },
  {
    id: 'europe-politique-monetaire',
    theme: 'europe',
    title: 'Quel rôle pour la BCE dans le financement de l’économie ?',
    terms:
      'Banque centrale européenne BCE taux favorable investissements d’avenir',
    versions: ['lepen-bce-investissements-taux-favorables-v1'],
  },
  {
    id: 'education-financement-des-etudes',
    theme: 'education',
    title: 'Comment financer les études supérieures et la formation ?',
    terms:
      'études étudiants rémunération étudiants bourses universités recherche formation',
    versions: ['dubuisson-formation-remuneree-etudiants-v1'],
  },
  {
    id: 'travail-conges-evenements-familiaux',
    theme: 'travail',
    title: 'Quels congés accorder aux salariés lors d’un événement familial ?',
    terms:
      'congés salariés événements famille congé paternité décès bien-être animal',
    versions: [
      'billetdoux-conge-paternite-v2',
      'markovic-conge-perte-animal-identifie-v1',
    ],
  },
  {
    id: 'institutions-symboles-republique',
    theme: 'institutions',
    title: 'Quels symboles et quelle devise pour le régime politique ?',
    terms: 'symboles république dénomination devise régime républicain',
    versions: [
      'pic-democratie-francaise-v1',
      'tinland-changer-devise-republique-citoyenne-v1',
    ],
  },
  {
    id: 'institutions-dialogue-executif-citoyens',
    theme: 'institutions',
    title: 'Comment les citoyens pourraient-ils dialoguer avec l’exécutif ?',
    terms:
      'questions citoyens accessibilité dialogue exécutif ministères président',
    versions: [
      'delmur-contact-ministeres-citoyens-v1',
      'asselineau-questions-francais-president-direct-mensuel-v1',
      'cheve-reponse-systematique-remontee-citoyenne-v1',
    ],
  },

  {
    id: 'climat-mobilite-collective',
    theme: 'climat',
    title: 'Comment développer les transports collectifs ?',
    terms: 'mobilité transports en commun train bus réseau déplacements',
    versions: [
      'delmur-transports-zones-mal-desservies-v1',
      'markovic-transport-public-gratuit-chiens-chats-v1',
      'rohou-stationnements-peripherie-gratuits-v1',
      'dubuisson-ferroutage-hubs-multimodaux-v1',
      'polony-projet-minimum-transport-collectif-bassin-vie-v1',
    ],
  },
  {
    id: 'climat-agriculture-ecologie',
    theme: 'climat',
    title: 'Quelles règles environnementales pour l’agriculture ?',
    terms: 'pesticides eau cultures irrigation phytosanitaires',
    versions: [
      'markovic-pesticides-perimetre-zones-habitees-v1',
      'markovic-aides-agricoles-sans-pesticides-v1',
      'rohou-interdire-pesticides-doute-serieux-v1',
      'collovati-dessalement-irrigation-v1',
      'dubuisson-developper-haies-adapter-cultures-v1',
    ],
  },
  {
    id: 'climat-pilotage-transition',
    theme: 'climat',
    title: 'Comment financer et organiser la transition écologique ?',
    terms: 'transition climatique financement moyens industriels planification',
    versions: [
      'kazib-planifier-democratiquement-production-besoins-environnement-v1',
      'collovati-suppression-ademe-v1',
      'herlin-subventions-decarbonation-industrie-v1',
      'herlin-voiture-thermique-europe-2035-v1',
    ],
  },
  {
    id: 'climat-risques-naturels',
    theme: 'climat',
    title: 'Comment prévenir les risques naturels et protéger les ressources ?',
    terms: 'incendies feux sécheresse prévention eau gaspillage risques',
    versions: [
      'collovati-reducteurs-debit-batiments-v1',
      'collovati-canadair-production-v1',
      'dubuisson-urbanisme-bioclimatique-v1',
      'polony-projet-renforcer-moyens-office-national-forets-v1',
      'polony-projet-filiere-francaise-bombardiers-eau-v1',
    ],
  },
  {
    id: 'climat-protection-biodiversite',
    theme: 'climat',
    title: 'Comment protéger la biodiversité et encadrer la chasse ?',
    terms: 'chasse faune faune sauvage biodiversité habitats espèces',
    versions: [
      'delmur-permis-chasse-controles-v1',
      'markovic-gibier-elevage-importation-exportation-v1',
      'markovic-centre-soins-faune-departement-v1',
      'markovic-libre-evolution-terres-2030-v1',
      'markovic-foret-obligation-reelle-compensation-v1',
      'markovic-libre-evolution-mer-2030-v1',
      'markovic-clotures-passage-petits-animaux-v1',
      'markovic-prevenir-collisions-vehicules-animaux-v1',
      'markovic-autorite-fonds-degats-cultures-v1',
      'markovic-cartographier-degats-ongules-v1',
      'markovic-indemnisation-degats-prevention-v1',
      'markovic-berges-urbaines-reservees-faune-v1',
      'markovic-limiter-nuisances-activites-mer-v1',
      'markovic-trophees-chasse-exotique-v1',
      'tinland-sanctuaire-biodiversite-tiers-territoire-v1',
    ],
  },
  {
    id: 'climat-condition-animale',
    theme: 'climat',
    title: 'Comment protéger les animaux dans les activités humaines ?',
    terms:
      'animaux protection animale captivité pêche loisirs animaux de compagnie',
    versions: [
      'delmur-maltraitance-animale-amende-extreme-v1',
      'delmur-abandon-animal-nouvelle-adoption-v1',
      'delmur-refuges-adoption-v1',
      'delmur-controle-elevages-compagnie-v1',
      'delmur-animaux-compagnie-especes-interdites-v1',
      'delmur-oiseaux-cage-v1',
      'delmur-adoption-visite-domicile-v1',
      'delmur-volume-aquarium-v1',
      'delmur-poissons-fetes-foraines-v1',
      'markovic-statut-resident-animaux-compagnie-periurbains-v1',
      'markovic-fourrure-production-importation-vente-v1',
      'markovic-hebergement-animaux-saisis-v1',
      'markovic-interdiction-abattage-chevaux-v1',
      'markovic-tarif-identification-compagnie-v1',
      'markovic-controle-identification-animaux-v1',
      'markovic-tracabilite-elevages-chats-chiens-v1',
      'markovic-liste-dressage-compagnie-interdits-v1',
      'markovic-plan-trafic-animaux-compagnie-v1',
      'markovic-volume-minimum-aquariums-v1',
      'markovic-chiens-travail-protection-v1',
      'markovic-chiens-travail-fonds-retraite-v1',
      'markovic-hypertypes-compagnie-encadrement-v1',
      'markovic-observatoire-morsures-chien-v1',
      'markovic-permis-detention-tous-chiens-v1',
      'markovic-mutuelle-animaux-appel-offres-v1',
      'markovic-prise-en-charge-soins-animaux-menages-modestes-v1',
      'markovic-pigeonniers-contraceptifs-v1',
      'markovic-reconversion-zoos-aquariums-sanctuaires-v1',
      'markovic-interdire-courses-hippiques-v1',
      'markovic-fonds-retraite-chevaux-v1',
      'collovati-animaux-maltraitance-reparation-v1',
    ],
  },
  {
    id: 'climat-politique-agricole',
    theme: 'climat',
    title: 'Comment orienter la politique agricole ?',
    terms:
      'production terres alimentation agriculteurs politique agricole commune',
    versions: [
      'delmur-consultation-agriculteurs-v1',
      'markovic-pret-taux-zero-agriculture-vegetale-v1',
      'markovic-subventions-publicite-produits-animaux-v1',
      'markovic-denominations-produits-vegetaux-v1',
      'markovic-semences-libre-choix-v1',
      'markovic-dja-conventions-bien-etre-environnement-v1',
      'tinland-aider-agriculture-vivriere-domestique-v1',
      'rohou-interdire-cultures-ogm-v1',
      'legendre-circuits-courts-v1',
      'dubuisson-transformer-produits-agricoles-localement-v1',
      'polony-projet-supprimer-deux-normes-agricoles-pour-une-v1',
    ],
  },
  {
    id: 'education-enseignements',
    theme: 'education',
    title: 'Quels enseignements et quel accompagnement proposer à l’école ?',
    terms:
      'programmes scolaires apprentissage soutien élèves disciplines examens',
    versions: [
      'delmur-accompagnement-eleves-difficulte-v1',
      'markovic-ethologie-programmes-scolaires-v1',
      'markovic-neutralite-interets-prives-chasse-ecole-v1',
      'markovic-dissections-ecole-v1',
      'markovic-cuisine-vegetale-formation-v1',
      'markovic-enseignement-institutions-examens-v1',
      'rohou-internats-finances-etat-jeunes-difficulte-v1',
      'rohou-initiation-philosophes-ecole-v1',
      'polony-soutenir-une-dictee-quotidienne-avec-enseignants-formes-v1',
      'collovati-ecole-personnalites-hommage-v1',
      'herlin-enseignement-fondamentaux-autorite-v1',
      'legendre-associer-enseignants-reforme-v1',
      'dubuisson-formation-enseignants-filieres-v1',
    ],
  },
  {
    id: 'education-vie-scolaire',
    theme: 'education',
    title:
      'Quelles règles de vie et quels moyens dans les établissements scolaires ?',
    terms: 'discipline sanctions absentéisme harcèlement moyens école classes',
    versions: [
      'polony-se-dire-plutot-favorable-a-uniforme-scolaire-v1',
      'asselineau-organiser-echanges-eleves-outremer-hexagone-v1',
      'bouamrane-augmenter-effectifs-enseignants-v1',
      'collovati-retenues-samedi-v1',
      'herlin-autonomie-etablissements-publics-v1',
    ],
  },
  {
    id: 'education-sport',
    theme: 'education',
    title: 'Quelle place donner au sport chez les jeunes ?',
    terms: 'sport pratiques sportives éducation physique fédérations jeunes',
    versions: [
      'delmur-equipements-sportifs-proximite-v1',
      'collovati-sport-secondaire-v1',
    ],
  },
  {
    id: 'education-arts-et-culture',
    theme: 'education',
    title: 'Comment soutenir la culture et l’accès aux œuvres ?',
    terms: 'culture spectacles artistes culture patrimoine création',
    versions: [
      'delmur-patrimoine-savoir-faire-v1',
      'delmur-production-cinema-francais-v1',
      'delmur-culture-territoires-ruraux-populaires-v1',
      'rohou-acces-jardins-familiaux-maisons-nature-v1',
    ],
  },
  {
    id: 'europe-defense-moyens',
    theme: 'europe',
    title: 'Quelles capacités pour la défense française ?',
    terms:
      'forces armées défense militaire armement équipements dissuasion nucléaire',
    versions: [
      'delmur-modernisation-flotte-aerienne-militaire-v1',
      'delmur-modernisation-flotte-navale-v1',
      'rohou-defense-europeenne-autonome-v1',
      'collovati-programmes-drones-defense-v1',
      'herlin-adapter-dissuasion-missiles-hypersoniques-v1',
      'herlin-annuler-dissuasion-avancee-v1',
      'dubuisson-developper-capacites-defense-v1',
      'marchal-donner-priorite-nucleaire-militaire-v1',
    ],
  },
  {
    id: 'europe-solidarite-internationale',
    theme: 'europe',
    title: 'Quels engagements internationaux et quelle aide au développement ?',
    terms:
      'coopération internationale aide publique développement aide extérieure diplomatie',
    versions: [
      'markovic-diplomatie-chasse-cetaces-v1',
      'tinland-mediation-diplomatique-conflits-v1',
      'rohou-onu-siege-oslo-revoir-veto-v1',
      'rohou-competence-internationale-delits-ecologiques-v1',
      'kazib-soutenir-autodetermination-peuples-palestine-kanaky-v1',
      'asselineau-reexaminer-aide-publique-developpement-v1',
      'collovati-remettre-en-cause-afd-v1',
    ],
  },
  {
    id: 'europe-negociation-ukraine',
    theme: 'europe',
    title: 'Quelle action diplomatique en réponse à la guerre en Ukraine ?',
    terms: 'Ukraine Russie négociations cessez-le-feu paix diplomatie',
    versions: [
      'riner-discuter-ukraine-russie-fin-guerre-v1',
      'herlin-ukraine-russie-relations-v1',
    ],
  },
  {
    id: 'fiscalite-commerce',
    theme: 'fiscalite',
    title: 'Quelles taxes ou règles appliquer aux produits importés ?',
    terms:
      'douane droits de douane taxe importations achats étrangers protectionnisme',
    versions: [
      'delmur-prix-produits-etrangers-v1',
      'markovic-clauses-miroirs-bien-etre-animal-v1',
      'rohou-egalite-qualite-chimique-importations-v1',
      'pic-adherer-accord-omc-marches-publics-v1',
      'pic-publier-doctrine-contre-mesures-commerciales-v1',
      'arthaud-sopposer-protectionnisme-commercial-pour-emploi-v1',
      'collovati-taxer-commandes-exterieures-v1',
      'dubuisson-plateforme-marches-publics-export-v1',
    ],
  },
  {
    id: 'fiscalite-entreprises',
    theme: 'fiscalite',
    title: 'Comment taxer les entreprises et leurs bénéfices ?',
    terms:
      'impôts entreprises fiscalité société production bénéfices impôt sur les sociétés',
    versions: [
      'markovic-legs-dons-associations-protection-animale-v1',
      'markovic-credit-impot-benevolat-v1',
      'markovic-exonerations-entreprises-alternatives-vegetales-v1',
      'attal-ref-achever-suppression-cvae-v1',
    ],
  },
  {
    id: 'fiscalite-controle-impot',
    theme: 'fiscalite',
    title: 'Comment lutter contre la fraude et l’évasion fiscales ?',
    terms: 'fraude fiscale évasion paradis fiscaux contrôle impôt',
    versions: [
      'roussel-recruter-agents-fraude-evasion-fiscales-v1',
      'delmur-fraude-fiscale-v1',
      'dubuisson-departement-conformite-bancaire-v1',
      'dubuisson-registre-beneficiaires-effectifs-v1',
    ],
  },
  {
    id: 'fiscalite-patrimoine-et-revenus',
    theme: 'fiscalite',
    title: 'Comment imposer les revenus et le patrimoine ?',
    terms: 'impôts revenus fortune patrimoine barème imposition capital ISF',
    versions: [
      'billetdoux-isf-climatique-v2',
      'markovic-quotient-familial-animaux-v1',
      'tinland-bareme-impot-revenu-universel-v1',
      'collovati-sans-retour-isf-v1',
    ],
  },
  {
    id: 'fiscalite-biens-et-credits-publics',
    theme: 'fiscalite',
    title: 'Quelles règles pour le patrimoine et les crédits publics ?',
    terms:
      'patrimoine public finances publiques budget cessions dépenses biens de l’État',
    versions: [
      'delmur-cession-batiments-penitentiaires-v1',
      'asselineau-negocier-reechelonnement-dette-apres-euro-v1',
      'asselineau-vendre-mobilier-elysee-mobilier-national-v1',
      'asselineau-reduire-flotte-aerienne-presidentielle-v1',
      'dubuisson-fonds-souverain-financement-v1',
      'dubuisson-regle-constitutionnelle-equilibre-v1',
      'tonin-auditer-dette-publique-v1',
      'tonin-etudier-financement-banque-centrale-publique-v1',
    ],
  },
  {
    id: 'immigration-entree-sejour',
    theme: 'immigration',
    title: 'Quelles conditions pour entrer en France et y séjourner ?',
    terms: 'visas immigration titres de séjour admission asile frontières',
    versions: [
      'delmur-maintien-emploi-sejour-v1',
      'pic-loi-migratoire-triennale-et-plafonds-v1',
      'asselineau-negocier-aide-comores-surveillance-departs-mayotte-v1',
      'collovati-visas-hors-ue-v1',
      'herlin-frontieres-nationales-schengen-v1',
      'legendre-visas-etudiants-reciprocite-v1',
      'fauvergue-renforcer-frontieres-exterieures-europeennes-v1',
    ],
  },
  {
    id: 'immigration-eloignement',
    theme: 'immigration',
    title:
      'Comment organiser l’éloignement des personnes en situation irrégulière ?',
    terms: 'OQTF expulsion éloignement rétention séjour irrégulier',
    versions: [
      'delmur-prisonniers-etrangers-retour-v1',
      'polony-envisager-pays-tiers-pour-eloignement-sous-controle-v1',
      'collovati-expulsion-oqtf-v1',
      'collovati-hebergement-irregulier-v1',
      'herlin-remigration-casier-ressources-v1',
      'fauvergue-appliquer-dispositifs-europeens-retours-v1',
      'fauvergue-accelerer-mise-en-oeuvre-frontex-v1',
    ],
  },
  {
    id: 'immigration-nationalite',
    theme: 'immigration',
    title: 'Quelles règles pour acquérir, conserver ou perdre la nationalité ?',
    terms:
      'nationalité citoyenneté double nationalité déchéance naturalisation',
    versions: [
      'collovati-nationalite-double-decheance-v1',
      'fauvergue-regretter-abandon-decheance-binationaux-terrorisme-v1',
    ],
  },
  {
    id: 'institutions-mandat-et-remuneration',
    theme: 'institutions',
    title: 'Quels droits, obligations et rémunérations pour les élus ?',
    terms:
      'rémunération élus mandat indemnités président ministres parlementaires',
    versions: [
      'rohou-revenus-imposables-consultables-internet-v1',
      'revillon-apreval-saisie-patrimoine-apres-jugement-populaire-v1',
      'collovati-remuneration-president-v1',
      'collovati-indemnites-parlementaires-v1',
      'collovati-remuneration-gouvernement-v1',
      'tonin-mandat-unique-non-renouvelable-v1',
    ],
  },
  {
    id: 'institutions-representation-publique',
    theme: 'institutions',
    title: 'Comment organiser la représentation politique et les assemblées ?',
    terms:
      'assemblée sénat députés représentation législatives scrutin conseil parlement',
    versions: [
      'pic-chambre-citoyenne-senat-v1',
      'markovic-vote-blanc-suffrage-exprime-v1',
      'markovic-proportionnelle-legislatives-v1',
      'glucksmann-proportionnelle-avant-dissolution-v1',
      'tinland-scrutin-parlementaire-prime-majorite-v1',
      'rohou-equilibre-amendements-budgetaires-v1',
      'asselineau-ramener-senat-100-membres-v1',
      'asselineau-reduire-nombre-deputes-referendum-v1',
      'asselineau-diviser-par-deux-conseillers-departementaux-v1',
      'collovati-suppression-cese-ceser-v1',
      'collovati-deputes-etranger-v1',
      'tonin-assemblee-300-volontaires-tires-au-sort-v1',
      'tonin-interdire-groupes-et-symboles-partisans-v1',
      'tonin-vote-parlementaire-secret-sans-abstention-v1',
      'tonin-permettre-maires-agriculteurs-sieger-v1',
    ],
  },
  {
    id: 'institutions-associations-et-libertes',
    theme: 'institutions',
    title: 'Quelles règles pour les associations et l’exercice des libertés ?',
    terms: 'libertés droits civils vie associative subventions associations',
    versions: [
      'delmur-simplification-associations-v1',
      'markovic-lanceurs-alerte-protection-reconversion-v1',
      'tinland-impot-destination-cultes-associations-v1',
      'pic-financer-parcours-formation-citoyenne-v1',
      'bouamrane-defendre-liberte-de-croire-laicite-v1',
      'collovati-prenoms-enfants-v1',
    ],
  },
  {
    id: 'logement-performance-energetique',
    theme: 'logement',
    title: 'Comment aider ou encadrer la rénovation des logements ?',
    terms:
      'rénovation thermique énergétique MaPrimeRénov DPE logement diagnostic',
    versions: [
      'philippe-maires-distribution-aides-renovation-pierre-v1',
      'rohou-bannir-grandes-structures-metal-verre-batiments-publics-v1',
      'rohou-incitations-travaux-isolation-ancien-v1',
      'collovati-suppression-anah-v1',
      'herlin-supprimer-dpe-v1',
    ],
  },
  {
    id: 'logement-foncier-et-quartiers',
    theme: 'logement',
    title: 'Comment agir sur le foncier et la vie dans les quartiers ?',
    terms:
      'foncier terrains quartiers rénovation urbaine aménagement quartiers prioritaires impôt',
    versions: [
      'markovic-urbanisme-r-plus-deux-faune-v1',
      'tinland-taxe-fonciere-superficie-affectee-commune-v1',
      'rohou-tours-nouvelles-constructions-interdiction-v1',
      'collovati-suppression-politique-ville-v1',
      'herlin-assouplir-droit-foncier-v1',
    ],
  },
  {
    id: 'logement-hebergement-precaire',
    theme: 'logement',
    title: 'Quel hébergement pour les personnes sans logement ?',
    terms: 'sans-abri hébergement urgence mal-logement habitat précaire',
    versions: [
      'delmur-hebergement-familles-vulnerables-v1',
      'markovic-structures-hebergement-animaux-v1',
    ],
  },
  {
    id: 'sante-organisation-hospitaliere',
    theme: 'sante',
    title: 'Comment organiser et financer les soins et l’hôpital ?',
    terms:
      'hôpital public ARS soignants organisation système de santé financement',
    versions: [
      'delmur-primes-soignants-bienveillance-v1',
      'asselineau-ecarter-suppressions-massives-postes-agents-front-v1',
      'collovati-suppression-ars-v1',
      'herlin-reduire-administratif-hopitaux-v1',
      'polony-projet-reorienter-soins-non-urgents-hopital-v1',
    ],
  },
  {
    id: 'sante-prevention',
    theme: 'sante',
    title: 'Quelles actions de prévention en santé ?',
    terms: 'prévention santé soins prévention dépistage addictions',
    versions: [
      'polony-encadrer-publicite-alimentaire-mineurs-outre-mer-v1',
      'polony-outre-mer-renforcer-prevention-et-sante-maternelle-v1',
      'polony-handicap-plateformes-diagnostic-departements-v1',
      'polony-handicap-depistage-remboursement-integral-v1',
      'delmur-bien-etre-ecole-travail-v1',
      'markovic-nutrition-formation-soignants-v1',
      'markovic-semaine-nationale-alimentation-vegetale-v1',
      'asselineau-dedommagement-chlordecone-antilles-v1',
      'attal-unicancer-vaccination-hpv-obligatoire-v1',
      'attal-unicancer-financer-fonds-prevention-par-taxes-v1',
      'attal-unicancer-contacter-personnes-sans-depistage-v1',
      'attal-unicancer-adapter-depistage-au-risque-v1',
      'attal-unicancer-depistage-poumon-scanner-faible-dose-v1',
      'attal-unicancer-compagnon-medical-ia-v1',
      'ps-hes-vih-financer-associations-lutte-vih-v1',
      'ps-hes-vih-compenser-segur-associations-vih-v1',
      'ps-hes-vih-rendre-lenacapavir-accessible-remboursement-integral-v1',
      'ps-hes-vih-deployer-prep-injectable-tout-territoire-v1',
      'ps-hes-vih-perenniser-mon-test-ist-v1',
      'ps-hes-vih-financer-centres-sante-sexuelle-feuille-route-v1',
      'ps-hes-vih-inscrire-campagne-vih-annuelle-budget-sante-publique-v1',
    ],
  },
  {
    id: 'securite-police-et-controle',
    theme: 'securite',
    title: 'Quels moyens et quels contrôles pour les forces de l’ordre ?',
    terms:
      'police forces de l’ordre gendarmerie sécurité privée armement protection',
    versions: [
      'delmur-equipes-police-zones-delinquance-v1',
      'delmur-militaires-transports-v1',
      'markovic-detention-armes-particuliers-v1',
      'markovic-fichier-deces-armes-a-feu-v1',
      'asselineau-renforcer-effectifs-police-et-crs-v1',
      'bouamrane-augmenter-effectifs-police-v1',
      'collovati-proteger-sites-sensibles-v1',
      'herlin-armer-securite-privee-v1',
      'lisnard-intervenir-des-premieres-infractions-emeutes-v1',
      'platret-reexaminer-doctrine-emploi-force-v1',
      'platret-renforcer-moyens-securite-justice-v2',
      'fauvergue-proteger-juridiquement-forces-ordre-emeutes-v1',
      'fauvergue-associer-controles-identite-et-frontieres-v1',
      'fauvergue-opposition-recepisse-papier-controle-identite-v1',
    ],
  },
  {
    id: 'securite-detention-et-peines',
    theme: 'securite',
    title: 'Quelles règles en prison et pour l’exécution des peines ?',
    terms:
      'prison détention peine perpétuité transfèrement peine capitale aménagement',
    versions: [
      'fauvergue-reformer-application-peines-probation-v1',
      'delmur-tags-graffitis-sanctions-v1',
      'delmur-vandalisme-profanations-v1',
      'delmur-prisons-camps-travail-v1',
      'delmur-communications-prison-v1',
      'asselineau-instaurer-peines-planchers-progressives-recidive-v1',
      'collovati-detenus-transfert-pays-origine-v1',
      'collovati-regime-prison-v1',
      'collovati-peine-mort-referendum-v1',
      'collovati-manifestations-reparation-degats-v1',
      'herlin-perpetuite-retroactive-v1',
      'herlin-suppression-proportionnalite-legitime-defense-v1',
      'fauvergue-veiller-execution-peines-violences-v1',
    ],
  },
  {
    id: 'securite-organisation-justice',
    theme: 'securite',
    title: 'Comment organiser la justice et garantir son indépendance ?',
    terms: 'justice tribunaux parquet magistrature procédures juridiques juges',
    versions: [
      'pic-secret-defense-acces-juge-v1',
      'pic-juge-administratif-delais-libertes-v1',
      'herlin-recrutement-controle-magistrats-v1',
      'dubuisson-tribunal-universel-appel-cour-supreme-v1',
      'dubuisson-administration-judiciaire-dediee-v1',
      'fauvergue-justice-independance-juges-siege-v2',
      'tonin-confier-orientation-reorganisation-justice-citoyens-v1',
      'fauvergue-specialiser-jugement-narcotrafic-v1',
    ],
  },
  {
    id: 'securite-enquetes-et-trafics',
    theme: 'securite',
    title: 'Quelles mesures contre les trafics et la criminalité organisée ?',
    terms: 'trafic drogues réseaux criminels prévention enquête criminalité',
    versions: [
      'delmur-militaires-points-deal-v1',
      'delmur-collaboration-demantelement-reseaux-v1',
      'bouamrane-appliquer-methode-saint-ouen-narcotrafic-v1',
      'collovati-detention-avant-jugement-trafic-v1',
      'herlin-enquetes-police-sous-couverture-v1',
      'fauvergue-association-malfaiteurs-trafic-stupefiants-v1',
      'fauvergue-generaliser-amendes-consommation-stupefiants-v1',
      'fauvergue-poursuivre-operations-place-nette-v2',
      'fauvergue-confisquer-avoirs-criminels-narcotrafic-v1',
      'fauvergue-prevention-drogues-jeunes-associations-ecoles-v1',
      'fauvergue-unites-numeriques-stupefiants-v1',
      'fauvergue-specialiser-jugement-narcotrafic-v1',
      'fauvergue-coordonner-polices-et-securite-privee-narcotrafic-v1',
      'fauvergue-envisager-drones-ia-reconnaissance-faciale-narcotrafic-v1',
      'fauvergue-examiner-minima-peine-narcotrafic-v1',
    ],
  },
  {
    id: 'securite-surveillance-et-urgence',
    theme: 'securite',
    title: 'Comment encadrer les pouvoirs de surveillance et d’urgence ?',
    terms:
      'état d’urgence couvre-feu surveillance caméras reconnaissance faciale ordre public',
    versions: [
      'pic-classification-secret-defense-delais-et-renouvellement-v1',
      'pic-prohiber-classification-pour-masquer-faute-v1',
      'collovati-couvre-feu-etat-urgence-v1',
      'collovati-reconnaissance-faciale-v1',
      'fauvergue-plus-de-renseignement-algorithmique-enquete-v1',
    ],
  },
  {
    id: 'social-droits-familles-enfants',
    theme: 'social',
    title: 'Quelles protections pour les enfants et leurs familles ?',
    terms: 'protection enfance placement aide sociale famille ASE parentalité',
    versions: [
      'melenchon-creer-un-controleur-independant-des-lieux-de-placement-des-enfants-v2',
      'delmur-divorce-faute-biens-garde-v1',
      'delmur-non-separation-fratrie-placement-v1',
      'delmur-suivi-enfants-places-v1',
      'markovic-mandat-animal-deces-incapacite-v1',
      'markovic-juge-garde-animaux-couples-separes-v1',
      'markovic-cellules-enfance-protection-animale-v1',
      'rohou-supprimer-incitations-financieres-natalite-v1',
      'collovati-revoir-aide-sociale-enfance-v1',
    ],
  },
  {
    id: 'social-revenus-et-prestations',
    theme: 'social',
    title: 'Qui devrait avoir accès aux aides et aux prestations sociales ?',
    terms:
      'prestations sociales droits pouvoir achat minima sociaux RSA pauvreté',
    versions: [
      'delmur-insertion-grande-precarite-v1',
      'delmur-drom-vie-chere-v1',
      'kazib-augmenter-minima-sociaux-500-euros-v1',
      'labib-controler-prix-alimentaires-comites-quartiers-v1',
      'bouamrane-maintenir-protection-sociale-hors-privatisation-v1',
    ],
  },
  {
    id: 'social-handicap-et-autonomie',
    theme: 'social',
    title: 'Quelles aides pour le handicap et la perte d’autonomie ?',
    terms:
      'handicap autonomie dépendance EHPAD vieillissement droits AAH accessibilité',
    versions: [
      'polony-repit-pour-aidants-familiaux-v2',
      'polony-handicap-loi-programmation-grand-age-v1',
      'polony-handicap-creer-places-vieillissement-v1',
      'polony-handicap-fonds-accessibilite-communes-v1',
      'polony-handicap-rendre-gares-metros-accessibles-v1',
      'polony-handicap-entretien-preventif-fauteuils-v1',
      'polony-handicap-accelerer-livraison-fauteuils-equipements-v1',
      'polony-handicap-reexaminer-seuils-incapacite-v1',
      'polony-handicap-parcours-autisme-enfant-adulte-v1',
      'polony-handicap-passeport-autonomie-v1',
      'polony-handicap-harmoniser-droits-sans-limite-v1',
      'polony-handicap-prolonger-droits-en-renouvellement-v1',
      'polony-handicap-verser-aides-dossier-complet-v1',
      'polony-handicap-conge-indemnise-16-semaines-v1',
      'polony-handicap-cumul-aah-salaire-v1',
      'delmur-handicap-accessibilite-lieux-publics-v1',
      'delmur-aide-maintien-domicile-grand-age-v1',
      'branco-voie-cohabitation-intergenerationnelle-v1',
      'markovic-assistant-animalier-diplome-credit-v1',
      'tinland-taxer-entreprises-non-emploi-handicap-v1',
    ],
  },
  {
    id: 'travail-cotisations-salaires',
    theme: 'travail',
    title: 'Comment modifier les cotisations et la rémunération du travail ?',
    terms:
      'salaires cotisations prélèvements brut net rémunération charges sociales',
    versions: [
      'polony-outre-mer-alleger-cotisations-heures-supplementaires-v1',
      'riner-salaire-net-brut-v2',
      'tinland-remuneration-professionnelle-maximale-v1',
      'herlin-baisser-charges-salariales-v1',
      'fauvergue-compenser-remuneration-jours-feries-travailles-v1',
    ],
  },
  {
    id: 'travail-representation',
    theme: 'travail',
    title:
      'Quelle place pour les syndicats et les salariés dans les entreprises ?',
    terms:
      'syndicats représentation dialogue social entreprises actionnariat salarié',
    versions: [
      'kazib-reprendre-total-travailleurs-v1',
      'labib-contester-declaration-prealable-greve-transports-v1',
      'labib-recourir-expropriation-refus-interdire-licenciements-v1',
      'collovati-subventions-syndicats-v1',
      'dubuisson-pool-benefices-33-v1',
    ],
  },
  {
    id: 'travail-industrie-et-innovation',
    theme: 'travail',
    title: 'Comment soutenir la production et l’innovation en France ?',
    terms: 'industrie production relocalisation innovation recherche usines',
    versions: [
      'delmur-origine-francaise-etiquetage-v1',
      'delmur-exportation-soutien-pme-v1',
      'delmur-creation-startup-france-v1',
      'markovic-coproduits-vegetaux-recherche-v1',
      'markovic-brevets-organismes-vivants-v1',
      'rohou-tpe-pme-aide-perennite-v1',
      'collovati-acheter-produire-france-v1',
      'dubuisson-pole-excellence-investisseurs-v1',
      'polony-projet-filiere-francaise-bombardiers-eau-v1',
      'polony-projet-conditionner-investissements-etrangers-adaptation-climatique-v1',
    ],
  },
  {
    id: 'travail-acces-emploi',
    theme: 'travail',
    title: 'Comment faciliter l’accès et le retour à l’emploi ?',
    terms:
      'accompagnement France Travail demandeurs emploi formation insertion chômage',
    versions: [
      'markovic-droit-animal-professions-justice-v1',
      'rohou-credit-formation-un-an-non-qualifies-v1',
      'collovati-france-travail-agences-v1',
      'dubuisson-formations-besoins-industrie-v1',
    ],
  },
  {
    id: 'travail-agents-publics',
    theme: 'travail',
    title:
      'Quelles règles pour le recrutement et le statut des agents publics ?',
    terms: 'agents publics fonction publique statut recrutement contractuels',
    versions: [
      'herlin-statut-prive-nouveaux-agents-v1',
      'dubuisson-preparer-changement-mission-agents-publics-v1',
    ],
  },
  {
    id: 'travail-egalite-professionnelle',
    theme: 'travail',
    title: 'Comment garantir l’égalité professionnelle ?',
    terms: 'femmes hommes égalité salariale salaires discrimination entreprise',
    versions: [
      'roussel-travail-egalite-salariale-v1',
      'delmur-egalite-salariale-v1',
      'dubuisson-egalite-salariale-constitution-v1',
    ],
  },
  {
    id: 'institutions-demarches-et-recours',
    theme: 'institutions',
    title: 'Comment simplifier les démarches et garantir les recours ?',
    terms: 'administration démarches service public recours citoyen délais',
    versions: [
      'markovic-experimentations-transparence-documents-v1',
      'markovic-cada-sanction-astreinte-v1',
      'rohou-evaluation-climatique-fermeture-services-publics-v1',

      'dubuisson-assistance-continue-relais-outre-mer-v1',
      'dubuisson-architecture-registres-publics-v1',
    ],
  },
  {
    id: 'institutions-controle-constitutionnel',
    theme: 'institutions',
    title: 'Qui contrôlerait le respect de la Constitution ?',
    terms:
      'contrôle constitutionnel juridiction conseil constitutionnel droits fondamentaux',
    versions: [],
  },
  {
    id: 'numerique-contenu-synthetique',
    theme: 'numerique',
    title:
      'Quelles règles pour les contenus synthétiques et les hypertrucages ?',
    terms:
      'intelligence artificielle deepfake hypertrucage contenu synthétique faux médias',
    versions: [
      'pic-interdire-hypertrucages-de-candidats-par-autorites-publiques-v1',
    ],
  },
  {
    id: 'climat-sources-electricite',
    theme: 'climat',
    title: 'Comment organiser et développer la production d’électricité ?',
    terms:
      'électricité concessions barrages hydroélectricité politique énergétique capacité production',
    versions: [
      'polony-refuser-privatisation-barrages-hydroelectriques-v1',
      'markovic-referendum-nucleaire-renouvelables-vehicules-v1',
      'rohou-autonomie-energetique-menages-communautes-v1',
      'herlin-barrages-edf-v1',
      'legendre-barrages-hydroelectriques-v1',
      'dubuisson-plan-production-electrique-v1',
    ],
  },
  {
    id: 'climat-transports-marchandises',
    theme: 'climat',
    title:
      'Comment encadrer la circulation des véhicules et les transports de marchandises ?',
    terms:
      'automobile véhicules assurance immatriculation fret procédures transport marchandises logistique',
    versions: [
      'dubuisson-registre-national-assurance-immatriculation-v1',
      'dubuisson-billetterie-logistique-controle-v1',
      'polony-projet-porter-fret-ferroviaire-25-pour-cent-v1',
    ],
  },
  {
    id: 'climat-economie-circulaire',
    theme: 'climat',
    title: 'Comment agir sur les déchets, la réparation et le gaspillage ?',
    terms:
      'déchets réemploi recyclage gaspillage alimentaire économie circulaire produits',
    versions: [
      'markovic-convention-don-cantines-v1',
      'markovic-prix-courtes-dates-supermarches-v1',
      'tinland-reparation-recyclage-pieces-detachees-v1',
      'legendre-developper-reparation-reemploi-v1',
    ],
  },
  {
    id: 'climat-peche-aquaculture',
    theme: 'climat',
    title: 'Quelles règles pour la pêche et l’aquaculture ?',
    terms: 'pêche aquaculture poissons écosystèmes filière maritime',
    versions: [
      'polony-outre-mer-moderniser-transformation-peche-v1',
      'markovic-etourdissement-aquatique-v1',
      'markovic-interdire-concentration-poissons-appats-v1',
      'markovic-capture-transport-animaux-aquatiques-v1',
      'markovic-moratoire-pisciculture-v1',
      'markovic-peche-loisir-interdiction-v1',
      'markovic-observation-cetaces-regles-communes-v1',
    ],
  },
  {
    id: 'institutions-services-outre-mer',
    theme: 'institutions',
    title:
      'Comment améliorer les services, les infrastructures et la vie quotidienne outre-mer ?',
    terms:
      'services publics outre-mer Antilles Guyane sargasses Réunion archipels océan Indien',
    versions: [
      'polony-suivre-egalite-reelle-outre-mer-v1',
      'polony-loi-rattrapage-outre-mer-v2',
      'roussel-renover-reseaux-eau-martinique-v1',
      'roussel-prioriser-acces-eau-martinique-v1',
      'roussel-concerter-plan-eau-martinique-v1',
      'polony-octroi-mer-produits-sans-equivalent-v2',
      'polony-contrats-performance-reseaux-eau-outre-mer-v2',
      'polony-outre-mer-geothermie-stockage-sortie-fioul-v1',
      'polony-outre-mer-renforcer-prevention-et-sante-maternelle-v1',
      'polony-outre-mer-reduire-surcouts-telecoms-v1',
      'polony-outre-mer-renover-logements-vacants-v1',
      'polony-outre-mer-petits-dejeuners-scolaires-v1',
      'polony-outre-mer-faciliter-exportations-hexagone-v1',
      'polony-outre-mer-aide-fret-produits-essentiels-v1',
      'tinland-favoriser-importations-provenance-locale-v1',
      'asselineau-renforcer-equipements-publics-guyane-v1',
      'asselineau-lutter-sargasses-antilles-v1',
      'asselineau-reexaminer-octroi-mer-vie-chere-v1',
      'asselineau-actualite-outremer-journaux-televises-meteos-v1',
      'dubuisson-subsidiarite-adaptee-outre-mer-v1',
      'dubuisson-continuite-antilles-v1',
      'dubuisson-plateforme-ocean-indien-reunion-v1',
      'dubuisson-continuite-archipel-polynesie-v1',
    ],
  },
  {
    id: 'mobilite-prix-trajets-outre-mer',
    theme: 'social',
    title:
      'Que proposent les candidats pour le prix des trajets entre les outre-mer et l’Hexagone ?',
    terms:
      'continuité territoriale mobilité ultramarine aller-retour tarifs billets avion déplacements vers la métropole',
    versions: [
      'polony-plafonner-vols-reunion-residents-v1',
      'lepen-outremer-aller-retour-hexagone-v2',
      'dupont-aignan-diviser-par-deux-le-cout-des-deplacements-entre-les-outre-mer-et-lhexagone-v1',
      'saforcada-plafonner-tarifs-continuite-territoriale-outre-mer-v1',
    ],
  },
  {
    id: 'institutions-competences-territoires',
    theme: 'institutions',
    title:
      'Quelles compétences confier aux collectivités et comment les organiser ?',
    terms:
      'collectivités pouvoirs territoires compétences échelons subsidiarité départements',
    versions: [
      'tinland-duree-mandats-conseils-municipaux-v1',
      'tinland-evaluation-citoyenne-elus-locaux-v1',
      'rohou-executifs-territoriaux-suffrage-direct-v1',
    ],
  },
  {
    id: 'institutions-pilotage-tourisme',
    theme: 'institutions',
    title: 'Qui piloterait la politique nationale du tourisme ?',
    terms:
      'tourisme ministère du Tourisme comité interministériel Matignon Premier ministre gouvernance Atout France',
    versions: [
      'roussel-tourisme-ministere-plein-exercice-v1',
      'attal-tourisme-ministere-plein-exercice-matignon-v1',
      'lepen-tourisme-ministere-plein-exercice-v1',
      'retailleau-tourisme-pilotage-matignon-v1',
      'philippe-tourisme-comite-interministeriel-v1',
    ],
  },
  {
    id: 'travail-commande-publique',
    theme: 'travail',
    title: 'Quels critères privilégier dans la commande publique ?',
    terms: 'marchés publics commande publique achat local emploi fabrication',
    versions: [
      'markovic-commande-publique-bien-etre-animal-v1',
      'markovic-contrats-debouches-filieres-vegetales-v1',
      'lisnard-commande-publique-champions-technologiques-v1',
      'roussel-salon-flechage-commande-publique-produits-france-60-v1',
      'polony-commande-production-v4',
    ],
  },
  {
    id: 'securite-condition-animale',
    theme: 'securite',
    title: 'Comment contrôler et sanctionner les atteintes aux animaux ?',
    terms:
      'justice pénale protection animale inspecteurs tribunaux contrôle mauvais traitements maltraitance',
    versions: [
      'markovic-unites-departementales-protection-animale-v1',
      'markovic-parquets-animaux-tribunaux-judiciaires-v1',
      'markovic-fichier-auteurs-infractions-animaux-v1',
      'markovic-observatoire-protection-animale-v1',
      'markovic-associations-parties-civiles-infractions-animaux-v1',
      'markovic-infractions-etendre-animaux-sauvages-v1',
      'markovic-correctionnaliser-infractions-animaux-v1',
      'markovic-sanctions-mauvais-traitements-professionnels-v1',
      'markovic-dossier-penal-plaintes-animaux-v1',
    ],
  },
  {
    id: 'securite-service-militaire',
    theme: 'securite',
    title: 'Faut-il rendre obligatoire un service national ou militaire ?',
    terms: 'service national militaire obligatoire jeunesse civil conscription',
    versions: [
      'rohou-service-civil-de-proximite-six-mois-v1',
      'polony-se-dire-favorable-service-militaire-obligatoire-v1',
      'dubuisson-service-militaire-civil-obligatoire-v1',
    ],
  },
  {
    id: 'securite-cannabis',
    theme: 'securite',
    title: 'Faut-il revoir le cadre légal du cannabis ?',
    terms: 'cannabis légalisation dépénalisation consommation stupéfiants',
    versions: [
      'asselineau-cannabis-prevention-usagers-sanctions-trafic-v1',
      'polony-preparer-legalisation-du-cannabis-v1',
      'fauvergue-debattre-legalisation-cannabis-apres-affaiblissement-trafics-v1',
    ],
  },
  {
    id: 'fiscalite-epargne-monnaie',
    theme: 'fiscalite',
    title: 'Quelles garanties pour l’épargne en cas de changement de monnaie ?',
    terms:
      'épargne montants dépôts monnaie euro france comptes mouvements capitaux',
    versions: ['pic-publier-epargne-et-mouvements-capitaux-trimestriels-v1'],
  },
  {
    id: 'fiscalite-ecologique',
    theme: 'fiscalite',
    title: 'Quelle fiscalité pour orienter la transition écologique ?',
    terms: 'impôts taxes fiscalité écologique carbone transition',
    versions: [
      'markovic-tva-arbres-arbustes-varietes-locales-v1',
      'markovic-taxer-importations-elevage-intensif-v1',
      'markovic-tva-zero-produits-recycles-france-v1',
      'markovic-tva-produits-animaux-vegetaux-v1',
      'tinland-taxer-fret-distance-parcourue-v1',
      'rohou-tva-phytosanitaires-sans-avantage-v1',
    ],
  },
  {
    id: 'institutions-age-droit-vote',
    theme: 'institutions',
    title: 'À quel âge devrait-on acquérir le droit de vote ?',
    terms: 'droit vote âge seize 16 ans majorité élections',
    versions: ['polony-ne-pas-abaisser-age-vote-16-ans-en-2027-v2'],
  },
  {
    id: 'immigration-accueil-integration',
    theme: 'immigration',
    title:
      'Comment organiser l’accueil et l’intégration des personnes immigrées ?',
    terms: 'accueil intégration immigration réfugiés insertion territoire',
    versions: [
      'polony-repartir-territorialement-personnes-appelees-a-rester-v1',
    ],
  },
  {
    id: 'numerique-reseaux-sociaux-identification',
    theme: 'numerique',
    title:
      'Quelles règles d’âge et d’identification pour accéder aux réseaux sociaux ?',
    terms:
      'réseaux sociaux accès âge majorité numérique utilisateurs pseudonymat',
    versions: ['herlin-controle-age-pseudonymat-v1'],
  },
  {
    id: 'climat-restrictions-publicite',
    theme: 'climat',
    title:
      'Quelles restrictions imposer à la publicité pour des raisons écologiques ?',
    terms:
      'publicité restrictions interdictions produits polluants climat environnement',
    versions: [
      'batho-interdire-publicite-produits-nocifs-v1',
      'melenchon-interdire-publicite-produits-forts-emetteurs-v1',
      'mikolajczak-taxer-a-5-la-publicite-pour-certains-produits-polluants-v1',
    ],
  },
  {
    id: 'institutions-duree-mandat-presidentiel',
    theme: 'institutions',
    title: 'Combien de temps devrait durer le mandat présidentiel ?',
    terms: 'quinquennat septennat durée du mandat présidentiel',
    versions: [
      'branco-retablir-un-mandat-presidentiel-de-sept-ans-v1',
      'herlin-septennat-v1',
      'dlf-septennat-referendum-revocatoire-v1',
      'asselineau-soumettre-retour-septennat-au-referendum-v1',
    ],
  },
  {
    id: 'institutions-haute-administration',
    theme: 'institutions',
    title: 'Comment organiser la haute fonction publique ?',
    terms: 'hauts fonctionnaires corps de l’État préfets inspection diplomatie',
    versions: [
      'dupont-aignan-reconstituer-un-corps-diplomatique-professionnel-v1',
      'lalanne-supprimer-postes-haute-fonction-publique-v1',
      'asselineau-envisager-rotation-hauts-responsables-administration-v1',
      'asselineau-retablir-grands-corps-etat-v1',
    ],
  },
  {
    id: 'institutions-dissolution-assemblee',
    theme: 'institutions',
    title: 'Quand dissoudre l’Assemblée nationale ?',
    terms: 'dissolution Assemblée nationale nouvelles élections législatives',
    versions: [
      'egger-institutions-dissolution-v1',
      'becht-limiter-le-droit-de-dissolution-aux-crises-graves-et-a-lapres-presidentielle-v1',
      'tinland-dissoudre-assemblee-v1',
      'asselineau-dissoudre-assemblee-apres-election-v1',
    ],
  },
  {
    id: 'institutions-conseil-prive-etat',
    theme: 'institutions',
    title: 'Quel recours aux cabinets de conseil privés par l’État ?',
    terms:
      'cabinets privés audit sous-traitance missions conseil administrations',
    versions: [
      'melenchon-interdire-sous-traitance-politiques-publiques-cabinets-v1',
      'pic-cabinets-conseil-dernier-recours-v1',
      'ps-reduire-les-missions-confiees-aux-cabinets-de-conseil-prives-v1',
      'asselineau-restreindre-conseil-prive-administration-v1',
    ],
  },
  {
    id: 'institutions-controle-depense-publique',
    theme: 'institutions',
    title: 'Comment contrôler la gestion et les dépenses publiques ?',
    terms: 'Cour des comptes dépenses gestion publique audit contrôle',
    versions: [
      'becht-creer-une-commission-de-controle-de-la-gestion-publique-avec-cinquante-citoyen-v1',
      'asselineau-renforcer-pouvoir-cour-comptes-v1',
      'fauvergue-evaluer-credit-public-avant-reinvestir-v1',
    ],
  },
  {
    id: 'institutions-age-eligibilite-president',
    theme: 'institutions',
    title: 'Quel âge minimum pour exercer la présidence ?',
    terms: 'âge minimum président présidence éligibilité âge requis candidat',
    versions: ['asselineau-fixer-age-minimum-president-50-ans-v1'],
  },
  {
    id: 'institutions-liberte-medias',
    theme: 'institutions',
    title: 'Comment protéger la liberté des médias ?',
    terms:
      'médias presse liberté d’expression journalistes fermeture sanctions',
    versions: [
      'arthaud-critiquer-fermeture-cnews-lutte-racisme-v1',
      'melenchon-proteger-journalistes-manifestations-v1',
      'melenchon-ecarter-les-tribunaux-de-commerce-des-procedures-sur-la-liberte-de-la-presse-v1',
      'asselineau-privilegier-justice-a-fermeture-medias-v1',
    ],
  },
  {
    id: 'europe-cooperations-industrielles',
    theme: 'europe',
    title: 'Quelles coopérations industrielles avec d’autres pays ?',
    terms: 'coopération internationale industrie Chine technologie recherche',
    versions: [
      'roussel-institutions-cooperation-recherche-ia-v1',
      'asselineau-developper-cooperation-industrielle-avec-chine-v1',
    ],
  },
  {
    id: 'institutions-protection-patrimoine',
    theme: 'institutions',
    title: 'Comment protéger le patrimoine culturel ?',
    terms: 'monuments protection patrimoine musées conservation collections',
    versions: [
      'dlf-patrimoine-plan-urbanisme-v1',
      'melenchon-fonds-sauvegarde-petit-patrimoine-rural-v1',
      'saforcada-plans-sauvegarde-patrimoine-crises-v1',
      'asselineau-confier-representation-patrimoine-comte-paris-v1',
    ],
  },
  {
    id: 'education-acces-culture',
    theme: 'education',
    title: 'Comment faciliter l’accès des jeunes à la culture ?',
    terms: 'visites scolaires accès culture patrimoine musées élèves jeunes',
    versions: [
      'dlf-ticket-decouverte-culture-v1',
      'becht-creer-des-visites-de-musees-a-distance-en-trois-dimensions-v1',
      'asselineau-organiser-visites-scolaires-patrimoine-v1',
    ],
  },
  {
    id: 'sante-protection-ivg',
    theme: 'sante',
    title: 'Comment protéger l’accès à l’IVG ?',
    terms:
      'avortement interruption volontaire grossesse constitution accès ivg',
    versions: [
      'labib-defendre-acces-effectif-ivg-v1',
      'kazib-ivg-pma-transitions-v1',
      'rohou-maintenir-protection-constitutionnelle-ivg-v1',
    ],
  },
  {
    id: 'securite-lutte-racisme',
    theme: 'securite',
    title: 'Comment lutter contre le racisme et les discriminations racistes ?',
    terms: 'racisme discriminations plainte prévention recours victimes',
    versions: [
      'roussel-plan-contre-racisme-discriminations-v1',
      'villepin-reunir-une-commission-sur-le-racisme-lantisemitisme-et-lislamophobie-v1',
      'melenchon-former-les-agents-publics-au-contact-du-public-a-la-lutte-contre-les-racismes-v1',
    ],
  },
  {
    id: 'logement-attribution-nationalite',
    theme: 'logement',
    title:
      'La nationalité doit-elle compter dans l’attribution d’un logement social ?',
    terms:
      'HLM priorité préférence nationale nationalité attribution logements sociaux',
    versions: [
      'lepen-logement-priorite-nationale-v2',
      'arthaud-immigration-logement-v1',
      'bouamrane-refuser-preference-nationale-logement-social-v1',
    ],
  },
  {
    id: 'institutions-finances-communes',
    theme: 'institutions',
    title: 'Quels moyens financiers pour les communes ?',
    terms:
      'communes financement collectivités maires budget visibilité moyens fiscalité locale',
    versions: [
      'riner-visibilite-budgetaire-communes-six-ans-v2',
      'riner-donner-aux-maires-moyens-de-leurs-responsabilites-v2',
    ],
  },
  {
    id: 'travail-conditions-aides-entreprises',
    theme: 'travail',
    title: 'Quelles conditions pour les aides publiques aux entreprises ?',
    terms:
      'critères conditionner subventions exonérations entreprises emploi responsabilité sociale environnementale',
    versions: [
      'bouamrane-conditionner-aides-entreprises-investissement-emploi-v1',
      'melenchon-conditionner-aides-entreprises-territoires-fragiles-v1',
      'groupe-rn-reprendre-aides-entreprises-delocalisent-v1',
      'dubuisson-remplacer-aides-publiques-entreprises-allegement-charges-v1',
      'billetdoux-aides-entreprises-v4',
    ],
  },
  {
    id: 'institutions-service-civique-obligatoire',
    theme: 'institutions',
    title: 'Faut-il rendre le service civique obligatoire ?',
    terms: 'service civique obligatoire volontaire jeunes engagement',
    versions: [
      'dupont-aignan-service-civique-trois-mois-v1',
      'ecologistes-accroitre-le-nombre-de-missions-de-service-civique-volontaire-v1',
      'mathieu-soumettre-service-civique-obligatoire-au-referendum-v1',
    ],
  },
  {
    id: 'education-rythmes-scolaires',
    theme: 'education',
    title: 'Comment organiser les rythmes scolaires ?',
    terms: 'temps de l’enfant horaires rythmes scolaires semaine école',
    versions: ['lisnard-autonomie-locale-rythmes-scolaires-v1'],
  },
  {
    id: 'institutions-information-referendaire',
    theme: 'institutions',
    title: 'Comment informer le public avant un référendum ?',
    terms:
      'référendum campagnes référendaires information médias débats contradictoires',
    versions: [
      'mathieu-publier-avis-contradictoires-avant-referendum-v1',
      'mathieu-encadrer-information-pendant-campagnes-referendaires-v1',
    ],
  },
  {
    id: 'travail-aides-cooperatives',
    theme: 'travail',
    title:
      'Comment soutenir les coopératives et développer leur place dans l’économie ?',
    terms: 'coopératives SCOP SCIC entreprises soutien aides sociales',
    versions: [
      'melenchon-cooperatives-gouvernance-partagee-v1',
      'roussel-ess-cooperatives-activite-emploi-alternative-uberisation-v1',
      'tinland-cooperatives-reparation-v1',
    ],
  },
  {
    id: 'sante-experimentation-animale',
    theme: 'sante',
    title: 'Quel avenir pour l’expérimentation animale dans la recherche ?',
    terms:
      'expérimentation animale méthodes alternatives recherche sans animaux laboratoires validation',
    versions: [
      'delmur-interdire-experimentation-animale-v1',
      'melenchon-remplacer-experimentation-animale-v1',
      'philippot-experimentation-animale-alternatives-v1',
    ],
  },
  {
    id: 'institutions-voile-espace-public',
    theme: 'institutions',
    title: 'Faut-il interdire le port du voile dans l’espace public ?',
    terms: 'voile espace public libertés religieuses port interdiction',
    versions: ['platret-interdiction-voile-espace-public-v1'],
    relatedByVersion: {
      'fauvergue-appliquer-interdiction-dissimuler-visage-espace-public-v1':
        'Fauvergue demande d’appliquer la règle en vigueur sur la dissimulation du visage. Il cite le voile intégral comme exemple.',
    },
  },
  {
    id: 'travail-automatisation-intelligence-artificielle',
    theme: 'travail',
    title:
      'Que faire quand l’IA ou des machines remplacent des tâches au travail ?',
    terms:
      'intelligence artificielle IA emploi automatisation remplacement du travail guichets machines',
    versions: [
      'arthaud-ia-planification-usages-v2',
      'melenchon-associer-les-representants-des-metiers-a-la-conception-des-ia-au-travail-v1',
      'revillon-apreval-repartir-temps-travail-apres-automatisation-v2',
    ],
  },
  {
    id: 'europe-accord-mercosur',
    theme: 'europe',
    title:
      'Quelles positions sur l’accord commercial entre l’Union européenne et le Mercosur ?',
    terms: 'Union européenne Mercosur commerce clause miroir importations',
    versions: [
      'attal-refuser-mercosur-v1',
      'collovati-suspendre-laccord-avec-le-mercosur-v1',
      'lisnard-mercosur-exclure-elevage-ou-clause-miroir-v1',
      'markovic-parti-refuser-traite-ue-mercosur-v1',
    ],
  },
  {
    id: 'institutions-revocation-elus',
    theme: 'institutions',
    title: 'Les élus pourraient-ils être révoqués en cours de mandat ?',
    terms: 'révocation des élus mandats révocables référendum révocatoire',
    versions: [
      'branco-institutions-mandats-revocables-v1',
      'dlf-septennat-referendum-revocatoire-v1',
      'melenchon-institutions-2-v1',
      'pic-mandat-imperatif-revocable-v1',
      'tonin-autoriser-revocation-elus-v1',
    ],
  },
  {
    id: 'retraites-penibilite',
    theme: 'retraites',
    title: 'Quels départs anticipés pour les métiers pénibles ?',
    terms: 'pénibilité usure professionnelle départ anticipé carrières longues',
    versions: [
      'delmur-penibilite-depart-v1',
      'kazib-retraites-age-v1',
      'philippe-faire-negocier-les-criteres-de-penibilite-par-les-partenaires-sociaux-v1',
      'ps-retraites-age-cotisation-v1',
      'retailleau-confier-aux-branches-le-financement-des-amenagements-de-fin-de-carriere-v1',
    ],
  },
  {
    id: 'retraites-regimes-particuliers',
    theme: 'retraites',
    title: 'Que deviendraient les régimes spéciaux de retraite ?',
    terms: 'régimes particuliers régimes spéciaux droits pension',
    versions: [
      'egger-retraites-regimes-speciaux-v1',
      'herlin-regimes-speciaux-v1',
    ],
  },
  {
    id: 'agriculture-remuneration-contrats',
    theme: 'agriculture',
    title: 'Comment améliorer la rémunération des agriculteurs ?',
    terms:
      'agriculture prix planchers coûts de production contrats volumes producteurs revenus aides environnement grande distribution fruits légumes transparence',
    related: {
      label: 'Lire le dossier sur le prix payé aux agriculteurs',
      href: '/dossiers/revenu-agricole-prix-contrats/',
    },
    versions: [
      'attal-prix-planchers-agricoles-v1',
      'billetdoux-remuneration-agriculteurs-v2',
      'dupont-aignan-double-prix-fruits-legumes-v1',
      'lr-contrats-volumes-prix-agricoles-v1',
      'mei-contrats-eau-sols-agriculteurs-v1',
      'melenchon-prix-planchers-producteurs-v2',
      'place-publique-regulation-revenus-agricoles-v1',
      'ps-prix-minimums-agricoles-v1',
      'villepin-contrats-prix-volumes-agricoles-v1',
      'villepin-statut-fermes-familiales-v1',
      'polony-projet-garantir-revenu-agricole-smic-v1',
    ],
  },
  {
    id: 'agriculture-cantines',
    theme: 'agriculture',
    title: 'Qui paierait la cantine et quels produits y servirait-on ?',
    terms:
      'cantines scolaires gratuité prix repas végétariens menus circuits courts achats publics restauration collective produits locaux poisson bio',
    related: {
      label: 'Voir les achats réels et les règles des cantines',
      href: '/dossiers/cantines-achats-menus-prix/',
    },
    versions: [
      'philippot-privilegier-produits-francais-cantines-v1',
      'equinoxe-repas-vegetariens-collectivite-v1',
      'lr-marches-publics-cantines-lots-v1',
      'melenchon-education-1-v1',
      'place-publique-achats-circuits-courts-v1',
      'ps-peche-locale-etablissements-scolaires-v1',
    ],
  },
  {
    id: 'agriculture-installation-fermes',
    theme: 'agriculture',
    title: 'Comment reprendre une ferme ou accéder à la terre ?',
    terms:
      'jeunes agriculteurs installation reprise transmission foncier terres bail rural Safer préemption prêts ferme familiale',
    versions: [
      'attal-extension-batiments-elevage-v1',
      'lr-louer-terres-acquerir-equipement-v1',
      'lr-transmission-fermes-impot-differe-v1',
      'melenchon-preemption-installation-fermes-v1',
      'ps-foncier-premiere-installation-v1',
      'villepin-statut-fermes-familiales-v1',
    ],
  },
  {
    id: 'agriculture-elevages',
    theme: 'agriculture',
    title: 'Quel modèle d’élevage et quelles règles pour les exploitations ?',
    terms:
      'agriculture élevage intensif reconversion éleveurs bâtiments petites fermes surface cheptel',
    versions: [
      'attal-extension-batiments-elevage-v1',
      'lassalle-exploitations-taille-humaine-v1',
      'markovic-climat-elevage-intensif-v1',
      'markovic-aider-reconversion-eleveurs-v3',
      'melenchon-normes-elevage-v1',
      'melenchon-alimentation-interdire-mutilations-elevage-intensif-v1',
    ],
  },
  {
    id: 'agriculture-ogm',
    theme: 'agriculture',
    title:
      'Quelles règles pour les OGM et les nouvelles techniques génomiques ?',
    terms:
      'agriculture organismes génétiquement modifiés nouvelles techniques génomiques semences NGT NTG',
    versions: [
      'ecologistes-interdiction-ntg-v1',
      'durif-ogm-v1',
      'melenchon-ogm-ntg-v1',
    ],
  },
  {
    id: 'places-prison',
    theme: 'securite',
    title: 'Faut-il construire de nouvelles places de prison ?',
    terms: 'prisons capacité pénitentiaire détention construction',
    related: {
      label: 'Voir le graphique des places annoncées',
      href: '/divergences/#securite-places-prison-supplementaires',
    },
    versions: [
      'ps-prisons-renovation-construction-v1',
      'patriotes-nouvelles-places-prison-v1',
      'philippe-securite-2-v2',
      'dupont-aignan-places-prison-quinquennat-v2',
      'lisnard-places-prison-v1',
      'groupe-rn-construction-places-prison-v1',
    ],
  },
  {
    id: 'immigration-travail',
    theme: 'immigration',
    title: 'Quelles règles pour l’immigration de travail ?',
    terms: 'travailleurs étrangers séjour titres de séjour points quotas',
    versions: [
      'lisnard-immigration-1-v1',
      'ps-sejour-contrat-six-mois-v1',
      'ecologistes-regularisation-criteres-v1',
      'melenchon-sejour-travailleurs-etudiants-parents-v1',
      'attal-immigration-1-v2',
      'retailleau-immigration-2-v1',
      'philippot-immigration-oqtf-v1',
      'fauvergue-immigration-travail-et-talents-v1',
    ],
  },
  {
    id: 'parents-isoles',
    theme: 'social',
    title: 'Quel soutien pour les parents qui élèvent seuls leurs enfants ?',
    terms: 'mères seules familles monoparentales séparation CAF droit au répit',
    versions: [
      'ps-statut-familles-monoparentales-v1',
      'ecologistes-pmi-familles-monoparentales-v1',
      'attal-social-2-v2',
      'attal-droit-au-repit-v1',
      'glucksmann-statut-meres-seules-v1',
    ],
  },
  {
    id: 'salaires-enseignants',
    theme: 'education',
    title: 'Comment revaloriser les salaires des enseignants ?',
    terms: 'rémunération professeurs salaires éducation nationale',
    versions: [
      'lisnard-education-salaires-v3',
      'attal-education-hausse-salaire-v2',
      'philippe-education-remuneration-v1',
      'ruffin-education-salaires-enseignants-v1',
    ],
  },
  {
    id: 'aide-ukraine',
    theme: 'europe',
    title: 'La France devrait-elle poursuivre son aide à l’Ukraine ?',
    terms:
      'aide financière humanitaire livraisons soutien militaire diplomatie Ukraine',
    versions: [
      'lepen-europe-1-v3',
      'glucksmann-renforcer-aide-ukraine-v1',
      'philippe-poursuivre-soutien-financier-operationnel-ukraine-v1',
      'lisnard-soutenir-ukraine-livraisons-materiel-v1',
      'melenchon-lfi-poursuivre-aide-defense-ukraine-v1',
      'melenchon-proteger-les-sites-nucleaires-ukrainiens-sous-egide-onu-v1',
      'villepin-inscrire-le-soutien-a-lukraine-dans-la-duree-v1',
      'attal-europe-ukraine-v1',
      'dupont-aignan-europe-ukraine-v1',
      'philippot-livraisons-ukraine-v1',
      'asselineau-arret-aides-ukraine-v1',
      'polony-aider-ukraine-negociations-v1',
      'fauvergue-soutenir-defense-aerienne-ukraine-v1',
    ],
  },
  {
    id: 'france-otan',
    theme: 'europe',
    title: 'Quelle place pour la France dans l’OTAN ?',
    terms: 'Alliance atlantique traité commandement intégré pilier européen',
    versions: [
      'melenchon-retirer-la-france-de-lotan-par-etapes-v1',
      'branco-europe-otan-referendum-v1',
      'asselineau-notification-retrait-otan-v1',
      'saforcada-quitter-commandement-integre-otan-v1',
      'marchal-sortie-progressive-otan-v1',
      'villepin-constituer-un-pilier-europeen-de-defense-dans-lotan-v1',
      'bonnal-quitter-otan-v1',
      'polony-maintenir-commandement-integre-otan-v1',
    ],
  },
  {
    id: 'immigration-aide-medicale-etat',
    theme: 'immigration',
    title: 'Que faire de l’aide médicale de l’État ?',
    terms:
      'AME maintien suppression aide urgence soins personnes sans titre de séjour',
    versions: [
      'melenchon-integrer-laide-medicale-detat-au-regime-general-v1',
      'ps-maintenir-laide-medicale-detat-v1',
      'groupe-rn-ame-aide-urgence-v1',
      'retailleau-supprimer-ame-et-maintenir-certains-soins-v1',
      'saforcada-ame-urgence-v1',
      'zemmour-suppression-ame-v1',
      'bonnal-ame-soins-urgents-v1',
    ],
  },
  {
    id: 'immigration-droit-sol',
    theme: 'immigration',
    title: 'Faut-il modifier l’accès à la nationalité par le droit du sol ?',
    terms:
      'nationalité française droit du sol naissance enfants nés en France dix-huit ans Mayotte',
    versions: [
      'retailleau-immigration-droit-sol-v2',
      'ecologistes-accorder-le-droit-du-sol-aux-enfants-nes-en-france-quelle-que-soit-la-situat-v1',
      'philippe-supprimer-lautomaticite-de-lacquisition-de-la-nationalite-v1',
      'philippe-suspendre-le-droit-du-sol-a-mayotte-pendant-plusieurs-annees-v1',
      'herlin-droit-sol-v1',
      'marchal-reformer-droit-sol-v1',
      'bonnal-supprimer-droit-du-sol-v1',
    ],
  },
  {
    id: 'education-eleves-par-classe',
    theme: 'education',
    title: 'Faut-il réduire le nombre d’élèves par classe ?',
    terms:
      'effectifs par classe primaire maternelle élémentaire zones éducation prioritaire écoliers',
    versions: [
      'melenchon-education-2-v3',
      'ps-viser-un-maximum-de-19-eleves-par-classe-v2',
      'ecologistes-viser-19-eleves-par-classe-dans-le-primaire-en-2032-v1',
      'ecologistes-limiter-a-douze-eleves-les-classes-de-primaire-en-education-prioritaire-v2',
      'philippe-diminuer-les-effectifs-par-classe-dans-le-premier-degre-v2',
    ],
  },
  {
    id: 'sante-aide-a-mourir',
    theme: 'sante',
    title: 'Les candidats veulent-ils modifier la loi sur l’aide à mourir ?',
    terms: 'aide à mourir fin de vie loi août 2026 abrogation référendum',
    versions: ['bonnal-abroger-loi-aide-a-mourir-v1'],
  },
];
const versionMap = new Map(versions.map((v) => [v.id, v]));
function resolveEntry(id: string) {
  const version = versionMap.get(id);
  if (!version) throw new Error('Version de proposition inconnue : ' + id);
  const measure = measureById(version.measureId);
  const candidate = candidates.find((c) => c.id === measure.candidate)!;
  const snap = version.snapshot;
  const refs = snap.sourceRefs
    .map((r) => ({ ...r, source: sourceById(r.sourceId) }))
    .filter(
      ({ source }) =>
        ['campagne', 'parti', 'institution'].includes(source.kind) ||
        !!source.originalFormat,
    );
  if (!refs.length || snap.scope === 'archive')
    throw new Error('Version sans source primaire courante : ' + id);
  const author = attributionLabel(snap, candidate.name);
  return { version, measure, candidate, author, refs };
}
interface Definition {
  id: string;
  title: string;
  theme: string;
  terms: string;
  versions: string[];
  related?: { label: string; href: string };
  explanations?: Record<string, string>;
  relatedByVersion?: Record<string, string>;
}
const additionalAnswers: Record<string, string[]> = {
  'social-prix-alimentation': ['melenchon-outre-mer-distribution-plafond-v1'],
  'logement-accession-propriete': [
    'lisnard-vente-logements-sociaux-locataires-sru-v1',
  ],
  'europe-organisation-mondiale-commerce': [
    'mourguy-udg-accords-agricoles-preferentiels-pays-du-sud-v1',
    'mourguy-udg-concerter-omc-fmi-banque-mondiale-ong-v1',
  ],
  'retraites-conditions-depart': [
    'glucksmann-prevoir-travail-plus-long-pour-carrieres-peu-penibles-v1',
    'retailleau-lci-indexer-age-retraite-esperance-de-vie-v1',
    'arthaud-retraites-tarbes-60-ans-37-5-annuites-v1',
    'zemmour-retraites-age-65-2032-v2',
    'herlin-retraite-choix-age-v1',
    'asselineau-faire-dependre-depart-retraite-duree-cotisation-v1',
    'saforcada-remplacer-age-legal-par-40-a-43-annuites-v1',
    'tinland-taux-plein-55-60-v1',
    'lepen-fixer-un-plancher-de-160-trimestres-v2',
    'revillon-apreval-retraite-socle-70-puis-85-ans-v2',
    'lepen-cantonner-trimestres-chomage-v2',
    'lepen-abroger-reforme-retraites-2023-en-2028-v1',
    'lisnard-age-legal-65-ans-43-ans-et-demi-cotisation-v2',
    'bonnal-taux-plein-retraite-41-annuites-v1',
    'marchal-depart-60-penibilite-v1',
    'platret-depart-65-ans-retour-39-heures-v1',
  ],
  'travail-salaire-minimum': [
    'tondelier-accompagner-petites-entreprises-smic-v1',
    'roussel-travail-1-v2',
    'hatchikian-salaire-minimum-independance-v1',
    'darboux-augmenter-progressivement-smic-v1',
    'asselineau-revaloriser-salaire-minimum-premiers-jours-v1',
    'groupe-rn-france-entreprend-plancher-conventionnel-au-smic-v1',
    'saforcada-renegocier-grilles-branches-rattrapees-smic-v1',
    'lepen-geler-cotisations-hausses-volontaires-salaires-v1',
    'tinland-revaloriser-smic-v1',
    'bonnal-smic-revalorisation-automatique-v1',
    'glucksmann-revaloriser-smic-1700-net-v1',
    'philippe-travail-2-v4',
    'philippe-privilegier-heures-supplementaires-hausse-smic-novembre-v1',
    'villepin-reserver-aux-partenaires-sociaux-certains-choix-sur-les-salaires-et-le-temps-de-v1',
    'villepin-cotisations-vers-csg-v2',
    'becht-contrat-travail-unique-transferable-v1',
  ],
  'travail-duree-travail': [
    'mourguy-udg-reserver-trente-cinq-heures-travaux-penibles-nuit-v1',
    'roussel-lci-envisager-semaine-32-heures-a-terme-v1',
    'melenchon-livre-supprimer-annualisation-contrainte-horaires-fractionnes-v1',
    'retailleau-video-1623-heures-fonction-publique-v1',
    'retailleau-temps-de-travail-accord-entreprise-v3',
    'melenchon-programme-convoquer-conference-partage-temps-et-technologies-v1',
    'melenchon-programme-reexaminer-autorisations-travail-dimanche-v1',
    'branco-voie-aligner-temps-travail-fonction-publique-territoriale-v1',
    'tondelier-livret-encadrer-heures-supplementaires-jeu-video-v1',
    'tondelier-livret-experimenter-32-heures-quatre-jours-v1',
    'tondelier-livret-compte-epargne-temps-universel-v1',
    'groupe-rn-france-entreprend-stabiliser-regime-heures-supplementaires-v1',
    'retailleau-lr-min-temps-partiel-24-heures-v1',
    'lisnard-majoration-heures-supplementaires-10-v1',
    'tinland-reduire-duree-travail-v1',
    'platret-retour-39-heures-v1',
    'villepin-reserver-aux-partenaires-sociaux-certains-choix-sur-les-salaires-et-le-temps-de-v1',
    'ecologistes-passer-a-32-heures-sans-baisse-de-salaire-pour-les-metiers-penibles-ou-de-nu-v1',
    'lisnard-temps-de-travail-accords-v1',
    'ps-experimenter-la-semaine-de-quatre-jours-par-la-negociation-collective-v1',
    'riner-travail-volontaire-v2',
  ],
  'climat-production-nucleaire': [
    'mikolajczak-recherche-cycle-combustible-v1',
    'roussel-programme-construire-douze-petits-reacteurs-2050-v1',
    'roussel-lci-financer-nucleaire-sans-bailleurs-etrangers-v1',
    'retailleau-nov29-fixer-horizon-exploitation-reacteurs-80-ans-v1',
    'hatchikian-relancer-astrid-et-epr-nouvelle-generation-v1',
    'hatchikian-nucleaire-2040-epr2-thorium-v1',
    'branco-voie-orienter-petits-reacteurs-vers-amr-v1',
    'philippot-investir-nucleaire-hydroelectricite-v1',
    'groupe-rn-france-entreprend-nucleaire-filiere-smr-quatrieme-generation-v1',
    'lisnard-ne-recherche-laser-traitement-dechets-nucleaires-v1',
    'renaissance-lancer-un-plan-pour-produire-industriellement-des-petits-reacteurs-nucleair-v1',
    'retailleau-conditionner-commande-huit-epr2-avancement-v1',
    'polony-soutenir-investissement-epr2-v1',
    'tinland-sortie-nucleaire-solaire-v1',
    'marchal-construire-centrales-nucleaires-v1',
    'bouamrane-nucleaire-geothermie-sortie-fossiles-v1',
    'attal-plan-messmer-2-v1',
    'villepin-poursuivre-le-programme-de-six-reacteurs-epr2-v1',
    'melenchon-fermer-les-centrales-nucleaires-et-arreter-les-epr2-v1',
    'lisnard-prolonger-reacteurs-nucleaires-60-ans-v3',
    'lisnard-nouveaux-epr-et-mini-reacteurs-v1',
    'groupe-rn-accroitre-production-nucleaire-2025-v1',
    'saforcada-energie-parc-nucleaire-et-reseaux-v1',
    'retailleau-donner-la-priorite-au-nucleaire-lorsque-la-demande-electrique-baisse-v1',
    'roussel-doubler-production-energie-decarbonee-v1',
  ],
  'climat-prix-energie': [
    'mourguy-udg-volume-minimal-eau-electricite-gratuit-v2',
    'mourguy-udg-supprimer-abonnements-eau-electricite-v1',
    'attal-bfm-informer-eligibles-aide-carburant-v1',
    'roussel-programme-baisser-gaz-electricite-trente-pour-cent-v2',
    'roussel-programme-limiter-marges-raffineurs-carburants-v1',
    'roussel-lci-vendre-electricite-cout-production-v1',
    'roussel-franceinfo-augmenter-stocks-strategiques-carburant-v1',
    'lisnard-nov29-suspension-cee-carburants-six-mois-v1',
    'melenchon-programme-revenir-sur-les-hausses-du-gaz-v1',
    'melenchon-plafonner-marges-energie-notamment-gaz-v1',
    'retailleau-lci-suspendre-cee-tant-que-carburants-chers-v1',
    'retailleau-lci-baisser-electricite-equivalent-deux-mois-v1',
    'roussel-plafonner-carburants-1-euro-60-v2',
    'villepin-chronique-distribuer-cartes-chauffage-petites-communes-v1',
    'melenchon-plan-plafonner-marges-raffinage-carburants-v1',
    'melenchon-plan-plafonner-prix-carburants-pompe-v1',
    'place-publique-aide-urgence-energie-carburants-v1',
    'arthaud-sopposer-baisse-taxes-carburants-v1',
    'tondelier-montagne-prix-electricite-stable-industrie-montagnarde-v1',
    'retailleau-lr-electricite-elargir-heures-creuses-prix-incitatif-v1',
    'retailleau-lr-energie-siege-industrie-conseil-edf-v1',
    'retailleau-lr-energie-reseaux-limiter-couts-rte-enedis-v1',
    'branco-voie-sortir-marche-europeen-electricite-v1',
    'branco-voie-moduler-tarifs-energie-et-minimum-vital-v1',
    'retailleau-lr-industrie-reduire-couts-acheminement-electricite-v1',
    'delmur-bonus-facture-economies-energie-v1',
    'groupe-rn-baisser-accise-carburants-en-crise-v1',
    'groupe-rn-energie-demander-taux-reduit-europeen-v1',
    'groupe-rn-stocks-petroliers-professionnels-prix-achat-v1',
    'groupe-rn-etudier-gestion-etatique-stocks-petrole-v1',
    'knafo-tech-reformer-ordre-merite-electricite-v1',
    'place-publique-tarif-electricite-couts-production-francais-v1',
    'philippe-nov28-doubler-laide-aux-carburants-pour-les-menages-les-plus-exposes-v1',
    'zemmour-supprimer-certificats-economies-energie-carburants-v1',
    'collovati-marche-europeen-electricite-v1',
    'herlin-marche-europeen-electricite-v1',
    'legendre-prix-energie-cheques-v1',
    'dubuisson-tva-achat-fioul-v1',
    'dubuisson-fiscalite-carburants-v1',
    'dubuisson-electricite-accises-cta-tva-v1',
    'becht-envisager-baisse-ticpe-carburants-v1',
    'saforcada-prix-electricite-fonde-couts-francais-v1',
    'tinland-tva-energie-5-5-v1',
    'polony-taxe-flottante-produits-petroliers-v1',
    'melenchon-retablir-tarifs-reglementes-energie-couts-production-v1',
    'arthaud-climat-carburant-coutant-v2',
    'marchal-accord-operateurs-carburants-v1',
    'delmur-tarif-social-energie-v1',
    'attal-stabilite-prix-electricite-v1',
    'retailleau-stabiliser-le-prix-de-lelectricite-par-un-contrat-a-double-sens-v1',
    'philippe-baisser-prix-electricite-industriels-v1',
    'villepin-encadrer-le-prix-des-carburants-par-la-fiscalite-v1',
    'lalanne-fiscalite-taxes-carburants-v1',
    'lepen-renegocier-prix-electricite-europe-v3',
    'glucksmann-moratoire-hausses-taxes-electricite-v1',
    'patriotes-quitter-le-marche-europeen-de-lelectricite-v2',
    'bonnal-augmenter-taxes-carburants-v1',
  ],
  'fiscalite-csg-salaires': [
    'polony-salaires-250-euros-nets-v1',
    'roussel-pcf-remplacer-progressivement-csg-v1',
    'retailleau-lci-preserver-csg-crds-v1',
    'villepin-chronique-instaurer-taux-unique-csg-v1',
    'ecologistes-programme-rendre-csg-progressive-augmenter-un-point-v1',
    'saforcada-reduire-csg-salaires-deux-tranches-v2',
    'lisnard-baisser-csg-revenus-activite-66-v3',
    'melenchon-fusionner-les-cotisations-sociales-et-la-csg-v1',
  ],
  'fiscalite-transmission-patrimoine': [
    'mikolajczak-impot-unique-patrimoine-v1',
    'tondelier-renovations-thermiques-successions-v1',
    'polony-hauts-patrimoines-heritages-v1',
    'lepen-jeunes-abattement-parent-enfant-150000-v1',
    'lepen-jeunes-proteger-maisons-famille-jusqua-850000-v1',
    'hatchikian-succession-art-10-v1',
    'hatchikian-transmission-artisanat-exoneration-credit-v1',
    'retailleau-2026-baisser-droits-succession-quinquennat-v1',
    'attal-complement-gel-droit-successions-v1',
    'ecologistes-programme-deux-tranches-fiscalite-successions-v2',
    'ecologistes-programme-affecter-droits-succession-branche-autonomie-v1',
    'branco-voie-reformer-droits-succession-grands-patrimoines-v1',
    'branco-voie-calculer-droits-heritage-selon-fortune-heritiers-v1',
    'branco-voie-exoneres-droits-partage-liquidation-heritage-v1',
    'branco-voie-reformer-dutreil-plus-values-v1',
    'branco-voie-taxer-transmission-grandes-fermes-v1',
    'retailleau-exonerer-temporairement-certains-dons-aux-jeunes-adultes-v1',
    'zemmour-successions-directes-v2',
    'attal-suite-maintenir-pacte-dutreil-v1',
    'attal-nov28-faciliter-donations-v1',
    'lepen-contre-budget-reformer-donations-grands-parents-v1',
    'philippe-perenniser-defiscalisation-donations-premier-achat-v1',
    'herlin-droits-succession-v1',
    'collovati-relever-le-seuil-dimposition-des-successions-v1',
    'philippot-petits-heritages-v1',
    'mikolajczak-mettre-fin-a-leffacement-des-plus-values-latentes-lors-dune-succession-v1',
    'groupe-rn-successions-immobilier-300000-v2',
    'becht-exonerer-de-droits-de-succession-le-capital-maintenu-sept-ans-dans-le-fonds-ma-v1',
    'billetdoux-heritage-bareme-v2',
    'glucksmann-grands-heritages-v2',
    'glucksmann-imposer-plus-values-latentes-transmises-v1',
    'lisnard-exonerer-transmission-entreprises-droits-succession-v1',
    'lisnard-ramener-taux-marginal-succession-20-v1',
    'dupont-aignan-donation-succession-terres-v1',
  ],
  'regularisation-sejour': [
    'mourguy-udg-regulariser-personnes-presentes-plusieurs-annees-v1',
    'roussel-regle-six-mois-travail-titre-sejour-v1',
    'darboux-regulariser-travailleurs-sans-papiers-secteurs-essentiels-v1',
    'branco-immigration-conditionner-regularisation-a-integration-et-service-v1',
    'attal-nov28-schengen-aucune-regularisation-massive-seul-v1',
    'roussel-congres-regulariser-familles-enfants-scolarises-v1',
    'labib-regulariser-tous-les-sans-papiers-v1',
    'philippe-soumettre-les-regularisations-massives-a-un-accord-entre-etats-schengen-v1',
    'lisnard-interdire-regularisation-apres-entree-clandestine-v1',
  ],
  'immigration-travail': [
    'place-publique-acte-i-faciliter-regularisation-travailleurs-sans-papiers-v1',
    'lepen-ffb-retour-fin-contrat-travailleurs-hors-ue-v1',
    'zemmour-septembre-contrats-courts-immigration-travail-v1',
    'villepin-faire-priorite-emplois-femmes-immigrees-v1',
    'darboux-selectionner-immigration-travail-besoins-et-capacite-v1',
    'darboux-centres-formation-pays-partenaires-v1',
    'darboux-visa-travail-certification-contrat-v1',
    'becht-chapitre-7-travail-legal-apres-integration-v1',
    'retailleau-lr-formation-emploi-propose-jeunes-avant-visa-v1',
    'tondelier-livret-donner-droit-travail-attestation-asile-v1',
    'branco-immigration-reunir-programmes-attractivite-travailleurs-qualifies-v1',
    'delmur-maintien-emploi-sejour-v1',
    'place-publique-proposer-visas-travail-multi-entrees-accords-bilateraux-v1',
    'place-publique-autoriser-travail-des-enregistrement-demande-asile-v1',
    'renaissance-regalien-partenaires-sociaux-quotas-ofii-v1',
    'renaissance-regalien-delai-travail-demande-asile-v1',
    'renaissance-regalien-interdiction-gerance-travail-irregulier-v1',
    'groupe-rn-france-entreprend-poursuites-travail-etrangers-irreguliers-v1',
    'retailleau-lr-visa-talents-tech-delais-v1',
    'attal-nov28-preference-travail-constitution-v1',
    'retailleau-saisonniers-titres-sans-installation-v1',
    'lisnard-instaurer-carte-verte-a-la-francaise-v1',
    'dubuisson-immigration-choisie-filieres-v1',
    'saforcada-titre-probatoire-immigration-travail-3-6-mois-v1',
    'lepen-taxe-embauche-extracommunautaires-v2',
    'legendre-exiger-une-demande-prealable-a-lambassade-pour-limmigration-economique-v1',
    'bonnal-regularisation-cas-par-cas-metiers-en-tension-v1',
    'dupont-aignan-conditionner-limmigration-economique-au-niveau-du-chomage-v1',
    'philippe-introduire-des-quotas-dimmigration-selon-les-profils-recherches-v1',
    'groupe-rn-creer-une-taxe-a-lembauche-dun-salarie-extra-europeen-v2',
  ],
  'soins-de-proximite': [
    'lisnard-acces-direct-specialiste-v1',
    'lepen-mayotte-fideliser-soignants-v1',
    'lisnard-installation-medecins-incitations-v1',
    'legendre-reouverture-maternites-rurales-v1',
    'attal-elargir-contribution-professions-soins-proximite-v1',
    'polony-projet-garantir-equipe-traitante-six-mois-v1',
    'melenchon-livre-retablir-permanence-soins-medecins-obligatoire-v1',
    'hatchikian-investir-petits-hopitaux-proximite-v1',
    'hatchikian-maisons-sante-proximite-financement-v1',
    'becht-chapitre-6-renforcer-infirmiers-pratique-avancee-v1',
    'melenchon-plan-etudiants-projets-sante-publique-v1',
    'melenchon-plan-mon-espace-sante-rendez-vous-v1',
    'melenchon-plan-limiter-entreprises-teleconsultation-exclusive-v1',
    'ps-egalite-centres-sante-femmes-territoires-sous-dotes-v1',
    'dupont-aignan-financement-developper-camions-sante-communes-isolees-v1',
    'batho-ppl-deserts-medicaux-permanence-des-soins-v1',
    'tondelier-montagne-garantir-soins-vingt-minutes-v1',
    'saforcada-charte-conditions-soutien-maisons-sante-pluriprofessionnelles-v1',
    'saforcada-charte-rapprocher-specialistes-et-soins-dentaires-v1',
    'saforcada-charte-telemedecine-complement-soins-locaux-v1',
    'saforcada-charte-equipes-renfort-soins-outre-mer-v1',
    'delmur-maisons-sante-cantons-v1',
    'reconquete-rouvrir-services-hospitaliers-proximite-v1',
    'place-publique-former-soignants-hopitaux-non-universitaires-v1',
    'lisnard-statut-cabinet-telemedecine-exclusive-v1',
    'lepen-outremer-moderniser-infrastructures-hopital-v1',
    'delmur-soins-sans-domicile-v1',
    'delmur-urgences-soins-vitaux-v1',
    'dubuisson-equipes-mobiles-soins-v1',
    'dubuisson-reinvestir-economies-soins-v1',
    'batho-renforcer-radiologie-mammographies-territoires-v1',
    'tinland-soins-proximite-medecins-v1',
    'philippe-obligation-solidarite-medecins-v1',
    'philippe-equipes-soins-traitantes-v1',
    'philippe-renforcer-missions-infirmiers-pharmaciens-v1',
    'batho-installation-medecins-centres-sante-v2',
    'ecologistes-ouvrir-2-000-centres-de-sante-supplementaires-dici-2030-v1',
    'ps-sante-centres-salaries-v1',
    'equinoxe-tripler-structures-mobiles-soins-v1',
    'dlf-hopital-quarante-cinq-minutes-v1',
    'melenchon-vacations-deserts-medicaux-v1',
    'groupe-rn-supprimer-communautes-professionnelles-sante-v1',
    'lisnard-communautes-soignantes-echelle-anciens-cantons-v1',
    'patriotes-centres-soins-non-vitaux-v2',
    'groupe-rn-acces-direct-specialistes-v1',
    'lisnard-sante-acces-direct-v2',
    'melenchon-pharmacies-publiques-communautaires-v1',
    'melenchon-ipa-salaries-centres-sante-v1',
    'zemmour-petites-infections-infirmiers-pharmaciens-v1',
    'roussel-ess-centres-de-sante-cooperatifs-v1',
    'dupont-aignan-organiser-des-consultations-itinerantes-vers-les-zones-sous-dotees-v1',
  ],
  'sante-installation-medecins': [
    'lisnard-installation-medecins-incitations-v1',
    'lepen-mayotte-fideliser-soignants-v1',
    'polony-places-medecine-v1',
    'polony-service-territorial-medecins-v1',
    'attal-former-medecins-liberte-installation-v1',
    'retailleau-faciliter-reprise-exercice-medecins-retraites-v1',
    'retailleau-payer-deplacements-medecins-en-desert-medical-v1',
    'retailleau-remunerer-acte-medecins-juniors-generalistes-v1',
    'ncho-medecins-salaries-service-public-v1',
    'villepin-synthese-developper-equipes-mobiles-sante-v1',
    'dupont-aignan-cahier-bourse-medecins-cinq-ans-v1',
    'delmur-inciter-installation-medecins-zones-sous-dotees-v1',
    'delmur-maisons-sante-cantons-v1',
    'reconquete-recruter-mille-medecins-salaries-v1',
    'marchal-inciter-specialistes-zones-sous-dotees-v1',
    'philippe-reguler-installation-medecins-si-echec-v2',
    'philippe-former-medecins-assistants-infirmiers-v1',
    'tinland-soins-proximite-medecins-v1',
    'batho-installation-medecins-centres-sante-v2',
    'dlf-bourse-medecins-zones-sous-dotees-v1',
    'branco-sante-implantation-medicale-v1',
    'melenchon-guichet-installation-soignants-v1',
    'lisnard-sante-prelevements-cabinets-sous-denses-v1',
  ],
  'sante-remboursement-soins': [
    'lisnard-guichet-unique-assurance-maladie-v2',
    'villepin-clarifier-partage-assurance-maladie-complementaires-v1',
    'ncho-100-sante-dentaire-lourd-v1',
    'melenchon-plan-100-secu-soins-prescrits-v1',
    'melenchon-plan-renegocier-prix-soins-v1',
    'batho-ppl-deserts-medicaux-sans-majoration-medecin-traitant-v1',
    'tondelier-montagne-maintenir-remboursement-cures-affection-longue-duree-v1',
    'tondelier-sante-reproductive-amp-reste-a-charge-v1',
    'lisnard-ne-sante-rembourser-acces-direct-specialistes-v1',
    'lisnard-ne-sante-entente-prealable-protheses-dentaires-v1',
    'tondelier-livret-rembourser-soins-psychotrauma-sans-plainte-v1',
    'saforcada-charte-evaluer-franchises-et-tiers-payant-cible-v1',
    'branco-voie-plafonner-reste-a-charge-sante-selon-revenu-patrimoine-v1',
    'branco-voie-suivi-psychotherapeutique-gratuit-affections-severes-v1',
    'roussel-secu-generaliser-tiers-payant-v1',
    'delmur-rembourser-suivi-psychologique-v1',
    'delmur-prise-en-charge-transitions-v1',
    'place-publique-mutualiser-systemes-information-remboursements-sante-v1',
    'lepen-contre-budget-rendre-carte-vitale-biometrique-v1',
    'lepen-contre-budget-detecter-fraude-factures-sante-v1',
    'lepen-contre-budget-radiographies-membres-inferieurs-v1',
    'lepen-contre-budget-lunettes-fabriquees-france-cent-pour-cent-sante-v1',
    'markovic-nutritionniste-rendez-vous-rembourse-v1',

    'marchal-tarif-opposable-specialistes-v1',
    'tinland-soins-gratuits-v1',
    'lisnard-sante-1-v3',
    'philippe-adapter-remboursements-apport-traitements-v1',
    'philippe-plafonner-depassements-honoraires-v1',
    'legendre-remboursement-soins-v1',
    'bonnal-augmenter-franchises-medicales-participations-v1',
    'mikolajczak-revoir-le-remboursement-des-medicaments-selon-leur-service-medical-rendu-v1',
    'roussel-remboursement-integral-securite-sociale-v2',
    'dupont-aignan-reexaminer-le-remboursement-des-medicaments-selon-leur-benefice-v1',
    'branco-sante-assurance-unique-v1',
    'branco-remboursement-soins-dentaires-v1',
    'branco-remboursement-psychologues-examen-national-v1',
    'melenchon-supprimer-franchises-medicales-v1',
    'melenchon-mettre-fin-aux-depassements-dhonoraires-dans-le-secteur-conventionne-v1',
    'melenchon-rembourser-integralement-les-soins-de-transition-v1',
    'ps-maintenir-temporairement-le-remboursement-apres-le-depart-du-medecin-traitant-v1',
    'villepin-rembourser-lactivite-physique-adaptee-prescrite-v1',
    'dupont-aignan-retablir-le-remboursement-de-lhomeopathie-v1',
  ],
  'institutions-declenchement-referendum': [
    'polony-institutions-referendums-v2',
    'mourguy-udg-referendum-initiative-populaire-v1',
    'mourguy-udg-consultations-le-jour-presidentielle-v1',
    'roussel-referendum-initiative-populaire-v1',
    'tonin-initiative-parlementaire-referendums-majeurs-v1',
    'hatchikian-ric-communal-departemental-v1',
    'hatchikian-ric-legislatif-500000-v1',
    'darboux-consultations-obligatoires-decisions-locales-v1',
    'darboux-limiter-referendum-presidentiel-v1',
    'darboux-referendum-citoyen-legislatif-abrogation-revocation-v1',
    'ps-societe-seuil-rip-un-million-signatures-v1',
    'becht-referendum-initiative-citoyenne-v2',
    'villepin-synthese-organiser-referendums-premier-dimanche-octobre-v1',
    'egger-confier-tribunal-examen-recevabilite-ric-vingt-jours-v1',
    'egger-encadrer-delai-organisation-ric-constituant-v1',
    'egger-proposer-referendum-decentralisation-au-debut-du-mandat-v1',
    'saforcada-charte-approbation-populaire-transferts-souverainete-v1',
    'markovic-ric-seuil-million-v1',
    'rohou-vote-local-centres-donnees-majorite-qualifiee-v1',
    'pic-referendum-question-principe-contentieux-administratif-v1',

    'herlin-referendums-presidentiels-v1',
    'mathieu-envisager-ric-legislatif-et-conventions-v1',
    'mlekuz-envisager-article-11-si-absence-majorite-v1',
    'saforcada-elargir-perimetre-referendum-presidentiel-article-11-v1',
    'saforcada-remplacer-rip-petition-suivie-vote-parlementaire-v1',
    'rn-soutenir-referendum-initiative-citoyenne-v1',
    'philippe-referendum-cadre-articles-11-et-89-v2',
    'tinland-referendum-populaire-un-pour-cent-v1',
    'lisnard-referendum-initiative-populaire-v2',
    'dubuisson-referendum-decisions-essentielles-v2',
    'saforcada-ric-local-v1',
    'pic-ric-toutes-matieres-v1',
    'becht-referendum-initiative-citoyenne-v1',
    'ecologistes-creer-un-referendum-dinitiative-citoyenne-pour-proposer-ou-abroger-une-loi-v1',
    'mlekuz-institutions-referendum-ouverture-v1',
    'lalanne-institutions-ric-v1',
    'dlf-ric-millions-inscrits-v1',
    'place-publique-droit-initiative-referendum-v1',
  ],
  'europe-participation-union': [
    'platret-ecarter-frexit-et-debattre-poids-france-v1',
    'lassalle-travailler-europe-des-nations-v1',
    'mourguy-udg-harmoniser-fiscalite-dans-union-europeenne-v1',
    'attal-nov29-convergence-assiettes-impots-europe-v1',
    'villepin-reunir-conseil-europeen-extraordinaire-pacte-souverainete-v1',
    'hatchikian-notifier-retrait-ue-article-50-v1',
    'hatchikian-maintenir-puis-reviser-normes-ue-par-trimestres-v1',
    'hatchikian-delegation-interministerielle-retrait-ue-v1',
    'hatchikian-primaute-droit-francais-apres-retrait-v1',
    'hatchikian-accord-retrait-cooperation-technique-europe-v1',
    'hatchikian-informer-citoyens-droits-pendant-sortie-ue-v1',
    'hatchikian-publier-indicateurs-trimestriels-sortie-ue-v1',
    'darboux-socle-droit-social-minimum-europe-v1',
    'darboux-renforcer-pouvoirs-parlement-transparence-ue-v1',
    'darboux-europe-engagement-dans-constitution-v1',
    'darboux-president-europeen-suffrage-universel-v1',
    'darboux-europe-hybride-competences-v1',
    'darboux-europe-cooperations-etats-volontaires-v1',
    'darboux-parlement-europeen-bicameral-v1',
    'darboux-executif-europeen-commission-conseil-v1',
    'darboux-cour-constitutionnelle-europeenne-v1',
    'villepin-chronique-fonds-de-fonds-sectoriel-europe-v1',
    'villepin-chronique-communitariser-mecanisme-europeen-stabilite-v1',
    'villepin-chronique-responsabiliser-etats-controle-frontieres-schengen-v1',
    'villepin-chronique-pause-elargissements-hors-engagements-v1',
    'villepin-chronique-elargir-decisions-majorite-qualifiee-europe-v1',
    'villepin-chronique-fonction-publique-europeenne-detachements-v1',
    'villepin-chronique-certifications-professions-reglementees-europe-v1',
    'villepin-chronique-encadrer-vingt-huitieme-regime-v1',
    'becht-livre-communaute-energie-conseil-europe-v1',
    'becht-europe-trois-cercles-v2',
    'ps-international-soutenir-adhesion-ukraine-ue-v1',
    'kazib-complement-union-europeenne-des-travailleurs-v1',
    'tondelier-veto-majorite-qualifiee-union-v1',
    'tondelier-elargissement-graduel-union-v1',
    'patriotes-projet-strasbourg-reaffecter-siege-parlement-europeen-v1',
    'patriotes-projet-abroger-titre-xv-constitution-frexit-v1',
    'ecologistes-programme-assouplir-aides-etat-services-publics-v1',
    'saforcada-charte-mandat-renegociation-union-europeenne-v1',
    'saforcada-charte-limiter-un-an-negociations-refondation-ue-v1',
    'saforcada-charte-referendum-refondation-ou-retrait-union-v1',
    'saforcada-charte-accord-transition-si-retrait-union-v1',
    'saforcada-charte-traites-cooperations-europeennes-projets-v1',
    'branco-voie-reinvestir-instances-europeennes-v1',
    'branco-voie-agir-sur-instances-juridictions-europeennes-v1',
    'branco-voie-union-peuples-europeens-v1',
    'delmur-sortie-union-europeenne-v1',
    'place-publique-accroitre-budget-ue-ressources-propres-v1',
    'place-publique-reconnaissance-transfrontaliere-filiations-unions-v1',
    'attal-nov28-etats-unis-d-europe-v1',
    'retailleau-ecarter-regles-europe-incompetence-v1',
    'zemmour-reduire-budget-et-role-commission-europeenne-v1',
    'zemmour-knafo-budget-europe-avant-covid-v1',
    'lepen-mettre-fin-soutien-ue-turquie-v1',
    'lepen-conserver-calendrier-negociation-budget-ue-v1',
    'delmur-nouveaux-accords-apres-frexit-v1',
    'markovic-modifier-article-13-tfue-animaux-v1',
    'mlekuz-confier-articulation-droits-constituante-v1',
    'asselineau-reporter-versements-ue-delai-negociations-v1',
    'herlin-sortie-conditionnelle-euro-v1',
    'legendre-renegocier-regles-europeennes-v1',
    'melenchon-non-regression-sociale-ecologique-transposition-ue-v1',
    'melenchon-vote-parlement-moratoire-regles-europeennes-v1',
    'roussel-congres-cooperations-europeennes-choisies-v1',
    'tinland-referendum-union-europeenne-v1',
    'polony-maintenir-france-union-europeenne-v1',
    'lepen-commission-au-service-des-etats-v1',
    'lepen-refuser-elargissement-ue-v1',
    'melenchon-rester-dans-union-et-euro-negocier-traites-v1',
    'lisnard-traite-pouvoirs-conseil-parlement-europeen-v1',
    'lisnard-demander-derogation-europeenne-asile-immigration-v1',
    'philippe-approfondir-cooperation-ue-domaines-strategiques-v1',
    'place-publique-traiter-elargissement-refondation-ue-2030-v1',
    'dlf-referendum-appartenance-ue-v1',
  ],
  'institutions-logiciels-publics': [
    'hatchikian-numerique-souverain-universites-v1',
    'dlf-logiciels-administrations-licences-gratuites-v1',
  ],
  'agriculture-remuneration-contrats': [
    'melenchon-reunion-reprise-usines-sucre-v1',
    'mourguy-udg-commission-nationale-prix-marges-agricoles-v1',
    'roussel-bfmtv-reguler-marges-transformation-distribution-alimentaire-v1',
    'glucksmann-route-nationale-rendre-marges-agroalimentaires-transparentes-v1',
    'glucksmann-route-nationale-soutenir-organisations-professionnelles-prix-v1',
    'retailleau-lr-agriculture-centrales-achats-regles-europeennes-loyaute-v1',
    'roussel-lettre-duplomb-prix-planchers-producteurs-offices-publics-v1',
    'ncho-prix-planchers-agricoles-v1',
    'villepin-chronique-associations-producteurs-interlocuteurs-distributeurs-v1',
    'villepin-chronique-responsabilite-enseignes-centrales-achat-v1',
    'equinoxe-campagne-prix-eleveurs-marges-distribution-v1',
    'lisnard-ne-agriculture-assouplir-amortissement-v1',
    'ecologistes-programme-prix-planchers-et-transparence-agricole-v1',
    'ecologistes-programme-encadrer-centrales-achats-europeennes-v1',
    'branco-voie-prix-plancher-et-entree-agricoles-v1',
    'branco-voie-minimum-vital-agriculture-non-industrielle-v1',
    'retailleau-lr-agriculture-deployer-remunera-score-v1',
    'retailleau-lr-agriculture-suivre-marges-et-renforcer-controles-v1',
    'delmur-revenu-agricole-crise-v1',
    'delmur-controle-pratiques-grande-distribution-agricole-v1',
    'groupe-rn-france-entreprend-indices-publics-prix-agroalimentaires-v1',
    'place-publique-autorite-europeenne-prix-alimentaires-v1',
    'retailleau-negociations-commerciales-date-butoir-decembre-v1',
    'lepen-outremer-augmenter-credits-posei-v1',
    'philippe-accords-pluriannuels-partage-valeur-agricole-v1',
    'saforcada-rendre-couts-complets-production-agricole-opposables-v1',
    'saforcada-prix-planchers-agricoles-sauvegarde-temporaire-v1',
    'saforcada-renforcer-controle-marges-filieres-agricoles-v1',
    'lepen-agriculture-prix-installation-jeunes-v1',
    'lisnard-services-environnementaux-agriculteurs-v2',
    'lisnard-charges-agricoles-valeur-ajoutee-v2',
    'legendre-revenu-minimum-agriculteurs-v1',
    'patriotes-garantir-des-prix-planchers-aux-agriculteurs-v1',
    'dlf-prix-garantis-agricoles-v1',
  ],
  'agriculture-installation-fermes': [
    'hatchikian-fonds-national-installation-attribution-terres-friches-v1',
    'hatchikian-alleger-fiscalite-premieres-annees-exploitation-v1',
    'villepin-chronique-demi-million-exploitations-2035-v1',
    'villepin-chronique-concentrer-aides-premieres-annees-agricoles-v1',
    'villepin-chronique-reformer-election-chambres-agriculture-v1',
    'equinoxe-campagne-formation-agroecologie-reprise-ferme-v1',
    'lisnard-ne-agriculture-installations-10000-v1',
    'ecologistes-programme-dotation-nouvel-agriculteur-sans-age-v1',
    'branco-voie-controler-transactions-foncier-agricole-v1',
    'branco-voie-reforme-agraire-outre-mer-v1',
    'retailleau-lr-agriculture-separer-portage-foncier-outil-v1',
    'retailleau-lr-agriculture-soutenir-salariat-avant-reprise-v1',
    'retailleau-lr-agriculture-lisser-references-reprises-huit-ans-v1',
    'delmur-aides-installation-jeunes-agriculteurs-v1',
    'lepen-faciliter-transmission-ferme-maintien-dix-ans-v1',
    'lepen-outremer-installation-agriculteurs-transformation-v1',
    'saforcada-diagnostic-guichet-installation-transmission-agricole-v1',
    'lisnard-credit-impot-transmission-fermes-v1',
    'philippe-aider-installation-transmission-fermes-v1',
    'philippe-creer-un-dispositif-fiscal-de-transmission-des-exploitations-v2',
    'lepen-agriculture-prix-installation-jeunes-v1',
    'tinland-fermes-circuits-courts-v1',
    'dlf-garantie-installation-agricole-v1',
    'dlf-reformer-safer-v1',
  ],
  'agriculture-cantines': [
    'mourguy-udg-cantine-accessible-malgre-impayes-v1',
    'tondelier-sante-environnementale-bio-cantines-collectives-v1',
    'retailleau-lr-agriculture-refondre-criteres-marches-alimentaires-v1',
    'lepen-outremer-cantines-hopitaux-produits-locaux-v1',
    'saforcada-priorite-produits-francais-restauration-publique-v1',
    'groupe-rn-restauration-collective-criteres-locaux-v1',
    'polony-commande-production-v4',
    'tinland-restauration-collective-locale-v1',
    'delmur-cantines-locales-bio-v1',
    'pic-prix-plancher-agricole-v1',
    'ps-adapter-le-prix-de-la-cantine-aux-revenus-des-familles-jusquau-lycee-v1',
    'dlf-achats-publics-agricoles-v1',
    'melenchon-cantines-bio-local-option-vegetarienne-v1',
  ],
  'logement-obligations-parc-social': [
    'lisnard-vente-logements-sociaux-locataires-sru-v1',
    'philippot-logement-social-besoins-locaux-v1',
    'roussel-franceinfo-augmenter-amendes-communes-loi-sru-v1',
    'hatchikian-abroger-quotas-logements-sociaux-et-amendes-sru-v1',
    'hatchikian-soumettre-tout-projet-logement-social-referendum-communal-v1',
    'ecologistes-programme-objectif-trente-pourcent-logements-sociaux-v1',
    'retailleau-lr-priorite-hlm-professionnels-petite-enfance-v1',
    'glucksmann-maintenir-obligations-logement-social-sru-v1',
    'lisnard-negocier-quotas-sru-territoires-v1',
    'zemmour-abroger-loi-sru-v1',
    'ps-reviser-loi-sru-sanctionner-villes-carencees-v1',
    'tinland-maires-permis-logements-sociaux-v1',
    'bonnal-maintenir-quotas-loi-sru-v1',
    'roussel-sru-30-logements-sociaux-v1',
    'dlf-accession-sociale-quota-sru-v1',
    'dlf-seuil-logements-sociaux-communes-v1',
    'lisnard-supprimer-article-55-de-la-loi-sru-v1',
  ],
  'logement-offre-bati': [
    'lepen-reunion-terrains-publics-logement-industrie-v1',
    'attal-ref-renforcer-incitations-maires-construction-logements-v1',
    'roussel-programme-remettre-un-million-logements-inoccupes-v1',
    'philippe-ffb-bailleurs-hlm-construire-marche-libre-v1',
    'philippe-ffb-defiscaliser-transformation-bureaux-trois-ans-v1',
    'philippe-ffb-envisager-taxe-bureaux-vacants-apres-delai-v1',
    'roussel-ffb-guichet-anah-aides-batiment-v1',
    'glucksmann-viser-420000-logements-neufs-v1',
    'glucksmann-programmation-logement-construction-cinq-ans-v1',
    'glucksmann-simplifier-regles-materiaux-biosources-construction-v1',
    'dupont-aignan-objectif-400000-logements-renoves-construits-v1',
    'hatchikian-fonds-financer-logements-volontaires-communes-v1',
    'hatchikian-valider-permis-au-dela-delai-legal-v1',
    'hatchikian-construire-million-maisons-accession-v1',
    'hatchikian-reseau-usines-prefabrication-logement-v1',
    'roussel-construire-400000-a-500000-logements-par-an-v2',
    'roussel-consacrer-cinq-milliards-bailleurs-sociaux-construire-rehabiliter-ffb-v2',
    'tondelier-solitude-colocations-et-residences-intergenerationnelles-parc-public-v1',
    'tondelier-montagne-renover-logements-touristiques-peu-occupes-v1',
    'tondelier-montagne-encadrer-hebergements-touristiques-residences-secondaires-v1',
    'branco-voie-abroger-elan-fusionner-operateurs-logement-v1',
    'retailleau-lr-normes-permis-extension-seuil-quarante-metres-carres-v1',
    'retailleau-lr-normes-supprimer-minimum-stationnement-reconversions-v1',
    'branco-logement-declaration-vacance-v1',
    'attal-suite-bureaux-vacants-logements-v1',
    'rn-androuet-decider-localement-projets-logement-social-v1',
    'melenchon-convertir-locaux-vacants-en-logements-v1',
    'melenchon-logements-tres-sociaux-plai-v1',
    'melenchon-40-mille-logements-seniors-v1',
    'melenchon-soutenir-communes-construction-accessible-v1',
    'melenchon-renforcer-etablissements-publics-fonciers-v1',
    'place-publique-preemption-vacance-longue-bareme-progressif-v1',
    'melenchon-mobiliser-encours-livret-a-financer-logements-v1',
    'lisnard-exonerer-taxe-vacance-en-travaux-v1',
    'retailleau-viser-million-logements-supplementaires-quinquennat-v1',
    'lepen-outremer-pret-taux-zero-construction-v1',
    'zemmour-knafo-supprimer-anah-v1',
    'kazib-mobiliser-bureaux-inutilises-logement-v1',
    'philippe-regrouper-bailleurs-foncieres-interet-general-v1',
    'saforcada-mobiliser-foncier-public-logement-outre-mer-v1',
    'saforcada-strategie-construction-rehabilitation-logements-vacants-v1',
    'tinland-construction-sociale-v1',
    'tinland-mobiliser-logements-vides-v1',
    'lepen-objectif-cent-mille-logements-sociaux-v1',
    'lisnard-densifier-liberer-foncier-public-v1',
    'polony-logements-sociaux-intermediaires-foncier-public-outre-mer-v1',
    'roussel-logement-construction-v1',
    'lepen-logement-foncier-public-v4',
    'becht-faciliter-la-reconversion-des-friches-et-des-bureaux-vacants-en-logements-v1',
    'tondelier-logement-logements-vacants-v1',
    'dlf-conversion-bureaux-plu-v1',
    'melenchon-construction-logements-publics-et-jeunes-v1',
    'glucksmann-construction-sociale-v3',
    'philippe-construire-quatre-millions-de-logements-en-dix-ans-v2',
  ],
  'salaires-enseignants': [
    'lisnard-enseignants-contrat-public-hausse-salaire-v1',
    'mikolajczak-salaires-enseignants-v1',
    'retailleau-primes-enseignants-affectations-difficiles-v1',
    'melenchon-livre-abroger-pacte-enseignant-v1',
    'hatchikian-salaires-enseignants-20-v1',
    'hatchikian-salaires-enseignants-chercheurs-20-v1',
    'ncho-salaires-professeurs-debut-v1',
    'dupont-aignan-cahier-hausse-salaires-professeurs-soutien-v1',
    'roussel-jeunesse-degeler-indice-revaloriser-enseignants-v1',
    'pic-enseignants-progression-eleves-v1',
    'philippe-suite-evaluations-merite-professeurs-v1',
    'rn-bardella-revaloriser-salaires-enseignants-v1',
    'retailleau-lr-missions-enseignants-presence-v1',
    'melenchon-negocier-grilles-enseignants-rattraper-indice-v1',
    'glucksmann-revaloriser-salaire-enseignants-10-25-v4',
    'polony-hausse-remuneration-enseignants-vingt-trente-v3',
    'mikolajczak-relever-le-salaire-des-professeurs-des-ecoles-de-200-euros-nets-par-mois-v1',
    'retailleau-relever-le-salaire-des-enseignants-en-debut-et-milieu-de-carriere-v1',
    'becht-formation-remuneration-enseignants-v2',
    'ecologistes-augmenter-de-15-en-cinq-ans-le-salaire-des-enseignants-v1',
    'dlf-salaires-nets-professeurs-quinze-v1',
    'branco-salaires-enseignants-debut-carriere-v1',
  ],
  'education-acces-etudes': [
    'labib-npar-supprimer-parcoursup-et-mon-master-v1',
    'attal-parcoursup-mieux-motiver-refus-admission-v1',
    'philippe-parcoursup-expliquer-decisions-dadmission-et-refus-v1',
    'roussel-mjcf-creer-300000-places-superieur-v1',
    'dupont-aignan-limoges-supprimer-parcoursup-v1',
    'glucksmann-remplacer-parcoursup-regles-admission-v1',
    'lepen-jeunes-remplacer-parcoursup-par-resultats-bac-v1',
    'hatchikian-admission-universites-examen-national-v1',
    'hatchikian-donner-priorite-etudiants-francais-filiere-v1',
    'roussel-publier-statistiques-refus-admission-superieur-v1',
    'retailleau-afp-20261127-selection-entree-universite-v1',
    'retailleau-afp-20261127-remplacer-parcoursup-plateforme-transparente-v1',
    'retailleau-afp-20261127-annee-preparation-licence-v1',
    'melenchon-plan-redoublement-acces-etudes-medecine-v1',
    'equinoxe-campagne-transparence-parcoursup-classement-voeux-v1',
    'equinoxe-campagne-garantir-place-superieur-bacheliers-v1',
    'saforcada-charte-augmenter-capacites-enseignement-superieur-secteurs-strategiques-v1',
    'melenchon-supprimer-plateforme-monmaster-v1',
    'melenchon-accelerer-amenagements-etudes-nouveaux-parents-aidants-v1',
    'retailleau-lr-resultats-baccalaureat-orientation-v1',
    'retailleau-lr-choix-universites-criteres-transparents-v1',
    'place-publique-controle-enseignement-superieur-prive-lucratif-v1',
    'place-publique-renover-campus-energie-biodiversite-v1',
    'philippe-nov28-laisser-chaque-universite-definir-ses-propres-regles-de-selection-v2',
    'labib-garantir-place-master-apres-licence-v1',

    'polony-reformer-parcoursup-transparence-v2',
    'lisnard-remplacer-parcoursup-orientation-v1',
    'philippe-conserver-ameliorer-parcoursup-orientation-v1',
    'roussel-remplacer-parcoursup-monmaster-v1',
    'becht-remplacer-parcoursup-par-une-epreuve-dadmission-liee-a-la-specialite-v1',
    'place-publique-abroger-parcoursup-etats-generaux-orientation-v1',
  ],
  'institutions-ecrire-constitution': [
    'egger-initiative-texte-detaille-v1',
    'mathieu-citoyens-saisine-conventions-v1',
    'glucksmann-confiance-censure-constructive-49-3-v1',
    'durif-monarchie-v2',
    'marchal-respecter-procedure-revision-article-89-v1',
    'mourguy-udg-debat-sixieme-republique-v1',
    'lisnard-figaro-envisager-referendum-article-11-malgre-opposition-v1',
    'dlf-referendum-obligatoire-constitution-v1',
    'dlf-ric-millions-inscrits-v1',
    'lepen-reserver-revisions-constitutionnelles-referendum-v1',
    'darboux-assemblee-constituante-mixte-v1',
    'egger-ratifier-toute-revision-constitutionnelle-par-referendum-v1',
    'egger-ecarter-vote-prealable-parlement-initiative-citoyenne-constitution-v1',
    'branco-voie-assemblee-constituante-proportionnelle-et-tirage-v1',
    'mlekuz-renouveler-constituants-apres-echec-referendum-v1',
    'saforcada-referendum-obligatoire-revision-souverainete-v1',
    'lisnard-reviser-constitution-directement-par-referendum-v1',
    'place-publique-convention-preparer-constituante-v1',
    'lepen-plafonner-deficit-au-seuil-de-stabilisation-de-la-dette-v1',
    'philippe-fiscalite-2-v4',
    'mathieu-institutions-convention-500-v1',
    'mathieu-convention-controle-impartialite-v1',
    'mlekuz-garants-constituante-v1',
    'mlekuz-constituante-apres-refus-v2',
  ],
  'institutions-contributions-citoyennes': [
    'glucksmann-referendum-initiative-citoyenne-deliberatif-v1',
    'mourguy-udg-consulter-citoyens-priorites-budget-etat-v1',
    'villepin-referendum-citoyen-v1',
    'dlf-ric-millions-inscrits-v1',
    'hatchikian-plateforme-participation-citoyenne-hebergee-france-v1',
    'darboux-plateforme-participation-nationale-v1',
    'darboux-petition-contraignante-v1',
    'darboux-conventions-citoyennes-v1',
    'ps-societe-statut-protecteur-participants-tires-au-sort-v1',
    'ps-societe-remplacer-cese-conseil-societe-civile-150-citoyens-v1',
    'ps-societe-droit-amendement-citoyen-v1',
    'equinoxe-campagne-instance-citoyenne-ethique-technologies-v1',
    'equinoxe-campagne-conventions-citoyennes-agenda-v1',
    'egger-veiller-application-initiatives-et-audition-minorite-v1',
    'branco-voie-cahiers-doleance-initiative-legislative-v1',
    'branco-voie-participation-elections-lois-par-outils-numeriques-v1',
    'branco-voie-application-doleances-referendums-revocations-v1',
    'cheve-faire-presidence-intermediaire-citoyens-v1',
    'cheve-reexaminer-reglements-apres-remontee-v1',
    'mathieu-faire-valider-conclusions-conventions-par-referendum-v1',
    'mathieu-convention-citoyenne-education-150-v1',
    'roussel-congres-convention-citoyenne-projet-loi-v1',
    'tinland-consultations-publiques-v1',
    'lisnard-referendum-initiative-populaire-v2',
    'rn-soutenir-referendum-initiative-citoyenne-v1',
    'place-publique-droit-initiative-referendum-v1',
    'mathieu-consultations-territoires-v2',
    'mlekuz-institutions-contributions-ouvertes-v1',
    'cheve-proposition-argumentee-v1',
    'cheve-consulter-les-citoyens-a-la-demande-de-letat-v1',
    'cheve-question-reponse-publique-v1',
    'cheve-deposer-soutenir-avis-v1',
  ],
  'retraites-protection-revenus': [
    'villepin-retraites-abattement-pensions-v1',
    'mikolajczak-baisse-hautes-pensions-v1',
    'polony-desindexer-pensions-2500-euros-v1',
    'kazib-calculer-pension-dix-meilleures-annees-v1',
    'villepin-fixer-valeur-point-retraite-annuellement-v1',
    'lisnard-nov29-fiscalite-pensions-abattement-dix-pour-cent-v1',
    'melenchon-programme-reformer-protection-sociale-retraite-agricole-v1',
    'retailleau-nov29-plafonner-ecart-pension-transition-reforme-retraites-v1',
    'hatchikian-aide-nationale-dignite-retraites-v1',
    'hatchikian-aide-urgence-cotisation-insuffisante-v1',
    'hatchikian-creer-minimum-contributif-senior-v1',
    'hatchikian-reaffecter-aides-retraites-familiales-v1',
    'ecologistes-programme-sous-indexer-plus-hautes-pensions-v1',
    'saforcada-charte-prendre-en-compte-aide-intensive-retraite-v1',
    'branco-lettre-juvin-plafonner-pensions-v1',
    'delmur-pension-minimale-v1',
    'philippe-maintenir-montant-pensions-v1',
    'tinland-indexation-pensions-reversion-v1',
    'glucksmann-revaloriser-petites-pensions-carrieres-hachees-v1',
    'arthaud-travail-indexation-v1',
    'roussel-pension-minimale-smic-revalorise-v1',
    'labib-indexer-pensions-v1',
    'arthaud-revenu-minimum-retraites-chomage-invalidite-v1',
    'attal-petites-retraites-inflation-v1',
    'dlf-regimes-retraite-agricole-v1',
    'lepen-retraites-indexation-cinq-ans-v2',
    'lisnard-envisager-sous-indexation-certaines-pensions-si-deficit-persiste-v4',
    'ps-garantir-85-du-smic-apres-une-carriere-entiere-dans-lagriculture-v1',
    'pic-socle-solidarite-nationale-v1',
  ],
  'retraites-financement-regimes': [
    'mikolajczak-regime-unique-repartition-v1',
    'polony-contribution-automatisation-dividendes-v1',
    'mourguy-udg-concerter-repartition-capitalisation-retraites-v1',
    'lisnard-nov29-capital-retraite-au-choix-v1',
    'roussel-retraites-capitalisation-facultative-complement-v1',
    'retailleau-nov29-doubler-cotisation-retraite-additionnelle-primes-agents-v1',
    'lepen-reaffecter-cotisations-logement-formation-capitalisation-retraite-v1',
    'hatchikian-interdire-certains-placements-caisses-complementaires-v1',
    'hatchikian-orienter-reserves-retraite-vers-logement-infrastructures-v1',
    'lisnard-nov26-fonds-souverain-option-epargne-retraite-v1',
    'saforcada-charte-simplifier-articuler-epargne-entreprise-et-retraite-collective-v1',
    'retailleau-lr-epargne-eteindre-plans-collectifs-hors-actionnariat-v1',
    'retailleau-lr-epargne-transfert-sans-prelevement-compte-individuel-v1',
    'retailleau-lr-epargne-plateforme-paritaire-epargne-retraite-v1',
    'roussel-secu-refuser-retraites-points-capitalisation-v1',
    'villepin-programme-proposition-162-v1',
    'lisnard-ne-laisser-choix-placement-cotisations-capitalisees-v1',
    'lisnard-ne-transition-capitalisation-huit-tranches-v1',
    'place-publique-haut-conseil-pilotage-retraites-paritarisme-v1',
    'retailleau-credit-impot-per-non-imposables-v1',
    'retailleau-affecter-participation-interessement-retraite-v1',
    'zemmour-retraites-transition-capitalisation-v1',
    'herlin-retraite-capitalisation-choix-placements-v1',
    'dubuisson-maintien-pensions-transition-v1',
    'asselineau-maintenir-retraites-par-repartition-v1',
    'pic-retraites-capitalisation-collective-v1',
    'attal-interessement-vers-epargne-retraite-v1',
    'philippe-plan-epargne-premier-emploi-v1',
    'riner-retraites-repartition-v2',
  ],
  'logement-regulation-loyers': [
    'polony-plafonner-geler-loyers-v1',
    'roussel-novembre-geler-loyers-charges-hiver-v1',
    'dupont-aignan-reticence-encadrement-loyers-v1',
    'place-publique-extension-visale-public-duree-v1',
    'glucksmann-encadrer-loyers-zones-tendues-declaration-lci-v1',
    'legendre-encadrement-loyers-aides-v1',
    'tinland-loyers-15-pour-cent-v1',
    'delmur-encadrement-loyers-v1',
    'melenchon-blocage-loyers-urgence-sociale-v1',
    'philippe-donner-aux-maires-la-decision-sur-lencadrement-des-loyers-v1',
  ],
  'social-garde-jeunes-enfants': [
    'polony-droit-garde-six-mois-creches-v1',
    'hatchikian-renforcer-reseau-creches-publiques-v1',
    'darboux-developper-structures-accueil-petite-enfance-v1',
    'darboux-garde-enfants-gratuite-v1',
    'renaissance-economie-developper-creches-familiales-v1',
    'branco-voie-developper-reseau-public-accueil-petite-enfance-v1',
    'kazib-proposer-creches-gratuites-dans-quartiers-v1',
    'tondelier-livret-experimenter-creches-sociales-v1',
    'renaissance-instaurer-un-droit-opposable-a-la-garde-denfants-v1',
    'tinland-conge-parental-et-garde-v1',
    'philippe-plan-garde-enfants-v1',
    'place-publique-rendre-opposable-droit-a-la-garde-enfant-v1',
    'branco-rendre-opposable-le-droit-a-une-place-en-creche-v1',
    'villepin-planifier-les-places-daccueil-de-la-petite-enfance-par-territoire-v1',
    'dlf-places-creches-cinq-ans-v1',
    'attal-social-professionnels-enfance-v2',
    'glucksmann-soustraire-creches-ehpad-logique-marchande-v1',
    'place-publique-contrat-creches-privees-v1',
    'retailleau-aligner-les-regles-des-microcreches-sur-celles-des-maisons-dassistantes-mater-v1',
    'retailleau-relever-les-aides-de-lemployeur-pour-la-garde-denfants-v1',
    'becht-accueil-enfants-periscolaire-v1',
    'polony-aides-garde-enfants-familles-monoparentales-v1',
    'roussel-service-public-gratuit-petite-enfance-v1',
  ],
  'france-otan': [
    'roussel-programme-sortir-france-otan-v1',
    'dupont-aignan-septembre-retirer-france-commandement-integre-otan-v1',
    'hatchikian-notifier-retrait-otan-v1',
    'branco-voie-arreter-certifications-interoperabilite-systematique-otan-v1',
    'durif-sortir-de-lotan-sous-condition-v1',
    'tinland-otan-v1',
    'lepen-sortir-commandement-integre-otan-v1',
    'lisnard-maintenir-cadre-atlantique-a-court-terme-v1',
    'philippe-participer-pleinement-otan-pilier-europeen-v2',
    'roussel-remplacer-otan-architecture-securite-europeenne-v1',
    'lalanne-europe-otan-v1',
    'philippot-europe-organisations-v1',
    'legendre-maintenir-renforcer-alliances-dont-otan-v1',
    'roussel-paix-sortie-commandement-integre-otan-v2',
  ],
  'retraites-regimes-particuliers': [
    'mourguy-udg-redistribuer-moitie-economies-reforme-regimes-speciaux-v1',
    'hatchikian-aligner-retraites-parlementaires-regime-general-v1',
    'attal-lci-remplacer-les-regimes-distincts-de-retraite-par-des-regles-communes-v1',
    'lisnard-mettre-fin-regimes-speciaux-v1',
    'marchal-agir-regimes-speciaux-pensions-hautes-v1',
  ],
  'retraites-penibilite': [
    'mikolajczak-annuites-penibilite-v1',
    'tondelier-penibilite-marins-mentorat-v1',
    'tondelier-sante-environnementale-declaration-exposition-retraite-v1',
    'marchal-depart-60-penibilite-v1',
    'saforcada-reconnaitre-penibilite-physique-horaires-psychologique-retraite-v1',
    'lisnard-criteres-usure-retraite-v1',
    'bouamrane-adapter-age-depart-a-penibilite-v1',
    'glucksmann-avancer-departs-metiers-penibles-v1',
    'roussel-ouvrir-des-departs-anticipes-pour-les-metiers-penibles-et-les-carrieres-longue-v1',
    'dupont-aignan-mieux-prendre-en-compte-la-penibilite-et-le-handicap-dans-les-droits-a-la-retr-v1',
    'asselineau-faire-dependre-depart-retraite-duree-cotisation-v1',
  ],
  'climat-avenir-eolien': [
    'batho-implantation-parcs-eoliens-v1',
    'asselineau-moratoire-immediat-eoliennes-v1',
    'mourguy-udg-developper-eolien-et-solaire-raisonnes-v1',
    'dupont-aignan-programme-stopper-projets-eoliens-v1',
    'villepin-synthese-industrialiser-eolien-en-mer-v1',
    'hatchikian-supprimer-subventions-grands-parcs-eoliens-solaires-v1',
    'saforcada-charte-soumettre-projets-eoliens-utilite-et-acceptabilite-locale-v1',
    'renaissance-climat-accelerer-solaire-eolien-offshore-v1',
    'renaissance-climat-delais-autorisations-solaire-eolien-v1',
    'melenchon-atteindre-45-gw-eolien-en-mer-2050-v1',
    'groupe-rn-france-entreprend-demonter-parcs-eoliens-patrimoine-v1',
    'knafo-arreter-soutiens-renouvelables-intermittents-v1',
    'markovic-implantation-antennes-eoliennes-vote-local-v1',
    'collovati-subventions-eoliennes-v1',
    'rohou-ecarter-renouvellement-eoliennes-problematiques-v1',
    'lisnard-eolien-certains-projets-et-reserve-en-mer-v1',
    'place-publique-plans-regionaux-renouvelables-vent-v1',
    'tinland-arreter-eolien-v1',
    'retailleau-interrompre-des-appels-doffres-solaires-et-eoliens-en-mer-v1',
    'melenchon-refuser-les-parcs-solaires-et-eoliens-qui-exigent-une-coupe-rase-v1',
    'groupe-rn-moratoire-eolien-et-solaire-2025-v1',
    'darboux-investir-solaire-eolien-hydroelectricite-2035-v1',
    'rohou-encadrer-renouvellement-eoliennes-decret-v1',
  ],
  'regroupement-familial': [
    'lisnard-nov29-soumettre-regroupement-familial-referendum-v1',
    'hatchikian-supprimer-entree-automatique-familiale-humanitaire-v1',
    'branco-immigration-conditionner-regroupement-familial-v1',
    'retailleau-verifier-etat-civil-regroupement-pays-liste-v1',
    'saforcada-suspendre-puis-durcir-regroupement-familial-v1',
    'rn-supprimer-regroupement-familial-v1',
    'herlin-regroupement-familial-v1',
    'becht-limiter-le-regroupement-familial-pour-les-personnes-hors-union-europeenne-v1',
    'dupont-aignan-restreindre-le-regroupement-familial-et-supprimer-le-regime-derogatoire-des-re-v1',
    'zemmour-supprimer-regroupement-familial-v1',
  ],
  'handicap-accompagnement-ecole': [
    'equinoxe-campagne-revoir-statut-et-salaire-aesh-v1',
    'tondelier-aesh-filiere-categorie-b-v1',
    'saforcada-charte-revaloriser-conditions-et-carrieres-aesh-v1',
    'groupe-rn-cadre-emploi-aesh-v1',
    'attal-corps-professionnel-aesh-v1',
    'roussel-aesh-des-la-rentree-v1',
    'branco-aesh-concours-titularisation-v1',
    'becht-revaloriser-les-accompagnants-deleves-en-situation-de-handicap-et-ouvrir-davan-v1',
    'dlf-aesh-temps-plein-v1',
  ],
  'parents-isoles': [
    'ps-egalite-sortir-pension-alimentaire-revenu-imposable-parents-isoles-v1',
    'renaissance-economie-garde-urgence-meres-isolees-v1',
    'tondelier-livret-defiscaliser-pensions-alimentaires-parent-v1',
    'saforcada-charte-tarification-sociale-services-parents-isoles-v1',
    'delmur-aide-foyers-monoparentaux-v1',
    'attal-nov28-versement-automatique-pensions-v1',
    'philippe-social-1-v4',
    'delmur-pension-alimentaire-salaire-v1',
    'becht-confier-une-mission-daide-aux-familles-monoparentales-aux-maisons-de-vie-v1',
    'melenchon-creer-statut-famille-monoparentale-v1',
    'polony-aides-garde-enfants-familles-monoparentales-v1',
    'villepin-renforcer-statut-parent-isole-v1',
  ],
  'places-prison': [
    'lepen-mayotte-deuxieme-prison-v1',
    'darboux-nouveaux-etablissements-penitentiaires-v1',
    'renaissance-regalien-specialisation-prisons-v1',
    'renaissance-regalien-protection-personnels-penitentiaires-v1',
    'attal-nov28-prisons-operation-interet-national-v1',
    'lisnard-tester-detention-transitoire-pays-partenaires-v2',
    'retailleau-faire-construire-places-prison-par-differents-acteurs-v1',
    'zemmour-prisons-100000-places-v2',
    'saforcada-construire-capacites-detention-et-separer-profils-v1',
    'zemmour-prisons-100000-places-v1',
    'herlin-places-prison-v1',
    'becht-places-prisons-haute-securite-v1',
    'riner-construire-places-prison-v4',
  ],
  'agriculture-ogm': [
    'ecologistes-programme-interdire-nouvelles-techniques-genomiques-v1',
    'branco-voie-encadrer-nouvelles-techniques-genomiques-v1',
    'retailleau-lr-agriculture-integrer-techniques-genomiques-v1',
    'rn-delegation-soutenir-cadre-europeen-ntg-v1',
    'tinland-interdire-ogm-v1',
    'lisnard-autoriser-ntg-v2',
    'hatchikian-interdire-importations-alimentaires-standards-nationaux-v1',
    'rohou-interdire-cultures-ogm-v1',
  ],
  'statuts-outre-mer': [
    'darboux-proposer-independance-ou-etat-associe-outre-mer-v1',
    'melenchon-programme-convoquer-conference-territoires-insulaires-eloignes-v1',
    'melenchon-programme-organiser-referendums-independance-nouvelle-caledonie-v1',
    'roussel-congres-autodetermination-outre-mer-v1',
    'villepin-permettre-aux-territoires-ultramarins-de-choisir-une-evolution-vers-lautonomie-v1',
    'melenchon-statut-collectivite-unique-v1',
  ],
  'mobilite-territoires': [
    'tondelier-montagne-ascenseurs-valleens-parkings-relais-v1',
    'tondelier-montagne-appuyer-autopartage-communes-v1',
    'tondelier-montagne-bonifier-fonds-velo-communes-montagne-v1',
    'melenchon-ruralites-mobilite-proximite-personnes-handicapees-v1',
    'delmur-transports-zones-mal-desservies-v1',
    'renaissance-climat-assurance-automobile-kilometre-v1',
    'groupe-rn-france-entreprend-ouvertures-sorties-autoroutieres-desenclaver-v1',
    'roussel-mobilites-autocars-peu-polluants-ruralite-v1',
    'roussel-mobilites-permis-gratuit-moins-25-ans-v1',
    'melenchon-rouvrir-lignes-ferroviaires-quotidien-v1',
    'melenchon-transports-demande-zones-peu-desservies-v1',
    'groupe-rn-permis-jeunes-v2',
    'lisnard-investir-infrastructures-des-enclaves-v1',
    'place-publique-service-public-transports-ruraux-v1',
    'place-publique-plan-rail-trains-legers-ruraux-v1',
  ],
  'numerique-demarches-en-ligne': [
    'hatchikian-numeriser-integralement-demarches-2028-v1',
    'hatchikian-supprimer-usage-obligatoire-franceconnect-identite-numerique-v1',
    'becht-livre-arrivee-demarches-en-ligne-15-minutes-v1',
    'lisnard-dossier-conforme-format-delai-correction-v1',
    'lisnard-rendre-opposable-donnees-une-fois-v1',
    'lisnard-guichet-numerique-agriculteurs-v2',
    'polony-guichet-numerique-services-publics-v1',
    'dubuisson-eviter-redemande-documents-administratifs-v2',
    'pic-droits-services-hors-ligne-v1',
    'dlf-accessibilite-services-publics-numeriques-v1',
    'ecologistes-garantir-un-accueil-physique-de-service-public-a-quinze-minutes-v1',
  ],
  'immigration-droit-sol': [
    'attal-verdun-maintenir-droit-du-sol-v1',
    'dupont-aignan-limoges-fin-droit-sol-v1',
    'hatchikian-nationalite-automatique-filiation-demande-majorite-v1',
    'collovati-nationalite-enfants-parents-etrangers-v1',
    'saforcada-maintenir-droit-sol-avec-demarche-volontaire-v1',
    'roussel-congres-maintenir-droit-sol-et-asile-v1',
    'lisnard-fin-automaticite-droit-du-sol-v1',
    'tinland-citoyennete-residence-nationalite-v1',
    'melenchon-garantir-droit-du-sol-integral-v1',
    'lepen-supprimer-droit-du-sol-parti-v1',
    'zemmour-supprimer-droit-du-sol-v1',
  ],
  'immigration-aide-medicale-etat': [
    'melenchon-mayotte-aide-medicale-etat-v1',
    'renaissance-regalien-ame-recommandations-evin-stefanini-v1',
    'collovati-aide-medicale-etat-v1',
    'melenchon-maintenir-acces-ame-soutien-psychosocial-asile-v1',
    'philippe-maintenir-ame-avec-controles-v1',
    'lisnard-remplacer-ame-par-aide-medicale-urgence-v1',
    'dupont-aignan-immigration-prestations-v2',
  ],
  'education-eleves-par-classe': [
    'attal-education-1-v2',
    'ncho-maximum-20-eleves-v1',
    'roussel-guides-taille-classe-plan-jeunesse-v1',
    'philippe-suite-groupes-cinq-six-eleves-v1',
    'glucksmann-reduire-eleves-classes-du-primaire-v1',
  ],
  'numerique-hebergement-sante': [
    'hatchikian-separer-hebergement-donnees-sante-v1',
    'saforcada-charte-hebergement-souverain-recherche-donnees-sante-v1',
    'lisnard-cadre-souverain-hebergement-donnees-sante-v1',
    'polony-privilegier-acteurs-souverains-donnees-sante-v1',
  ],
  'agriculture-elevages': [
    'melenchon-alimentation-sortir-elevage-en-cages-en-2030-v1',
    'roussel-lettre-duplomb-prevention-territoriale-epidemies-elevage-v1',
    'roussel-lettre-duplomb-developper-service-public-veterinaire-v1',
    'dupont-aignan-creer-un-label-qui-evalue-le-bien-etre-animal-dans-la-filiere-delevage-v1',
    'melenchon-programme-interdire-fermes-usines-v1',
    'villepin-chronique-equipements-exploitations-export-v1',
    'equinoxe-campagne-eco-conditionnalite-herbe-plein-air-v1',
    'equinoxe-campagne-regles-proportionnees-petits-elevages-v1',
    'equinoxe-campagne-supprimer-calibrage-oeufs-v1',
    'patriotes-projet-abattage-preventif-cheptels-bovins-sains-v1',
    'lisnard-ne-agriculture-valoriser-lisiers-fumiers-v1',
    'ecologistes-programme-financer-cohabitation-pastoralisme-predateurs-v1',
    'branco-voie-produire-aliments-betail-localement-v1',
    'branco-voie-fin-abattages-systematiques-difficultes-secondaires-v1',
    'retailleau-lr-agriculture-reviser-seuils-icpe-elevages-v1',
    'delmur-soutien-elevages-transition-bien-etre-animal-v1',
    'markovic-autorite-inspection-elevages-abattoirs-v1',
    'markovic-visites-parlementaires-lieux-animaux-v1',
    'markovic-abaisser-seuils-declaration-elevages-v1',
    'markovic-abattage-etourdissement-prealable-v1',
    'markovic-interdire-gavage-et-produits-importes-v1',
    'markovic-transport-duree-mammiferes-oiseaux-v1',
    'markovic-transport-maritime-commercial-animaux-v1',
    'markovic-transport-abattage-gestation-v1',
    'markovic-mutilations-elevage-v1',
    'markovic-interdire-races-elevage-hypertypes-v1',
    'saforcada-admettre-preuves-alternatives-paturages-aides-v1',
    'saforcada-contrats-filiere-proteines-locales-autonomie-elevage-v1',
    'saforcada-soutenir-abattoirs-ateliers-laiteries-territoriaux-v1',
    'groupe-rn-six-mois-reglementation-elevages-v1',
    'philippe-stop-surtransposition-normes-agricoles-v1',
    'delmur-interdire-elevage-sans-plein-air-v1',
    'delmur-reduire-production-elevage-deux-tiers-v1',
    'place-publique-sortie-elevage-cage-union-europeenne-v1',
    'place-publique-moderniser-abattoirs-et-experimenter-unites-mobiles-v1',
  ],
  'travail-demarches-entreprises': [
    'zemmour-ramener-code-travail-cent-pages-avec-ia-v1',
    'attal-video-charge-administrative-quart-v1',
    'retailleau-lci-droit-erreur-entreprise-bonne-foi-v1',
    'hatchikian-guichet-unique-export-v1',
    'hatchikian-reduire-formulaires-petites-entreprises-v1',
    'hatchikian-guichet-entreprise-france-v1',
    'hatchikian-fusionner-urssaf-dgfip-v1',
    'hatchikian-supprimer-majorations-automatiques-independants-v1',
    'ncho-formalites-petites-entreprises-v1',
    'lisnard-nov26-report-obligation-facturation-electronique-v1',
    'renaissance-economie-diviser-obligations-declaratives-pme-v1',
    'renaissance-economie-regime-auto-tpe-embauches-v1',
    'retailleau-lr-regles-coffre-fort-numerique-administrations-v1',
    'saforcada-charte-tester-effets-normes-tpe-pme-v1',
    'branco-voie-simplifier-urssaf-responsabilite-erreurs-v1',
    'branco-voie-quotas-franchises-communes-v1',
    'branco-voie-formulaire-factures-moins-cinq-mille-v1',
    'branco-voie-delai-facture-trente-jours-v1',
    'branco-voie-maisons-artisanat-commerce-services-partages-v1',
    'branco-voie-guichet-sites-industriels-delais-v1',
    'branco-voie-accompagnement-declarations-agricoles-v1',
    'branco-voie-accelerer-permis-et-autorisations-agricoles-v1',
    'branco-voie-interdire-franchises-restauration-internationales-v1',
    'retailleau-lr-industrie-relever-seuil-cse-reduit-v2',
    'retailleau-lr-industrie-supprimer-bdese-moins-250-v1',
    'retailleau-lr-industrie-faire-voter-loi-annuelle-simplification-v1',
    'retailleau-lr-industrie-autorite-veto-normes-economiques-v1',
    'retailleau-lr-industrie-permettre-adaptations-locales-regles-v1',
    'retailleau-lr-normes-elargir-guichet-environnemental-plateformes-v1',
    'retailleau-lr-normes-fusionner-dpae-convocation-medecine-travail-v1',
    'retailleau-lr-normes-remplacer-amende-premier-retard-droit-erreur-v1',
    'retailleau-lr-normes-exclure-pme-et-eti-devoir-vigilance-v1',
    'retailleau-lr-normes-supprimer-das2-tpe-pme-v1',
    'retailleau-lr-normes-supprimer-releve-frais-generaux-2067-v1',
    'retailleau-lr-normes-creer-mandat-fiscal-unique-v1',
    'retailleau-lr-normes-delai-paiement-public-emission-facture-v1',
    'retailleau-lr-normes-simplifier-options-fiscales-declaration-v1',
    'retailleau-lr-normes-dematerialiser-enregistrement-cession-parts-v1',
    'delmur-simplifier-demarches-tpe-v1',
    'attal-suite-pause-controles-entreprises-ete-v1',
    'groupe-rn-france-entreprend-carence-cinq-ans-seuils-entreprises-v1',
    'retailleau-lr-charge-preuve-administration-controle-v1',
    'renaissance-creer-cent-territoires-dinnovation-beneficiant-de-regles-administratives-ac-v1',
    'renaissance-creer-un-interlocuteur-unique-pour-acceder-aux-aides-aux-entreprises-v1',
    'lisnard-caces-validite-et-pratique-v1',
    'lisnard-limiter-obligations-reporting-csrd-v1',
    'lisnard-reception-travaux-remplacement-capteurs-incendie-v1',
    'lisnard-visite-embauche-courts-contrats-sans-risque-v1',
    'retailleau-relever-seuil-50-a-100-salaries-v1',
    'retailleau-droit-erreur-entreprises-rectifier-v1',
    'herlin-facturation-electronique-obligatoire-v1',
    'dubuisson-droit-entreprises-sa-sas-v1',
    'dubuisson-guichet-entreprises-formalites-v1',
    'melenchon-outil-gratuit-facturation-electronique-pme-v1',
    'lepen-supprimer-normes-entreprises-par-ordonnances-v1',
    'lisnard-geler-normes-suspendre-surtranspositions-v1',
    'lisnard-etendre-procedures-simplifiees-grands-chantiers-v1',
    'tinland-alleger-fiscalite-entreprises-v1',
    'lisnard-guichet-numerique-agriculteurs-v2',
  ],
  'numerique-enseignement-numerique': [
    'retailleau-nov29-scolarite-ia-college-lycee-v1',
    'lepen-jeunes-creer-filiere-technologique-ia-robotique-v1',
    'glucksmann-former-jeunes-utilisation-ia-v1',
    'hatchikian-enseigner-hygiene-numerique-protection-donnees-v1',
    'darboux-enseigner-competences-numeriques-des-primaire-v1',
    'tondelier-livret-interdire-ecrans-ecole-moins-six-ans-v1',
    'revillon-apreval-enseigner-logique-programmation-et-modelisation-dans-parcours-ia-v1',
    'groupe-rn-ia-enseigner-ia-du-primaire-au-superieur-v1',
    'ecologistes-former-les-eleves-a-lesprit-critique-et-a-la-sobriete-numerique-v1',
    'saforcada-instruction-numerique-ia-v1',
    'philippe-suite-outils-ia-preparation-correction-pour-enseignants-v1',
    'retailleau-lr-pas-exposition-directe-ia-avant-lycee-v1',
    'retailleau-lr-cahier-charges-editeurs-scolaires-v1',
    'retailleau-lr-parcours-numerique-cycles-scolaires-v1',
    'retailleau-lr-ia-tous-cursus-superieurs-v1',
    'retailleau-lr-tronc-commun-scientifique-algorithmique-v1',
    'polony-privilegier-education-face-a-tiktok-v1',
    'bouamrane-preserver-pensee-critique-usage-ia-ecole-v1',
    'roussel-congres-education-image-et-numerique-v1',
    'melenchon-developper-education-numerique-enfants-v1',
    'lisnard-former-eleves-usages-intelligence-artificielle-v1',
    'dupont-aignan-former-parents-et-enfants-aux-usages-du-numerique-et-de-lia-v1',
    'ps-former-eleves-et-enseignants-aux-usages-critiques-de-lia-generative-des-le-college-v1',
    'tondelier-education-sobriete-ecrans-v1',
  ],
  'climat-eau-potable': [
    'lepen-mayotte-dotation-eau-v1',
    'lepen-mayotte-entretien-canalisations-v1',
    'lepen-mayotte-dessalement-usine-supplementaire-v1',
    'lepen-mayotte-distribution-eau-bouteilles-v1',
    'polony-eau-potable-outre-mer-2032-v1',
    'roussel-renover-reseaux-eau-martinique-v1',
    'roussel-accompagner-familles-agriculteurs-eau-martinique-v1',
    'roussel-adapter-gestion-eau-martinique-au-climat-v1',
    'mourguy-udg-volume-minimal-eau-electricite-gratuit-v2',
    'mourguy-udg-gestion-publique-eau-electricite-v1',
    'melenchon-alimentation-traiter-concentres-depollution-eaux-comme-dechets-dangereux-v1',
    'philippe-garantir-jusquen-2032-le-financement-de-leau-a-mayotte-v1',
    'melenchon-livre-inscrire-droit-eau-assainissement-constitution-v1',
    'hatchikian-gestion-publique-societe-nationale-eau-v1',
    'ncho-plan-eau-potable-v1',
    'tondelier-sante-environnementale-pfas-eau-potable-v1',
    'lepen-rn-declencher-plan-orsec-eau-potable-mayotte-v1',
    'branco-voie-renationaliser-distribution-eau-v1',
    'melenchon-livre-plan-urgence-acces-eau-mayotte-v1',
    'becht-donner-acces-a-leau-potable-a-tous-les-habitants-doutre-mer-dici-cinq-ans-v1',
    'batho-proteger-perimetres-captage-eau-v1',
    'place-publique-tarification-eau-aide-3-pourcent-v1',
    'lepen-outremer-plan-eau-infrastructures-v1',
    'asselineau-soutenir-acces-eau-guadeloupe-v1',
    'melenchon-installer-fontaines-douches-sanitaires-gratuits-v1',
    'melenchon-analyser-systematiquement-contaminants-eau-v1',
    'melenchon-gerer-eau-assainissement-en-regie-v1',
    'melenchon-financer-canalisations-eau-guadeloupe-v1',
    'melenchon-declencher-orsec-eau-plafonner-bouteilles-v1',
    'melenchon-ne-pas-repercuter-dette-eau-investissements-v1',
    'polony-reutiliser-stocker-eau-renover-reseaux-v3',
    'ecologistes-renover-les-reseaux-deau-en-particulier-outre-mer-v1',
    'batho-conseils-citoyens-eau-v1',
    'ps-rendre-les-pollueurs-legalement-redevables-des-couts-de-depollution-de-leau-v1',
  ],
  'institutions-revocation-elus': [
    'bascunana-revocation-conseil-v1',
    'arthaud-revocation-elus-v1',
    'hatchikian-revoquer-maires-presidents-departement-v1',
    'hatchikian-suspendre-mandat-apres-trois-avertissements-v1',
    'hatchikian-revoquer-elus-activite-privee-cachee-v1',
    'asselineau-envisager-referendum-revocatoire-president-v1',
    'kazib-rendre-mandats-revocables-v1',
  ],
  'aide-ukraine': [
    'roussel-bfmtv-maintenir-aide-ukraine-jusquau-cessez-le-feu-v1',
    'retailleau-nov29-maintenir-aide-financiere-et-militaire-ukraine-v1',
    'roussel-pcf-controler-usage-armes-livrees-ukraine-v1',
    'glucksmann-confisquer-avoirs-publics-russes-pour-aider-ukraine-v1',
    'ps-international-saisir-avoirs-russes-aide-reconstruction-ukraine-v1',
    'ecologistes-programme-poursuivre-aide-militaire-ukraine-v1',
    'ecologistes-programme-affecter-avoirs-russes-geles-reparations-ukraine-v1',
    'ecologistes-programme-garanties-securite-ukraine-coalition-europeenne-v1',
    'branco-voie-arreter-livraisons-armes-ukraine-v1',
    'attal-nov28-saisir-avoirs-russes-geles-v1',
    'lalanne-cesser-envois-fonds-ukraine-v1',
  ],
  'europe-accord-mercosur': [
    'roussel-voeux-2026-opposition-accord-mercosur-v1',
    'melenchon-janvier-2026-opposition-accord-mercosur-v1',
    'hatchikian-cesser-application-ceta-accord-mercosur-v1',
    'ncho-moratoire-mercosur-v1',
    'saforcada-charte-demander-suspension-immediate-volet-commercial-mercosur-v1',
    'ecologistes-programme-refuser-ratification-accord-mercosur-v1',
    'ps-exiger-des-pays-exportateurs-la-preuve-du-respect-des-normes-de-production-v1',
    'saforcada-refuser-nouveaux-traites-generaux-libre-echange-v1',
    'lepen-rejeter-accord-ue-mercosur-cournon-v1',
    'reconquete-rejeter-accord-mercosur-v1',
    'legendre-critiquer-accord-mercosur-v1',
    'lassalle-demander-opposition-france-mercosur-v1',
    'dlf-accords-agricoles-v1',
  ],
  'sante-experimentation-animale': [
    'mourguy-udg-informer-public-experimentation-animale-v1',
    'dupont-aignan-interdire-les-experimentations-animales-lorsquune-methode-alternative-existe-v1',
    'place-publique-encadrer-utilisation-animaux-recherche-v1',
    'delmur-produits-testes-sur-animaux-v1',
    'markovic-independance-comites-ethique-experimentation-v1',
    'markovic-experimentations-inspections-inopinees-v1',
    'markovic-experimentations-objection-conscience-v1',
    'markovic-experimentations-productivite-interdiction-v1',
    'markovic-investir-recherche-remplacement-experimentation-animale-v1',
    'markovic-accelerer-validation-methodes-sans-animaux-v1',
    'markovic-renforcer-controle-procedures-experimentation-animale-v1',
  ],
  'institutions-voile-espace-public': [
    'delmur-interdire-signes-religieux-sauf-croix-discrete-v1',
    'renaissance-regalien-interdire-voile-mineures-espace-public-v1',
    'renaissance-regalien-delit-contrainte-voile-v1',
    'collovati-signes-religieux-espace-public-v1',
    'arthaud-sopposer-interdiction-voile-espace-public-v1',
  ],
  'travail-automatisation-intelligence-artificielle': [
    'polony-contribution-automatisation-dividendes-v1',
    'glucksmann-confier-taches-administratives-hopital-police-ia-souveraine-v1',
    'zemmour-septembre-investir-robotique-aide-personnes-agees-v1',
    'ncho-licenciements-automatisation-v1',
    'renaissance-economie-debat-ia-preserver-secteurs-intervention-humaine-v1',
    'tondelier-sanction-algorithmique-recours-humain-v1',
    'tondelier-nego-syndicale-systemes-automatises-v1',
    'branco-voie-robotiser-grandes-exploitations-v1',
    'tondelier-livret-avis-conforme-cse-deploiement-ia-v1',
    'melenchon-refuser-usage-impose-ia-generative-a-universite-v1',
    'retailleau-lr-observatoire-emplois-ia-bassins-v1',
    'lalanne-consulter-population-remplacement-travail-ia-v1',
  ],
  'numerique-centres-de-calcul': [
    'glucksmann-climat-recuperation-chaleur-v1',
    'retailleau-travail-data-centers-v1',
    'tondelier-planifier-demantelement-centres-donnees-v1',
    'saforcada-charte-reserver-acces-capacites-calcul-entreprises-innovantes-v1',
    'rohou-planifier-grands-centres-donnees-parlement-v1',
    'rohou-suspendre-statut-projets-centres-donnees-rantigny-v1',
    'rohou-priorite-acteurs-francais-centres-donnees-v1',
    'rohou-raccordement-reseau-chaleur-centres-donnees-v1',
    'rohou-friches-pour-centres-donnees-v1',
    'rohou-technologies-ia-efficaces-energie-foncier-v1',
  ],
  'institutions-controle-depense-publique': [
    'mourguy-udg-envisager-majorite-deux-tiers-nouvelles-depenses-v1',
    'lisnard-revue-ministerielle-quarante-cinq-jours-v1',
    'place-publique-renforcer-controle-parlement-application-lois-et-budget-v1',
    'retailleau-nov29-evaluer-fonds-production-chambres-regionales-comptes-v1',
    'hatchikian-bilan-annuel-public-entreprises-etat-v1',
    'hatchikian-publier-remunerations-publiques-plus-5000-francs-v1',
    'hatchikian-publication-frais-elus-et-cabinets-commissariat-v1',
    'hatchikian-audit-obligatoire-contrats-publics-10-millions-francs-v1',
    'hatchikian-publier-financements-et-depenses-v1',
    'hatchikian-registre-financement-politique-v1',
    'hatchikian-auditer-annuellement-performance-publique-v1',
    'hatchikian-bilan-annuel-maires-presidents-departement-v1',
    'hatchikian-cour-des-comptes-parlement-v1',
    'hatchikian-fonds-audit-prealable-contrats-publics-v1',
    'hatchikian-sanctionner-fraude-indemnites-avec-remboursement-et-ineligibilite-v1',
    'hatchikian-publier-patrimoines-revenus-elus-nationaux-v1',
    'hatchikian-publier-tableaux-budgetaires-communes-standardises-v1',
    'hatchikian-supprimer-hatvp-cour-des-comptes-v1',
    'darboux-publication-finances-publiques-v1',
    'villepin-chronique-garantir-independance-enquetes-sanctions-hcfp-v1',
    'villepin-chronique-renforcer-controles-sanctions-cour-des-comptes-v1',
    'villepin-chronique-responsabilite-pecuniaire-comptables-publics-v1',
    'saforcada-charte-reexaminer-avantages-participation-tous-les-cinq-ans-v1',
    'saforcada-charte-programmer-souverainete-economique-dix-ans-et-rapport-annuel-v1',
    'saforcada-charte-evaluer-economies-simplification-cour-comptes-v1',
    'branco-voie-defenseur-controle-execution-budget-v1',
    'branco-voie-commissaire-plan-fonctions-cour-comptes-v1',
    'branco-voie-tracer-depenses-publiques-blockchain-v1',
    'branco-voie-reformer-centrales-achat-public-v1',
    'branco-voie-supprimer-haut-conseil-finances-publiques-v1',
    'branco-voie-fusionner-organismes-strategie-et-prevision-v1',
    'branco-voie-creer-corps-controle-comptes-budget-tresor-v1',
    'delmur-publier-evolution-finances-publiques-v1',
    'rn-garraud-coordonner-enquetes-suspendre-paiements-en-cas-fraude-v1',
    'rn-garraud-tracer-fonds-ue-beneficiaires-finaux-v1',
    'lisnard-ne-resultats-services-publics-indicateurs-v1',
    'place-publique-observatoire-integrite-publique-v1',
    'attal-nov28-responsabilite-budgetaire-gouvernement-v1',
    'retailleau-lois-cadres-plafonds-depenses-budget-v1',
    'retailleau-eteindre-programmes-grands-mal-evalues-v1',
    'retailleau-transfert-prive-activites-cinq-milliards-v1',
    'lepen-contre-budget-gestion-bons-tresor-v1',
    'pic-publier-evaluation-et-donnees-jalons-transition-v1',
    'dubuisson-suivi-open-data-contrats-publics-v1',
    'dubuisson-comites-suivi-reformes-v1',
  ],
  'institutions-liberte-medias': [
    'roussel-programme-sanctuariser-financement-france-televisions-radio-france-v1',
    'villepin-separer-finances-medias-decisions-redactionnelles-v1',
    'dupont-aignan-organiser-medias-autour-fondations-v1',
    'roussel-loi-protection-audiovisuel-public-medias-v1',
    'lisnard-supprimer-subventions-presse-v1',
    'lisnard-nov29-refuser-label-information-public-v1',
    'melenchon-livre-encadrer-concentration-medias-presse-reseaux-v2',
    'melenchon-renforcer-conseil-deontologie-medias-v2',
    'melenchon-refonder-aides-presse-diversite-v2',
    'glucksmann-lutter-contre-concentration-medias-grands-actionnaires-v1',
    'hatchikian-fin-aides-medias-prives-v1',
    'hatchikian-supprimer-emissions-debat-partisanes-v1',
    'hatchikian-obligation-pluralite-audiovisuel-public-v1',
    'hatchikian-sanctions-medias-desinformation-v1',
    'hatchikian-responsabilite-penale-medias-desinformation-v1',
    'hatchikian-conseil-superieur-peuple-information-v1',
    'darboux-independance-medias-v1',
    'ps-societe-financer-audiovisuel-public-contribution-progressive-revenus-v1',
    'ps-societe-conditionner-aides-medias-independance-editoriale-v1',
    'ps-societe-delit-trafic-influence-matiere-presse-v1',
    'ps-societe-conseils-presse-moitie-salaries-journalistes-v1',
    'ps-societe-rendre-opposables-chartes-independance-redactions-v1',
    'ps-societe-arcom-resiliation-apres-trois-mises-en-demeure-v1',
    'becht-livre-limiter-concentrations-presse-v1',
    'ps-international-rapport-annuel-verite-et-republique-v1',
    'melenchon-programme-reduire-duree-publicites-television-v1',
    'tondelier-sante-environnementale-procedures-baillons-penal-v1',
    'saforcada-charte-proteger-enquetes-journalistiques-de-bonne-foi-v1',
    'ecologistes-programme-limiter-secret-affaires-enquetes-presse-v1',
    'ecologistes-programme-valider-dirigeants-france-televisions-radio-france-parlement-v1',
    'ecologistes-programme-donner-redactions-droit-agrement-nomination-v1',
    'ecologistes-programme-accroitre-soutien-radio-locale-v1',
    'ecologistes-programme-attribuer-aides-automatiques-medias-independants-v1',
    'branco-voie-juger-diffamation-trois-mois-referes-presse-v1',
    'branco-voie-referendum-medias-cooperatifs-v1',
    'branco-voie-etendre-prise-illegale-interets-medias-v1',
    'tondelier-livret-modifier-composition-et-sanctions-arcom-v1',
    'tondelier-livret-financer-durablement-audiovisuel-public-v1',
    'tondelier-livret-interdire-chaines-opinion-tnt-v1',
    'tondelier-livret-recreer-france-o-v1',
    'tondelier-livret-adapter-soutiens-medias-outre-mer-v1',
    'villepin-programme-proposition-31-v1',
    'place-publique-renforcer-pouvoirs-arcom-haine-medias-v1',
    'place-publique-creer-delit-desinformation-organisee-v1',
    'place-publique-taxer-geants-numeriques-financement-presse-v1',
    'zemmour-abroger-lois-pleven-gayssot-v1',
    'zemmour-retirer-droit-action-associations-liberte-expression-v1',
    'zemmour-reformer-loi-audiovisuel-pluralisme-v1',
    'zemmour-knafo-fin-subventions-presse-v1',
    'zemmour-privatiser-audiovisuel-public-v1',
    'asselineau-envisager-delit-dissimulation-information-v1',

    'bouamrane-refuser-exclusion-journalistes-presse-v1',
  ],
  'sante-aide-a-mourir': [
    'patriotes-projet-personnes-handicapees-refus-incitation-euthanasie-v1',
    'herlin-referendum-loi-euthanasie-v1',
  ],
  'travail-conditions-aides-entreprises': [
    'tondelier-accompagner-petites-entreprises-smic-v1',
    'mourguy-udg-moduler-cotisations-employeurs-selon-creations-emplois-v1',
    'roussel-programme-interdire-delocalisations-entreprises-aidees-v1',
    'roussel-pcf-rembourser-aides-si-entreprise-ne-tient-pas-engagements-v1',
    'roussel-ffb-priorite-aides-tpe-pme-v1',
    'ncho-conditionner-aides-entreprises-v1',
    'roussel-subventionner-vehicules-produits-et-assembles-en-france-v1',
    'melenchon-programme-creer-commission-enquete-aides-publiques-entreprises-v1',
    'roussel-pcf-conditionner-aides-arcelormittal-maintenance-emploi-decarbonation-v1',
    'villepin-synthese-conditionner-exonerations-qualite-travail-v1',
    'legendre-recentrer-aides-entreprises-v1',
    'saforcada-charte-conditionner-aides-decarbonation-sites-production-france-v1',
    'retailleau-lr-fonds-plafonner-concours-public-investissements-v1',
    'retailleau-lr-fonds-dates-decision-et-controle-legalite-v1',
    'retailleau-lr-fonds-bonifier-aides-territoires-industrie-v1',
    'retailleau-lr-fonds-auditer-fonds-redistribuer-enveloppes-v1',
    'tondelier-livret-exonerations-cotisations-relever-bas-salaires-v1',
    'melenchon-conserver-chantiers-atlantique-propriete-publique-v1',
    'renaissance-climat-tiers-financement-economies-energie-entreprises-v1',
    'attal-suite-fonds-territoriaux-repreneurs-tpe-v1',
    'attal-suite-garantie-bpifrance-credit-vendeur-v1',
    'melenchon-contreparties-aides-automobile-v1',
    'melenchon-aides-auto-85-pourcent-contenu-europeen-v1',
    'melenchon-contrats-cellules-batteries-aides-constructeurs-v1',
    'melenchon-subordonner-aides-batteries-transferts-technologie-v1',
    'place-publique-plafonner-credit-impot-recherche-grands-groupes-v2',
    'renaissance-privilegier-les-prises-de-participation-publiques-et-la-couverture-des-prem-v1',
    'renaissance-financer-des-projets-de-pme-et-deti-industrielles-par-un-fonds-territorial-v1',
    'lepen-outremer-soutenir-jeunes-entrepreneurs-v1',
    'labib-exiger-restitution-aides-publiques-grandes-entreprises-v1',
    'collovati-supprimer-subventions-entreprises-v1',
  ],
  'institutions-dissolution-assemblee': [
    'mlekuz-ecarter-nouvelle-dissolution-v1',
    'villepin-synthese-dissoudre-assemblee-apres-cent-jours-sans-investiture-v1',
    'darboux-dissolution-unilaterale-v1',
    'collovati-dissolution-assemblee-2027-v1',
  ],
  'europe-cooperations-industrielles': [
    'hatchikian-espace-economique-francophone-v1',
    'darboux-creer-champions-industriels-europeens-v1',
    'darboux-europe-budget-investissement-v1',
    'villepin-chronique-regles-concurrence-champions-europeens-v1',
    'villepin-chronique-evaluation-strategique-accords-commerciaux-v1',
    'ps-international-cooperations-royaume-uni-canada-japon-v1',
    'ps-international-alliances-terres-rares-australie-groenland-afrique-australe-v1',
    'lisnard-nov26-conditionner-achats-etrangers-implantations-technologie-v1',
    'renaissance-economie-politique-industrielle-innovation-commune-v1',
    'attal-complement-exclusion-marches-chinois-subventions-excessives-v1',
    'tondelier-accords-minerais-partage-valeur-v1',
    'tondelier-fonds-europeen-communs-numeriques-v1',
    'lisnard-ne-agriculture-diplomatie-technologies-afrique-europe-v1',
    'retailleau-lr-electricite-filiere-europeenne-composants-epr2-v1',
    'retailleau-lr-electricite-interconnexions-accords-bilateraux-epr-v1',
    'retailleau-lr-electricite-filiere-batteries-transformer-matieres-cellules-v1',
    'saforcada-charte-imposer-reciprocite-et-solutions-repli-cooperations-strategiques-v1',
    'saforcada-charte-imposer-reversibilite-cooperations-armement-v1',
    'saforcada-charte-conditions-autorisation-exportations-armement-v1',
    'branco-voie-filieres-francophones-conception-recyclage-v1',
    'branco-voie-union-politique-mediterraneenne-traites-v1',
    'villepin-programme-proposition-250-v1',
    'groupe-rn-france-entreprend-euratom-cooperation-hydrogene-v1',
    'groupe-rn-france-entreprend-protection-extraterritorialite-entreprises-v1',
    'lisnard-ne-programmes-europeens-etats-volontaires-v1',
    'place-publique-label-epargne-entreprises-projets-europe-v1',
    'attal-nov28-relocaliser-productions-critiques-v1',
    'renaissance-creer-un-regime-juridique-europeen-utilisable-par-les-entreprises-dans-les-v1',
    'herlin-scaf-cooperation-alliance-v1',
  ],
  'institutions-finances-communes': [
    'dlf-dotations-communes-petites-v1',
    'dlf-fusions-volontaires-dotations-v1',
    'roussel-doter-communes-logements-sociaux-v1',
    'place-publique-loi-pluriannuelle-finances-locales-v1',
    'hatchikian-dotations-etat-verser-directement-communes-v1',
    'hatchikian-budget-participatif-5-communes-v1',
    'hatchikian-fonds-compenser-communes-exoneration-taxe-fonciere-v1',
    'hatchikian-reserver-perequation-renforcee-communes-rigueur-fiscale-v1',
    'becht-livre-fin-appels-projets-collectivites-v1',
    'retailleau-comptes-encadrer-fonctionnement-grandes-collectivites-v1',
    'retailleau-comptes-certifier-comptes-collectivites-v1',
    'delmur-recompenser-communes-depenses-budgetaires-v1',
    'retailleau-attribuer-tva-logements-neufs-communes-v1',
    'lepen-contre-budget-revoir-remboursement-fctva-v1',
    'lepen-contre-budget-rebudgetiser-tva-des-regions-et-epci-v1',
    'pic-impot-communal-unique-v1',
    'dubuisson-ressources-competences-transferees-v1',
  ],
  'institutions-controle-constitutionnel': [
    'lisnard-figaro-envisager-referendum-article-11-malgre-opposition-v1',
    'melenchon-programme-faire-primer-protection-biens-communs-v1',
    'retailleau-nov29-soustraire-lois-referendaires-controle-juridictionnel-v1',
    'darboux-renforcer-juge-constitutionnel-v1',
    'villepin-chronique-juridiction-constitutionnelle-europeenne-droits-v1',
    'pic-controle-questions-referendum-avant-campagne-v1',
    'pic-nomination-juristes-cour-sans-executif-v1',
    'pic-ratification-populaire-decision-jury-cour-v1',
    'branco-voie-controler-application-souverainetes-constitutionnelles-v1',
    'kazib-supprimer-conseil-constitutionnel-v1',
    'saforcada-charte-controle-constitutionnel-traites-regaliens-v1',
    'branco-voie-controle-constitutionnel-en-pleniere-v1',
    'branco-voie-controle-concret-precedents-v1',
    'branco-voie-cassation-populaire-quorum-v1',
    'branco-voie-retablir-refere-legislatif-v1',
    'branco-voie-accelerer-lois-interpretatives-et-abrogatives-v1',
    'retailleau-clause-sauvegarde-traites-v1',
    'tinland-tirage-conseil-constitutionnel-cinq-courants-v1',
  ],
  'institutions-duree-mandat-presidentiel': [
    'darboux-retablir-septennat-presidentiel-v1',
    'tondelier-septennat-president-unique-v1',
    'rohou-retablir-septennat-v1',
  ],
  'social-revenus-et-prestations': [
    'mourguy-udg-revenu-minimum-existence-v2',
    'mourguy-udg-envisager-revalorisation-minima-sociaux-vingt-cinq-pour-cent-v1',
    'dupont-aignan-limoges-supprimer-aides-non-contributives-etrangers-v1',
    'hatchikian-revenu-souverainete-dividendes-entreprises-publiques-v1',
    'hatchikian-maintien-aides-retour-emploi-v1',
    'hatchikian-croiser-fichiers-fiscaux-sociaux-v1',
    'hatchikian-carte-sociale-biometrique-v1',
    'hatchikian-versement-aides-domicile-fiscal-v1',
    'hatchikian-conditionner-prestations-etrangers-cinq-ans-cotisations-v1',
    'hatchikian-retirer-avantages-gratuits-familles-vivant-allocations-v1',
    'hatchikian-plafonner-cumuls-aspa-apl-v1',
    'hatchikian-participation-transports-cantines-cumul-aides-v1',
    'ncho-alignement-prestations-outre-mer-v1',
    'ncho-contrepartie-rsa-v1',
    'darboux-revenu-dignite-v1',
    'ps-societe-rsa-automatique-inconditionnel-v1',
    'melenchon-programme-gratuit-protections-periodiques-tout-age-v1',
    'melenchon-plan-appliquer-etat-garantie-autonomie-centralisee-v1',
    'melenchon-plan-proposer-accompagnement-social-volontaire-garantie-autonomie-v1',
    'melenchon-plan-interdire-suspension-aides-universelles-decisions-locales-v1',
    'melenchon-plan-campagnes-regulieres-information-droits-sociaux-v1',
    'melenchon-plan-developper-permanences-assistances-mobiles-acces-droits-v1',
    'branco-voie-supprimer-organismes-action-sociale-agents-v1',
    'retailleau-lr-formation-moins-25-prestations-activite-v1',
    'retailleau-lr-formation-revenu-engagement-assiduite-v1',
    'saforcada-charte-recours-aides-familiales-sanction-v1',
    'saforcada-charte-majorations-aides-entree-adolescence-v1',
    'branco-voie-regrouper-prestations-revenu-minimal-v1',
    'branco-voie-rsa-automatique-et-sans-condition-v1',
    'branco-voie-rsa-des-dix-huit-ans-v1',
    'branco-voie-commissions-aides-accidents-vie-v1',
    'branco-voie-supprimer-prime-activite-v1',
    'branco-voie-droits-sociaux-rattaches-personne-v1',
    'branco-voie-aides-tenir-compte-patrimoine-et-conditions-vie-v1',
    'attal-suite-allocation-sociale-unique-plafond-v1',
    'attal-suite-poursuivre-activite-rsa-v1',
    'groupe-rn-part-rsa-aah-reparation-degradations-v1',
    'place-publique-logistique-invendus-aide-alimentaire-v1',
    'place-publique-conference-minimum-social-unique-moins-25-ans-v1',
    'glucksmann-fonds-social-europeen-aide-alimentaire-5-pourcent-v1',
    'lisnard-verser-automatiquement-prestations-verifiables-v1',
    'retailleau-condition-constitutionnelle-cinq-ans-travail-v1',
    'lepen-maintenir-soutiens-restos-coeur-v1',
    'zemmour-knafo-retirer-aides-auteurs-delits-crimes-v1',
    'collovati-prestations-francais-v1',
    'labib-cesser-imposer-trois-jours-carence-maladie-v1',
    'pic-socle-solidarite-nationale-v1',
    'tinland-revenu-universel-v1',
  ],
  'sante-organisation-hospitaliere': [
    'melenchon-outre-mer-coefficient-hopitaux-v1',
    'melenchon-mayotte-deuxieme-hopital-v1',
    'lepen-mayotte-hopital-pediatrique-v1',
    'lepen-urgences-geriatriques-hexagone-v1',
    'lisnard-pilotage-local-hopitaux-proximite-v1',
    'lepen-mayotte-second-pole-hospitalier-v2',
    'legendre-reouverture-maternites-rurales-v1',
    'polony-remuneration-internes-medecine-v1',
    'roussel-programme-creer-cent-mille-emplois-hopital-public-v1',
    'groupe-rn-moratoire-fermetures-lits-hopitaux-v1',
    'lepen-outremer-moderniser-infrastructures-hopital-v1',
    'retailleau-faire-diriger-hopital-par-medecin-v1',
    'melenchon-budget-2027-hausser-budget-hopitaux-3-milliards-v1',
    'hatchikian-rouvrir-20000-lits-cinq-ans-v1',
    'hatchikian-hopitaux-dotation-globale-t2a-v1',
    'hatchikian-annuler-dettes-hospitalieres-v1',
    'hatchikian-fin-financement-cliniques-lucratives-v1',
    'hatchikian-remplacer-has-evaluation-medicale-v1',
    'ncho-parcours-medecins-diplomes-hors-ue-v1',
    'roussel-financer-protection-sociale-hospitaliere-plfss-2027-v1',
    'melenchon-plan-ambulatoire-psychiatrie-v1',
    'becht-harmoniser-pratiques-hopital-v2',
    'melenchon-plan-fin-concessions-parkings-hopitaux-v1',
    'melenchon-parkings-gratuits-hopitaux-publics-v2',
    'retailleau-comptes-reinvestir-gains-efficience-sante-v1',
    'branco-voie-regrouper-bases-activite-et-donnees-sante-v1',
    'branco-voie-piloter-offre-soins-par-carte-sanitaire-nationale-v1',
    'place-publique-organiser-soins-projet-territorial-construit-localement-v1',
    'tondelier-sante-reproductive-maternites-effectifs-securite-v1',
    'lisnard-ne-sante-simplifier-tarification-activite-v1',
    'lisnard-ne-sante-controle-numerique-flux-etablissements-v1',
    'lisnard-ne-sante-prescription-electronique-v1',
    'groupe-rn-france-entreprend-hopitaux-cible-10-part-administratifs-v1',
    'saforcada-charte-cooperation-hopitaux-proximite-et-specialises-v1',
    'saforcada-charte-rouvrir-lits-equipes-completes-v1',
    'saforcada-charte-remplacer-tout-t2a-financement-mixte-v1',
    'saforcada-charte-donner-voix-soignants-usagers-gouvernance-hopital-v1',
    'saforcada-charte-reduire-actes-redondants-medicaments-equivalents-v1',
    'branco-voie-interdire-prestations-conseil-structures-hospitalieres-v1',
    'branco-voie-renforcer-pouvoirs-igas-v1',
    'branco-voie-fusionner-organismes-gestion-sante-direction-ministere-v1',
    'branco-voie-publier-couts-cliniques-et-obligations-service-public-v1',
    'branco-voie-reformer-remuneration-soignants-fonction-hospitaliere-v1',
    'branco-voie-renforcer-controles-caisse-pivot-cliniques-v1',
    'roussel-secu-reprendre-personnels-mutuelles-v1',
    'delmur-lits-hopitaux-v1',
    'delmur-unites-convalescence-v1',
    'delmur-externaliser-gestion-administrative-hospitaliere-v1',
    'reconquete-recruter-quarante-mille-personnels-hospitaliers-v1',
    'reconquete-alleger-administratif-soignants-v1',
    'reconquete-modifier-tarification-activite-hopital-v1',
    'place-publique-financement-global-pluriannuel-hopitaux-v1',
    'dubuisson-paiement-direct-medecins-v1',
    'delmur-medecine-complementaire-v1',
    'groupe-rn-effectifs-administratifs-hopitaux-v1',
    'groupe-rn-mutualiser-achats-hopitaux-reduire-hospitalisations-evitables-v1',
    'melenchon-sante-financement-hopital-v1',
    'melenchon-gouvernance-collegiale-hopitaux-v1',
    'melenchon-reserve-lits-hopital-20-v1',
    'lisnard-maires-conseils-hopitaux-v2',
    'lisnard-contrats-locaux-autonomie-directions-hopitaux-v1',
    'ps-confier-la-direction-de-chaque-hopital-public-a-un-binome-v1',
    'philippe-hopitaux-recrutements-investissements-v1',
    'philippe-publiques-qualite-hopitaux-cliniques-v1',
    'villepin-permettre-aux-hopitaux-publics-volontaires-de-passer-au-statut-despic-v1',
    'dupont-aignan-associer-a-parite-directions-et-soignants-a-la-gouvernance-de-lhopital-public-v1',
    'dupont-aignan-remplacer-la-tarification-hospitaliere-a-lacte-par-un-financement-multicritere-v1',
    'dupont-aignan-faire-reprendre-la-totalite-de-la-dette-hospitaliere-par-letat-v1',
  ],
  'fiscalite-biens-et-credits-publics': [
    'hatchikian-reduire-parc-immobilier-etat-dix-pour-cent-v1',
    'hatchikian-centraliser-tresorerie-etat-banque-france-v1',
    'hatchikian-reexaminer-privatisations-trente-ans-v1',
    'hatchikian-nationaliser-sans-indemnite-entreprises-cession-jugee-illegitime-v1',
    'darboux-budget-participatif-national-v1',
    'darboux-outre-mer-reallouer-depenses-apres-independance-v1',
    'melenchon-programme-evaluer-faveurs-fiscales-privatisations-cessions-v1',
    'melenchon-programme-revenir-privatisation-francaise-des-jeux-v1',
    'branco-voie-commissaire-plan-budget-quinquennal-v1',
    'branco-voie-budgets-separer-assurance-solidarite-v1',
    'zemmour-augmenter-budgets-justice-defense-v1',
    'lepen-contre-budget-affecter-tsca-services-incendie-v1',
    'collovati-train-de-vie-elysee-v1',
  ],
  'logement-hebergement-precaire': [
    'melenchon-budget-2027-attribuer-3-milliards-au-logement-urgence-v1',
    'melenchon-livre-zero-sans-abri-fin-quinquennat-v1',
    'melenchon-livre-augmenter-accueil-sans-abri-logement-dabord-v1',
    'hatchikian-arreter-requisitions-hotels-migrants-reaffecter-credits-v1',
    'ps-societe-objectifs-minimums-hebergement-urgence-communes-v1',
    'retailleau-lr-logement-duree-hebergement-urgence-18-mois-v1',
    'kazib-ouvrir-hebergements-urgence-sans-condition-plainte-v1',
    'tondelier-livret-10000-places-hebergement-urgence-enfants-v1',
    'tondelier-livret-developper-parcours-logement-intermediation-v1',
    'melenchon-feminisme-dalo-ordonnance-protection-v1',
    'melenchon-feminisme-hebergement-urgence-victimes-proxenetisme-v1',
    'delmur-hebergement-urgence-v1',
    'delmur-accompagnement-acces-logement-sortie-rue-v1',
    'renaissance-regalien-hebergement-urgence-victimes-vss-v1',
    'melenchon-10-mille-logements-hebergement-urgence-v1',
    'glucksmann-generaliser-logement-abord-sans-abri-v1',
    'zemmour-knafo-exclure-hebergement-urgence-etrangers-irreguliers-v1',
    'villepin-hebergement-logement-dabord-v1',
    'becht-adapter-les-places-dhebergement-durgence-aux-besoins-v1',
    'roussel-creer-un-plan-de-places-en-centres-dhebergement-durgence-v1',
  ],
  'logement-foncier-et-quartiers': [
    'philippot-abandonner-zan-v1',
    'philippot-casernes-logements-etudiants-v1',
    'tondelier-zan-adaptation-territoires-v1',
    'philippe-foncieres-publiques-sol-bati-v1',
    'melenchon-livre-remplacer-anru-office-logement-cadre-de-vie-v1',
    'equinoxe-detail-amenager-espaces-publics-rencontres-v1',
    'retailleau-lr-logement-qualifier-friches-logement-interet-public-majeur-v1',
    'retailleau-lr-logement-registre-national-friches-logement-v1',
    'retailleau-lr-logement-arreter-renouvellement-anru-2030-v1',
    'retailleau-campagne-densification-douce-zones-detendues-v1',
    'branco-voie-reviser-zones-amenagement-urbanisme-v1',
    'branco-voie-taxer-multipropriete-financer-renovation-v1',
    'place-publique-reguler-plus-fortement-meubles-tourisme-v1',
    'renaissance-regalien-expulsion-troubles-hlm-v1',
    'renaissance-climat-densification-villes-logements-v1',
    'renaissance-climat-zones-commerciales-mixite-v1',
    'renaissance-climat-logement-evolutif-intergenerationnel-v1',
    'attal-suite-foncier-public-calendrier-v1',
    'attal-suite-maires-meubles-touristiques-v1',
    'melenchon-prets-bonifies-bail-reel-solidaire-v1',
    'melenchon-credit-acquisition-clauses-antispeculatives-v1',
    'lisnard-confier-zan-intercommunalites-v1',
    'lisnard-rescrit-urbanisme-littoral-v1',
    'lisnard-relever-seuil-recours-architecte-250-v1',
    'lisnard-limiter-bornage-proximite-projet-v1',
    'lisnard-declarer-modifications-mineures-permis-v1',
    'lisnard-plafonner-contentieux-urbanisme-deux-ans-v1',
  ],
  'logement-performance-energetique': [
    'philippot-supprimer-dpe-v1',
    'philippot-renovation-aides-besoins-locaux-v1',
    'tondelier-renovations-thermiques-successions-v1',
    'melenchon-budget-2027-viser-700000-renovations-annuelles-v1',
    'melenchon-programme-faire-appliquer-interdiction-location-passoires-v1',
    'roussel-ffb-sortir-chauffage-gaz-fioul-v1',
    'roussel-ffb-anah-emprunts-long-terme-v1',
    'roussel-ffb-budget-dispositifs-habitat-10-milliards-v1',
    'zemmour-septembre-supprimer-maprimerenov-avec-anah-v1',
    'glucksmann-conserver-interdiction-location-passoires-thermiques-v1',
    'dupont-aignan-supprimer-maprimerenov-aides-ciblees-v1',
    'hatchikian-renover-million-logements-anciens-annuels-v1',
    'ncho-isolation-logements-v1',
    'roussel-renover-un-million-logements-par-an-v2',
    'melenchon-programme-creer-service-public-renovation-energetique-v1',
    'melenchon-programme-ouvrir-guichet-public-proprietaires-renovation-v1',
    'villepin-synthese-million-pompes-a-chaleur-v1',
    'tondelier-montagne-bonifier-maprimerenov-en-altitude-v1',
    'retailleau-lr-electricite-abaisser-coefficient-electricite-dpe-v1',
    'saforcada-charte-graduer-aides-renovation-et-calendriers-logements-v1',
    'ecologistes-programme-dpe-confort-ete-v1',
    'ecologistes-programme-maintenir-echeances-location-logements-f-et-e-v1',
    'ecologistes-programme-former-filiere-batiment-renovation-durable-v1',
    'tondelier-livret-avance-renovation-remboursee-revente-v1',
    'branco-logement-renovation-globale-v1',
    'place-publique-simplifier-normes-renovation-passoires-et-biosources-v1',
    'renaissance-climat-renovation-energetique-quartiers-v1',
    'renaissance-climat-confort-ete-adaptation-bati-v1',
    'renaissance-climat-materiaux-savoir-faire-locaux-bati-v1',
    'melenchon-renover-150-mille-logements-publics-v1',
    'melenchon-aide-renovation-100-pourcent-degressive-v1',
    'melenchon-canicules-volets-brasseurs-logements-publics-v1',
    'melenchon-remplacement-chaudieres-fioul-gaz-cadence-v1',
    'attal-nov28-simplifier-label-rge-artisans-v1',
    'lisnard-dpe-bonus-malus-location-v1',
    'lisnard-abf-faciliter-isolation-bati-ancien-v1',
    'mikolajczak-logement-renovation-v1',
    'lepen-logement-renovation-ptz-v2',
  ],
  'climat-economie-circulaire': [
    'lisnard-incivisme-cause-nationale-v1',
    'lepen-mayotte-normes-exportation-dechets-v1',
    'lepen-mayotte-traitement-dechets-v1',
    'dupont-aignan-renforcer-les-controles-et-les-sanctions-contre-lobsolescence-programmee-v1',
    'philippe-ffb-revoir-responsabilite-producteurs-batiment-v1',
    'melenchon-programme-rendre-obligatoires-reemploi-compostage-recyclage-v1',
    'melenchon-programme-prioriser-reduction-dechets-filieres-producteurs-v1',
    'ncho-chimie-biosourcee-plastique-v1',
    'ncho-gaspillage-grande-distribution-v1',
    'darboux-europe-normes-economie-circulaire-v1',
    'ps-securites-interdire-plastiques-usage-unique-2030-v1',
    'ps-securites-taxer-emballages-non-recyclables-euro-kilo-v1',
    'equinoxe-detail-ressourceries-et-recycleries-v1',
    'tondelier-batteries-electriques-pieces-20-ans-v1',
    'tondelier-note-minimale-durabilite-v1',
    'tondelier-affichage-cout-total-usage-v1',
    'tondelier-ecoconception-services-numeriques-v1',
    'tondelier-support-logiciel-10-15-20-ans-v1',
    'tondelier-distinguer-mises-a-jour-securite-v1',
    'tondelier-consigne-aluminium-verre-v1',
    'tondelier-fermeture-progressive-incinerateurs-decharges-v1',
    'tondelier-ademe-fonds-reemploi-reparation-v1',
    'tondelier-fast-fashion-seuil-5000-v1',
    'tondelier-tableau-europeen-reemploi-v1',
    'saforcada-charte-garantir-acces-pieces-et-outils-diagnostic-reparateurs-v1',
    'branco-voie-interdire-contenants-plastique-et-instaurer-consigne-v1',
    'retailleau-lr-agriculture-faciliter-valorisation-coproduits-v1',
    'retailleau-lr-industrie-moratoire-surtransposition-agec-plastiques-pfas-v1',
    'retailleau-lr-normes-reparabilite-aligner-espr-v1',
    'retailleau-lr-normes-limiter-analyses-cycle-de-vie-v1',
    'retailleau-lr-normes-harmoniser-suivi-emballages-v1',
    'retailleau-lr-normes-sortie-statut-dechet-bois-v1',
    'melenchon-livre-service-public-reemploi-v1',
    'melenchon-livre-mailler-territoire-ateliers-recyclage-v1',
    'melenchon-livre-interdire-usage-unique-ademe-v1',
    'melenchon-livre-moratoire-incinerateurs-pfas-v1',
    'delmur-fin-plastique-jetable-v1',
    'delmur-don-invendus-alimentaires-v1',
    'delmur-interdire-degradation-volontaire-invendus-v1',
    'melenchon-appliquer-convention-hong-kong-recyclage-navires-v1',
    'melenchon-plan-enlevement-recyclage-epaves-v1',
    'renaissance-climat-ecoscore-consommation-v1',
    'renaissance-climat-entreprises-seconde-vie-tva-v1',
    'melenchon-reemploi-dechets-btp-commande-publique-v1',
    'melenchon-demontabilite-pieces-donnees-reparation-voitures-v1',
    'melenchon-droit-diagnostic-batteries-vehicules-v1',
    'melenchon-un-milliard-recyclage-batteries-v1',
    'melenchon-recyclage-pneus-rechapage-pyrolyse-v1',
    'melenchon-exigences-achat-vetements-entreprises-v1',
    'melenchon-bonus-malus-textile-au-dela-fast-fashion-v1',
    'melenchon-gestion-publique-filiere-dechets-textiles-v1',
    'melenchon-affichage-score-environnemental-vetements-plateformes-v1',
    'melenchon-doubler-duree-vie-vetements-v1',
    'melenchon-25-pourcent-textiles-reemployes-achats-publics-v1',
    'melenchon-tripler-ressources-eco-organismes-fonds-reemploi-v1',
    'melenchon-200-mille-tonnes-recyclage-habillement-boucle-fermee-v1',
    'melenchon-collecte-tri-textile-soutien-par-tonne-v1',
    'retailleau-differencier-contributions-recyclage-batiment-v2',
  ],
  'institutions-protection-patrimoine': [
    'hatchikian-francais-communications-plateformes-v1',
    'hatchikian-conseil-national-langue-francaise-v1',
    'hatchikian-musee-national-histoire-france-v1',
    'hatchikian-bibliotheque-historique-numerique-v1',
    'hatchikian-fonds-patrimoine-francais-cinq-milliards-v1',
    'hatchikian-francais-obligatoire-communications-contrats-v1',
    'hatchikian-observatoire-langue-francaise-medias-publicite-universites-v1',
    'hatchikian-fonds-securiser-monuments-et-lieux-de-culte-selon-menace-v1',
    'darboux-preserver-langues-regionales-patrimoines-locaux-v1',
    'darboux-outre-mer-multilinguisme-apres-independance-v1',
    'villepin-chronique-fondations-territoriales-patrimoine-culture-v1',
    'villepin-chronique-restituer-oeuvres-spoliees-cooperations-musees-v1',
    'becht-livre-renover-securiser-musees-v1',
    'dupont-aignan-financement-consacrer-un-pour-cent-budget-culture-v1',
    'tondelier-abonder-fonds-petit-patrimoine-v1',
    'patriotes-projet-criteres-esthetiques-amenagement-public-v1',
    'branco-voie-restaurer-patrimoine-historique-compagnons-v1',
    'branco-voie-numeriser-archives-nationales-et-ouvrir-documents-v1',
    'tondelier-livret-numeriser-archives-outre-mer-v1',
    'tondelier-livret-ratifier-convention-faro-v1',
    'delmur-patrimoine-savoir-faire-v1',
    'melenchon-doubler-budget-entretien-monuments-v1',
  ],
  'travail-industrie-et-innovation': [
    'polony-orienter-epargne-fonds-souverain-v3',
    'glucksmann-viser-12-pourcent-poids-industrie-v1',
    'polony-travail-etat-stratege-v2',
    'dupont-aignan-20261112-cibler-part-manufacturiere-pib-v1',
    'dupont-aignan-20261112-retablir-commissariat-plan-nouvelles-filieres-v1',
    'glucksmann-declarer-urgence-industrielle-secteurs-menaces-par-concurrence-chinoise-v1',
    'zemmour-reduire-delais-installation-usines-v1',
    'attal-video-rattraper-retard-robotisation-v1',
    'attal-video-inventaire-minier-fin-2027-v1',
    'hatchikian-creer-label-produit-souverain-francais-v1',
    'hatchikian-fonds-moderniser-entreprises-nationalisees-v1',
    'hatchikian-plans-decennaux-trente-filieres-strategiques-v1',
    'hatchikian-haut-commissariat-production-v1',
    'hatchikian-site-industriel-strategique-par-departement-v1',
    'hatchikian-zones-industrielles-souveraines-v1',
    'hatchikian-fabrication-nationale-composants-energie-v1',
    'hatchikian-soutenir-filiere-atos-bull-serveurs-calcul-ia-v1',
    'ncho-modernisation-petites-entreprises-v1',
    'darboux-innovation-recherche-investissement-national-v1',
    'renaissance-economie-installer-prefets-dedies-reindustrialisation-v1',
    'roussel-pcf-nationaliser-arcelormittal-france-v1',
    'roussel-pcf-exiger-plan-chiffre-arcelormittal-dunkerque-v1',
    'villepin-synthese-action-preferentielle-publique-souverainete-v1',
    'branco-voie-rendre-tracable-origine-productions-industrielles-v1',
    'lisnard-ne-agriculture-filiere-proteines-vegetales-bois-chimie-verte-v1',
    'saforcada-charte-attribuer-responsable-budget-et-reexamen-programmes-industriels-v1',
    'saforcada-charte-permettre-groupements-pme-achats-recherche-exportation-formation-v1',
    'patriotes-projet-planifier-filiere-industrielle-strategique-v1',
    'saforcada-charte-proteger-entreprises-strategiques-defense-v1',
    'branco-voie-controle-investissements-industriels-dirigeants-locaux-v1',
    'branco-voie-reindustrialiser-filieres-integrees-v1',
    'branco-voie-plateforme-made-in-france-exportations-v1',
    'branco-voie-exproprier-cma-cgm-actifs-portuaires-v1',
    'branco-voie-redirect-financements-startup-vers-recherche-industrie-v1',
    'branco-voie-concours-agricoles-technologie-v1',
    'retailleau-lr-industrie-faciliter-extension-sites-industriels-v1',
    'retailleau-lr-normes-exclure-batiments-industriels-re2020-v1',
    'groupe-rn-ia-poles-regionaux-excellence-v1',
    'groupe-rn-ia-zones-franches-semi-conducteurs-v1',
    'melenchon-livre-maillage-scieries-circuits-courts-v1',
    'melenchon-livre-relocaliser-transformation-bois-encadrer-echanges-v1',
    'delmur-relocaliser-productions-essentielles-v1',
    'groupe-rn-france-entreprend-tourisme-hotellerie-restauration-independante-v1',
    'groupe-rn-france-entreprend-controler-investissements-etrangers-secteurs-strategiques-v1',
    'knafo-tech-fonds-prives-tech-europeenne-v1',
    'knafo-tech-mobiliser-assurances-retraites-investissements-tech-v1',
    'knafo-tech-mutualiser-infrastructures-5g-v1',
    'knafo-tech-inclure-fusions-strategiques-piiec-v1',
    'lepen-preciser-etiquetage-origine-produits-v1',
    'lisnard-ne-structurer-clusters-industrie-recherche-v1',
    'melenchon-reconvertir-usines-moteurs-electrique-v1',
    'melenchon-appels-projets-lignes-automobiles-v1',
    'melenchon-moratoire-fermetures-sites-auto-v1',
    'melenchon-4-milliards-fonds-sous-traitants-auto-v1',
    'melenchon-capacite-batteries-100-gwh-v1',
    'melenchon-60-millions-filiere-lin-chanvre-france-2030-v1',
    'melenchon-contrats-pluriannuels-cultivateurs-transformateurs-textile-v1',
    'melenchon-prets-bancaires-sites-confection-textile-v1',
    'melenchon-plateforme-en-ligne-vetement-francais-v1',
    'melenchon-locaux-a-loyer-modere-reparateurs-textiles-v1',
    'melenchon-relancer-linge-hospitalier-textiles-collectifs-v1',
    'melenchon-10-millions-recherche-textiles-techniques-v1',
    'melenchon-guichet-innovation-rejets-eau-textile-v1',
    'place-publique-creer-fonds-regionaux-capital-entreprises-v1',
    'place-publique-indice-achat-local-commande-publique-v1',
    'place-publique-investir-equipements-sobres-reparables-v1',
    'place-publique-mines-raffineries-metaux-critiques-v1',
    'lepen-outremer-attirer-concurrents-monopoles-v1',
  ],
  'climat-mobilite-collective': [
    'melenchon-programme-relier-les-reseaux-train-bus-velo-v1',
    'roussel-pcf-ratp-transport-secteur-strategique-hors-traites-v1',
    'darboux-droit-mobilite-transports-collectifs-v1',
    'darboux-transports-scolaires-gratuits-v1',
    'darboux-transports-publics-gratuits-etudiants-v1',
    'ps-securites-doubler-pistes-cyclables-2030-v1',
    'tondelier-plans-mobilite-enfants-v1',
    'revillon-apreval-financer-flotte-autonome-par-emprunt-abonnement-et-taxe-v1',
    'branco-voie-credit-citoyen-transport-v1',
    'branco-voie-financer-transports-collectifs-renforcer-pass-rail-v1',
    'place-publique-adapter-transports-collectifs-et-doux-outremer-v1',
    'renaissance-climat-covoiturage-quotidien-v1',
    'renaissance-climat-transport-scolaire-places-disponibles-v1',
    'renaissance-climat-bornes-autocars-tourisme-v1',
    'renaissance-climat-flottes-autopartage-communes-v1',
    'renaissance-climat-stationnement-gares-ter-billet-v1',
    'renaissance-climat-cars-express-voies-reservees-v1',
    'renaissance-climat-pistes-cyclables-departementales-v1',
    'renaissance-climat-transports-passagers-fluviaux-maritimes-v1',
    'renaissance-climat-titre-transport-unique-regional-v1',
    'melenchon-minibus-autonomes-recherche-deploiement-v1',
    'place-publique-moratoire-projets-routiers-affecter-peages-v1',
    'place-publique-doubler-trajets-velo-dix-ans-v1',
    'lepen-trajets-train-gratuits-jeunes-heures-creuses-v1',
  ],
  'climat-agriculture-ecologie': [
    'roussel-lettre-duplomb-interdire-importation-acetamipride-v1',
    'roussel-lettre-duplomb-soutien-financier-technique-agroecologie-v1',
    'melenchon-livre-reduire-engrais-pesticides-interdire-plus-dangereux-v1',
    'ps-securites-interdire-epandage-boues-metaux-lourds-v1',
    'villepin-chronique-developper-legumineuses-engrais-v1',
    'villepin-chronique-baux-decarbonation-methanisation-v1',
    'villepin-chronique-responsabilite-fabricants-phytosanitaires-v1',
    'villepin-chronique-fermes-territoriales-decarbonation-v1',
    'villepin-chronique-contrat-pluriannuel-filiere-bio-v1',
    'retailleau-2026-semences-resistantes-secheresse-v1',
    'tondelier-sante-environnementale-plafond-cadmium-engrais-v1',
    'tondelier-sante-environnementale-zones-tampons-200-metres-v1',
    'tondelier-sante-environnementale-registre-epandages-v1',
    'branco-voie-reformer-labels-agricoles-hve-demeter-ab-v1',
    'branco-voie-reformer-compensation-agricole-environnementale-v1',
    'branco-voie-imposer-diagnostics-periodiques-sante-sols-v1',
    'branco-voie-programmation-agroforesterie-v1',
    'retailleau-lr-agriculture-evaluer-compenser-nouvelles-normes-v1',
    'retailleau-lr-agriculture-remplacer-cible-uniforme-ecophyto-v1',
    'retailleau-lr-agriculture-autoriser-certains-neonicotinoides-v1',
    'retailleau-lr-agriculture-soutenir-volet-phytosanitaire-omnibus-v1',
    'retailleau-lr-agriculture-encadrer-drones-agricoles-v1',
    'retailleau-lr-agriculture-alleger-application-criteres-ecologiques-pac-v1',
    'retailleau-lr-normes-supprimer-bcae-cinq-neuf-pac-v1',
    'delmur-alternatives-avant-interdiction-pesticides-v1',
    'delmur-revenu-vert-rural-v1',
    'renaissance-climat-contrats-transition-agricole-v1',
    'renaissance-climat-label-prairies-durables-v1',
    'melenchon-lin-40-mille-hectares-additionnels-bio-v1',
    'melenchon-65-mille-hectares-chanvre-2032-v1',
    'place-publique-revenu-transition-agriculteurs-pecheurs-v1',
    'place-publique-zones-sans-pesticides-captages-ecoles-v1',
    'lisnard-fusion-declarations-viticoles-pac-v1',
    'lisnard-derogation-pac-secheresse-v1',
    'lisnard-aligner-zones-non-traitement-et-vente-conseil-v1',
  ],
  'travail-commande-publique': [
    'roussel-commande-trains-salaires-v1',
    'melenchon-martinique-debouches-commande-publique-v1',
    'melenchon-programme-reviser-commande-publique-en-faveur-ess-v1',
    'glucksmann-reserver-marches-publics-producteurs-europeens-v2',
    'hatchikian-commander-public-80-pour-cent-entreprises-francaises-francophones-v1',
    'melenchon-programme-reserver-part-marches-publics-productions-locales-v1',
    'renaissance-economie-reserver-marches-signataires-omc-v1',
    'renaissance-economie-publier-part-achats-francais-v1',
    'retailleau-lr-commande-reciprocite-pays-tiers-v1',
    'retailleau-lr-commande-repositionner-centrales-numeriques-v1',
    'retailleau-lr-commande-criteres-durabilite-et-maintenance-v1',
    'groupe-rn-france-entreprend-commande-publique-lieu-activite-critere-v1',
    'branco-voie-marches-publics-accidents-travail-v1',
    'branco-voie-reserver-appels-offres-entreprises-nationales-v1',
    'branco-voie-renforcer-provenance-consommation-marches-publics-v1',
    'tondelier-livret-exclure-marches-aides-discriminations-raciales-v1',
    'melenchon-introduire-criteres-ecologiques-sociaux-achats-universitaires-v1',
    'groupe-rn-france-entreprend-ouverture-commandes-tpe-pme-eti-v1',
    'groupe-rn-france-entreprend-garanties-sous-traitants-delais-et-propriete-v1',
    'melenchon-ecocriteres-commande-publique-habillement-v1',
    'attal-nov28-commande-publique-plutot-que-subventions-v1',
    'retailleau-verser-automatiquement-interets-moratoires-public-v1',
    'lepen-outremer-commande-publique-locale-v1',
  ],
  'sante-prevention': [
    'mourguy-udg-envisager-visite-preventive-annuelle-gratuite-v1',
    'dupont-aignan-programme-bilan-sante-annuel-proches-aidants-v1',
    'retailleau-confier-prevention-mutuelles-bonus-v1',
    'villepin-campagne-prevention-sante-cardiovasculaire-femmes-v1',
    'hatchikian-fusion-ansm-sante-publique-france-v1',
    'hatchikian-institut-medecine-integrative-evaluation-v1',
    'ps-egalite-acces-gratuit-structures-mille-jours-v1',
    'ps-securites-rendez-vous-prevention-55-75-ans-v1',
    'melenchon-plan-prevention-canicule-troubles-psychiques-handicap-v1',
    'villepin-chronique-fusionner-taxes-comportementales-prevention-v1',
    'equinoxe-detail-prevention-remuneration-professionnels-v1',
    'equinoxe-detail-message-risque-alcool-v1',
    'ps-egalite-plan-prevention-pmi-v1',
    'ps-egalite-observatoire-national-sante-femmes-v1',
    'villepin-synthese-diagnostic-annuel-risques-alimentaires-secondaire-v1',
    'tondelier-soins-plan-sante-personnes-trans-v1',
    'patriotes-projet-liberte-vaccinale-citoyens-soignants-v1',
    'tondelier-sante-environnementale-plafond-mercure-thon-v1',
    'tondelier-sante-environnementale-plan-antibioresistance-v1',
    'tondelier-sante-environnementale-plan-sante-environnement-ars-v1',
    'tondelier-sante-environnementale-maladies-chroniques-donnees-communales-v1',
    'tondelier-sante-reproductive-vaccination-hpv-80-v1',
    'tondelier-sante-reproductive-depistage-ist-gratuit-v1',
    'tondelier-sante-reproductive-mortalite-infantile-30-v1',
    'lisnard-ne-sante-vaccination-depistage-proximite-v1',
    'lisnard-ne-sante-education-sante-programmes-scolaires-v1',
    'lisnard-ne-sante-recruter-infirmiers-scolaires-v1',
    'patriotes-projet-refuser-nouveau-pass-sanitaire-v1',
    'tondelier-livret-interdire-publicite-repas-sucres-sales-21h-v1',
    'saforcada-charte-parcours-sante-mille-premiers-jours-v1',
    'saforcada-charte-renforcer-equipes-de-sante-scolaire-v1',
    'saforcada-charte-parcours-coordonnes-maladies-chroniques-v1',
    'branco-voie-taxer-et-limiter-composition-ultratransformes-v1',
    'branco-voie-interdire-publicite-aliments-transformes-et-enfants-v1',
    'branco-voie-auditer-vaccinations-obligatoires-v1',
    'branco-voie-plan-prevention-et-interdiction-vente-detail-produits-psychoactifs-v1',
    'delmur-prime-medecins-resultats-patients-v1',
    'delmur-bilan-sante-deux-ans-v1',
    'melenchon-interdire-vetements-substances-dangereuses-v1',
    'place-publique-financement-prevention-sante-hors-ondam-annuel-v1',
    'lisnard-supprimer-certificat-sport-loisir-v1',
    'lepen-associer-buralistes-regles-vape-v1',
    'melenchon-lancer-un-plan-de-prevention-depistage-et-traitement-du-vih-v1',
    'philippe-prevention-sante-femmes-v1',
    'philippe-nutri-score-obligatoire-v1',
    'villepin-prevention-depenses-v1',
  ],
  'securite-enquetes-et-trafics': [
    'fauvergue-poursuivre-operations-place-nette-v2',
    'philippe-securite-mobiliser-dgsi-contre-narcotrafic-v1',
    'philippe-securite-liste-europeenne-etats-refusant-cooperation-narcotrafic-v1',
    'place-publique-creer-office-national-lutte-blanchiment-v1',
    'place-publique-parquet-financier-europeen-blanchiment-v1',
    'zemmour-poursuivre-guetteurs-mineurs-trafic-drogue-v1',
    'roussel-franceinfo-renforcer-controles-frontieres-narcotrafic-v1',
    'hatchikian-ase-dossiers-enfants-disparus-v1',
    'hatchikian-service-national-pedocriminalite-v1',
    'hatchikian-signalement-anonyme-pedocriminalite-v1',
    'ps-securites-affecter-avoirs-trafiquants-prevention-addictions-v1',
    'ps-securites-renseignement-dedie-criminalite-organisee-v1',
    'ps-securites-proteger-repentis-narcotrafic-v1',
    'tondelier-sante-environnementale-orpaillage-illegal-guyane-v1',
    'lisnard-ne-securite-cellules-locales-antistupefiants-v1',
    'lisnard-ne-securite-confiscations-trafic-v1',
    'saforcada-charte-renforcer-enquetes-financieres-et-juridictions-trafics-v1',
    'saforcada-charte-sanctionner-consommation-liee-trafics-et-orienter-vers-soins-v1',
    'branco-voie-renforcer-peines-parquets-financiers-v1',
    'branco-voie-fusionner-services-lutte-corruption-v1',
    'branco-voie-responsabiliser-armateurs-trafics-v1',
    'branco-voie-renforcer-enquetes-narcotrafic-outre-mer-v1',
    'branco-voie-referendum-depenalisation-ou-regime-exception-narcotrafic-v1',
    'branco-voie-cibler-enquetes-proxenetisme-mineurs-et-jeunes-adultes-v1',
    'melenchon-livre-renforcer-effectifs-corruption-criminalite-financiere-v1',
    'delmur-enquetes-financieres-saisie-avoirs-drogue-v1',
    'renaissance-regalien-controles-coordonnes-contrebande-v1',
    'renaissance-regalien-plateformes-cooperation-narcotrafic-v1',
    'renaissance-regalien-renforts-douaniers-ports-v1',
    'rn-bardella-demander-classement-milices-ultragauche-v1',
    'place-publique-brigades-cyber-sentinelle-v1',
    'philippe-nov28-ecarter-lenvoi-de-larmee-dans-les-quartiers-pour-lutter-contre-le-narcotraf-v1',
    'lisnard-creer-delit-de-pillage-v1',
    'lepen-outremer-lutter-narcotrafic-v1',
    'lepen-fermetures-administratives-vente-tabac-contrebande-v1',
    'lepen-sanctions-trafic-tabac-v1',
    'becht-renforcer-les-juridictions-specialisees-dans-la-lutte-contre-le-narcotrafic-v1',
    'villepin-creer-une-agence-de-renseignement-sur-le-narcotrafic-v1',
    'villepin-organiser-des-audiences-de-comparution-immediate-dans-les-territoires-touches-p-v1',
  ],
  'europe-defense-moyens': [
    'roussel-programme-geler-budgets-militaires-v1',
    'melenchon-bourget-desarmement-biologique-coalition-internationale-v1',
    'zemmour-septembre-conserver-dissuasion-avancee-europe-v1',
    'zemmour-augmenter-budgets-justice-defense-v1',
    'melenchon-programme-reduire-dependances-technologies-defense-v1',
    'melenchon-programme-adapter-materiels-militaires-climat-v1',
    'roussel-pcf-reformer-direction-generale-armement-v1',
    'roussel-pcf-dualite-recherche-civile-militaire-v1',
    'roussel-pcf-maintenir-dissuasion-francaise-v1',
    'roussel-priorite-equipement-defense-francaise-v1',
    'hatchikian-agence-defense-souveraine-regroupement-v1',
    'hatchikian-defense-budget-3-pib-six-ans-v1',
    'hatchikian-recruter-50000-postes-defense-cinq-ans-v1',
    'hatchikian-fusion-ihedn-inhesj-institut-souverainete-v1',
    'hatchikian-integrer-agence-innovation-defense-dga-v1',
    'darboux-maintenir-dissuasion-nucleaire-francaise-v1',
    'roussel-refuser-hausse-defense-7-milliards-plf2027-v1',
    'villepin-chronique-planifier-besoins-defense-2035-2050-v1',
    'villepin-chronique-ouvrir-dialogue-dissuasion-france-europe-v1',
    'villepin-chronique-achats-militaires-commun-commission-v1',
    'melenchon-programme-abroger-service-militaire-volontaire-v1',
    'lisnard-nov26-decision-lethale-humaine-v1',
    'villepin-synthese-nommer-conseiller-securite-nationale-v1',
    'tondelier-marine-dix-huit-batiments-v1',
    'patriotes-projet-refuser-armee-europeenne-v1',
    'saforcada-charte-refuser-integration-armee-europeenne-v1',
    'saforcada-charte-garantir-autorite-francaise-en-coalition-v1',
    'saforcada-charte-conserver-dissuasion-nationale-v1',
    'saforcada-charte-conditions-interventions-militaires-exterieures-v1',
    'saforcada-charte-preserver-renseignement-autonome-v1',
    'saforcada-charte-objectifs-resilience-politiques-critiques-defense-v1',
    'saforcada-charte-loi-programmation-defense-2028-v1',
    'saforcada-charte-armee-complete-capacites-permanentes-v1',
    'saforcada-charte-seuils-pluriannuels-stocks-defense-v1',
    'saforcada-charte-contractualiser-disponibilite-materiels-militaires-v1',
    'saforcada-charte-planifier-mobilisation-economie-defense-v1',
    'saforcada-charte-moderniser-leclerc-successeur-maitrise-francaise-v1',
    'saforcada-charte-renforcer-aviation-legere-acquerir-transport-lourd-v1',
    'saforcada-charte-renforcer-logistique-genie-et-sante-armees-v1',
    'saforcada-charte-presences-navales-permanentes-cinq-espaces-v1',
    'saforcada-charte-deux-porte-avions-quatre-pha-v1',
    'saforcada-charte-renforcer-flotte-escorte-patrouille-et-ravitaillement-v1',
    'saforcada-charte-programmer-surveillance-fonds-marins-robotique-v1',
    'saforcada-charte-renforcer-forces-permanentes-outre-mer-v1',
    'saforcada-charte-augmenter-rafale-successeur-maitrise-francaise-v1',
    'saforcada-charte-acquerir-avion-leger-appui-v1',
    'saforcada-charte-garantir-transport-strategique-lourd-v1',
    'saforcada-charte-renforcer-defense-aerienne-antimissile-v1',
    'saforcada-charte-assurer-acces-autonome-espace-et-surveillance-v1',
    'saforcada-charte-renforcer-cyberdefense-militaire-v1',
    'saforcada-charte-organiser-partage-renseignement-entre-services-v1',
    'saforcada-charte-rapport-annuel-parlement-preparation-militaire-v1',
    'branco-voie-redeployer-presence-militaire-afrique-v1',
    'branco-voie-pole-public-armement-v1',
    'branco-voie-programme-renouvellement-chars-combat-v1',
    'branco-voie-programme-helicopteres-tigre-iii-v1',
    'branco-voie-souverainete-catapulte-pang-v1',
    'branco-voie-sous-marins-propulsion-electrique-non-nucleaire-v1',
    'branco-voie-relever-objectif-fregates-premier-rang-v1',
    'branco-voie-retirer-projet-corvette-europeenne-v1',
    'branco-voie-augmenter-capacite-industrielle-drones-v1',
    'branco-voie-augmenter-flotte-avions-combat-ravitailleurs-v1',
    'branco-voie-developper-avion-guet-aerien-v1',
    'branco-voie-developper-defense-antibalistique-aquila-v1',
    'branco-voie-quitter-programmes-mgcs-scaf-v1',
    'branco-voie-plan-production-stockage-munitions-v1',
    'branco-voie-renforcer-defense-civile-incendies-v1',
    'villepin-programme-proposition-51-v1',
    'philippe-suite-production-achats-drones-tactiques-v1',
    'philippe-suite-plan-production-munitions-v1',
    'lepen-bardella-proteger-infrastructures-des-actions-hybrides-v1',
    'lepen-bardella-reponse-proportionnee-actions-hostiles-v1',
    'place-publique-renforcer-reserve-operationnelle-v1',
    'place-publique-pilotage-europeen-production-exportations-defense-v1',
    'attal-nov28-bouclier-antimissile-parapluie-nucleaire-v1',
    'philippe-nov28-fixer-un-objectif-dau-moins-18-fregates-pour-la-marine-v1',
    'lepen-outremer-base-interarmees-noumea-v1',
    'lepen-proteger-infrastructures-face-actions-hybrides-v1',
    'lepen-reponse-proportionnee-operations-hostiles-v1',
  ],
  'climat-sources-electricite': [
    'mourguy-udg-developper-eolien-et-solaire-raisonnes-v1',
    'melenchon-planifier-implantation-renouvelables-selon-territoires-v1',
    'melenchon-confier-gestion-barrages-quasi-regie-publique-v1',
    'roussel-doubler-production-electricite-v2',
    'hatchikian-plan-hydraulique-renover-tous-barrages-v1',
    'hatchikian-solaire-hydraulique-500000-installations-v1',
    'darboux-investir-solaire-eolien-hydroelectricite-2035-v1',
    'tondelier-montagne-maintenir-propriete-exploitation-publiques-barrages-v1',
    'retailleau-lr-electricite-remettre-etude-step-redenat-v1',
    'retailleau-lr-electricite-gestion-reservoirs-coordonnee-vallee-v1',
    'retailleau-lr-electricite-abroger-volet-electricite-ppe3-v1',
    'retailleau-lr-electricite-supprimer-aides-avantages-nouveau-solaire-v1',
    'retailleau-lr-electricite-restreindre-importations-pour-eviter-arrets-v1',
    'retailleau-lr-electricite-transfert-gestion-obligation-achat-renouvelable-v1',
    'saforcada-charte-planifier-energie-puissance-capacites-et-couts-v1',
    'saforcada-charte-prioriser-solaire-surfaces-deja-artificialisees-v1',
    'saforcada-charte-prioriser-raccordements-electriques-selon-interet-industriel-v1',
    'retailleau-lr-energie-production-nucleaire-400-twh-v1',
    'melenchon-livre-interdire-parcs-energetiques-coupes-rases-v1',
    'renaissance-climat-accelerer-solaire-eolien-offshore-v1',
    'renaissance-climat-delais-autorisations-solaire-eolien-v1',
    'renaissance-climat-appels-offres-stockage-reseau-v1',
    'renaissance-climat-electricite-locale-productions-parcs-v1',
    'groupe-rn-france-entreprend-reintegrer-rte-enedis-edf-v1',
    'groupe-rn-france-entreprend-electricite-contrats-approvisionnement-voisins-v1',
    'groupe-rn-france-entreprend-concessions-barrages-edf-v1',
    'groupe-rn-france-entreprend-nouvelles-stations-hydrauliques-pompage-v1',
    'groupe-rn-france-entreprend-hydrogene-nucleaire-bassins-industriels-v1',
    'place-publique-investir-reseau-stockage-electrique-v1',
  ],
  'europe-negociation-ukraine': [
    'villepin-backseat-consulter-ensemble-des-ukrainiens-en-cas-changement-territoire-v1',
    'attal-verdun-conditionner-entretien-poutine-ukraine-mandat-europeen-v1',
    'glucksmann-ecarter-nouveau-referendum-donbass-occupe-v1',
    'villepin-franceinfo-negocier-criteres-paix-avec-ukraine-v2',
    'roussel-faire-participer-france-europe-negociations-ukraine-v1',
    'villepin-chronique-defendre-cessez-feu-durable-ukraine-v1',
    'villepin-chronique-voies-adhesion-ukraine-garanties-v1',
    'villepin-chronique-nouveau-traite-helsinki-desescalade-v1',
    'ps-international-liberer-enfants-deportes-civils-ukraine-v1',
    'ecologistes-programme-appuyer-negociations-ukraine-frontieres-1991-v1',
    'ecologistes-programme-appliquer-mandats-cpi-crimes-ukraine-v1',
    'place-publique-interdire-importations-gaz-russe-v1',
    'zemmour-france-mediateur-russie-ukraine-v2',
    'melenchon-negocier-cessez-feu-retrait-russe-ukraine-v1',
    'melenchon-reconvoquer-conference-paris-osce-apres-paix-ukraine-v1',
    'patriotes-projet-porter-initiative-diplomatique-ukraine-moyen-orient-v1',
    'philippot-dialogue-russie-v1',
    'polony-aider-ukraine-negociations-v1',
    'roussel-paix-ukraine-consultations-populations-v1',
    'roussel-paix-ukraine-integrite-territoriale-v1',
    'roussel-paix-ukraine-neutralite-garanties-v1',
    'roussel-paix-ukraine-pays-tiers-pourparlers-v1',
    'dupont-aignan-relancer-un-partenariat-avec-la-russie-v1',
  ],
  'institutions-demarches-et-recours': [
    'hatchikian-reduire-procedures-internes-administration-30-v1',
    'hatchikian-service-public-departemental-unifie-v1',
    'hatchikian-guichet-physique-obligatoire-canton-v1',
    'hatchikian-interpretes-langue-signes-services-publics-v1',
    'hatchikian-defenseur-droits-mediateur-v1',
    'ps-societe-sanctionner-retards-aides-droits-non-respectes-v1',
    'villepin-chronique-simplifier-les-codes-avec-juristes-et-citoyens-v1',
    'renaissance-economie-plafonner-delais-procedures-administratives-v1',
    'renaissance-economie-creer-ministere-simplification-v1',
    'tondelier-alternative-non-numerique-opposable-v1',
    'saforcada-charte-langage-clair-et-aide-demarches-v1',
    'saforcada-charte-dossier-unique-interlocuteur-demarches-v1',
    'branco-voie-etendre-silence-vaut-acquiescement-v1',
    'branco-voie-renforcer-cada-reduire-secret-v1',
    'roussel-congres-rendre-accessibles-services-publics-physique-numerique-v1',
    'place-publique-investissements-ia-services-publics-v1',
    'lisnard-attestation-nationalite-cni-passeport-v1',
    'lisnard-silence-vaut-accord-delais-opposables-v1',
    'lisnard-interets-retards-remboursements-etat-v1',
    'lisnard-droit-erreur-avertir-premier-manquement-v1',
    'lisnard-limiter-huissier-petits-retards-v1',
    'lisnard-indemniser-erreurs-administration-v1',
    'lisnard-mediateur-dossiers-bloques-cinq-ans-v1',
  ],
  'education-financement-des-etudes': [
    'polony-places-superieur-metiers-prioritaires-v1',
    'dupont-aignan-limoges-priorite-etudiants-francais-aides-universitaires-v1',
    'ncho-repas-crous-un-euro-v1',
    'darboux-bourses-etudiants-classes-moyennes-v1',
    'darboux-manuels-et-ressources-superieur-gratuits-v1',
    'retailleau-afp-20261127-droits-inscription-1000-licence-2500-master-v1',
    'retailleau-afp-20261127-reviser-bareme-bourses-classes-moyennes-v1',
    'villepin-chronique-semestre-europeen-propose-a-bac-plus-deux-v1',
    'becht-livre-bourses-scolaires-francais-etranger-v1',
    'melenchon-programme-renforcer-lycees-agricoles-publics-zones-peu-desservies-v1',
    'ps-egalite-maintenir-bourses-etudiantes-vacances-v1',
    'renaissance-economie-remplacer-reduction-impot-frais-scolarite-pour-financer-bourses-v1',
    'glucksmann-ppj-repas-un-euro-villes-crous-peu-developpe-v1',
    'groupe-rn-france-entreprend-etudiants-salaries-complement-etat-v1',
    'dupont-aignan-cahier-credit-etudes-sortis-ecole-v1',
    'dupont-aignan-cahier-bourses-etudiants-francais-v1',
    'branco-voie-mettre-fin-aides-publiques-cours-prives-v1',
    'branco-education-universite-gratuite-v1',
    'delmur-bourses-etudiants-filiere-artistique-v1',
    'melenchon-renforcer-representation-etudiants-personnels-crous-v1',
    'retailleau-lr-bourses-excellence-ia-informatique-v1',
    'lisnard-ne-developper-bourses-sociales-merite-scolaires-v1',
    'place-publique-visas-bourses-chercheurs-menaces-v1',
    'place-publique-aide-eloignement-etudes-formations-delocalisees-v1',
    'place-publique-capital-formation-universel-v1',
    'renaissance-donner-aux-jeunes-un-capital-de-reprise-detudes-via-le-cpf-v1',
    'renaissance-fusionner-la-bourse-etudiante-et-laide-au-logement-dans-un-versement-unique-v1',
    'retailleau-developper-internats-prepas-v1',
    'zemmour-knafo-frais-etudes-etudiants-etrangers-v1',
  ],
  'climat-pilotage-transition': [
    'mikolajczak-budget-carbone-individuel-v1',
    'mikolajczak-agence-marche-carbone-v1',
    'batho-rapprocher-domicile-travail-v1',
    'melenchon-pole-bancaire-exclure-les-projets-polluants-v1',
    'melenchon-livre-associer-communes-investissements-transition-v1',
    'hatchikian-supprimer-ademe-transferer-missions-v1',
    'hatchikian-supprimer-haut-conseil-climat-v1',
    'darboux-filiers-hydrogene-renovation-captage-v1',
    'darboux-chambre-futur-v1',
    'darboux-evaluation-environnementale-politiques-v1',
    'darboux-droit-environnement-sain-v1',
    'darboux-planification-ecologique-constitution-v1',
    'ps-securites-fonds-depollution-alternatives-pfas-v1',
    'ps-securites-publier-bilan-pollution-entreprises-v1',
    'ps-securites-fonds-securite-climatique-dommages-non-assurables-v1',
    'ps-securites-fiscalite-carbone-progressive-fonds-securite-v1',
    'equinoxe-detail-majoration-revenu-carbone-v1',
    'melenchon-programme-penaliser-actifs-financiers-aggravant-climat-ecosystemes-v1',
    'villepin-synthese-contrats-etat-regions-dix-ans-adaptation-v1',
    'attal-complement-baisse-ges-moitie-dix-ans-v1',
    'tondelier-certificats-electrification-industrie-v1',
    'tondelier-sante-environnementale-impact-sante-grands-projets-v1',
    'ecologistes-creer-une-autorite-chargee-de-la-securite-industrielle-v2',
    'tondelier-sante-environnementale-inspections-amendes-icpe-v1',
    'saforcada-charte-fixer-echeance-et-evaluation-independante-mesures-ecologiques-v1',
    'saforcada-charte-verifier-alternative-avant-restriction-ecologique-durable-v1',
    'saforcada-charte-publier-indicateurs-ecologiques-emissions-importees-menages-v1',
    'branco-voie-loi-organique-planification-industrie-energie-v1',
    'branco-voie-compenser-depenses-menages-transition-v1',
    'branco-voie-durcir-limites-artificialisation-recycler-friches-v1',
    'branco-voie-supprimer-certificats-economies-energie-v1',
    'branco-voie-structures-reprise-industries-polluantes-v1',
    'branco-voie-noter-financements-ecologiques-banque-centrale-v1',
    'tondelier-livret-guichet-aides-vulnerabilite-climatique-v1',
    'villepin-programme-proposition-229-v1',
    'villepin-programme-proposition-256-v1',
    'melenchon-livre-restaurer-normes-participation-environnement-v1',
    'melenchon-livre-arreter-subventions-aux-energies-fossiles-v1',
    'renaissance-climat-budget-cop-regionales-v1',
    'renaissance-climat-contrats-transition-territoriaux-v1',
    'renaissance-climat-planification-ecologique-2030-2040-v1',
    'renaissance-climat-budget-climat-cinq-ans-v1',
    'renaissance-climat-loi-energie-climat-rectificative-v1',
    'renaissance-climat-exploration-hydrogene-natif-v1',
    'place-publique-conventions-climat-locales-v1',
    'place-publique-repertoire-aides-produits-ecologiques-v1',
    'zemmour-knafo-supprimer-ademe-v1',
  ],
  'climat-risques-naturels': [
    'melenchon-antilles-alerte-tsunami-v1',
    'melenchon-antilles-plan-ouragan-majeur-v1',
    'melenchon-mayotte-routes-mamoudzou-v1',
    'melenchon-mayotte-cables-vents-v1',
    'mikolajczak-lieux-frais-canicule-v1',
    'batho-reseaux-energie-adaptation-v1',
    'melenchon-bourget-etat-urgence-ecologique-requisitions-cata-v1',
    'philippe-produire-en-france-des-avions-de-lutte-contre-les-feux-de-foret-v1',
    'melenchon-programme-renover-infrastructures-climat-v1',
    'roussel-enqueter-bilan-canicule-2026-v1',
    'roussel-soutenir-collectivites-climatiser-lieux-publics-v1',
    'tondelier-cotisation-climatique-fonciere-catnat-v1',
    'tondelier-creer-reserve-civile-climatique-v1',
    'tondelier-inscrire-risque-incendie-documents-urbanisme-v1',
    'tondelier-programmer-exercices-incendies-zones-exposees-v1',
    'tondelier-accompagnement-reparation-apres-incendie-v1',
    'tondelier-vegetalisation-300-30-3-v1',
    'roussel-pompiers-5000-camions-feux-foret-v1',
    'roussel-pompiers-filiere-bombardiers-eau-bases-v1',
    'tondelier-montagne-commander-bombardiers-eau-v1',
    'tondelier-montagne-10000-camions-citernes-feux-foret-2030-v1',
    'tondelier-montagne-renforcer-effectifs-onf-v1',
    'tondelier-montagne-fonds-reparer-sites-apres-catastrophes-v1',
    'tondelier-montagne-abonder-fonds-barnier-vert-petites-communes-v1',
    'tondelier-montagne-inscrire-risques-glaciaires-plu-scot-v1',
    'tondelier-montagne-observatoire-des-risques-glaciaires-v1',
    'tondelier-sante-environnementale-relogement-enceinte-canicule-v1',
    'tondelier-sante-environnementale-sargasses-catastrophe-naturelle-v1',
    'saforcada-charte-tester-continuite-ecoles-hopitaux-reseaux-face-risques-v1',
    'saforcada-charte-plans-continuite-crise-par-territoire-v1',
    'branco-voie-fonds-public-assurance-risques-climatiques-v1',
    'branco-voie-interdire-construction-espaces-naturels-incendies-v1',
    'tondelier-livret-caisse-climat-conseil-regions-v1',
    'tondelier-livret-inclure-lieux-culturels-plan-adaptation-v1',
    'tondelier-livret-couvrir-annulations-culture-meteo-v1',
    'villepin-programme-proposition-214-v1',
    'villepin-programme-proposition-251-v1',
    'renaissance-climat-plans-resilience-infrastructures-2030-v1',
    'place-publique-interdire-nouvelles-grandes-surfaces-v1',
    'place-publique-garantie-universelle-assurance-climatique-v1',
    'lisnard-reviser-plans-inondation-adaptes-v1',
    'lepen-mayotte-reconstruction-indemnisation-chido-v1',
  ],
  'climat-transports-marchandises': [
    'philippe-fret-ferroviaire-20-pourcent-v1',
    'roussel-pcf-investir-ports-et-infrastructures-ferroviaires-v1',
    'hatchikian-nationaliser-fret-ferroviaire-v1',
    'melenchon-programme-raccorder-obligatoirement-plates-formes-logistiques-au-rail-v1',
    'attal-complement-electrifier-poids-lourds-v1',
    'saforcada-charte-conditionner-restrictions-circulation-transports-et-derogations-v1',
    'melenchon-axe-fret-ferroviaire-atlantique-manche-v1',
    'renaissance-climat-plan-investissement-fret-fluvial-v1',
    'renaissance-climat-ecocontribution-chargeurs-fret-v1',
    'renaissance-climat-carburants-durables-aviation-v1',
    'place-publique-connecter-ports-autoroutes-ferroviaires-v1',
  ],
  'climat-condition-animale': [
    'mourguy-udg-faire-connaitre-declaration-droits-animal-v1',
    'melenchon-programme-interdire-loisirs-cruels-animaux-v1',
    'melenchon-programme-reduire-consommation-moyenne-proteines-animales-de-moitie-v1',
    'melenchon-programme-interdire-commerce-fourrure-et-elevage-a-cette-fin-v1',
    'tondelier-soins-veterinaires-faune-brulee-v1',
    'tondelier-montagne-statut-chiens-protection-troupeaux-v1',
    'saforcada-charte-cibler-controles-pour-proteger-animaux-v1',
    'melenchon-livre-haut-commissariat-condition-animale-v1',
    'place-publique-plan-animaux-compagnie-tracabilite-v1',
    'place-publique-interdire-elevage-fourrure-europe-v1',
    'lisnard-harmoniser-ovosexage-europe-v1',
  ],
  'climat-peche-aquaculture': [
    'mourguy-udg-garder-part-nationale-gestion-peche-v1',
    'mourguy-udg-encadrer-peche-sportive-et-tourisme-de-peche-v1',
    'ncho-fonds-peche-artisanale-v1',
    'ncho-part-peche-artisanale-v1',
    'tondelier-flottes-alternatives-chalutage-v1',
    'tondelier-preserver-regles-communes-peche-v1',
    'tondelier-dispositifs-concentration-poissons-v1',
    'tondelier-strategie-alimentaire-maritime-v1',
    'tondelier-livret-repartir-acces-ressources-peche-v1',
    'tondelier-livret-orienter-aides-aquaculture-vers-regeneration-v1',
    'tondelier-livret-organiser-circuits-produits-peche-francaise-v1',
    'tondelier-livret-interdire-importations-peche-sous-normes-v1',
    'branco-voie-loi-peche-fin-chalutage-profond-v1',
    'branco-voie-restructurer-pisciculture-vivriere-v1',
    'branco-voie-financer-flottes-peche-regions-ultraperipheriques-v1',
    'melenchon-repos-biologique-zone-cotiere-peche-v1',
    'melenchon-interdire-chalutage-fonds-et-senne-demersale-v1',
    'melenchon-integrer-bien-etre-animal-politique-peche-v1',
    'melenchon-representer-artisans-comites-peches-v1',
    'melenchon-accompagner-pecheurs-fermetures-temporaires-v1',
    'melenchon-reparer-reemployer-tracer-engins-peche-v1',
    'melenchon-encadrer-marges-distribution-produits-mer-v1',
    'melenchon-lutter-peche-minotiere-pour-aquaculture-v1',
    'melenchon-aquaculture-pleine-mer-dans-parcs-emr-v1',
    'melenchon-developper-aquaculture-ecologique-marais-littoraux-v1',
    'melenchon-planifier-filiere-algues-pour-alimentation-v1',
    'place-publique-repartir-quotas-peche-artisanale-v1',
  ],
  'climat-protection-biodiversite': [
    'batho-ligne-aerienne-camargue-v1',
    'mourguy-udg-enrayer-declin-des-abeilles-v1',
    'mourguy-udg-appliquer-convention-washington-especes-menacees-v1',
    'mourguy-udg-proteger-zones-humides-urbanisation-v1',
    'villepin-porter-la-protection-forte-de-la-biodiversite-a-15-du-territoire-v1',
    'melenchon-livre-regeneration-naturelle-et-diversite-forets-v1',
    'melenchon-livre-renforcer-etude-protection-biodiversite-outre-mer-v1',
    'hatchikian-creer-fonds-biodiversite-un-milliard-v1',
    'hatchikian-deux-arbres-replantes-pour-un-abattu-v1',
    'darboux-ecocide-constitution-v1',
    'darboux-europe-biodiversite-transfrontaliere-v1',
    'tondelier-montagne-personnalite-juridique-glaciers-v1',
    'tondelier-montagne-plans-sauvegarde-interdire-travaux-degradation-v1',
    'tondelier-montagne-proteger-espaces-apres-recul-glaces-v1',
    'saforcada-charte-refuser-compensation-destruction-habitat-irremplacable-v1',
    'saforcada-charte-agir-habitats-nidification-et-eclairage-pollinisateurs-v1',
    'saforcada-charte-enqueter-trafic-especes-et-anticiper-invasives-v1',
    'saforcada-charte-gerer-chasse-peche-selon-populations-et-securite-v1',
    'saforcada-charte-organiser-par-territoire-indemnisation-dommages-predation-v1',
    'branco-voie-charte-constitutionnelle-droit-vivant-v1',
    'retailleau-lr-normes-restreindre-obligations-arbres-compensatoires-v1',
    'melenchon-ruralites-encourager-forets-couvert-continu-v1',
    'place-publique-encadrer-achats-forets-financiers-v1',
  ],
  'travail-cotisations-salaires': [
    'lisnard-exoneration-jeunes-entrepreneurs-v1',
    'polony-salaires-250-euros-nets-v1',
    'zemmour-csg-activite-v3',
    'melenchon-budget-2027-achever-exonerations-au-dessus-de-deux-smic-v1',
    'roussel-novembre-conference-hausse-generale-salaires-v1',
    'lepen-lisser-cotisations-employeurs-au-dessus-smic-v1',
    'lepen-maintenir-defiscalisation-heures-supplementaires-v1',
    'lepen-aligner-obligations-transparence-salariale-sur-seuil-europeen-v1',
    'lepen-cotisations-supplementaires-temps-partiel-sous-mi-temps-v1',
    'hatchikian-baisser-charges-pme-bas-salaires-v1',
    'hatchikian-limite-salaires-rapport-15-v1',
    'hatchikian-cotisations-independants-moins-cinq-dix-points-v1',
    'hatchikian-suspendre-cotisations-independants-en-cas-crise-v1',
    'ncho-charges-petites-entreprises-v1',
    'renaissance-economie-reformer-allegements-sociaux-exposition-concurrence-v1',
    'renaissance-economie-etendre-partage-valeur-entreprises-moins-10-salaries-v1',
    'renaissance-economie-appliquer-revalorisations-segur-petite-enfance-medicosocial-v1',
    'melenchon-plan-fonds-garantie-salaires-petite-enfance-caf-v1',
    'melenchon-plan-convoquer-negociations-salariales-etat-urgence-sociale-v1',
    'place-publique-revoir-fiscalite-travail-capital-heritage-pensions-v1',
    'tondelier-solitude-compenser-integralement-prime-segur-secteur-social-v1',
    'branco-voie-tva-sociale-non-essentiels-cotisations-v1',
    'branco-voie-supprimer-exonerations-issues-cice-v1',
    'tondelier-livret-augmenter-indemnites-stagiaires-apprentis-v1',
    'tondelier-livret-conference-partage-valeur-ajoutee-v1',
    'tondelier-livret-contribution-chomage-entreprises-interim-v1',
    'tondelier-livret-presomption-salariat-plateformes-v1',
    'tondelier-livret-relever-indemnites-licenciement-abusif-v1',
    'melenchon-feminisme-heures-complementaires-taux-majoration-v1',
    'delmur-salaire-minimum-intermittents-v1',
    'delmur-prime-risque-travailleurs-v1',
    'renaissance-climat-forfait-mobilite-entreprises-cinquante-v1',
    'groupe-rn-france-entreprend-concerter-lissage-cotisations-sociales-v1',
    'place-publique-indexer-point-indice-fonction-publique-inflation-v1',
    'retailleau-refondre-forfait-social-v2',
  ],
  'travail-representation': [
    'melenchon-programme-conference-salaires-conditions-par-branche-v1',
    'hatchikian-conseil-etat-salaries-citoyens-entreprises-publiques-v1',
    'darboux-concertation-reformes-travail-v1',
    'darboux-salaries-conseils-entreprises-v1',
    'melenchon-programme-retablir-principe-faveur-accords-collectifs-v1',
    'villepin-synthese-retablir-chsct-delegues-personnel-v1',
    'villepin-synthese-reformer-financement-organisations-syndicales-v1',
    'tondelier-solitude-charte-teletravail-demande-des-salaries-v1',
    'retailleau-lr-code-autoriser-application-unilaterale-accord-branche-v1',
    'retailleau-lr-code-proces-verbal-apres-negociation-infructueuse-v1',
    'retailleau-lr-code-convention-branche-commune-dans-groupe-v1',
    'retailleau-lr-code-accord-collectif-contrat-individuel-v1',
    'saforcada-charte-etendre-participation-economique-travailleurs-handicapes-v1',
    'branco-voie-salaries-conseils-administration-v1',
    'branco-voie-syndicalisation-obligatoire-fin-attributions-cse-v1',
    'branco-voie-branches-filieres-cotisation-unique-v1',
    'tondelier-livret-financer-adherer-syndicats-v1',
    'tondelier-livret-ecouter-salaries-prevention-risques-v1',
    'tondelier-livret-renforcer-representation-salaries-conseils-v1',
    'tondelier-livret-commission-environnement-obligatoire-250-v1',
    'tondelier-livret-accord-climat-bilan-carbone-500-v1',
    'tondelier-livret-moyens-cse-transition-ecologique-v1',
    'groupe-rn-france-entreprend-faciliter-nouveaux-syndicats-candidatures-libres-v1',
    'groupe-rn-france-entreprend-controle-financier-syndicats-regles-partis-v1',
    'place-publique-administrateurs-salaries-des-100-v2',
    'place-publique-cheque-syndical-v1',
    'place-publique-priorite-accords-branche-v2',
    'retailleau-ouvrir-conclusion-accords-cse-referendum-v1',
    'zemmour-knafo-fin-subventions-syndicats-v1',
  ],
  'travail-acces-emploi': [
    'mourguy-udg-reorienter-aides-etat-emplois-services-v1',
    'dupont-aignan-20261112-relocaliser-un-million-emplois-creer-un-autre-v1',
    'place-publique-guichets-uniques-jeunesse-accompagnement-v1',
    'lisnard-remplacer-cdi-cdd-par-contrat-unique-a-droits-progressifs-v2',
    'retailleau-lr-associer-regions-unedic-organiser-accompagnement-france-travail-v1',
    'dupont-aignan-limoges-exonerer-cotisations-premier-emploi-v1',
    'attal-video-exonerations-jeunes-seniors-v1',
    'retailleau-lci-concurrence-accompagnement-demandeurs-emploi-v1',
    'hatchikian-plan-500000-emplois-productifs-v1',
    'hatchikian-fusionner-france-travail-missions-locales-v1',
    'ncho-emploi-jeunes-outre-mer-v1',
    'darboux-creer-500000-emplois-verts-2030-v1',
    'darboux-insertion-jeunes-entreprises-associations-v1',
    'roussel-creer-200000-emplois-services-publics-industrie-v1',
    'villepin-chronique-emplois-garantis-extinction-niches-v1',
    'ps-egalite-controler-obligation-emploi-handicap-v1',
    'ps-egalite-poles-accompagnement-handicap-france-travail-v1',
    'retailleau-2026-baisser-charges-premiere-embauche-v1',
    'saforcada-charte-garantir-gain-net-apres-reprise-emploi-v1',
    'saforcada-charte-financer-adaptations-et-passerelles-emploi-handicap-v1',
    'branco-voie-service-public-emploi-formation-v1',
    'tondelier-livret-index-senior-obligation-resultat-v1',
    'tondelier-livret-perenniser-financements-insertion-economique-v1',
    'delmur-insertion-grande-precarite-v1',
    'groupe-rn-france-entreprend-priorite-nationale-recrutements-competence-egale-v1',
    'place-publique-cdi-insertion-harmonise-v1',
    'place-publique-guichet-territorial-france-travail-v2',
    'zemmour-knafo-retirer-mission-placement-france-travail-v2',
  ],
  'institutions-competences-territoires': [
    'philippot-supprimer-intercommunalites-v1',
    'philippot-permis-construire-communes-v1',
    'lepen-rendre-adhesion-intercommunale-facultative-v3',
    'lepen-clarifier-competences-locales-place-commune-v1',
    'attal-big-bang-territorial-v1',
    'retailleau-transferer-missions-ademe-regions-v1',
    'place-publique-adopter-loi-clarification-competences-decentralisation-v1',
    'philippe-nov29-decentraliser-competences-logement-v1',
    'melenchon-livre-creer-ecoregions-pour-planification-v1',
    'melenchon-livre-viser-services-publics-15-30-minutes-v1',
    'glucksmann-laisser-collectivites-simplifier-application-normes-v1',
    'zemmour-rendre-intercommunalites-facultatives-v1',
    'hatchikian-supprimer-niveau-regional-administratif-v1',
    'hatchikian-reduire-30-intercommunalites-syndicats-mixtes-v1',
    'hatchikian-regrouper-ddt-dreal-ars-direction-departementale-v1',
    'hatchikian-prefet-coordinateur-unique-v1',
    'hatchikian-supprimer-tutelle-prefectorale-communes-v1',
    'hatchikian-supprimer-elus-intercommunaux-non-elus-au-suffrage-direct-v1',
    'darboux-transferer-competences-education-sante-logement-transports-v1',
    'darboux-droit-experimentation-legislative-regions-v1',
    'darboux-subsidiarite-constitution-v1',
    'darboux-departements-coordonner-sante-solidarite-v1',
    'darboux-pouvoir-legislatif-regions-v1',
    'darboux-budgets-participatifs-locaux-obligatoires-v1',
    'ps-societe-etendre-pouvoir-reglementaire-executifs-locaux-v1',
    'equinoxe-detail-conventions-libres-communes-v1',
    'equinoxe-detail-chambre-communes-pays-v1',
    'villepin-synthese-encourager-regroupement-trois-mille-communes-v1',
    'villepin-synthese-conseils-ministres-regions-quinze-jours-v1',
    'pic-former-cercles-deliberatifs-communes-v1',
    'equinoxe-campagne-expertise-technique-petites-collectivites-v1',
    'equinoxe-campagne-renforcer-experimentation-collectivites-v1',
    'dupont-aignan-salon-limiter-creation-collectivites-statut-particulier-v1',
    'dupont-aignan-salon-deplacer-administrations-hors-metropoles-v1',
    'branco-voie-soumettre-conflits-communes-etat-referendums-locaux-v1',
    'tondelier-autonomie-reglementaire-fiscale-collectivites-v1',
    'tondelier-comites-littoraux-locaux-v1',
    'saforcada-charte-confier-pilotage-solidarite-proximite-departements-v1',
    'egger-deleguer-competences-etat-a-la-demande-des-collectivites-v1',
    'egger-convention-delegation-territoriale-examen-et-decret-un-an-v1',
    'egger-permettre-communes-determiner-leurs-regles-electorales-v1',
    'ecologistes-programme-clarifier-competences-territoriales-v1',
    'saforcada-charte-confier-solidarites-et-ingenierie-departements-v1',
    'saforcada-charte-recentrer-regions-sur-planification-investissements-v1',
    'saforcada-charte-renforcer-derogations-prefectorales-encadrees-v1',
    'saforcada-charte-diagnostics-departementaux-besoins-jeunesses-v1',
    'saforcada-charte-confier-coordination-handicap-departements-v1',
    'branco-voie-retirer-competences-culture-regions-departements-v1',
    'branco-voie-commissaires-republique-maisons-peuple-departements-v1',
    'branco-voie-tutelle-paris-urbanisme-et-scrutin-v1',
    'villepin-programme-proposition-249-v1',
    'villepin-programme-proposition-254-v1',
    'villepin-programme-proposition-255-v1',
    'melenchon-ruralites-departement-organisateur-services-publics-v1',
    'delmur-simplifier-relations-collectivites-v1',
    'lisnard-ne-transferer-missions-services-deconcentres-provinces-v1',
    'place-publique-elire-conseils-communautaires-suffrage-direct-v1',
    'zemmour-fusionner-departements-regions-provinces-v1',
    'zemmour-knafo-supprimer-cese-ceser-v1',
  ],
  'institutions-conseil-prive-etat': [
    'pic-cabinets-conseil-conflits-interets-trois-ans-v1',
    'saforcada-charte-encadrer-recours-cabinets-conseil-v1',
    'place-publique-encadrer-externalisation-etat-cabinets-conseil-v1',
  ],
  'social-handicap-et-autonomie': [
    'mourguy-udg-service-public-maintien-domicile-personnes-agees-v1',
    'mourguy-udg-toilettes-accessibles-lieux-publics-neufs-renoves-v1',
    'mourguy-udg-remunerer-aidants-quittant-travail-v2',
    'dupont-aignan-programme-creer-guichet-prefectoral-adaptation-logement-v1',
    'dupont-aignan-programme-prevenir-aggravation-perte-autonomie-domicile-v1',
    'dupont-aignan-programme-garantir-solution-accueil-ehpad-v1',
    'dupont-aignan-programme-plafonner-depenses-hebergement-autonomie-foyer-fiscal-v1',
    'dupont-aignan-programme-aide-hebergement-personnes-agees-hors-ash-v1',
    'dupont-aignan-programme-bouclier-autonomie-sejours-ehpad-quatre-ans-v1',
    'dupont-aignan-programme-etendre-dons-jours-repos-proches-aidants-v1',
    'roussel-pcf-creer-service-public-aide-domicile-et-autonomie-v1',
    'roussel-pcf-associer-familles-professionnels-gouvernance-autonomie-v1',
    'melenchon-livre-creer-service-public-dependance-personnes-agees-v1',
    'melenchon-livre-aah-au-niveau-du-smic-v1',
    'melenchon-livre-desinstitutionnalisation-gestion-handicap-v1',
    'roussel-pcf-rembourser-dette-etat-autonomie-departements-v1',
    'hatchikian-gratuit-hebergement-ehpad-v1',
    'hatchikian-recruter-286000-ehpad-v1',
    'hatchikian-interdire-dividendes-ehpad-fonds-publics-v1',
    'hatchikian-supprimer-ticket-moderateur-dependance-ehpad-v1',
    'hatchikian-inspection-nationale-dignite-aines-v1',
    'hatchikian-salaires-ehpad-15-trois-ans-v1',
    'hatchikian-former-personnel-ehpad-bientraitance-v1',
    'hatchikian-visites-ehpad-sept-jours-v1',
    'hatchikian-notation-annuelle-ehpad-familles-v1',
    'ncho-ehpad-publics-v1',
    'ps-securites-inclure-aide-seniors-missions-poste-v1',
    'ps-securites-financer-colocations-seniors-intermediation-v1',
    'ps-securites-etendre-ma-prime-adapt-logements-prives-sociaux-v1',
    'ps-securites-prescription-aides-techniques-ergotherapeutes-v1',
    'ps-securites-maisons-departementales-guichet-autonomie-v1',
    'ps-securites-tarif-socle-aide-domicile-et-reste-a-charge-v1',
    'ps-securites-places-accueil-temporaire-ehpad-repit-v1',
    'ps-securites-moduler-tarifs-ehpad-selon-revenus-v1',
    'ps-securites-statut-proche-aidant-droits-travail-repit-v1',
    'ps-egalite-aah-seuil-pauvrete-18-ans-v1',
    'ps-egalite-rendre-accueil-perinatal-accessible-handicap-v1',
    'renaissance-economie-aider-employeurs-financer-garde-et-autonomie-salaries-aidants-v1',
    'philippe-garantir-accompagnement-handicap-proximite-tous-ages-v1',
    'tondelier-handicap-conseils-voix-deliberative-v1',
    'saforcada-charte-evaluer-handicaps-invisibles-et-rendre-effectifs-droits-durables-v1',
    'saforcada-charte-repere-precoce-handicap-interlocuteur-famille-v1',
    'saforcada-charte-coordonner-transition-vers-age-adulte-handicap-v1',
    'saforcada-charte-developper-repit-et-conges-aidants-v1',
    'saforcada-charte-simplifier-financement-adaptation-logement-handicap-v1',
    'saforcada-charte-etudier-aide-ciblee-reste-a-vivre-handicap-lourd-v1',
    'saforcada-charte-garantir-continuite-accompagnement-indisponibilite-aidant-v1',
    'saforcada-charte-amenager-consultations-handicap-v1',
    'dupont-aignan-cahier-revaloriser-aah-cent-euros-v1',
    'dupont-aignan-cahier-tva-adaptation-logement-age-v1',
    'branco-voie-fusion-branches-baremes-dependance-v1',
    'branco-voie-favoriser-logement-intergenerationnel-dependance-v1',
    'branco-voie-financer-centres-ressources-autisme-v1',
    'branco-voie-commissions-quinquennales-controle-affections-v1',
    'roussel-secu-integrer-autonomie-assurance-maladie-v1',
    'villepin-programme-proposition-130-v1',
    'villepin-programme-proposition-139-v1',
    'melenchon-livre-reseau-public-maisons-retraite-tarifs-harmonises-v1',
    'melenchon-livre-ouvrir-places-ehpad-publics-v1',
    'delmur-aidants-handicap-emploi-demarches-v1',
    'delmur-aidants-remuneration-minimale-v1',
    'delmur-maisons-solidarite-grand-age-v1',
    'delmur-prise-en-charge-travaux-domicile-handicap-v1',
    'place-publique-coordonner-reperage-et-aide-domicile-personnes-agees-fragiles-v1',
    'place-publique-rendre-processus-electoraux-accessibles-handicap-v1',
    'place-publique-inclure-toutes-formes-handicap-accessibilite-transports-v1',
    'place-publique-retablir-accessibilite-universelle-logements-neufs-v1',
    'place-publique-indemnisation-aidants-familiaux-activite-reduite-v1',
    'renaissance-inclure-une-garantie-dependance-dans-les-contrats-de-complementaire-sante-r-v1',
    'lisnard-mdph-droit-permanent-handicap-definitif-v1',
    'lisnard-demarches-mairie-handicap-a-domicile-v1',
    'retailleau-avancer-credit-impot-adapter-logement-vieillissement-v1',
    'groupe-rn-aah-seuil-pauvrete-v1',
    'groupe-rn-conge-proche-aidant-v1',
  ],
  'social-droits-familles-enfants': [
    'philippe-social-1-v4',
    'lepen-conditionner-certaines-aides-cinq-ans-travail-temps-plein-v1',
    'villepin-renforcer-statut-parent-isole-v1',
    'glucksmann-creer-statut-familles-monoparentales-garde-et-pensions-v1',
    'lepen-reserver-allocations-familiales-citoyens-francais-v1',
    'lepen-lcp-maintenir-mariage-pour-tous-v1',
    'hatchikian-auditer-ase-creer-corps-enqueteurs-independants-v1',
    'hatchikian-ase-placement-exceptionnel-v1',
    'hatchikian-ase-familles-dabord-v1',
    'hatchikian-ase-jury-independant-v1',
    'hatchikian-ase-fin-financement-foyers-lucratifs-v1',
    'hatchikian-ase-haute-autorite-enfance-v1',
    'hatchikian-ase-videosurveillance-foyers-v1',
    'hatchikian-ase-casier-encadrants-v1',
    'hatchikian-ase-avocat-enfant-place-v1',
    'hatchikian-soutien-victimes-pedocriminalite-v1',
    'hatchikian-allocations-premier-enfant-130-v1',
    'hatchikian-supprimer-cheques-vacances-caf-loisirs-v1',
    'ncho-refondre-aide-sociale-enfance-v1',
    'darboux-renforcer-allocations-familiales-v1',
    'darboux-ameliorer-conges-parentaux-v1',
    'darboux-aide-parentalite-zones-delinquance-juvenile-v1',
    'ps-egalite-eloigner-auteur-violences-intrafamiliales-v1',
    'ps-egalite-sanctionner-violences-psychologiques-enfants-v1',
    'ps-egalite-protection-familiale-renforcee-residentielle-v1',
    'ps-egalite-former-reperage-violences-parole-enfants-v1',
    'ps-egalite-delit-inceste-enfants-v1',
    'ps-egalite-supprimer-obligation-alimentaire-parents-auteurs-v1',
    'melenchon-plan-responsabilite-parentale-terme-juridique-v1',
    'melenchon-plan-reformer-caf-financement-creches-fin-course-remplissage-v1',
    'melenchon-plan-viser-cinq-jeunes-enfants-ages-melanges-par-adulte-v1',
    'melenchon-plan-centres-loisirs-sejours-vacances-gratuits-v1',
    'tondelier-former-accueil-familial-protection-enfance-v1',
    'patriotes-projet-renforcer-police-justice-protection-enfants-v1',
    'tondelier-livret-etendre-attestation-honorabilite-contacts-enfants-v1',
    'tondelier-livret-creer-maisons-familles-mille-jours-v1',
    'tondelier-livret-accompagner-sortants-ase-jusqua-25-ans-v1',
    'tondelier-livret-perenniser-financement-119-v1',
    'tondelier-livret-fonds-perequation-protection-enfance-departements-v1',
    'tondelier-livret-fixer-taux-minimum-encadrement-protection-enfance-v1',
    'retailleau-campagne-interdiction-definitive-activite-contact-enfants-v1',
    'retailleau-campagne-former-annuellement-adultes-reperage-violences-v1',
    'retailleau-campagne-referent-protection-enfance-structure-v1',
    'retailleau-campagne-eviter-face-a-face-isole-enfant-adulte-v1',
    'saforcada-charte-associer-parents-decisions-services-publics-v1',
    'saforcada-charte-evaluer-effet-reformes-natalite-v1',
    'saforcada-charte-soutien-parental-usages-numeriques-v1',
    'saforcada-charte-stabiliser-placement-fratries-et-proches-v1',
    'saforcada-charte-evaluation-annuelle-politique-familiale-v1',
    'dupont-aignan-cahier-conge-parental-optionnel-360-jours-v1',
    'branco-voie-municipaliser-aides-loisirs-familles-v1',
    'branco-voie-avocat-enfant-place-mesure-educative-v1',
    'branco-voie-publier-decrets-application-protection-enfance-v1',
    'branco-voie-renforcer-intervention-familiale-alternative-placement-v1',
    'branco-voie-fixer-taux-maximal-encadrement-enfants-proteges-v1',
    'branco-voie-controler-ase-par-igas-et-controleur-prisons-v1',
    'branco-voie-guide-unique-protection-enfance-v1',
    'branco-voie-fusionner-institutions-et-structures-accueil-enfance-v1',
    'branco-voie-informer-traitement-signalement-parquets-v1',
    'branco-voie-pjj-enquetes-rapides-accueillants-enfants-v1',
    'branco-voie-supprimer-projet-pour-enfant-v1',
    'branco-voie-autoriser-et-controler-acces-metiers-enfance-v1',
    'roussel-secu-allocation-des-premier-enfant-v1',
    'roussel-secu-gestion-locale-fonds-caf-v1',
    'tondelier-livret-proteger-enfants-tournages-culture-v1',
    'retailleau-lr-famille-autoriser-suspension-revenu-familial-justice-v1',
    'retailleau-lr-famille-verser-revenu-familial-dgfip-v1',
    'melenchon-livre-office-autonomie-jeunes-v1',
    'delmur-protection-financiere-conjoint-victime-v1',
    'delmur-enfance-demande-rendez-vous-assistante-sociale-juge-v1',
    'place-publique-autodetermination-genre-parcours-transition-v1',
    'renaissance-regalien-recentraliser-aide-sociale-enfance-v1',
    'retailleau-lr-conseils-droits-familles-communes-5000-v1',
    'retailleau-lr-autorisation-microcreche-entreprise-six-mois-v1',
    'lisnard-ne-investir-structures-accueil-enfants-v1',
    'place-publique-controle-independant-departements-protection-enfance-v1',
    'place-publique-fonds-publics-protection-enfance-sans-lucrativite-v1',
    'renaissance-elargir-les-ordonnances-de-protection-aux-enfants-victimes-de-violences-fam-v1',
    'lepen-renforcer-contradictoire-placement-enfants-v1',
    'lepen-reduire-changements-enfants-places-v1',
  ],
  'securite-police-et-controle': [
    'lisnard-reserves-zones-defense-v1',
    'mourguy-udg-proteger-hopitaux-publics-moyens-etat-v1',
    'villepin-backseat-confier-les-inspections-police-au-conseil-etat-v1',
    'roussel-programme-creer-direction-police-proximite-v1',
    'lepen-outremer-lutter-narcotrafic-v1',
    'zemmour-presomption-legitime-defense-policiers-v1',
    'melenchon-livre-mettre-en-place-recepisse-controle-identite-v1',
    'villepin-deployer-strategie-conseils-locaux-securite-v1',
    'glucksmann-retablir-police-de-proximite-dans-quartiers-v1',
    'roussel-reformer-formation-maintien-ordre-v1',
    'roussel-eviter-flashballs-grenades-contre-mineurs-v1',
    'darboux-forces-securite-repartition-territoriale-v1',
    'ps-securites-maintien-ordre-desescalade-libertes-v1',
    'ps-securites-modifier-loi-usage-armes-refus-obtemperer-v1',
    'ps-securites-revoir-indemnites-policiers-gendarmes-v1',
    'roussel-enquete-parlementaire-maintien-ordre-manifestations-automne-2026-v1',
    'equinoxe-campagne-revoir-doctrine-maintien-ordre-v1',
    'equinoxe-campagne-independance-igpn-enquetes-v1',
    'equinoxe-campagne-cameras-pietons-rio-sanctions-v1',
    'equinoxe-campagne-suivi-psychologique-usage-arme-v1',
    'equinoxe-campagne-protection-fonctionnelle-police-v1',
    'equinoxe-campagne-recrutement-formation-police-fin-contrats-v1',
    'tondelier-recepisse-controle-identite-v1',
    'saforcada-charte-controler-proportionnalite-et-documenter-contrainte-publique-v1',
    'saforcada-charte-rendre-regles-maintien-ordre-et-sommations-accessibles-v1',
    'saforcada-charte-confier-enquete-sur-signalements-graves-agents-a-instance-independante-v1',
    'saforcada-charte-prioriser-enquete-et-presence-des-forces-sur-le-terrain-v1',
    'patriotes-projet-recentrer-activite-police-v1',
    'saforcada-charte-tenir-cartographie-unique-frontieres-v1',
    'saforcada-charte-chaine-unique-controle-frontieres-v1',
    'branco-voie-transferer-effectifs-dgsi-police-judiciaire-v1',
    'branco-voie-rattacher-dnpj-garde-sceaux-v1',
    'branco-voie-declarations-interets-magistrats-forces-securite-v1',
    'branco-voie-recreer-corps-investigation-police-v1',
    'branco-voie-administratifs-et-retranscription-ia-police-v1',
    'branco-voie-allonger-formation-police-departementale-v1',
    'branco-voie-presence-policiere-points-fixes-v1',
    'branco-voie-rattacher-gendarmerie-defense-renover-casernes-v1',
    'branco-voie-revoir-protection-personnalites-v1',
    'branco-voie-contraventionnaliser-outrage-preuve-materielle-v1',
    'branco-voie-remplacer-bac-police-proximite-v1',
    'branco-voie-evaluation-police-fin-primes-performance-v1',
    'branco-voie-reformer-syndicalisme-police-v1',
    'branco-voie-inspection-independante-forces-ordre-v1',
    'branco-voie-maintien-ordre-unites-specialisees-v1',
    'branco-voie-recepisse-controle-identite-matricule-v1',
    'branco-voie-dissoudre-brav-m-v1',
    'branco-voie-doubler-douaniers-objectifs-controles-v1',
    'branco-voie-saisine-citoyenne-deontologie-police-v1',
    'branco-voie-immobilier-police-conditions-garde-v1',
    'branco-voie-radars-mobiles-accidentologie-v1',
    'branco-voie-comite-poursuites-violences-politiques-v1',
    'branco-voie-rattacher-dgse-quai-orsay-v1',
    'melenchon-livre-interdire-armes-intermediaires-maintien-ordre-v1',
    'melenchon-ruralites-ouvrir-brigades-gendarmerie-rurale-v1',
    'delmur-patrouilles-nocturnes-v1',
    'place-publique-supprimer-echelon-zonal-police-nationale-v1',
    'place-publique-reduire-charge-administrative-policiers-gendarmes-v1',
    'place-publique-lancer-plan-national-securite-routiere-priorites-v1',
    'place-publique-revoir-doctrine-francaise-maintien-ordre-v1',
    'place-publique-generaliser-recepisses-controle-identite-v1',
    'renaissance-regalien-recherche-technologique-securite-v1',
    'renaissance-regalien-patrouilles-de-proximite-v1',
    'renaissance-regalien-equipement-polices-municipales-fipd-v1',
    'renaissance-regalien-filiere-police-municipale-v1',
    'renaissance-regalien-application-securite-privee-v1',
    'renaissance-regalien-plans-locaux-cambriolages-v1',
    'philippe-suite-associer-elus-preparation-manifestations-v1',
    'rn-bardella-interdire-manifestation-personnes-dangereuses-v1',
    'lisnard-ne-plan-police-nationale-dix-ans-v1',
    'lisnard-ne-secretariat-etat-securite-interieure-v1',
    'place-publique-equipes-mobiles-prevention-delinquance-v1',
    'renaissance-employer-en-priorite-les-reservistes-de-police-et-de-gendarmerie-pour-les-p-v1',
    'renaissance-elargir-les-competences-judiciaires-des-polices-municipales-v1',
    'renaissance-faire-de-la-police-municipale-la-regle-au-dela-de-10-000-habitants-v1',
    'renaissance-fixer-un-equipement-minimal-pour-les-polices-municipales-selon-la-taille-de-v1',
    'renaissance-creer-une-ecole-nationale-des-policiers-municipaux-avec-des-antennes-region-v1',
    'renaissance-encourager-les-polices-municipales-et-les-centres-de-surveillance-intercomm-v1',
    'renaissance-etendre-les-permanences-et-brigades-mobiles-de-gendarmerie-dans-les-village-v1',
    'lisnard-revaloriser-financierement-enqueteurs-v1',
    'lisnard-confier-taches-administratives-police-civils-v1',
    'lepen-police-municipale-trafic-tabac-v1',
  ],
  'securite-cannabis': [
    'place-publique-convention-citoyenne-politique-drogues-v1',
    'bonnal-refus-assouplissement-cannabis-v1',
    'ecologistes-autoriser-et-encadrer-la-chaine-de-production-et-de-vente-du-cannabis-v1',
    'melenchon-sante-cannabis-v1',
    'philippe-maintenir-interdiction-cannabis-et-moduler-amendes-v1',
    'tinland-cannabis-therapeutique-v1',
  ],
  'securite-detention-et-peines': [
    'lisnard-lyon-peines-planchers-agressions-v1',
    'polony-prison-ferme-premiere-condamnation-v1',
    'mourguy-udg-revoir-bareme-prison-ferme-sursis-v1',
    'riner-construire-places-prison-v4',
    'lepen-executer-peines-prononcees-sans-delai-v1',
    'zemmour-fin-amenagements-peine-v1',
    'zemmour-supprimer-juge-application-peines-v1',
    'philippe-aligner-execution-peines-grands-trafiquants-regime-terrorisme-v1',
    'lisnard-figaro-faire-contribuer-certains-condamnes-aux-couts-de-detention-v1',
    'retailleau-creer-quarante-mille-places-prison-v1',
    'lisnard-nov29-cumuler-peines-crimes-graves-v1',
    'lisnard-nov29-perpetuite-reelle-saint-raphael-v1',
    'hatchikian-retablir-crime-haute-trahison-pour-dirigeants-v1',
    'hatchikian-ecarter-amenagements-peine-condamnes-etat-v1',
    'hatchikian-remboursement-fonds-detournes-condition-liberation-v1',
    'hatchikian-referendum-peine-mort-crimes-pedocriminels-v1',
    'hatchikian-peines-minimales-pedocriminalite-v1',
    'darboux-alternatives-prison-infractions-mineures-v1',
    'equinoxe-campagne-travail-interet-general-reparation-casse-v1',
    'branco-voie-aligner-criteres-detention-provisoire-delits-v1',
    'patriotes-projet-sanctionner-premiere-infraction-v1',
    'patriotes-projet-expulser-detenus-etrangers-v1',
    'lisnard-ne-securite-sanction-premiere-infraction-v1',
    'branco-voie-indignite-nationale-dix-ans-v1',
    'branco-voie-executer-peines-courtes-separer-condamnation-peine-v1',
    'branco-voie-supprimer-retention-surete-v1',
    'branco-voie-simplifier-reductions-peine-v1',
    'branco-voie-adopter-plan-cellules-collectives-v1',
    'branco-voie-augmenter-credits-centres-instruction-penitentiaire-v1',
    'branco-voie-verifier-detentions-provisoires-visites-trimestrielles-v1',
    'branco-voie-amnistie-et-commission-reparation-v1',
    'branco-voie-retablir-grace-collective-v1',
    'delmur-sursis-infractions-graves-v1',
    'delmur-peine-mort-crimes-cites-programme-v1',
    'place-publique-adapter-peines-et-renover-prisons-contre-surpopulation-v1',
    'renaissance-regalien-saisies-recouvrement-amendes-v1',
    'renaissance-regalien-quatre-familles-peines-v1',
    'renaissance-regalien-liberation-contrainte-multirecidive-v1',
    'rn-bardella-sanctionner-participation-attroupement-violent-v1',
    'lisnard-ne-partenariats-collectivites-execution-petites-peines-v1',
    'place-publique-developper-justice-restaurative-tig-v1',
    'attal-nov28-supprimer-juge-application-peines-v1',
    'attal-nov28-suppression-juge-application-peines-v1',
    'renaissance-executer-les-travaux-dinteret-general-dans-un-delai-maximal-de-trois-mois-v1',
    'renaissance-privilegier-la-detention-a-domicile-pour-certaines-premieres-condamnations-v1',
    'retailleau-supprimer-fonction-juge-application-peines-v1',
    'retailleau-supprimer-amenagements-automatiques-prison-v1',
  ],
  'institutions-services-outre-mer': [
    'lepen-octroi-mer-importations-concurrentes-v1',
    'lepen-reunion-terrains-publics-logement-industrie-v1',
    'lepen-adapter-normes-europeennes-regions-ultraperipheriques-v1',
    'melenchon-outre-mer-plan-investissement-v1',
    'melenchon-martinique-octroi-de-mer-v1',
    'melenchon-outre-mer-distribution-plafond-v1',
    'melenchon-outre-mer-coefficient-hopitaux-v1',
    'melenchon-antilles-sargasses-collecte-large-v1',
    'melenchon-martinique-piste-aeroport-aime-cesaire-v1',
    'melenchon-antilles-alerte-tsunami-v1',
    'melenchon-antilles-plan-ouragan-majeur-v1',
    'melenchon-guyane-classes-primaire-v1',
    'melenchon-guyane-foncier-collectivite-peuples-autochtones-v1',
    'melenchon-mayotte-deuxieme-hopital-v1',
    'melenchon-mayotte-aide-medicale-etat-v1',
    'melenchon-mayotte-routes-mamoudzou-v1',
    'melenchon-mayotte-cables-vents-v1',
    'melenchon-mayotte-reboisement-eau-v1',
    'melenchon-reunion-reprise-usines-sucre-v1',
    'lepen-mayotte-hopital-pediatrique-v1',
    'lepen-mayotte-loger-personnel-hopital-v1',
    'lisnard-outre-mer-normes-materiaux-voisins-v1',
    'lepen-mayotte-dotation-eau-v1',
    'lepen-mayotte-normes-exportation-dechets-v1',
    'lepen-mayotte-second-pole-hospitalier-v2',
    'lepen-mayotte-fideliser-soignants-v1',
    'lepen-mayotte-commission-ocean-indien-v1',
    'melenchon-martinique-controle-prix-habitants-v1',
    'melenchon-martinique-debouches-commande-publique-v1',
    'melenchon-martinique-geothermie-energies-marines-v1',
    'lepen-mayotte-entretien-canalisations-v1',
    'lepen-mayotte-dessalement-usine-supplementaire-v1',
    'lepen-mayotte-distribution-eau-bouteilles-v1',
    'lepen-mayotte-traitement-dechets-v1',
    'lepen-outremer-budget-annuel-cinq-ans-v1',
    'polony-eau-potable-outre-mer-2032-v1',
    'lepen-outremer-plan-eau-infrastructures-v1',
    'melenchon-livre-plan-pluriannuel-services-publics-outre-mer-v1',
    'ncho-monopoles-commerciaux-outre-mer-v1',
    'darboux-investir-pour-transition-institutionnelle-outre-mer-v1',
    'darboux-outre-mer-financer-infrastructures-apres-independance-v1',
    'ps-securites-reconnaitre-sargasses-catastrophe-naturelle-v1',
    'ps-societe-converger-prestations-sociales-mayotte-v1',
    'becht-livre-ports-aeroports-recherche-outre-mer-v1',
    'tondelier-fonds-echanges-artistiques-outremer-v1',
    'patriotes-projet-outre-mer-lutter-monopoles-distribution-v1',
    'patriotes-projet-outre-mer-circuits-courts-production-locale-v1',
    'tondelier-sante-reproductive-rattrapage-outremer-reproductif-v1',
    'retailleau-lr-electricite-micro-step-stockage-outremer-v1',
    'patriotes-projet-reviser-fiscalite-outre-mer-mena-entreprises-v1',
    'saforcada-charte-programmes-locaux-formation-et-mobilite-jeunesses-outre-mer-v1',
    'branco-voie-ecoles-forces-securite-outre-mer-v1',
    'branco-voie-decentraliser-services-regaliens-outre-mer-v1',
    'delmur-acces-services-publics-outre-mer-v1',
    'delmur-drom-vie-chere-v1',
    'place-publique-combattre-concentrations-outremer-via-concurrence-v1',
    'place-publique-renforcer-infrastructures-et-abris-contre-catastrophes-outremer-v1',
    'rn-rouge-forum-annuel-ptom-v1',
    'place-publique-flecher-octroi-mer-investissement-local-v1',
    'lepen-outremer-aller-retour-hexagone-v2',
    'lepen-outremer-conseil-interministeriel-v1',
    'lepen-outremer-ministere-domaine-maritime-v1',
    'lepen-outremer-majorer-effort-etat-v1',
  ],
  'education-vie-scolaire': [
    'mourguy-udg-service-public-pedopsychiatrie-entree-maternelle-v1',
    'riner-reinvestir-infrastructures-scolaires-v1',
    'melenchon-livre-mettre-fin-experimentation-uniforme-v1',
    'melenchon-livre-renforcer-vie-scolaire-sante-v1',
    'melenchon-livre-adapter-bati-scolaire-aux-risques-v1',
    'hatchikian-encadrer-partenariats-ecoles-laboratoires-v1',
    'hatchikian-interdire-transferts-imposes-eleves-v1',
    'hatchikian-sanctions-pressions-ideologiques-ecole-v1',
    'hatchikian-protection-enseignants-agresses-v1',
    'hatchikian-service-ecoute-parents-education-v1',
    'ncho-renovation-audit-ecoles-v1',
    'ncho-equipes-ecoute-harcelement-v1',
    'ncho-moratoire-fermetures-classes-v1',
    'darboux-ecole-gratuite-fournitures-activites-v1',
    'roussel-remplacer-professeurs-absents-24h-v1',
    'villepin-chronique-responsabilites-assumees-eleves-v1',
    'villepin-chronique-semestre-civique-quinze-ans-v1',
    'villepin-chronique-equipes-contre-harcelement-scolaire-v1',
    'villepin-chronique-formation-violences-intrafamiliales-a-l-ecole-v1',
    'villepin-chronique-signal-educ-independant-v1',
    'villepin-chronique-registre-violences-mineurs-v1',
    'villepin-chronique-expertise-levee-interdiction-exercice-v1',
    'villepin-chronique-statut-minimal-periscolaire-v1',
    'becht-chapitre-7-education-vie-collective-non-violence-v1',
    'becht-chapitre-7-ecoles-proprete-classes-v1',
    'equinoxe-campagne-renover-sanitaire-bati-scolaire-guichet-v1',
    'equinoxe-campagne-harmoniser-moyens-lycees-v1',
    'equinoxe-campagne-recruter-former-assistants-education-v1',
    'equinoxe-campagne-mediation-education-decrochage-v1',
    'tondelier-formation-diplome-periscolaire-v1',
    'tondelier-solitude-ecoles-ouvertes-soirs-weekends-v1',
    'tondelier-sante-reproductive-regles-douloureuses-etablissement-v1',
    'ecologistes-programme-apprentissages-pratiques-et-ecologie-ecole-v1',
    'ecologistes-programme-postes-academie-harcelement-scolaire-v1',
    'tondelier-livret-heures-dediees-vie-affective-et-sexuelle-v1',
    'tondelier-livret-soutenir-formation-atsem-v1',
    'retailleau-campagne-restaurer-prerogatives-conseils-discipline-v1',
    'saforcada-charte-maintenir-cours-lors-retrait-temporaire-eleve-v1',
    'saforcada-charte-laicite-organisation-scolaire-et-liberte-conscience-v1',
    'saforcada-charte-protocoles-scolaires-violences-maintien-instruction-v1',
    'saforcada-charte-carte-honorabilite-intervenants-periscolaires-v1',
    'saforcada-charte-internats-publics-projet-et-diversite-sociale-v1',
    'branco-voie-reformer-remplacements-et-directions-secondaire-v1',
    'branco-voie-presenter-programmes-et-methodes-parents-v1',
    'branco-voie-ouvrir-etablissements-hors-temps-scolaire-v1',
    'branco-voie-experimenter-autonomie-ecoles-perequation-v1',
    'delmur-victimes-harcelement-scolaire-v1',
    'delmur-devoirs-maison-v1',
    'delmur-sanctions-harcelement-scolaire-v1',
    'delmur-uniforme-materiel-v1',
    'delmur-college-lycee-non-mixtes-v1',
    'place-publique-freiner-fermetures-ecoles-rurales-v1',
    'place-publique-lancer-acte-iii-vie-lyceenne-collegienne-v1',
    'place-publique-convoquer-convention-citoyenne-sur-ecole-v1',
    'renaissance-regalien-internat-sur-demande-parents-v1',
    'philippe-suite-formation-detection-harcelement-enfants-v1',
    'philippe-suite-democratie-lyceenne-v1',
    'groupe-rn-france-entreprend-objectifs-personnels-non-enseignants-v1',
    'rn-bardella-instaurer-tenue-unique-vouvoiement-ecole-v1',
    'rn-bardella-mettre-ecart-eleves-perturbateurs-v1',
    'rn-bardella-interdiction-portables-etablissements-scolaires-v1',
    'retailleau-lr-cours-college-cinquante-minutes-v1',
    'retailleau-lr-reinstaurer-remises-prix-ecoles-v1',
    'retailleau-lr-dernier-mot-professeurs-conseil-classe-v1',
    'retailleau-lr-telephone-interdit-jusquau-lycee-v1',
    'place-publique-allocation-temps-formation-continue-educateurs-v1',
    'retailleau-fin-repartition-postes-public-prive-80-20-v1',
    'retailleau-liberte-instruction-famille-six-ans-v1',
    'lisnard-accueillir-eleves-perturbateurs-etablissements-disciplinaires-v1',
    'zemmour-renforcer-pouvoir-disciplinaire-etablissements-v2',
    'zemmour-financer-public-et-prive-selon-eleves-v1',
  ],
  'education-sport': [
    'melenchon-livre-gratuite-sport-priorite-personnes-pauvres-v1',
    'melenchon-livre-association-sport-culture-ecoles-premier-degre-v1',
    'riner-augmenter-sport-ecole-v1',
    'tondelier-soutenir-clubs-nautiques-proximite-v1',
    'tondelier-homophobie-sport-sanctions-clubs-v1',
    'melenchon-feminisme-sport-feminin-pratique-encadrement-retransmission-v1',
    'melenchon-classes-de-mer-pour-chaque-eleve-v1',
    'place-publique-exonerer-premier-contrat-pro-sportives-parasport-v1',
  ],
  'securite-lutte-racisme': [
    'attal-nov29-testing-embauche-audits-algorithmes-v1',
    'melenchon-livre-plan-racisme-budget-un-milliard-v1',
    'melenchon-livre-creer-commissariat-egalite-observatoire-discriminations-v1',
    'glucksmann-rendre-ineligibles-condamnes-injure-incitation-haine-raciale-v1',
    'ps-societe-module-obligatoire-racisme-antisemitisme-islamophobie-v1',
    'tondelier-sante-reproductive-prevenir-discriminations-raciales-soins-v1',
    'roussel-congres-ineligibilite-delits-racistes-v1',
    'melenchon-livre-generaliser-testing-discriminations-v1',
    'place-publique-former-parlementaires-antisemitisme-et-racismes-v1',
    'place-publique-preserver-protection-lieux-culturels-religieux-juifs-musulmans-v1',
    'place-publique-discriminations-formation-professions-service-public-v1',
  ],
  'immigration-accueil-integration': [
    'mourguy-udg-immigration-limitee-criteres-v2',
    'mourguy-udg-enseigner-valeurs-republicaines-personnes-accueillies-v1',
    'darboux-cours-intensifs-francais-insertion-accueil-v1',
    'darboux-accompagnement-installation-familles-etrangeres-v1',
    'darboux-simplification-demarches-familles-professionnels-v1',
    'ps-international-visas-humanitaires-et-reinstallations-menaces-v1',
    'tondelier-livret-presumer-minorite-accueil-mineurs-isoles-v1',
    'place-publique-programmer-cours-francais-jusquau-niveau-a2-v1',
    'place-publique-guichets-uniques-primo-arrivants-v1',
    'philippe-nov28-organiser-lintegration-autour-de-la-langue-francaise-du-travail-et-des-prin-v1',
    'becht-creer-un-secretariat-detat-charge-de-lintegration-v1',
    'legendre-garant-accueil-migrants-v1',
    'roussel-congres-voies-securisees-accueil-migrants-v1',
    'tinland-integration-participative-v1',
    'villepin-confier-la-politique-dintegration-aux-departements-v1',
    'villepin-faire-priorite-emplois-femmes-immigrees-v1',
    'villepin-rattacher-la-coordination-de-laccueil-et-de-lintegration-au-premier-ministre-v1',
  ],
  'immigration-entree-sejour': [
    'polony-immigration-etudiante-besoins-economiques-v1',
    'polony-retablir-delit-sejour-irregulier-v1',
    'polony-regroupement-familial-residence-revenus-v1',
    'mourguy-udg-immigration-limitee-criteres-v2',
    'lepen-reserver-libre-circulation-schengen-ressortissants-etats-v1',
    'lepen-lci-reims-depart-expiration-droits-chomage-travailleurs-etrangers-v1',
    'hatchikian-retrait-schengen-controles-systematiques-v1',
    'hatchikian-ministere-souverainete-territoriale-v1',
    'hatchikian-zones-attente-asile-consulats-ambassades-v1',
    'hatchikian-suspendre-immigration-puis-reouvrir-selon-qualifications-v1',
    'darboux-garantir-asile-refugies-persecutions-conflits-v1',
    'retailleau-afp-20261127-viser-200000-etudiants-etrangers-v1',
    'becht-chapitre-7-titre-permanent-etudiants-diplomes-v1',
    'tondelier-supprimer-retention-administrative-v1',
    'tondelier-asile-collegialite-recours-v1',
    'tondelier-asile-defenseurs-droits-v1',
    'tondelier-apprendre-francais-a2-presentiel-v1',
    'patriotes-projet-refuser-pacte-europeen-migration-v1',
    'saforcada-charte-derogation-schengen-controles-permanents-v1',
    'branco-voie-asile-commission-citoyenne-combattants-liberte-v1',
    'branco-immigration-traiter-demandes-asile-niveau-consulaire-v1',
    'branco-immigration-creer-commissions-citoyennes-contentieux-etrangers-v1',
    'branco-immigration-supprimer-tribunaux-exception-lieux-arrivee-v1',
    'branco-immigration-renforcer-moyens-administratifs-demandes-migratoires-v1',
    'branco-immigration-creer-asile-deux-niveaux-v1',
    'delmur-casier-pays-origine-v2',
    'renaissance-regalien-renouvellement-titres-travailleurs-reguliers-v1',
    'renaissance-regalien-controle-annuel-etudiants-etrangers-v1',
    'renaissance-regalien-prestations-expiration-titre-v1',
    'renaissance-regalien-etats-majors-frontieres-v1',
    'renaissance-regalien-transposer-pacte-europeen-asile-v1',
    'renaissance-regalien-peines-passeurs-traite-humaine-v1',
    'groupe-rn-schengen-controler-entree-ressortissants-pays-tiers-v1',
    'place-publique-faire-carte-sejour-pluriannuelle-titre-reference-v1',
    'philippe-nov28-suspendre-les-nouvelles-demandes-dasile-en-cas-de-pression-dun-etat-etrange-v1',
    'philippe-nov28-renegocier-les-accords-du-touquet-et-les-denoncer-en-cas-dechec-v1',
    'retailleau-mariage-subordonner-sejour-regulier-v1',
    'retailleau-frontiere-scanners-ia-fichiers-v1',
    'retailleau-supprimer-jour-franc-frontiere-v1',
    'zemmour-ne-pas-renouveler-titres-sejour-apres-condamnation-v1',
    'zemmour-knafo-augmenter-cout-visas-v1',
  ],
  'europe-solidarite-internationale': [
    'mourguy-udg-envisager-rotation-siege-onu-v1',
    'roussel-pcf-conference-reforme-onu-san-francisco-v1',
    'roussel-pcf-soutenir-autodetermination-sahara-occidental-v1',
    'melenchon-proposer-front-pays-non-alignes-v1',
    'lepen-convoquer-conference-internationale-dettes-publiques-privees-v1',
    'attal-video-aide-publique-concessions-minieres-v1',
    'hatchikian-force-francophone-secours-reconstruction-v1',
    'hatchikian-institut-formation-ambassadeurs-v1',
    'hatchikian-budget-alliances-francaises-institut-francais-v1',
    'hatchikian-reduire-aide-developpement-v1',
    'hatchikian-recentrer-afd-france-outre-mer-v1',
    'ps-international-statut-protecteur-otages-etat-v1',
    'ps-international-jumelages-collectivites-cooperation-internationale-v1',
    'ps-international-france-cinq-premiers-donateurs-onu-femmes-v1',
    'ncho-partenariats-pays-africains-v1',
    'darboux-orienter-aide-developpement-projets-definis-en-afrique-v1',
    'darboux-reseau-ecoles-instituts-a-etranger-v1',
    'villepin-chronique-immunite-effective-membres-cpi-v1',
    'place-publique-position-defendre-droits-lgbtqia-par-diplomatie-v1',
    'ps-international-negocier-nucleaire-iran-sous-aiea-v1',
    'ps-international-cibler-responsables-repression-iran-v1',
    'ps-international-financer-execution-arrets-cij-v1',
    'ps-international-suspendre-veto-onu-crimes-graves-v1',
    'ps-international-traite-interdiction-armes-autonomes-v1',
    'ps-international-aider-procureurs-documenter-crimes-guerre-v1',
    'ps-international-aide-humanitaire-urgence-un-milliard-v1',
    'ps-international-soutenir-forces-civiles-et-cessez-le-feu-soudan-v1',
    'ps-international-renforcer-investissements-europeens-sahel-v1',
    'ps-international-proteger-terres-vivrieres-traites-v1',
    'ps-international-agence-mondiale-securite-orbites-v1',
    'ps-international-renforcer-erasmus-et-acces-campus-partenaires-v1',
    'ps-international-taxe-mondiale-transactions-sante-education-v1',
    'ps-international-suspendre-remboursement-dette-catastrophe-v1',
    'melenchon-plan-cooperation-disparition-enfants-alerte-enlevement-v1',
    'tondelier-ouvrir-archives-crimes-coloniaux-v1',
    'tondelier-convention-onu-dette-souveraine-v1',
    'tondelier-aide-cooperation-objectifs-dons-v1',
    'tondelier-reformer-fmi-banque-mondiale-climat-v1',
    'tondelier-egalite-genre-20-aide-v1',
    'tondelier-reparer-violences-sexuelles-conflits-v1',
    'tondelier-diplomatie-sante-sexuelle-reproductive-v1',
    'ecologistes-programme-associer-parlement-priorites-diplomatiques-v1',
    'ecologistes-programme-defendre-conventions-internationales-protection-civils-v1',
    'ecologistes-programme-embargo-armes-destinees-soudan-v1',
    'ecologistes-programme-soutenir-taiwan-politiquement-v1',
    'ecologistes-programme-suspendre-accord-ue-israel-produits-colonies-v1',
    'ecologistes-programme-embargo-armes-materiels-double-usage-israel-v1',
    'ecologistes-programme-soutenir-mandats-cpi-hamas-gouvernement-israel-v1',
    'ecologistes-programme-defendre-souverainetes-liban-syrie-v1',
    'saforcada-charte-cooperation-sanitaire-francophonie-v1',
    'branco-voie-ministre-france-etranger-absorber-afd-v1',
    'branco-voie-conditionner-cooperation-bilaterale-accords-v1',
    'branco-voie-actualiser-traites-cooperation-haiti-v1',
    'branco-voie-reorienter-aide-multilaterale-cooperation-v1',
    'branco-voie-accueil-dissidents-lanceurs-alerte-v1',
    'roussel-congres-retrait-bases-francaises-afrique-v1',
    'villepin-programme-proposition-99-v1',
    'melenchon-feminisme-perenniser-fonds-organisations-feministes-v1',
    'melenchon-feminisme-femmes-instances-internationales-diplomatie-v1',
    'melenchon-livre-appuyer-restructuration-dettes-souveraines-v1',
    'place-publique-promouvoir-clause-europeenne-la-plus-favorisee-v1',
    'place-publique-interdire-pratiques-conversion-en-europe-v1',
    'place-publique-partenariat-codeveloppement-afrique-mediterranee-v1',
    'place-publique-lancer-coalition-internationale-democratie-droits-v1',
    'rn-garraud-suspendre-aides-ue-refus-cooperation-migratoire-v1',
    'knafo-supprimer-agence-francaise-developpement-v1',
    'place-publique-fonds-europeen-organisations-feministes-v1',
  ],
  'institutions-associations-et-libertes': [
    'rohou-responsabilite-degats-manifestations-v1',
    'place-publique-acte-i-soutenir-interventions-associatives-discriminations-ecole-v1',
    'hatchikian-subventions-associations-interventions-scolaires-v1',
    'hatchikian-fin-aides-ong-hors-france-v1',
    'hatchikian-controler-financements-etrangers-ong-v1',
    'hatchikian-etendre-dissolution-organisations-influence-v1',
    'equinoxe-detail-valoriser-benevolat-volontariat-v1',
    'becht-chapitre-7-regles-tenues-religieuses-espace-public-v1',
    'tondelier-controle-juridictionnel-liberte-associative-v1',
    'lepen-rn-statut-association-politique-v1',
    'saforcada-charte-financer-associations-selon-services-jeunes-v1',
    'branco-voie-interdire-appartenance-associations-anonymes-v1',
    'branco-voie-referendum-laicite-ou-concordat-v1',
    'retailleau-lr-agriculture-reformer-agrement-associations-environnementales-v1',
    'melenchon-livre-abroger-contrat-engagement-republicain-v1',
    'melenchon-ruralites-responsabilites-associatives-jeunes-v1',
    'renaissance-regalien-delit-entrisme-v1',
    'renaissance-regalien-declaration-financements-cultes-etranger-v1',
    'renaissance-regalien-dissolutions-associations-separatisme-v1',
    'glucksmann-guichet-unique-demarches-associations-v1',
    'lepen-subventions-associations-apolitiques-v2',
    'zemmour-knafo-fin-subventions-associations-politisees-v1',
  ],
  'education-enseignements': [
    'mikolajczak-formation-esprit-critique-ia-v1',
    'polony-ouvrir-disciplines-technologiques-lycee-v1',
    'mourguy-udg-enseigner-histoire-genocides-tout-parcours-scolaire-v1',
    'mourguy-udg-enseigner-grands-principes-religions-ecole-v1',
    'mourguy-udg-afficher-declaration-droits-homme-et-citoyen-v1',
    'attal-u2p-enseigner-principes-economie-entreprise-a-tous-eleves-v1',
    'place-publique-deployer-tutorat-sur-temps-scolaire-v1',
    'place-publique-renforcer-controle-education-vie-affective-sexuelle-v1',
    'melenchon-livre-garantir-acces-langues-options-ecole-v1',
    'melenchon-livre-integrer-ecologie-programmes-enseignement-pratique-v1',
    'melenchon-livre-aide-devoirs-gratuite-ecole-lycee-v1',
    'melenchon-livre-financer-trois-seances-evars-v2',
    'roussel-pcf-rendre-evars-effective-v1',
    'zemmour-septembre-supprimer-contenus-education-sexuelle-v1',
    'villepin-viser-20-points-pisa-mathematiques-lecture-v1',
    'philippe-franceinfo-multiplier-evaluations-sans-ia-v1',
    'hatchikian-education-sante-prevention-alimentation-v1',
    'hatchikian-supprimer-obligation-instruction-v1',
    'hatchikian-savoirs-fondamentaux-programmes-v1',
    'hatchikian-methode-syllabique-obligatoire-v1',
    'hatchikian-encadrer-enseignements-genre-v1',
    'hatchikian-stabilite-programmes-dix-ans-v1',
    'hatchikian-cours-logique-culture-histoire-superieur-v1',
    'hatchikian-programmes-histoire-chrono-v1',
    'hatchikian-limiter-contenus-sexuels-ideologiques-quinze-ans-v1',
    'darboux-renforcer-fondamentaux-et-pensee-critique-v1',
    'darboux-bourses-mentorat-eleves-defavorises-v1',
    'darboux-accompagnement-personnalise-primaire-v1',
    'darboux-plan-national-education-citoyennete-medias-v1',
    'darboux-filieres-internationales-ecoles-publiques-v1',
    'darboux-education-civique-simulations-v1',
    'darboux-education-civique-projets-collectifs-v1',
    'darboux-education-civique-rencontres-professionnels-v1',
    'darboux-education-civique-primaire-lycee-v1',
    'villepin-chronique-enseignant-referent-sixieme-cinquieme-v1',
    'villepin-chronique-histoire-art-analyse-images-college-v1',
    'villepin-chronique-voir-analyser-dix-films-college-v1',
    'villepin-chronique-reintegrer-theatre-comme-enseignement-v1',
    'equinoxe-campagne-investir-premier-degre-v1',
    'tondelier-devoirs-majoritairement-ecole-v1',
    'tondelier-independance-scientifique-conseil-programmes-v1',
    'tondelier-solitude-sport-culture-cours-gratuits-cursus-etudiants-v1',
    'tondelier-montagne-jumeler-ecoles-rurales-urbaines-pour-enseigner-dehors-v1',
    'tondelier-sante-reproductive-seances-evar-primaires-v1',
    'tondelier-sante-reproductive-evars-colleges-lycees-v1',
    'tondelier-sante-reproductive-svt-interruptions-spontanees-v1',
    'kazib-enseigner-genre-sexualite-des-jeune-age-v1',
    'retailleau-campagne-remise-niveau-difficultes-detectees-v1',
    'retailleau-campagne-lancer-programme-detection-talents-v1',
    'saforcada-charte-accompagnement-francais-langue-seconde-eleves-v1',
    'saforcada-charte-depister-troubles-et-developper-langage-maternelle-v1',
    'saforcada-charte-travaux-pratiques-au-coeur-enseignement-sciences-v1',
    'saforcada-charte-enseignement-chronologique-histoire-france-v1',
    'saforcada-charte-enseignement-geographie-lieux-vecus-et-cartes-v1',
    'saforcada-charte-instruction-civique-deliberation-et-decision-collective-v1',
    'branco-voie-creer-lycees-etat-internats-excellence-v1',
    'villepin-programme-proposition-201-v1',
    'villepin-programme-proposition-203-v1',
    'delmur-pedagogie-montessori-primaire-v1',
    'delmur-apprendre-demarches-gestion-college-lycee-v1',
    'place-publique-developper-classes-cooperatives-a-lecole-v1',
    'renaissance-regalien-cellules-appui-pedagogique-enseignants-v1',
    'philippe-suite-langues-et-histoire-europeennes-v1',
    'philippe-suite-maintenir-cadre-commun-college-v1',
    'rn-bardella-recentrer-primaire-savoirs-fondamentaux-v1',
    'rn-bardella-revenir-reforme-lycee-v1',
    'lisnard-ne-renforcer-evaluer-francais-maths-langue-v1',
    'attal-nov28-amenager-cours-college-v1',
    'retailleau-niveaux-mathematiques-lycee-v1',
    'retailleau-economie-enseignement-des-seconde-v1',
    'retailleau-quinze-minutes-lecture-par-jour-v1',
    'retailleau-reaffecter-heures-educations-transversales-v1',
    'zemmour-lecture-methode-syllabique-v1',
  ],
  'travail-agents-publics': [
    'mourguy-udg-proteger-emplois-publics-substitution-benevolat-v1',
    'lisnard-recruter-nouveaux-enseignants-sous-contrat-v3',
    'zemmour-supprimer-800000-postes-fonction-publique-v1',
    'roussel-pcf-garantir-au-moins-smic-agents-publics-v1',
    'hatchikian-plafonner-salaires-publics-6000-francs-v1',
    'hatchikian-reduire-effectifs-administratifs-centraux-25-pour-cent-v1',
    'hatchikian-former-agents-ethique-numerique-v1',
    'hatchikian-redeployer-effectifs-territoires-sous-dotes-v1',
    'hatchikian-reduire-postes-administratifs-non-essentiels-v1',
    'roussel-prevoyance-protection-sociale-fonction-publique-hospitaliere-v1',
    'melenchon-programme-titulariser-precaires-trois-fonctions-publiques-v1',
    'roussel-services-publics-titulariser-contractuels-v2',
    'roussel-services-publics-financer-formations-prerecrutement-v2',
    'saforcada-charte-examiner-missions-avant-reductions-effectifs-v1',
    'saforcada-charte-former-et-redeployer-agents-en-cas-suppression-doublons-v1',
    'saforcada-charte-donner-autonomie-agents-traitement-courant-v1',
    'branco-voie-reformer-carrieres-fonctionnaires-categorie-a-v1',
    'branco-voie-renforcer-obligations-mobilite-fonctionnaires-v1',
    'branco-voie-abroger-dispositifs-exception-fonction-publique-v1',
    'branco-voie-restreindre-protection-fonctionnelle-v1',
    'branco-voie-ouvrir-grands-corps-aux-fonctionnaires-toutes-categories-v1',
    'branco-voie-fusionner-corps-territoriaux-et-etat-v1',
    'branco-voie-concours-acces-corps-presidence-deuxieme-niveau-v1',
    'branco-voie-ministre-controler-carrieres-corps-v1',
    'branco-voie-ouvrir-haute-fonction-publique-docteurs-v1',
    'melenchon-remplacer-primes-merite-superieur-par-grilles-v1',
    'melenchon-revaloriser-biatss-ita-categories-b-c-v1',
    'melenchon-indexer-salaire-contractuels-superieur-grade-equivalent-v1',
    'melenchon-rattrapage-remuneration-ater-v1',
    'melenchon-plan-concours-promotion-administratifs-techniques-superieur-v1',
    'melenchon-plafonner-vacations-heures-complementaires-superieur-v1',
    'renaissance-regalien-plainte-employeur-agents-publics-v1',
    'attal-nov28-recruter-professeurs-secteur-prive-v1',
    'retailleau-non-remplacement-400000-departs-v1',
  ],
  'securite-organisation-justice': [
    'lisnard-lyon-effectifs-juridictions-correctionnelles-v1',
    'mourguy-udg-augmenter-budget-fonctionnement-justice-v1',
    'zemmour-ia-traitement-dossiers-justice-v1',
    'retailleau-consacrer-presque-deux-milliards-recrutements-justice-v1',
    'retailleau-nov29-referendum-loi-penale-v1',
    'lisnard-nov29-interdire-syndicat-magistrature-v1',
    'roussel-pcf-representer-salaries-territoires-tribunaux-economiques-v1',
    'glucksmann-retablir-financements-justice-v1',
    'hatchikian-haute-cour-souverainete-v1',
    'hatchikian-cour-nationale-anticorruption-v1',
    'hatchikian-publier-delais-decisions-corruption-v1',
    'hatchikian-observatoire-justice-ethique-v1',
    'hatchikian-dematerialiser-simplifier-tribunaux-administratifs-v1',
    'hatchikian-chambres-specialisees-contentieux-migratoire-v1',
    'hatchikian-supprimer-immunite-poursuites-trahison-corruption-crimes-graves-v1',
    'hatchikian-retransmettre-proces-publics-exceptes-mineurs-v1',
    'hatchikian-declassifier-archives-etat-depuis-1945-v1',
    'hatchikian-reexaminer-affaires-pedocriminalite-depuis-1980-v1',
    'hatchikian-fonds-victimes-saisies-judiciaires-v1',
    'hatchikian-proteger-temoins-pedocriminalite-v1',
    'hatchikian-delit-avantage-public-affiliation-maconnique-v1',
    'darboux-nomination-magistrats-pairs-v1',
    'darboux-autonomie-conseil-magistrature-v1',
    'darboux-procureur-general-nation-v1',
    'darboux-sanctuariser-budget-justice-v1',
    'darboux-delais-justice-ressources-humaines-v1',
    'darboux-aide-juridictionnelle-procedures-accessibles-v1',
    'ps-securites-reformer-aide-juridictionnelle-toute-procedure-v1',
    'ps-securites-avis-conforme-csm-nomination-magistrats-parquet-v1',
    'ps-societe-elargir-actions-groupe-associations-discriminations-v1',
    'ps-societe-supprimer-cour-justice-republique-v1',
    'villepin-chronique-chambres-judiciaires-competentes-ia-v1',
    'becht-justice-dix-huit-mois-v2',
    'pic-commission-verite-sans-peine-v1',
    'pic-rembourser-defense-condamnation-definitive-v1',
    'pic-formation-conflits-competence-juridictions-v1',
    'retailleau-2026-parlement-loi-cadre-securite-premier-jour-v1',
    'branco-voie-encadrer-usage-commissions-rogatoires-circulaire-v1',
    'branco-voie-exclure-decorations-magistrats-actes-professionnels-v1',
    'branco-voie-saisir-defenseur-apres-instruction-individuelle-v1',
    'tondelier-statut-magistrats-parquet-v1',
    'tondelier-ouvrir-justice-commerciale-representants-v1',
    'tondelier-constitution-interdiction-instructions-parquet-v1',
    'tondelier-sante-environnementale-chambres-justice-environnement-v1',
    'saforcada-charte-interdire-instructions-politiques-dans-affaires-individuelles-v1',
    'saforcada-charte-publier-delais-stocks-et-execution-par-juridiction-v1',
    'tondelier-livret-ramener-delais-justice-familiale-trois-six-mois-v1',
    'branco-voie-prudhommes-tirage-au-sort-v1',
    'branco-voie-absorber-csm-dans-defenseur-v1',
    'branco-voie-haute-cour-jury-tirage-au-sort-v1',
    'branco-voie-deleguer-fonctions-juridictionnelles-maires-v1',
    'branco-voie-retablir-collegialite-penale-v1',
    'branco-voie-magistrat-unique-professionnel-assises-correctionnelle-v1',
    'branco-voie-affecter-magistrats-affaires-regles-transparentes-v1',
    'branco-voie-comites-adjudication-affaires-signalees-v1',
    'branco-voie-audiences-foraines-comparution-immediate-v1',
    'branco-voie-justice-proximite-revoir-carte-judiciaire-v1',
    'branco-voie-separer-parquet-crimes-humanite-antiterrorisme-v1',
    'branco-voie-unite-gendarmerie-fautes-judiciaires-v1',
    'branco-voie-bureau-public-defense-concours-v1',
    'branco-voie-revaloriser-aide-juridictionnelle-v1',
    'branco-voie-instaurer-numerus-clausus-avocats-v1',
    'branco-voie-limiter-discipline-ordres-avocats-v1',
    'branco-voie-identite-judiciaire-unique-v1',
    'branco-voie-simplifier-procedure-civile-un-an-instance-v1',
    'branco-voie-gratuit-procedures-civiles-courantes-v1',
    'branco-voie-publier-evaluation-magistrats-consulter-justiciables-v1',
    'branco-voie-jures-juridictions-administratives-v1',
    'branco-voie-jurys-et-election-revocation-magistrats-constitution-v1',
    'branco-voie-separer-siege-et-parquet-v1',
    'branco-voie-tribunaux-populaires-specialises-transition-v1',
    'melenchon-feminisme-aide-juridictionnelle-indivision-v1',
    'melenchon-feminisme-renforcer-effectifs-justice-famille-v1',
    'melenchon-livre-constitutionnaliser-droit-defense-limiter-visio-v1',
    'branco-unifier-les-juridictions-administratives-et-judiciaires-v1',
    'branco-fixer-un-delai-maximal-de-jugement-par-matiere-v1',
    'delmur-traiter-rapidement-infractions-graves-v1',
    'place-publique-juger-en-france-djihadistes-rapatries-v1',
    'place-publique-traiter-infractions-quotidien-par-mediation-locale-v1',
    'place-publique-augmenter-revaloriser-effectifs-justice-prisons-v1',
    'groupe-rn-indemnisation-degradations-plainte-v1',
    'groupe-rn-degradations-recours-auteurs-condamnes-v1',
    'lisnard-ne-adapter-effectifs-greffe-charge-v1',
    'lisnard-ne-ouvrir-carriere-magistrats-profils-exterieurs-v1',
    'lisnard-ne-objectifs-delais-jugement-sanctions-v1',
    'lisnard-ne-specialisation-durable-carriere-juges-v1',
    'lisnard-ne-etudier-delit-recel-secret-instruction-v1',
    'attal-nov28-reecrire-code-procedure-penale-v1',
    'attal-nov28-reformer-conseil-superieur-magistrature-v1',
    'renaissance-creer-une-procedure-de-reconnaissance-de-culpabilite-en-matiere-criminelle-v1',
    'zemmour-reformer-ecole-nationale-magistrature-v1',
    'zemmour-knafo-aide-juridictionnelle-nationalite-v1',
    'lepen-contre-budget-augmenter-ticket-moderateur-justice-v1',
    'lepen-aggraver-peines-recel-secret-enquete-v1',
  ],
  'securite-condition-animale': [
    'mourguy-udg-renforcer-sanctions-cruaute-animaux-v1',
    'dupont-aignan-prevoir-une-interdiction-a-vie-de-detenir-un-animal-apres-un-abandon-v1',
    'ps-recruter-des-agents-pour-controler-les-transports-danimaux-delevage-v1',
    'attal-nov28-sanctions-animaleries-appliquees-v1',
    'attal-nov28-supprimer-salons-du-chiot-v1',
  ],
  'education-rythmes-scolaires': [
    'lisnard-nov29-fondamentaux-matin-culture-sport-apres-midi-v1',
    'villepin-chronique-plan-urgence-fonctionnement-lycees-v1',
    'villepin-chronique-apres-midi-savoirs-appliques-v1',
    'equinoxe-campagne-commencer-college-lycee-9h-v1',
    'equinoxe-campagne-calendrier-scolaire-deux-zones-ete-v1',
    'equinoxe-campagne-savoirs-matin-pratiques-apres-midi-v1',
    'tondelier-pause-meridienne-ecole-90-minutes-v1',
    'tondelier-cours-college-9-heures-v1',
    'tondelier-reduire-deux-zones-vacances-v1',
    'retailleau-campagne-vacances-quatorze-semaines-v1',
    'saforcada-charte-viser-fin-journee-enseignement-vers-seize-heures-trente-v1',
    'revillon-apreval-prevoir-deux-a-trois-heures-etude-quotidienne-avec-tuteur-ia-v1',
    'delmur-cours-le-matin-v1',
    'delmur-raccourcir-vacances-ete-v1',
    'philippe-suite-rythmes-savoirs-sport-culture-v2',
    'philippe-suite-vacances-scolaires-toussaint-paques-v1',
    'philippe-suite-horaires-ecoles-canicule-v1',
    'attal-nov28-revoir-journees-scolaires-v1',
  ],
  'institutions-haute-administration': [
    'attal-reforme-nominations-hautes-fonctions-v2',
    'hatchikian-gouvernement-douze-ministres-suppression-secretariats-etat-v1',
    'hatchikian-reduire-moitie-effectifs-cabinets-politiques-v1',
    'hatchikian-fusionner-30-pour-cent-services-administratifs-regionaux-v1',
    'hatchikian-supprimer-ou-fusionner-400-agences-publiques-v1',
    'hatchikian-interdire-pantouflage-dix-ans-v1',
    'hatchikian-audit-integrite-avant-nomination-v1',
    'hatchikian-fusion-insp-ecoles-service-public-v1',
    'hatchikian-fusionner-reseaux-consulaires-supprimer-taxes-affectees-v1',
    'hatchikian-declarer-appartenances-societes-initatiques-v1',
    'hatchikian-incompatibilite-fonctions-appartenance-loge-v1',
    'hatchikian-audit-influence-loges-institutions-v1',
    'retailleau-comptes-reduire-effectifs-support-operateurs-departs-contrats-v1',
    'branco-voie-nommer-conseiller-politique-cabinets-ministeriels-v1',
    'branco-voie-remplacer-directeurs-administration-prefets-nommes-depuis-juillet-2024-v1',
    'tondelier-nomination-mandats-autorites-independantes-v1',
    'saforcada-charte-creer-conseil-cartographier-souverainete-economique-v1',
    'saforcada-charte-identifier-responsable-et-budget-politiques-publiques-v1',
    'saforcada-charte-publier-cartographie-missions-administratives-v1',
    'saforcada-charte-designer-autorite-principale-procedures-concurrentes-v1',
    'saforcada-charte-limiter-duree-comites-consultatifs-v1',
    'saforcada-charte-lettres-mission-et-evaluation-responsables-administratifs-v1',
    'branco-voie-controleurs-nationaux-ministeres-v1',
    'branco-voie-encadrer-pantouflage-exceptions-v1',
    'branco-voie-publier-declarations-conflits-interets-fonctionnaires-v1',
    'branco-voie-rattacher-budget-presidence-v1',
    'branco-voie-placer-temporairement-diplomatie-cnrs-culture-presidence-v1',
    'branco-voie-reorganiser-administration-ministeres-etat-v1',
    'branco-voie-renommer-justice-ministere-droit-v1',
    'branco-voie-corps-presidence-fusion-carrieres-prefectorale-et-diplomatie-v1',
    'branco-voie-reorganiser-lieux-presidence-gouvernement-v1',
    'branco-voie-rattacher-inspections-generales-au-defenseur-v1',
    'branco-voie-fusionner-corps-mines-industriels-v1',
    'attal-nov28-moins-d-echelons-chefs-de-terrain-v1',
    'lisnard-responsable-performance-premier-ministre-v1',
    'lisnard-revue-ministerielle-quarante-cinq-jours-v1',
    'lisnard-drh-et-fonctions-transformation-ministeres-v1',
    'zemmour-gouvernement-dix-ministeres-v2',
    'zemmour-knafo-ia-fonctions-administratives-v1',
  ],
  'institutions-representation-publique': [
    'philippot-supprimer-ceser-v1',
    'asselineau-supprimer-ceser-v1',
    'mourguy-udg-envisager-limiter-candidatures-successives-meme-circonscription-v1',
    'mourguy-udg-quota-elus-situation-handicap-v1',
    'mourguy-udg-proportionnelle-totale-v2',
    'hatchikian-supprimer-senat-assemblee-unique-350-deputes-v1',
    'darboux-regime-parlementaire-president-arbitrage-v1',
    'darboux-remplacer-senat-chambre-des-regions-v1',
    'darboux-instaurer-mode-scrutin-proportionnel-v1',
    'darboux-parite-elective-v1',
    'ps-societe-vote-par-correspondance-et-sur-trois-jours-v1',
    'ps-societe-ouvrir-vote-local-etrangers-extra-europeens-v1',
    'ps-societe-invalider-scrutin-vote-blanc-majoritaire-v1',
    'ps-societe-parrainages-mixtes-250-elus-150000-citoyens-v1',
    'equinoxe-detail-vote-confiance-entree-gouvernement-v1',
    'becht-reconnaissance-vote-blanc-v2',
    'pic-avis-obligatoire-chambre-metiers-v1',
    'equinoxe-campagne-jugement-majoritaire-autres-elections-v1',
    'tondelier-assouplir-article-40-parlement-v1',
    'tondelier-droits-oppositions-parlement-v1',
    'tondelier-senat-eligibilite-18-ans-v1',
    'tondelier-assemblee-enfants-tirage-au-sort-v1',
    'kazib-reunir-executif-et-legislatif-dans-assemblee-mandats-deux-ans-v1',
    'branco-voie-college-defenseur-peuples-trente-six-membres-v1',
    'branco-voie-avis-publics-defenseur-peuples-sur-lois-v1',
    'branco-voie-trois-options-reorganisation-parlement-v1',
    'branco-voie-reformer-elections-municipales-petites-communes-v1',
    'branco-voie-conseil-executif-elus-locaux-cultes-v1',
    'attal-nov28-trois-cent-cinquante-deputes-v1',
    'renaissance-consacrer-10-du-temps-parlementaire-a-la-simplification-legislative-v1',
  ],
  'institutions-service-civique-obligatoire': [
    'mourguy-udg-service-civil-neuf-mois-v1',
    'glucksmann-instaurer-service-civique-obligatoire-universel-v1',
    'saforcada-charte-recentrer-service-civique-et-parcours-territoriaux-v1',
    'attal-nov28-mois-engagement-civique-jeunes-v1',
  ],
  'numerique-reseaux-sociaux-identification': [
    'place-publique-numerique-acces-reseaux-sociaux-v1',
    'ps-verifier-lidentite-en-ligne-sans-la-communiquer-aux-plateformes-v1',
    'philippe-reecrire-loi-reseaux-sociaux-moins-quinze-ans-v1',
    'renaissance-regalien-couvre-feu-numerique-adolescents-v1',
    'renaissance-regalien-temps-reseaux-et-affichage-mineurs-v1',
    'renaissance-regalien-addict-score-reseaux-sociaux-v1',
    'attal-nov28-reseaux-sociaux-moins-de-quinze-ans-v1',
    'zemmour-preserver-anonymat-internet-v1',
    'philippe-paliers-ecrans-mineurs-v1',
  ],
  'logement-attribution-nationalite': [
    'attal-lci-privilegier-le-travail-dans-les-services-essentiels-pour-lattribution-de-no-v1',
    'zemmour-nationalite-logement-social-v1',
    'bonnal-priorite-nationale-prestations-logement-social-v1',
  ],
  'securite-surveillance-et-urgence': [
    'lisnard-analyse-video-ia-maintien-ordre-v1',
    'philippe-le-point-pointage-et-interdictions-administratives-avant-manifestations-v1',
    'melenchon-bourget-urgence-sociale-bilan-assemblee-v1',
    'darboux-surveillance-espaces-publics-modernisation-v1',
    'ps-societe-controle-parlementaire-constitution-etats-urgence-v1',
    'tondelier-controle-pouvoirs-exceptionnels-v1',
    'branco-voie-mettre-fin-vigipirate-v1',
    'branco-voie-acces-dossiers-renseignement-secret-defense-v1',
    'branco-voie-reduire-surveillance-fermer-fermes-trolls-v1',
    'delmur-videoprotection-zones-sensibles-v1',
    'renaissance-regalien-unite-anti-drone-v1',
    'renaissance-regalien-surveillance-dissolution-groupes-violents-v1',
    'renaissance-etendre-lexperimentation-de-videoprotection-algorithmique-des-jeux-olympiqu-v1',
    'lisnard-maintenir-accompagnement-parents-vigipirate-v1',
    'lisnard-drones-identifier-auteurs-violences-v1',
  ],
  'education-acces-culture': [
    'villepin-chronique-programme-europeen-enseignement-arts-v1',
    'saforcada-charte-echanges-jeunesses-entre-territoires-v1',
    'branco-voie-residences-artistiques-maisons-arts-v1',
    'branco-voie-remplacer-demos-el-sistema-v1',
    'melenchon-ruralites-espaces-jeunesse-rurale-weekend-vacances-v1',
    'delmur-augmenter-budget-rentree-pass-culture-v1',
    'delmur-acces-gratuit-musees-galeries-bibliotheques-v1',
    'delmur-culture-territoires-ruraux-populaires-v1',
    'melenchon-residences-artistes-en-mer-v1',
    'place-publique-creer-reseau-centres-et-archives-lgbtqia-v1',
    'retailleau-lr-classe-culture-budget-ecole-v1',
    'lisnard-ne-education-culture-repertoire-grandes-oeuvres-v1',
    'renaissance-prevoir-deux-visites-de-lieux-de-memoire-pendant-la-scolarite-v1',
  ],
  'travail-conges-evenements-familiaux': [
    'tondelier-livret-conge-accueil-enfant-16-semaines-v1',
    'melenchon-feminisme-maintenir-conge-maternite-deces-naissance-v1',
    'renaissance-instaurer-un-conge-de-naissance-de-six-mois-mieux-remunere-v1',
    'dlf-conge-parental-smic-v1',
    'dupont-aignan-cahier-conge-parental-optionnel-360-jours-v1',
    'tinland-conge-parental-et-garde-v1',
  ],
  'travail-egalite-professionnelle': [
    'melenchon-livre-lutter-contre-temps-partiel-contraint-v1',
    'ps-egalite-inverser-preuve-discrimination-salariale-v1',
    'saforcada-charte-garantir-acces-stages-emplois-sans-discrimination-adresse-v1',
    'tondelier-livret-formation-antidiscrimination-50-salaries-v1',
    'tondelier-livret-conditionner-allegements-egalite-salariale-v1',
    'tondelier-livret-conge-menstruel-13-jours-v1',
    'tondelier-livret-conge-sante-sexuelle-reproductive-v1',
    'villepin-programme-proposition-185-v1',
    'retailleau-lr-normes-retirer-penalite-automatique-index-egalite-v1',
    'melenchon-feminisme-prevention-violences-negociations-collectives-v1',
    'melenchon-feminisme-conge-demarches-victimes-violences-v2',
    'melenchon-feminisme-proteger-salariees-represailles-v1',
    'melenchon-feminisme-dispense-preavis-rupture-violences-v1',
    'melenchon-feminisme-employeur-frais-justice-violences-travail-v1',
    'melenchon-feminisme-protection-fonctionnelle-information-v1',
    'melenchon-feminisme-amenagement-poste-victimes-violences-v1',
    'melenchon-feminisme-referent-harcelement-seuil-50-v1',
    'melenchon-feminisme-referent-violences-conjugales-v1',
    'melenchon-feminisme-observatoire-egalite-entreprises-privees-v1',
    'melenchon-feminisme-conference-soin-et-lien-v1',
    'melenchon-feminisme-proteger-allaitement-travail-v1',
    'delmur-conge-menstruel-v1',
    'delmur-maintenir-remuneration-grossesse-cpam-v1',
    'place-publique-renforcer-transparence-ecarts-salaires-et-sanctions-v1',
    'renaissance-imposer-la-transparence-des-salaires-dans-les-offres-demploi-v1',
    'dlf-label-egalite-salariale-v1',
  ],
  'fiscalite-entreprises': [
    'mourguy-udg-reduire-pression-fiscale-entreprises-revoir-tva-v1',
    'attal-u2p-etudier-plafond-taux-reduit-is-petites-entreprises-v1',
    'attal-u2p-etudier-annee-blanche-is-reprise-entreprise-v1',
    'melenchon-budget-2027-retablir-cvae-grandes-entreprises-v1',
    'melenchon-budget-2027-reformer-impot-societes-v1',
    'roussel-pcf-supprimer-credit-impot-recherche-v1',
    'zemmour-supprimer-impots-production-v1',
    'retailleau-lci-reserve-benefice-investissement-tpe-v1',
    'retailleau-lci-taxe-fonciere-baux-commerciaux-v1',
    'hatchikian-incitations-fiscales-production-biens-strategiques-v1',
    'hatchikian-interdire-dividendes-prives-activites-interet-general-v1',
    'hatchikian-baisser-fiscalite-energie-producteurs-v1',
    'ps-international-taxer-multinationales-lieux-profits-v1',
    'ncho-impot-benefices-reinvestis-v1',
    'darboux-taxer-multinationales-au-niveau-europeen-v1',
    'villepin-chronique-assiette-is-franco-allemande-v1',
    'renaissance-economie-ramener-impots-production-sous-3-pourcent-valeur-ajoutee-v1',
    'renaissance-economie-explorer-pacte-choose-france-fiscalite-installations-v1',
    'branco-voie-surtaxer-distribution-textile-bas-cout-v1',
    'patriotes-projet-tpe-pme-alleger-impots-independants-v1',
    'ecologistes-programme-relever-taxe-services-numeriques-cinq-v1',
    'dupont-aignan-cahier-incitation-part-salaries-capital-v1',
    'branco-voie-moratoire-fiscal-nouvelles-entreprises-v1',
    'branco-voie-zones-franches-outre-mer-v1',
    'villepin-programme-proposition-213-v1',
    'retailleau-lr-industrie-suramortissement-equipements-industriels-v1',
    'retailleau-lr-industrie-preserver-cir-et-controler-depenses-innovantes-v1',
    'groupe-rn-ia-aider-pme-outils-ia-v1',
    'delmur-charges-petites-entreprises-v1',
    'place-publique-mecanisme-automatique-taxation-superprofits-v1',
    'groupe-rn-france-entreprend-reclasser-impots-production-comptes-publics-v1',
    'groupe-rn-france-entreprend-simplifier-credit-impot-recherche-innovation-v1',
    'groupe-rn-france-entreprend-exonerer-is-jeunes-createurs-entreprise-v1',
    'groupe-rn-france-entreprend-taxer-profits-exceptionnels-33-pourcent-v1',
    'groupe-rn-france-entreprend-impot-minimal-societes-25-pourcent-v1',
    'retailleau-lr-stabilite-fiscalite-produit-cinq-ans-v1',
    'lisnard-creation-entreprise-cfe-cotisations-an-v1',
    'retailleau-supprimer-c3s-v1',
    'retailleau-supprimer-cvae-definitivement-v1',
    'retailleau-exonerer-cfe-part-industrielle-v1',
  ],
  'fiscalite-patrimoine-et-revenus': [
    'villepin-retraites-abattement-pensions-v1',
    'mikolajczak-impot-unique-patrimoine-v1',
    'polony-hauts-patrimoines-heritages-v1',
    'attal-imposition-minimale-grandes-fortunes-v1',
    'retailleau-nov29-rescrit-fiscal-rapide-gains-actionnariat-salarie-v1',
    'hatchikian-plafond-impot-revenu-quatre-tranches-40-v1',
    'hatchikian-contribution-actions-milliardaires-5-v1',
    'hatchikian-impot-art-1-v1',
    'hatchikian-plus-value-art-20-v1',
    'darboux-impot-progressif-revenus-capital-travail-v1',
    'villepin-chronique-preserver-quotient-familial-v1',
    'ps-egalite-livret-etat-epargne-jeunes-v1',
    'ecologistes-programme-supprimer-abattement-fiscal-retraites-v1',
    'dupont-aignan-cahier-allegement-csg-crds-expatries-v1',
    'branco-voie-redistribution-hausse-imposition-dernier-decile-v1',
    'branco-voie-defiscaliser-dons-associations-agreees-v1',
    'branco-voie-taxation-universelle-v1',
    'branco-voie-retablir-isf-precompte-succession-v1',
    'attal-suite-exoneration-plus-value-residences-secondaires-v1',
    'lisnard-ifi-imposition-valeur-usufruit-v1',
    'lisnard-interets-faibles-seuil-declaration-v1',
    'lepen-controle-transmission-baisse-tva-v1',
    'melenchon-fiscalite-1-v2',
    'melenchon-fiscalite-2-v1',
    'roussel-fiscalite-isf-v2',
    'legendre-hauts-revenus-v1',
    'lepen-exonerer-ir-moins-de-30-ans-sous-plafond-v2',
    'groupe-rn-ramener-le-prelevement-forfaitaire-unique-a-30-v2',
    'ecologistes-creer-une-tranche-dimpot-sur-le-revenu-a-60-au-dela-de-250-000-euros-annuels-v1',
    'ps-taxer-a-2-les-patrimoines-superieurs-a-100-millions-deuros-v1',
    'herlin-baisse-tranches-superieures-ir-v2',
    'mikolajczak-geler-le-bareme-de-limpot-sur-le-revenu-en-2027-v1',
    'dubuisson-critiquer-taxe-patrimoines-deux-pour-cent-v1',
  ],
  'immigration-eloignement': [
    'lepen-comores-readmission-visas-aides-transferts-v1',
    'philippe-utiliser-centres-retour-etranger-v1',
    'roussel-pcf-cesser-expulsions-femmes-exilees-v1',
    'zemmour-septembre-pas-force-dediee-eloignements-v1',
    'hatchikian-executer-oqtf-trois-mois-v1',
    'hatchikian-accords-retour-sanctions-etats-refus-v1',
    'hatchikian-expulsion-automatique-condamnation-penale-v1',
    'pic-referendum-priorites-eloignement-v1',
    'melenchon-plan-retablir-droit-commun-enfants-outre-mer-v1',
    'saforcada-charte-mettre-en-oeuvre-decisions-eloignement-sous-controle-juge-v1',
    'tondelier-livret-mettre-fin-retention-enfants-mayotte-v1',
    'villepin-programme-proposition-53-v1',
    'delmur-executer-immediatement-oqtf-v1',
    'place-publique-mettre-fin-objectifs-chiffres-oqtf-v1',
    'renaissance-regalien-interdiction-territoire-delit-sejour-irregulier-v1',
    'renaissance-regalien-retention-administrative-moyens-v1',
    'renaissance-regalien-delai-depart-volontaire-oqtf-v1',
    'renaissance-regalien-partenariats-commerce-migration-v1',
    'retailleau-expulsion-obligatoire-condamnes-menace-v1',
    'lisnard-conditionner-cooperation-readmission-algerie-v1',
    'lepen-outremer-aide-comores-readmission-v1',
    'zemmour-executer-cent-pour-cent-oqtf-v1',
    'zemmour-objectif-deux-millions-etrangers-en-moins-v1',
  ],
  'fiscalite-commerce': [
    'lisnard-outre-mer-normes-materiaux-voisins-v1',
    'glucksmann-taxer-petits-colis-chinois-v1',
    'melenchon-programme-mesures-antidumping-industries-strategiques-v1',
    'glucksmann-imposer-normes-producteurs-europeens-produits-importes-v1',
    'zemmour-droits-douane-textiles-chinois-v1',
    'hatchikian-systeme-douanier-unifie-files-vertes-v1',
    'hatchikian-tarifs-douaniers-miroirs-v1',
    'hatchikian-certifier-origine-conformite-importations-v1',
    'hatchikian-interdire-importations-travail-force-deforestation-v1',
    'hatchikian-interdire-importations-alimentaires-standards-nationaux-v1',
    'hatchikian-interdire-aliments-ultra-transformes-importes-v1',
    'villepin-chronique-extension-macb-produits-agricoles-v1',
    'renaissance-economie-normes-ecologiques-minimales-produits-importes-v1',
    'renaissance-economie-procedures-antidumping-plus-rapides-v1',
    'renaissance-economie-reciprocite-tarifs-douaniers-v1',
    'place-publique-activer-clauses-protection-et-sanctionner-dumping-v1',
    'lisnard-ne-agriculture-clauses-sauvegarde-unilaterales-v1',
    'lisnard-ne-agriculture-preference-communautaire-alimentaire-v1',
    'saforcada-charte-suivre-prix-et-rembourser-contribution-imputee-a-tort-v1',
    'saforcada-charte-publier-avant-vote-base-juridique-contribution-importations-v1',
    'saforcada-charte-verifier-origine-et-valeur-importee-pour-contribution-v1',
    'ecologistes-programme-reprimer-dumping-commerce-en-ligne-v1',
    'branco-voie-droits-douane-charbon-v1',
    'branco-voie-taxer-importations-distance-v1',
    'branco-voie-droits-douane-informatique-criteres-v1',
    'branco-voie-bloquer-negociations-libre-echange-v1',
    'retailleau-lr-industrie-etendre-ajustement-carbone-produits-transformes-v1',
    'melenchon-inclure-importations-via-ports-etrangers-dans-mesures-douanieres-v1',
    'place-publique-interdire-produits-travail-force-deforestation-dans-ue-v1',
    'renaissance-climat-bouclier-carbone-produits-finis-export-v1',
    'groupe-rn-france-entreprend-renforcer-douane-conformite-marchandises-v1',
    'groupe-rn-france-entreprend-responsabilite-distributeurs-conformite-importations-v1',
    'retailleau-opposer-ukraine-marche-agricole-v1',
    'lepen-outremer-exception-agricole-accords-commerciaux-v1',
    'lepen-outremer-clauses-miroirs-agricoles-v1',
    'zemmour-droits-douane-automobiles-chinoises-50-v1',
    'zemmour-maintenir-libre-echange-loyal-etats-unis-v1',
  ],
  'immigration-nationalite': [
    'philippe-supprimer-lautomaticite-de-lacquisition-de-la-nationalite-v1',
    'lisnard-figaro-reexaminer-decheance-binationaux-auteurs-delits-v3',
    'retailleau-nov29-conserver-double-nationalite-v1',
    'zemmour-decheance-nationalite-binationaux-crimes-v1',
    'lepen-renoncer-interdiction-binationalite-v1',
    'dupont-aignan-exiger-au-moins-dix-ans-de-residence-pour-la-naturalisation-v1',
    'saforcada-examen-et-serment-pour-naturalisation-v1',
    'pic-nationalite-filiation-referendum-v1',
    'retailleau-augmenter-les-frais-de-sejour-et-de-naturalisation-v1',
    'retailleau-dix-ans-residence-naturalisation-v1',
    'retailleau-fin-declarations-nationalite-mariage-parente-v1',
    'retailleau-unifier-procedure-naturalisation-decret-v1',
  ],
  'travail-aides-cooperatives': [
    'hatchikian-cooperatives-departementales-transformation-producteurs-v1',
    'darboux-soutien-cooperatives-ess-v1',
    'melenchon-programme-droit-preemption-reprise-entreprise-cooperative-salaries-v1',
    'place-publique-developper-scic-energie-commerce-local-v1',
    'branco-voie-preemption-salaries-reprise-cooperative-v1',
    'branco-voie-loi-programmation-cooperatives-v1',
    'melenchon-developper-armements-cooperatifs-peche-v1',
  ],
  'education-universites': [
    'polony-places-superieur-metiers-prioritaires-v1',
    'roussel-pcf-ouvrir-trois-cent-mille-places-superieur-public-v1',
    'hatchikian-evaluation-independante-filieres-v1',
    'hatchikian-plan-moderniser-universites-v1',
    'hatchikian-ecoles-specialisees-souveraines-v1',
    'melenchon-programme-mettre-fin-partenariats-universitaires-impliques-crimes-v1',
    'ps-egalite-universites-filieres-selectives-v1',
    'renaissance-economie-generaliser-gouvernance-etablissement-public-experimental-volontaires-v1',
    'renaissance-economie-faciliter-mobilite-dirigeants-universites-v1',
    'renaissance-economie-equipe-presidence-universite-recrutee-sur-projet-v1',
    'ecologistes-programme-financer-durablement-universites-v1',
    'melenchon-reduire-taille-groupes-td-superieur-v1',
    'melenchon-former-etudiants-et-personnels-violences-discriminations-v1',
    'melenchon-mandat-unique-revocable-presidences-universite-v1',
    'melenchon-reformer-representation-universite-supprimer-prime-majoritaire-v1',
    'melenchon-controler-qualite-finances-mixite-prive-superieur-v1',
    'melenchon-referendum-fusions-universites-audit-v1',
    'melenchon-retirer-etablissements-superieur-classements-shanghai-v1',
    'melenchon-renforcer-antennes-universitaires-villes-moyennes-outre-mer-v1',
    'melenchon-integrer-grandes-ecoles-publiques-et-prepas-au-systeme-universitaire-v1',
    'melenchon-ouvrir-cours-universitaires-tous-publics-v1',
    'melenchon-proposer-alliance-universitaire-mediterranee-v1',
  ],
  'education-recherche': [
    'villepin-creer-des-chaires-pour-jeunes-enseignants-chercheurs-sur-appel-a-projets-v1',
    'melenchon-livre-renforcer-recherche-quantique-publique-v1',
    'roussel-pcf-refuser-tutelle-financiere-cnrs-v1',
    'glucksmann-rattraper-retard-investissement-recherche-cinq-ans-v1',
    'hatchikian-programme-national-successeur-horizon-europe-v1',
    'hatchikian-recherche-effets-psychologiques-reseaux-v1',
    'hatchikian-recherche-langue-signes-v1',
    'hatchikian-conseil-recherche-souverainete-v1',
    'hatchikian-financements-recherche-budget-15-pib-v1',
    'hatchikian-retour-chercheurs-expatries-v1',
    'hatchikian-poles-entreprises-universites-v1',
    'hatchikian-fin-aides-recherches-privees-commerciales-v1',
    'darboux-outre-mer-laboratoires-communs-v1',
    'ps-societe-politique-interne-protection-liberte-academique-v1',
    'melenchon-programme-favoriser-acces-libre-revues-scientifiques-francophones-v1',
    'lisnard-nov26-agence-innovation-franco-europeenne-v1',
    'renaissance-economie-faciliter-mobilites-temporaires-chercheurs-prive-v1',
    'renaissance-economie-consolider-formation-entrepreneuriale-jeunes-chercheurs-v1',
    'renaissance-economie-evaluer-innovation-au-meme-niveau-enseignement-recherche-v1',
    'renaissance-economie-former-doctorants-valoriser-competences-et-insertion-v1',
    'renaissance-economie-etendre-theses-cifre-et-stages-entreprise-v1',
    'renaissance-economie-insertion-docteurs-indicateurs-et-objectifs-v1',
    'branco-voie-diffuser-recherche-nationale-libre-acces-v1',
    'tondelier-parite-direction-recherche-v1',
    'tondelier-sante-environnementale-comite-scientifique-premier-ministre-v1',
    'lisnard-ne-agriculture-recentrer-inrae-recherche-appliquee-v1',
    'ecologistes-programme-relever-salaires-recherche-publique-v1',
    'ecologistes-programme-statut-jeunes-chercheurs-v1',
    'ecologistes-programme-proteger-libertes-academiques-v1',
    'ecologistes-programme-ouvrir-recherche-et-licences-v1',
    'ecologistes-programme-creer-haut-comite-recherche-v1',
    'ecologistes-programme-partager-royalties-brevets-laboratoires-v1',
    'ecologistes-programme-creer-dix-instituts-carnot-v1',
    'ecologistes-programme-verdir-credit-impot-recherche-v1',
    'ecologistes-programme-doubler-financement-europeen-recherche-v1',
    'retailleau-lr-recherche-tutelles-sectorielles-organismes-v1',
    'retailleau-lr-recherche-ajouter-evaluation-economique-hceres-v1',
    'retailleau-lr-recherche-ministere-industrie-espace-innovation-v1',
    'retailleau-lr-recherche-reorganiser-operateurs-innovation-v1',
    'retailleau-lr-recherche-ouvrir-mobilite-chercheurs-entreprises-v1',
    'retailleau-lr-recherche-creer-position-agent-innovateur-v1',
    'retailleau-lr-recherche-relever-financement-instituts-carnot-v1',
    'retailleau-lr-recherche-consacrer-3-pour-cent-budget-aux-jeunes-entreprises-v1',
    'retailleau-lr-recherche-conditionner-labex-a-partenariats-v1',
    'retailleau-lr-recherche-augmenter-remuneration-debut-recherche-strategique-v1',
    'retailleau-lr-recherche-contrats-cibles-chercheurs-experimentes-v1',
    'retailleau-lr-recherche-piloter-retours-horizon-sgae-v1',
    'retailleau-lr-recherche-recherche-prioriser-demandes-europeennes-v1',
    'branco-voie-reformer-cnrs-principe-harnack-v1',
    'branco-voie-fablabs-etat-universites-v1',
    'branco-voie-refonder-academie-institut-college-france-v1',
    'retailleau-lr-industrie-redeployer-postes-chercheurs-strategiques-v1',
    'melenchon-former-enseignement-pendant-doctorat-v1',
    'melenchon-plurialiser-encadrement-doctoral-v1',
    'melenchon-ouvrir-conge-recherche-apres-accueil-enfant-v1',
    'melenchon-restreindre-zrr-secteurs-sensibles-v1',
    'melenchon-evaluation-qualitative-carrieres-scientifiques-v1',
    'melenchon-conditionner-aides-revues-scientifiques-democratie-comites-v1',
    'melenchon-debattre-recrutement-national-cnu-v1',
    'melenchon-creer-section-cnu-economie-et-societe-v1',
    'melenchon-financer-programmes-publics-recherche-secteurs-avenir-v1',
    'melenchon-creer-etablissement-public-industriel-ia-v1',
    'melenchon-financer-recherches-associant-citoyens-v1',
    'melenchon-developper-centres-culture-scientifique-technique-industrielle-v1',
    'melenchon-exiger-doctorat-encadrement-politiques-scientifiques-v1',
    'melenchon-associer-lycees-programmes-recherche-v1',
    'groupe-rn-france-entreprend-moderniser-laboratoires-recherche-publique-v1',
    'groupe-rn-france-entreprend-revoir-evaluation-recherche-fondamentale-v1',
    'retailleau-lr-partenariats-recherche-industrie-ia-cifre-v1',
  ],
  'securite-violences-sexistes': [
    'melenchon-livre-loi-violences-sexistes-budget-trois-milliards-v1',
    'roussel-pcf-renforcer-loi-lutte-prostitution-v1',
    'roussel-pcf-augmenter-financements-associations-feministes-v1',
    'ps-egalite-lieux-accueil-vss-24h-departement-v1',
    'ps-egalite-fin-correctionnalisation-viols-v1',
    'ps-egalite-ineligibilite-obligatoire-violences-sexuelles-familiales-v1',
    'villepin-synthese-suivi-soins-auteurs-violences-femmes-enfants-v1',
    'branco-voie-introduire-presomption-responsabilite-proxenetisme-mineurs-v1',
    'tondelier-handicap-dispositifs-alerte-pour-violences-v1',
    'kazib-accorder-conges-payes-victimes-violences-v1',
    'tondelier-livret-formation-continue-violences-enfants-v1',
    'tondelier-livret-doubler-salles-audition-melanie-v1',
    'branco-voie-abroger-loi-schiappa-v1',
    'branco-voie-plan-violences-sexuelles-et-conjugales-lgbt-v1',
    'branco-voie-etatiser-foyers-femmes-victimes-violences-v1',
    'branco-voie-etendre-pharos-violences-intrafamiliales-sexuelles-v1',
    'roussel-congres-soutenir-loi-cadre-violences-sexuelles-v2',
    'villepin-programme-proposition-182-v1',
    'melenchon-feminisme-coordonner-statistiques-violences-v1',
    'melenchon-feminisme-campagnes-permanentes-violences-v1',
    'melenchon-feminisme-prevenir-harcelement-par-urbanisme-v1',
    'melenchon-feminisme-statut-victime-sans-procedure-penale-v1',
    'melenchon-feminisme-psychotraumatisme-prise-en-charge-victimes-v1',
    'melenchon-feminisme-reduire-delai-audience-conjoint-violent-v1',
    'melenchon-feminisme-telephones-grave-danger-bracelets-v1',
    'melenchon-feminisme-renforcer-effectifs-3919-v1',
    'melenchon-feminisme-aide-urgence-violences-seuil-pauvrete-v1',
    'melenchon-feminisme-protection-signalement-et-victimes-excision-v1',
    'melenchon-feminisme-faciliter-liquidation-patrimoine-victimes-v1',
    'melenchon-feminisme-cellule-urgence-commissariat-victimes-v1',
    'melenchon-feminisme-plainte-a-hopital-victimes-v1',
    'melenchon-feminisme-formation-professionnels-psychotraumatisme-v1',
    'melenchon-feminisme-interpretariat-plainte-femmes-etrangeres-v1',
    'melenchon-feminisme-moyens-recours-unites-medico-judiciaires-v1',
    'melenchon-feminisme-pole-violences-intrafamiliales-cour-appel-v1',
    'melenchon-feminisme-reformer-indemnisation-vss-v1',
    'melenchon-ruralites-referents-municipaux-discriminations-v1',
    'delmur-aide-protection-conjoint-victime-v1',
    'delmur-protection-victimes-conjugal-v1',
    'delmur-eviter-confrontation-victimes-agressions-v1',
    'melenchon-rendre-independants-signalements-violences-universite-v1',
    'melenchon-doter-etablissements-cellules-violences-personnels-permanents-v1',
    'place-publique-appuyer-europe-definition-viol-consentement-v1',
    'renaissance-regalien-prescription-glissante-victimes-majeures-v1',
    'renaissance-regalien-cumul-circonstances-aggravantes-viol-v1',
    'renaissance-regalien-ordonnances-protection-hors-couple-v1',
  ],
  'education-orientation-metiers': [
    'riner-decouvrir-metiers-des-le-college-v2',
    'lepen-ouvrir-voies-professionnelle-technologique-des-la-quatrieme-v2',
    'melenchon-livre-orientation-droit-seconde-chance-v1',
    'melenchon-livre-supprimer-stages-obligatoires-troisieme-seconde-v2',
    'lepen-former-enseignants-aux-filieres-professionnelles-orientation-v1',
    'glucksmann-preparer-orientation-plus-tot-v1',
    'hatchikian-pilotage-commun-cned-onisep-v1',
    'darboux-partenariats-ecoles-universites-entreprises-v1',
    'equinoxe-detail-stages-ateliers-metiers-manuels-v1',
    'equinoxe-detail-presentation-metiers-sante-lycee-v1',
    'renaissance-economie-conferences-definir-filieres-formation-prioritaires-v1',
    'renaissance-economie-doubles-diplomes-numeriques-ecologiques-v1',
    'villepin-synthese-orientation-emploi-mentorat-lyceens-etudiants-v1',
    'equinoxe-campagne-decharge-professeurs-principaux-terminales-cio-v1',
    'philippe-complement-compter-premiers-secours-dans-parcoursup-v1',
    'glucksmann-ppj-decouvrir-metiers-et-renforcer-passerelles-filiere-v1',
    'retailleau-lr-formation-missions-locales-apres-brevet-v1',
    'retailleau-lr-formation-dossier-numerique-suivi-45-jours-v1',
    'retailleau-lr-formation-college-immersions-et-entretiens-v1',
    'saforcada-charte-semestres-passerelles-changer-dominante-college-v1',
    'saforcada-charte-campus-metiers-communs-et-resultats-publics-v1',
    'saforcada-charte-afficher-couts-resultats-et-debouches-formations-v1',
    'villepin-programme-proposition-196-v1',
    'melenchon-ruralites-forums-metiers-itinerants-ruraux-v1',
    'melenchon-transformer-but-en-licences-lut-v1',
    'place-publique-creer-suivi-academique-reforme-lycees-professionnels-v1',
    'branco-confier-lorientation-scolaire-aux-professeurs-principaux-v1',
    'roussel-remplacer-parcoursup-monmaster-v1',
    'lisnard-remplacer-parcoursup-orientation-v1',
  ],
  'travail-formation-professionnelle': [
    'philippe-travail-reconversion-ia-v2',
    'glucksmann-revoir-aides-apprentissage-batiment-deux-mois-v1',
    'attal-vingt-millions-salaries-ia-v2',
    'glucksmann-former-travailleurs-ia-toute-carriere-v1',
    'retailleau-lci-formation-courte-avant-embauche-engagement-v1',
    'retailleau-lci-remunerer-organismes-formation-selon-resultats-v1',
    'ps-egalite-revaloriser-personnels-petite-enfance-v1',
    'roussel-renforcer-formation-cybersecurite-travailleurs-v1',
    'equinoxe-detail-certifications-metiers-avenir-v1',
    'equinoxe-detail-conseil-reconversion-secteurs-declin-v1',
    'melenchon-plan-reconversion-salaries-complementaires-v1',
    'ps-egalite-formation-gratuite-sans-diplome-v1',
    'ps-egalite-relever-age-apprentissage-handicap-v1',
    'renaissance-economie-droit-reconversion-metiers-penibles-en-transition-v1',
    'renaissance-economie-certifier-formations-management-et-associer-opco-v1',
    'renaissance-economie-poles-regionaux-competences-industries-v1',
    'melenchon-plan-formation-bafa-encadrement-animation-v1',
    'attal-complement-formation-ia-tous-publics-v2',
    'tondelier-montagne-fonds-transition-metiers-montagne-v1',
    'lepen-rn-maintenir-acces-cpf-permis-actifs-v1',
    'saforcada-charte-reconnaitre-maintien-remuneration-lors-passage-tuteur-industrie-v1',
    'retailleau-lr-formation-debat-parlementaire-competences-v1',
    'retailleau-lr-formation-carte-opposable-besoins-regions-v1',
    'retailleau-lr-formation-barreme-national-couts-formation-v1',
    'retailleau-lr-formation-ecarter-permis-legers-cpf-v1',
    'retailleau-lr-formation-moduler-cpf-selon-cofinancement-v1',
    'retailleau-lr-formation-reorienter-credits-preparations-emploi-v1',
    'saforcada-charte-territorialiser-formation-metiers-zones-rurales-v1',
    'branco-voie-reformer-financement-formation-professionnelle-v1',
    'branco-voie-plan-formation-metiers-industriels-v1',
    'tondelier-livret-financer-cpf-travailleurs-handicapes-v1',
    'tondelier-livret-conge-reconversion-universel-remunere-v1',
    'tondelier-livret-abonder-cpf-formations-ecologiques-v1',
    'retailleau-lr-agriculture-augmenter-effectifs-enseignement-technique-v1',
    'retailleau-lr-agriculture-monter-en-volume-formations-veterinaires-agronomes-v1',
    'retailleau-lr-agriculture-deployer-bachelor-agro-v1',
    'retailleau-lr-industrie-partager-pilotage-formation-etat-partenaires-v1',
    'retailleau-lr-industrie-aide-recrutement-preapprenti-6000-v1',
    'groupe-rn-ia-former-salaries-reconvertir-metiers-automatisation-v1',
    'melenchon-livre-formations-ecosystemes-essences-locales-v1',
    'melenchon-ruralites-formations-renovation-du-cap-licence-v1',
    'melenchon-garantir-gratuite-formation-continue-equipement-v1',
    'melenchon-donner-priorite-organismes-formation-publics-v1',
    'melenchon-organiser-alternances-selon-interet-pedagogique-v1',
    'melenchon-creer-conseil-national-qualification-professionnelle-v1',
    'melenchon-confier-vae-centres-polytechniques-diplomes-etat-v1',
    'melenchon-creer-passerelles-formation-pro-cap-bts-ingenieur-v2',
    'attal-suite-retablir-aides-apprentissage-v1',
    'groupe-rn-france-entreprend-recentrer-aides-apprentissage-metiers-besoins-v1',
    'groupe-rn-france-entreprend-assises-formation-branches-professionnelles-v1',
    'retailleau-lr-abonder-cpf-ia-sans-employeur-v1',
    'retailleau-lr-tripler-effort-formation-transitions-ia-v1',
  ],
  'logement-premier-achat': [
    'roussel-ffb-aide-pierre-primoaccedants-outre-mer-v1',
    'retailleau-lr-logement-confier-foncier-public-organismes-foncier-solidaire-v1',
    'retailleau-lr-logement-information-systematique-location-accession-v1',
    'retailleau-lr-logement-fonds-mutualisation-decote-achats-hlm-v1',
    'retailleau-campagne-caisse-depots-prendre-interets-ptz-v1',
    'retailleau-campagne-deployer-brs-location-accession-v1',
    'place-publique-developper-bail-reel-solidaire-a-grande-echelle-v1',
    'villepin-banque-publique-logement-v1',
    'philippe-exonerer-de-droits-de-mutation-le-premier-achat-immobilier-avant-35-ans-v1',
    'dlf-pret-accession-classes-moyennes-v2',
    'melenchon-credit-acquisition-clauses-antispeculatives-v1',
  ],
  'fiscalite-ecologique': [
    'retailleau-lci-financer-transition-credit-impot-plutot-que-cee-v1',
    'hatchikian-taxe-compensatoire-carbone-importations-v1',
    'darboux-incitations-fiscales-entreprises-ecoresponsables-v1',
    'tondelier-sante-environnementale-taxe-recherche-environnementale-v1',
    'tondelier-sante-environnementale-redevance-phytopharmaceutiques-phosphates-v1',
    'ecologistes-programme-taxer-superprofits-petrogazier-et-maritime-v1',
    'ecologistes-programme-fixer-malus-poids-1300-1600-v1',
    'ecologistes-programme-taxer-bouteilles-plastique-v1',
    'branco-voie-defiscaliser-circuits-courts-agricoles-v1',
    'branco-voie-augmenter-taxe-terrains-nus-constructibles-v1',
    'place-publique-supprimer-niches-et-exemptions-fiscales-polluantes-v1',
    'renaissance-climat-experimenter-fiscalite-carbone-menages-v1',
  ],
  'fiscalite-depenses-publiques': [
    'melenchon-outre-mer-plan-investissement-v1',
    'polony-reduire-niches-fiscales-v1',
    'philippe-finances-moitie-effort-depenses-sociales-v1',
    'melenchon-budget-2027-restaurer-les-credits-services-publics-v1',
    'attal-nov29-annee-blanche-depenses-etat-v1',
    'zemmour-septembre-depenses-publiques-50-pourcent-pib-v1',
    'lepen-viser-nouvelles-et-reconduction-depenses-ministre-comptes-v1',
    'villepin-synthese-soumettre-reforme-fiscale-referendum-blocage-v1',
    'villepin-synthese-conference-finances-publiques-avec-citoyens-v1',
    'melenchon-plan-compenser-revalorisation-point-indice-collectivites-v1',
    'retailleau-comptes-conditionner-concours-operateurs-resultats-v1',
    'patriotes-projet-reduire-doublons-fonction-publique-territoriale-v1',
    'patriotes-projet-reduire-soutiens-energies-alternatives-bouclier-v1',
    'lisnard-regle-or-depenses-fonctionnement-v2',
    'patriotes-projet-reduire-regimes-speciaux-elus-v1',
    'patriotes-projet-reduire-ministeres-non-regaliens-v1',
    'retailleau-campagne-supprimer-ou-reintegrer-agences-operateurs-v1',
    'saforcada-charte-reexaminer-periodiquement-agences-et-operateurs-v1',
    'dupont-aignan-cahier-supprimer-subventions-associations-v1',
    'branco-voie-fusion-fonds-nationaux-tva-differenciee-v1',
    'delmur-rationaliser-achats-publics-v1',
    'delmur-fusionner-organismes-publics-juges-inutiles-v1',
    'place-publique-auditer-depense-avant-investissement-public-supplementaire-v1',
    'renaissance-climat-regles-budgetaires-ue-investissements-climat-v1',
    'renaissance-climat-caisse-amortissement-dette-ecologique-v1',
  ],
  'sante-sante-mentale': [
    'mourguy-udg-service-public-pedopsychiatrie-entree-maternelle-v1',
    'melenchon-plan-reperage-troubles-psychiques-enfants-v1',
    'villepin-synthese-reperage-pair-aidance-lycees-v1',
    'villepin-synthese-lieux-accueil-jeunes-gratuits-sans-orientation-v1',
    'equinoxe-campagne-elargir-mon-soutien-psy-v1',
    'glucksmann-ppj-recruter-psychologues-enseignement-v1',
    'glucksmann-ppj-creer-unites-crise-psychiatrique-jeunes-v1',
    'delmur-rembourser-suivi-psychologique-v1',
    'delmur-controles-sante-mentale-semestriels-v1',
    'philippe-bilans-sante-mentale-six-douze-v2',
    'lisnard-sante-strategie-sante-mentale-v1',
    'melenchon-recruter-davantage-de-psychologues-dans-les-universites-v2',
    'melenchon-lits-pedopsychiatrie-360-v1',
    'villepin-proposer-aux-jeunes-des-rendez-vous-de-sante-mentale-a-des-ages-cles-v1',
    'renaissance-regalien-entretien-psychologique-jdc-v1',
    'philippe-donner-acces-a-des-interlocuteurs-de-confiance-pour-la-sante-mentale-a-lecole-v1',
    'melenchon-rembourser-la-psychotherapie-aux-moins-de-26-ans-v1',
    'melenchon-plan-ouvrir-centres-medico-psycho-pedagogiques-v1',
  ],
  'securite-cybercriminalite': [
    'place-publique-brigades-cyber-sentinelle-v1',
    'tondelier-livret-sanction-plateformes-profit-exploitation-mineur-v1',
    'branco-voie-separer-office-crimes-humanite-services-haine-en-ligne-v1',
    'melenchon-feminisme-former-justice-police-cyberviolences-v1',
    'melenchon-feminisme-criminaliser-deepfakes-sexuels-non-consentis-v1',
    'delmur-brigades-arnaques-internet-v1',
    'renaissance-regalien-commandement-cyber-enquetes-complexes-v1',
    'renaissance-regalien-former-policiers-cyber-ia-v1',
    'renaissance-regalien-reseau-europeen-cyber-enqueteurs-v1',
  ],
  'securite-reinsertion-prison': [
    'darboux-reinsertion-formation-professionnelle-detenus-v1',
    'melenchon-feminisme-stages-auteurs-violences-systematiques-v1',
    'delmur-doubler-travaux-interet-general-recidive-v1',
    'renaissance-regalien-officiers-controle-probation-v1',
    'becht-centres-reinsertion-militaires-v1',
    'philippe-etablissements-reinsertion-soin-mineurs-v2',
    'dupont-aignan-developper-la-formation-le-travail-et-les-programmes-de-deradicalisation-en-pr-v1',
    'place-publique-adapter-peines-et-renover-prisons-contre-surpopulation-v1',
  ],
  'numerique-recommandations': [
    'tondelier-solitude-encadrer-recommandations-captant-attention-v1',
    'melenchon-feminisme-limiter-recommandations-masculinistes-jeunes-v1',
    'renaissance-regalien-arcom-analyse-biais-plateformes-v1',
  ],
  'climat-mobilite-electrique': [
    'batho-rapprocher-domicile-travail-v1',
    'villepin-leasing-social-electrique-v1',
    'melenchon-programme-diffuser-voitures-electriques-legeres-v1',
    'ps-securites-leasing-electriques-occasion-zfe-v1',
    'renaissance-climat-tva-vehicules-electriques-cinq-ans-v1',
    'renaissance-climat-retrofit-reseau-garages-v1',
    'renaissance-climat-aides-quadricycles-electriques-v1',
    'renaissance-climat-garages-solidaires-reconditionnement-v1',
    'renaissance-climat-zones-faibles-emissions-volontaires-v1',
    'renaissance-climat-prix-kwh-bornes-recharge-v1',
  ],
  'climat-matieres-premieres-recyclage': [
    'place-publique-mines-raffineries-metaux-critiques-v1',
    'retailleau-lr-electricite-filiere-batteries-transformer-matieres-cellules-v1',
    'tondelier-label-exploitation-miniere-durable-v1',
    'saforcada-charte-accelerer-inventaire-ressources-minerales-et-transformation-v1',
    'renaissance-climat-contrats-achat-matieres-recyclees-v1',
  ],
  'education-evaluation-diplomes': [
    'polony-evaluations-nationales-certifications-anonymes-v3',
    'lisnard-instance-independante-evaluation-ecoles-v1',
    'lisnard-rendre-accessibles-evaluations-ecoles-trois-criteres-v1',
    'lisnard-evaluations-cm2-sixieme-troisieme-v2',
    'lisnard-evaluation-debat-national-ecole-v1',
    'lisnard-retablir-notes-chiffrees-ecole-v1',
    'melenchon-livre-retablir-diplome-national-baccalaureat-v1',
    'zemmour-examens-selectifs-progression-scolaire-v1',
    'lepen-jeunes-supprimer-controle-continu-bac-v1',
    'lepen-jeunes-avancer-bac-deuxieme-quinzaine-mai-v1',
    'philippe-franceinfo-multiplier-evaluations-sans-ia-v1',
    'hatchikian-evaluations-nationales-annuelles-v1',
    'villepin-chronique-evaluations-nationales-chaque-fin-annee-v1',
    'villepin-chronique-certifications-competences-individualisees-v1',
    'equinoxe-campagne-certificat-etudes-passage-niveau-v1',
    'equinoxe-campagne-evaluer-effets-reforme-bac-lycee-v1',
    'retailleau-lr-formation-brevet-aptitudes-affectation-v1',
    'saforcada-charte-evaluations-courtes-debut-et-fin-etapes-v1',
    'saforcada-charte-redoublement-cible-apres-soutien-v1',
    'delmur-evaluation-controle-continu-v1',
    'philippe-suite-devoirs-entrainement-bac-hors-parcoursup-v1',
    'groupe-rn-france-entreprend-brevet-orientation-voie-apres-troisieme-v1',
    'branco-education-acces-lycee-v2',
    'branco-education-examen-sixieme-v1',
    'branco-examen-national-fin-licence-v1',
    'branco-baccalaureat-epreuves-terminales-v1',
    'dlf-bac-controle-continu-v1',
  ],
  'sante-industrie-produits-medicaux': [
    'mourguy-udg-commission-tripartite-prix-medicaments-v1',
    'melenchon-livre-relancer-fabrication-medicaments-pharmacies-hospitalieres-v1',
    'melenchon-livre-nationaliser-filiales-medicaments-critiques-v1',
    'melenchon-livre-controler-prix-produits-sante-et-publier-couts-reels-v1',
    'roussel-pcf-materiel-medical-pole-public-v1',
    'hatchikian-agence-publique-medicament-recherche-v1',
    'hatchikian-plan-medicament-usines-brevets-stock-v1',
    'hatchikian-rendre-publics-effets-indesirables-v1',
    'hatchikian-creer-centre-public-production-chimiotherapies-generiques-v1',
    'hatchikian-negocier-prix-traitements-vitaux-pole-public-v1',
    'melenchon-plan-vente-medicaments-unite-v1',
    'melenchon-plan-reserve-strategique-medicaments-v1',
    'melenchon-plan-conditionner-aides-recherche-vaccins-medicaments-v1',
    'melenchon-plan-fin-certification-privee-dispositifs-medicaux-v1',
    'lisnard-ne-sante-accelerer-evaluation-innovations-v1',
    'branco-voie-reformer-prescription-et-tarifs-medicaments-v1',
    'branco-voie-reprimer-penalement-conflits-interets-laboratoires-v1',
    'reconquete-relocaliser-medicaments-essentiels-v1',
    'melenchon-interdire-la-publicite-sur-les-medicaments-et-les-visites-de-promotion-medica-v1',
    'ps-relocaliser-la-production-de-generiques-dans-un-pole-commun-du-medicament-v1',
    'philippe-medicaments-production-essais-v1',
    'roussel-congres-pole-public-medicament-v1',
    'dupont-aignan-rendre-publics-les-criteres-de-fixation-du-prix-des-medicaments-v1',
    'dupont-aignan-fixer-un-seuil-national-de-fabrication-pour-certains-principes-actifs-strategi-v1',
  ],
  'institutions-normes-evaluation': [
    'philippe-loi-annuelle-suppression-normes-v1',
    'attal-ref-etendre-procedures-rapides-exemple-notre-dame-v1',
    'retailleau-ref-interdire-surtransposition-par-loi-organique-v1',
    'lepen-donner-prefets-pouvoir-derogatoire-projets-industriels-v1',
    'dupont-aignan-commission-professionnels-normes-construction-v1',
    'zemmour-supprimer-surtranspositions-normes-europeennes-industrie-v1',
    'branco-voie-developper-alternatives-organes-normalisation-americains-v1',
    'lisnard-ne-agriculture-inverser-charge-preuve-formalites-v1',
    'egger-autoriser-derogations-locales-dans-competences-deleguees-v1',
    'retailleau-lr-regles-duree-maximale-normes-economiques-v1',
    'retailleau-lr-regles-etudes-impact-opposables-plans-execution-v1',
    'retailleau-lr-regles-evaluation-independante-etudes-impact-v1',
    'retailleau-lr-regles-phases-pilotes-bilan-cinq-ans-v1',
    'retailleau-lr-regles-filiere-juristes-rediger-normes-v1',
    'retailleau-lr-regles-commissions-reforme-avant-projets-publics-v1',
    'retailleau-lr-regles-redeployer-agents-vers-controle-accompagnement-v1',
    'retailleau-lr-regles-elargir-rescrit-opposable-v1',
    'retailleau-lr-regles-certificats-conformite-administrative-v1',
    'retailleau-lr-regles-inventorier-surtranspositions-europeennes-v1',
    'retailleau-lr-regles-abroger-surtranspositions-loi-unique-v1',
    'retailleau-lr-regles-reclasser-dispositions-techniques-par-decret-v1',
    'retailleau-lr-regles-autodeclaration-conformite-controles-cibles-v1',
    'saforcada-charte-analyser-souverainete-textes-et-contrats-publics-v1',
    'saforcada-charte-fiche-impact-nouvelles-normes-v1',
    'saforcada-charte-loi-annuelle-simplification-et-clause-caducite-v1',
    'saforcada-charte-reexaminer-normes-europeennes-et-surtransposition-v1',
    'saforcada-charte-test-commune-suspendre-texte-avis-defavorable-v1',
    'saforcada-charte-publier-indicateurs-annuels-simplification-v1',
    'saforcada-charte-signaler-procedures-inutiles-et-corriger-reformes-v1',
    'branco-voie-abroger-normes-contraintes-pme-collectivites-v1',
    'reconquete-fin-surtransposition-normes-agricoles-v1',
    'groupe-rn-france-entreprend-consultation-entreprises-syndicats-reecriture-normes-v1',
    'rn-androuet-revoir-directives-oiseaux-habitats-v1',
    'knafo-tech-deux-regles-retirees-secteurs-strategiques-v1',
  ],
  'travail-sante-securite': [
    'ps-securites-reconnaitre-maladies-expositions-toxiques-travail-v1',
    'melenchon-programme-doubler-inspection-travail-pouvoir-interrompre-chantier-climat-v1',
    'melenchon-programme-fixer-minimum-maximum-temperatures-locaux-travail-v1',
    'philippe-mieux-reconnaitre-cancers-professionnels-pompiers-v1',
    'tondelier-solitude-prendre-en-compte-isolement-enquetes-travail-v1',
    'roussel-secu-faciliter-nouveaux-tableaux-maladies-pro-v1',
    'roussel-secu-proteger-controleurs-carsat-v1',
    'tondelier-livret-200-inspecteurs-travail-v1',
    'tondelier-livret-augmenter-effectifs-medecine-travail-v1',
    'tondelier-livret-reconnaitre-burn-out-maladie-professionnelle-v1',
    'tondelier-livret-commissions-sante-securite-entreprise-v1',
    'tondelier-livret-droit-retrait-canicule-vigilance-4-v1',
    'tondelier-livret-proteger-travailleuses-enceintes-canicule-v1',
    'groupe-rn-france-entreprend-conference-accidents-travail-v1',
    'retailleau-lr-conseil-amont-inspection-travail-v1',
  ],
  'fiscalite-controle-impot': [
    'lepen-fixer-amende-minimale-au-dessus-prejudice-economique-v1',
    'melenchon-programme-permettre-justice-engager-poursuites-fraude-fiscale-v1',
    'retailleau-comptes-securiser-identite-et-controles-aleatoires-aides-v1',
    'retailleau-comptes-croiser-fichiers-fiscaux-ia-controles-transfrontaliers-v1',
    'retailleau-comptes-mesurer-ecart-fraude-fiscale-et-sociale-v1',
    'patriotes-projet-lutter-optimisation-fiscale-grands-groupes-v1',
    'ecologistes-programme-taux-minimum-multinationales-via-onu-v1',
    'branco-voie-delit-non-declaration-comptes-etrangers-v1',
    'branco-voie-commissaire-comptes-dons-defiscalisation-v1',
    'branco-voie-recompenser-signalements-fraude-fiscale-v1',
    'branco-voie-abaisser-seuil-signalement-fraude-fiscale-v1',
    'branco-voie-acces-universel-registre-beneficiaires-effectifs-v1',
    'retailleau-lr-normes-alleger-piste-audit-tva-v1',
    'groupe-rn-france-entreprend-creer-ministere-lutte-fraudes-v1',
    'ps-renforcer-les-effectifs-du-controle-fiscal-v1',
    'becht-reorganiser-la-lutte-contre-le-blanchiment-et-la-fraude-fiscale-et-sociale-v1',
    'melenchon-mettre-fin-cjip-fraude-fiscale-v1',
    'dlf-bercy-fraude-carrousel-tva-v1',
  ],
  'europe-politique-monetaire': [
    'hatchikian-refuser-euro-numerique-programmable-v1',
    'darboux-mandat-bce-plein-emploi-transition-v1',
    'patriotes-projet-franc-flottement-controle-v1',
    'patriotes-projet-nouveau-franc-loi-monetaire-initiale-v1',
    'groupe-rn-france-entreprend-mandat-bce-plein-emploi-productivite-v1',
    'groupe-rn-france-entreprend-politique-monetaire-projets-strategiques-v1',
  ],
  'numerique-achats-logiciels': [
    'dlf-preference-achats-publics-numeriques-v1',
    'dlf-logiciels-administrations-licences-gratuites-v1',
    'saforcada-charte-choisir-logiciels-publics-selon-risque-dependance-v1',
    'saforcada-charte-outils-numeriques-publics-communs-et-interoperables-v1',
    'knafo-tech-marches-strategiques-entreprises-europeennes-v1',
    'hatchikian-deployer-cloud-public-libre-auditable-reversible-v1',
    'hatchikian-numerique-souverain-universites-v1',
    'melenchon-deployer-logiciels-libres-universites-recherche-v1',
    'ecologistes-programme-prioriser-logiciels-libres-ia-souveraines-v1',
  ],
  'numerique-cloud-sensible': [
    'hatchikian-heberger-donnees-etat-collectivites-france-v1',
    'hatchikian-deployer-cloud-public-libre-auditable-reversible-v1',
    'villepin-chronique-cloud-europeen-confiance-v1',
    'saforcada-charte-maitriser-hebergement-donnees-regaliennes-v1',
    'knafo-tech-cloud-eucs-niveau-eleve-secnumcloud-v1',
    'saforcada-proteger-cloud-donnees-sensibles-extraterritorialite-v1',
    'retailleau-institutions-plan-vauban-cyber-v1',
  ],
  'travail-indemnisation-chomage': [
    'zemmour-indemniser-deux-ans-salaries-fermeture-usine-v1',
    'retailleau-lr-appliquer-reforme-assurance-chomage-juin-2024-v1',
    'retailleau-lr-degressivite-et-rechargement-chomage-hauts-revenus-v1',
    'melenchon-livre-recalculer-indemnites-chomage-derniers-salaires-v1',
    'villepin-chronique-reassurance-europeenne-assurance-chomage-v1',
    'renaissance-economie-ouvrir-assurance-chomage-entrepreneurs-cotisants-v1',
    'branco-voie-degressivite-chomage-et-caisse-professionnelle-v1',
    'branco-voie-chomage-trois-mois-demission-v1',
    'branco-voie-statut-social-commun-actifs-v1',
    'tondelier-livret-assurance-chomage-artistes-auteurs-v1',
    'tondelier-livret-statut-joueurs-esport-v1',
    'tondelier-livret-indexer-allocations-chomage-v1',
    'tondelier-livret-assurance-chomage-europeenne-v1',
    'tondelier-livret-clause-conscience-tous-salaries-v1',
    'melenchon-indemniser-le-chomage-des-la-fin-du-contrat-v1',
    'ps-verser-automatiquement-lallocation-chomage-v1',
    'mikolajczak-social-allocation-chomage-v1',
    'bonnal-indemnisation-chomage-plus-stricte-v1',
    'retailleau-lr-suspendre-indemnite-refus-offre-apres-reconversion-v1',
    'retailleau-lr-indemnisation-ruptures-six-mois-v1',
    'retailleau-lr-base-salaire-francais-transfrontaliers-v1',
    'philippe-travail-chomage-douze-mois-v1',
    'legendre-baisse-prestations-chomage-v1',
    'groupe-rassemblement-national-exiger-un-pointage-mensuel-a-france-travail-pour-toucher-l-v1',
    'revillon-apreval-garantir-emploi-par-operateurs-publics-v3',
    'tinland-revenu-universel-v1',
  ],
  'numerique-cybersecurite': [
    'fauvergue-unites-numeriques-stupefiants-v1',
    'fauvergue-capacites-france-cooperation-europe-cyber-v1',
    'melenchon-livre-plan-urgence-cryptographie-post-quantique-v1',
    'retailleau-lr-electricite-auditer-installations-critiques-et-remplacer-equipements-v1',
    'retailleau-lr-electricite-interdire-telegestion-fournisseurs-a-risque-v1',
    'retailleau-lr-electricite-marches-publics-electriques-criteres-securite-v1',
    'saforcada-charte-obligations-cyber-et-continuite-soins-v1',
    'retailleau-lr-doctrine-continuite-services-isolement-v1',
  ],
  'numerique-regulation-ia': [
    'batho-centres-donnees-ressources-v1',
    'melenchon-bourget-rejoindre-regulation-mondiale-ia-v1',
    'ps-societe-presumer-entrainement-ia-oeuvres-droit-auteur-v1',
    'villepin-chronique-renoncer-modeles-ia-hors-seuils-danger-v1',
    'villepin-chronique-approfondir-ai-act-europeen-v1',
    'lisnard-nov26-alliance-democraties-regulation-ia-v1',
    'attal-complement-reviser-ai-act-v1',
    'villepin-programme-proposition-93-v1',
    'groupe-rn-ia-charte-mondiale-onu-v1',
    'groupe-rn-ia-abroger-partiellement-ai-act-v1',
    'groupe-rn-ia-derogation-rgpd-entrainement-ia-v1',
    'attal-regulation-internationale-ia-v1',
    'bonnal-allegement-reglement-europeen-ia-v1',
    'retailleau-lr-loi-execution-ia-derogations-limitees-v1',
  ],
  'retraites-cumul-emploi': [
    'collovati-exonerer-de-cotisations-le-salaire-des-retraites-qui-travaillent-v1',
    'retailleau-lr-exoneration-seniors-trimestres-avant-age-v1',
    'dupont-aignan-retraites-age-maintien-v1',
    'lepen-exonerer-cotisations-apres-tous-droits-v1',
    'philippe-developper-retraite-progressive-cumul-v1',
    'lisnard-exonerer-cotisations-soignants-liberaux-cumul-v1',
  ],
  'education-arts-et-culture': [
    'riner-acces-sport-culture-associations-v1',
    'place-publique-pacte-culturel-limiter-externalisations-v1',
    'melenchon-livre-depenses-culture-un-pourcent-pib-v1',
    'lisnard-video-projet-national-eveil-musical-v1',
    'hatchikian-priorite-culture-francophone-audiovisuel-v1',
    'hatchikian-supprimer-centre-national-cinema-v1',
    'hatchikian-soutenir-enseignement-et-programmes-cultures-regionales-v1',
    'hatchikian-reorienter-aides-culture-artistes-locaux-independants-v1',
    'ps-societe-taxe-amazon-soutenir-livre-librairies-v1',
    'ps-societe-supprimer-tarification-dynamique-culture-sport-v1',
    'villepin-chronique-delegation-industries-culturelles-v1',
    'villepin-chronique-fonds-europeen-souverainete-culturelle-v1',
    'villepin-chronique-conserver-prix-unique-livre-v1',
    'villepin-chronique-soutenir-librairies-independantes-v1',
    'villepin-chronique-contribution-culture-reseaux-sociaux-v1',
    'villepin-chronique-redevance-exploitation-domaine-public-v1',
    'villepin-chronique-contribution-droits-auteurs-decedes-v1',
    'villepin-chronique-mecenat-label-utilite-culturelle-v1',
    'villepin-chronique-bourses-de-premiere-creation-v1',
    'villepin-chronique-fonds-national-diffusion-spectacles-v1',
    'villepin-chronique-prime-mutualisation-preachats-spectacles-v1',
    'villepin-chronique-evaluation-independante-financement-culture-collectivites-v1',
    'villepin-chronique-5000-residences-artistes-services-patrimoine-v1',
    'villepin-chronique-musees-nationaux-territoire-partenaire-v1',
    'villepin-chronique-etendre-1-pourcent-artistique-infrastructures-v1',
    'villepin-chronique-programme-culturel-ete-sans-vacances-v1',
    'villepin-chronique-protocole-annulation-festivals-climat-v1',
    'villepin-chronique-assurer-annulations-climatiques-festivals-v1',
    'villepin-chronique-fiscalite-dons-dotations-culturelles-durables-v1',
    'villepin-chronique-stabiliser-budget-culture-cinq-ans-v1',
    'villepin-chronique-conditionner-dotations-engagements-culturels-collectivites-v1',
    'becht-livre-residences-artistes-achats-oeuvres-v1',
    'becht-livre-librairies-francaises-etranger-v1',
    'becht-livre-valoriser-oeuvres-artistes-femmes-v1',
    'branco-voie-placer-epic-culture-sous-tutelle-etat-v1',
    'tondelier-programmer-service-public-culture-v1',
    'tondelier-renommer-ministere-culture-v1',
    'tondelier-soutenir-tiers-lieux-culturels-v1',
    'tondelier-fonds-national-droits-culturels-v1',
    'tondelier-residences-artistes-ecoles-soins-v1',
    'tondelier-accessibilite-jeux-video-handicap-v1',
    'patriotes-projet-contenus-medias-patrimoine-culturel-v1',
    'branco-voie-soutenir-filiere-livre-taxes-affectees-v1',
    'branco-voie-concours-culture-international-v1',
    'branco-voie-commandes-publiques-artistiques-budget-dedie-v1',
    'branco-voie-centre-national-photographie-v1',
    'tondelier-livret-augmenter-budget-culture-v1',
    'tondelier-livret-securiser-tresorerie-petites-structures-culturelles-v1',
    'tondelier-livret-clause-conscience-edition-v1',
    'tondelier-livret-financer-cinema-independant-streaming-v1',
    'tondelier-livret-deplafonner-taxes-musique-v1',
    'tondelier-livret-perequation-festivals-culture-v1',
    'tondelier-livret-imposer-quotas-creation-streaming-v1',
    'tondelier-livret-financer-accessibilite-oeuvres-culture-v1',
    'tondelier-livret-encadrer-prix-etablissements-culture-v1',
    'tondelier-livret-experimenter-ordonnances-artistiques-v1',
    'tondelier-livret-soutenir-ecoles-artistiques-territoriales-v1',
    'tondelier-livret-adapter-aides-audiovisuelles-outre-mer-v1',
    'villepin-programme-proposition-248-v1',
    'melenchon-feminisme-conditionner-aides-culture-diversite-v1',
    'melenchon-ruralites-lieux-culturels-physiques-v1',
    'melenchon-ruralites-fetes-populaires-ruralites-v1',
    'delmur-lieux-culturels-spectacle-vivant-v1',
  ],
  'climat-politique-agricole': [
    'roussel-lettre-duplomb-assurance-publique-risques-agricoles-v1',
    'roussel-lettre-duplomb-activer-clauses-sauvegarde-importations-v1',
    'roussel-lettre-duplomb-calendrier-saisonnier-importations-v1',
    'place-publique-reorienter-aides-pac-petites-fermes-v1',
    'melenchon-programme-viser-500000-emplois-agricoles-v1',
    'melenchon-programme-developper-circuits-courts-agricoles-v1',
    'hatchikian-pac-nationale-fonds-souverain-agricole-v1',
    'hatchikian-allegements-exploitations-familiales-v1',
    'hatchikian-relancer-ble-ancien-semences-paysannes-v1',
    'hatchikian-reseau-ferme-france-production-departementale-v1',
    'ncho-pac-fermes-familiales-v1',
    'darboux-subventionner-exploitations-agricoles-biologiques-v1',
    'equinoxe-campagne-calculer-aides-pac-main-oeuvre-v1',
    'branco-voie-reviser-programmation-developpement-agricole-v1',
    'tondelier-montagne-majorer-aides-premiers-hectares-pastoraux-v1',
    'tondelier-montagne-legaliser-herboristerie-v1',
    'tondelier-montagne-creer-reserve-operationnelle-pastoralisme-v1',
    'tondelier-sante-environnementale-alimentation-restauration-commerciale-v1',
    'tondelier-sante-environnementale-plateformes-approvisionnement-local-v1',
    'lisnard-ne-agriculture-supprimer-impots-production-v1',
    'lisnard-ne-agriculture-developper-industries-transformation-territoire-v1',
    'lisnard-ne-agriculture-harmoniser-fiscalite-social-agricoles-v1',
    'saforcada-charte-loi-exception-agricole-pour-continuite-et-revenu-v1',
    'saforcada-charte-publier-tableau-de-bord-revenu-autonomie-et-eau-agricoles-v1',
    'saforcada-charte-evaluer-exploitations-au-regard-emploi-valeur-et-transmission-v1',
    'saforcada-charte-financer-dans-duree-recherche-agronomique-des-laboratoires-aux-fermes-v1',
    'saforcada-charte-mutualiser-tri-stockage-et-transformation-agricoles-v1',
    'saforcada-charte-assurer-continuite-aides-si-politique-agricole-francaise-remplace-pac-v1',
    'saforcada-charte-programmer-souverainete-agricole-dix-ans-rapport-contradictoire-v1',
    'ecologistes-programme-attribuer-aides-pac-selon-emplois-v1',
    'dupont-aignan-cahier-fonds-desendettement-agricole-v1',
    'dupont-aignan-cahier-baisser-cotisations-sociales-agricoles-v1',
    'branco-voie-sortir-pac-cadre-communautaire-v1',
    'branco-voie-unifier-aides-agricoles-criteres-v1',
    'branco-voie-aligner-assurance-agriculteurs-regime-general-v1',
    'branco-voie-lier-aides-agricoles-main-oeuvre-v1',
    'branco-voie-logistique-publique-appui-exploitations-v1',
    'branco-voie-plafonner-aides-agricoles-par-actif-v1',
    'branco-voie-supprimer-safer-et-autres-organismes-agricoles-v1',
    'branco-voie-supprimer-contributions-obligatoires-agricoles-v1',
    'branco-voie-imposer-controles-sanitaires-produits-agricoles-importes-v1',
    'tondelier-livret-assurance-recolte-universelle-v1',
    'retailleau-lr-agriculture-maintenir-gazole-et-negocier-biocarburants-v1',
    'retailleau-lr-agriculture-simplifier-assiettes-msa-v1',
    'melenchon-livre-ministere-production-alimentaire-v2',
    'melenchon-livre-preserver-moyens-inao-v1',
    'melenchon-ruralites-petits-ateliers-transformation-locale-v1',
    'delmur-delais-paiement-aides-agricoles-v1',
  ],
  'sante-urgences': [
    'zemmour-systematiser-orientation-arrivee-urgences-v1',
    'melenchon-plan-recruter-revaloriser-assistants-samu-v1',
    'villepin-synthese-organiser-soins-non-programmes-par-territoire-v1',
    'saforcada-charte-chaine-soins-non-programmes-urgences-v1',
    'delmur-premiers-secours-v1',
    'delmur-urgences-soins-vitaux-v1',
    'ps-urgences-psychiatriques-v1',
    'reconquete-rouvrir-services-hospitaliers-proximite-v1',
    'melenchon-creer-dispositifs-crise-psychiatrique-v1',
    'philippe-former-population-premiers-secours-v1',
  ],
  'fiscalite-epargne': [
    'polony-orienter-epargne-fonds-souverain-v3',
    'melenchon-pole-bancaire-centraliser-80-pour-cent-epargne-reglementee-v1',
    'melenchon-pole-bancaire-porter-plafond-livret-a-a-30000-v1',
    'melenchon-pole-bancaire-garantir-remuneration-livrets-pas-sous-inflation-v1',
    'hatchikian-fonds-participation-populaire-entreprises-publiques-v1',
    'lisnard-afer-maintenir-fiscalite-assurance-vie-v1',
    'lisnard-afer-assouplir-pea-v1',
    'lisnard-afer-rapprocher-fiscalite-actions-et-creances-etat-v1',
    'retailleau-lr-epargne-livret-a-plafond-15300-v1',
    'retailleau-lr-epargne-arreter-ouvrir-alimenter-autres-livrets-v1',
    'retailleau-lr-epargne-taxer-interets-livrets-reglementes-v1',
    'retailleau-lr-epargne-assurance-vie-avantage-fiscal-successions-v1',
    'retailleau-lr-epargne-portabilite-assurance-vie-v1',
    'retailleau-lr-epargne-supprimer-plafonds-versement-pea-v1',
    'retailleau-lr-epargne-ouvrir-plusieurs-pea-et-aux-mineurs-v1',
    'retailleau-lr-epargne-eteindre-pea-pme-pea-jeune-v1',
    'groupe-rn-france-entreprend-fonds-souverain-rendement-minimal-garantie-capital-v1',
    'branco-voie-obligations-citoyens-grands-investissements-v1',
    'branco-voie-aligner-fiscalite-assurance-vie-v1',
    'melenchon-epargne-fiscalite-investissement-etranger-v1',
    'place-publique-label-epargne-entreprises-projets-europe-v1',
  ],
  'education-enseignement-professionnel': [
    'lepen-ouvrir-voies-professionnelle-technologique-des-la-quatrieme-v2',
    'zemmour-rapprocher-enseignement-technique-entreprises-v1',
    'melenchon-livre-filiere-metiers-education-cap-bac-cinq-v1',
    'roussel-mjcf-former-100000-ingenieurs-techniciens-par-an-v1',
    'lepen-planifier-places-cfa-besoins-filiere-cinq-ans-v1',
    'lepen-jeunes-relier-orientation-et-besoins-locaux-industrie-v1',
    'melenchon-franceinfo-garantir-aux-lyceens-professionnels-un-revenu-des-16-ans-v1',
    'hatchikian-rouvrir-ecoles-metiers-lycees-techniques-v1',
    'hatchikian-primes-formation-statut-apprenti-v1',
    'darboux-passerelles-apprentissage-filiere-technique-superieur-v1',
    'roussel-equiper-les-ateliers-des-lycees-professionnels-v1',
    'retailleau-tf1-preapprentissage-classe-quatrieme-v1',
    'retailleau-tf1-aide-embauche-apprenti-6000-tpe-pme-v1',
    'equinoxe-campagne-renforcer-orientation-voies-pro-techno-v1',
    'ecologistes-programme-retablir-bac-professionnel-quatre-ans-v1',
    'retailleau-lr-formation-internats-insertion-decrocheurs-v1',
    'retailleau-lr-formation-vae-six-mois-formateurs-v1',
    'saforcada-charte-lier-carte-lycees-professionnels-besoins-durables-v1',
    'branco-voie-formation-initiale-compagnons-et-maisons-rurales-v1',
    'branco-voie-former-avocats-par-apprentissage-v1',
    'villepin-programme-proposition-202-v1',
    'melenchon-ruralites-centres-polytechniques-zones-sous-dotees-v1',
    'melenchon-augmenter-classes-lycees-professionnels-agricoles-publics-v1',
    'place-publique-creer-suivi-academique-reforme-lycees-professionnels-v1',
    'attal-suite-retablir-aides-apprentissage-v1',
    'dlf-moyens-lycees-professionnels-v1',
  ],
  'travail-financement-entreprises': [
    'rn-rouge-defiscaliser-investissement-outre-mer-v1',
    'melenchon-pole-bancaire-moduler-les-prets-selon-le-projet-v1',
    'melenchon-pole-bancaire-garantir-des-prets-bancaires-prives-v1',
    'roussel-pcf-credit-tpe-pme-conditionne-taux-zero-v1',
    'hatchikian-fonds-souverain-relocalisations-industrielles-v1',
    'hatchikian-banque-etat-financement-investissement-v1',
    'hatchikian-credit-productif-taux-preferentiel-v1',
    'darboux-creer-fonds-investissement-locaux-innovation-v1',
    'equinoxe-detail-caisse-credit-pme-industrielles-v1',
    'melenchon-programme-rencherir-credit-entreprises-comptabilite-carbone-accord-paris-v1',
    'branco-voie-taxer-retards-paiement-entreprises-defaillantes-v1',
    'tondelier-preemption-machines-fermeture-usine-v1',
    'tondelier-solitude-prets-gaia-cafes-vocation-sociale-v1',
    'saforcada-charte-sanctionner-effectivement-delais-paiement-pme-v1',
    'retailleau-lr-fonds-confier-regions-gestion-fonds-v1',
    'retailleau-lr-fonds-financer-ingenierie-amont-projets-v1',
    'retailleau-lr-fonds-avancer-credit-europeen-aide-region-v1',
    'branco-voie-banques-publiques-investissement-sectoriel-v1',
    'branco-voie-caisse-depots-garantir-paiement-pme-v1',
    'branco-voie-escompte-public-pme-v1',
    'branco-voie-moratoire-dette-agriculteurs-v1',
    'tondelier-livret-bonus-credit-impot-jeux-independants-v1',
    'villepin-programme-proposition-233-v1',
    'villepin-programme-proposition-238-v1',
  ],
  'institutions-services-mode-gestion': [
    'roussel-pcf-associer-agents-usagers-elus-projets-services-publics-v1',
    'branco-voie-requisitionner-batiments-locaux-accueil-services-publics-v1',
    'branco-voie-reinternaliser-missions-services-publics-v1',
    'branco-voie-agence-citoyenne-acces-batiments-publics-v1',
    'branco-voie-ouvrir-quatre-mille-maisons-services-publics-v1',
    'branco-voie-maisons-departementales-elus-etudiants-professions-v1',
  ],
  'institutions-fiscalite-locale': [
    'place-publique-renforcer-pouvoir-imposition-collectivites-v1',
    'hatchikian-repartir-foncier-taxe-economique-tva-v1',
    'hatchikian-compensation-tresor-territoires-v1',
    'hatchikian-exonerer-taxe-fonciere-residence-principale-sous-quatre-mille-couple-v1',
    'hatchikian-plafonner-impots-locaux-deux-pour-cent-revenu-net-v1',
    'hatchikian-geler-hausses-taxe-fonciere-au-dela-inflation-v1',
    'darboux-fiscalite-propre-moduler-impots-regions-v1',
    'darboux-perequation-fiscale-regionale-v1',
    'ps-societe-creer-contribution-territoriale-universelle-v1',
    'pic-financement-collectivites-hors-communes-v1',
    'pic-plancher-ressources-propres-communes-v1',
    'dupont-aignan-salon-orienter-fiscalite-locale-concertation-elus-v1',
    'tondelier-montagne-decoupler-taxe-residences-secondaires-et-fonciere-v1',
    'ecologistes-programme-constituer-part-contribution-climat-collectivites-v1',
    'branco-voie-reviser-evaluations-cadastrales-tous-trois-ans-v1',
    'branco-voie-integrer-changements-sols-perequation-communale-v1',
    'melenchon-rendre-la-taxe-fonciere-progressive-v1',
    'villepin-asseoir-la-taxe-fonciere-sur-la-valeur-du-terrain-nu-v1',
    'mikolajczak-remplacer-la-taxe-fonciere-et-la-taxe-dhabitation-par-une-taxe-progressive-v1',
    'tinland-taxe-fonciere-superficie-affectee-commune-v1',
    'retailleau-attribuer-tva-logements-neufs-communes-v1',
  ],
  'securite-polices-territoriales': [
    'glucksmann-ne-pas-desarmer-policiers-municipaux-v1',
    'ps-securites-dotation-police-municipale-gardes-champetres-v1',
    'equinoxe-campagne-police-proximite-v1',
    'branco-voie-municipaliser-police-nationale-v1',
    'branco-voie-financer-garde-champetre-par-commune-v1',
    'renaissance-elargir-les-competences-judiciaires-des-polices-municipales-v1',
    'roussel-congres-refuser-suppletifs-police-municipale-v1',
  ],
  'europe-cooperation-ocean': [
    'melenchon-programme-organiser-moyens-recherche-sous-marine-v1',
    'tondelier-proteger-mediterranee-extraction-v1',
    'tondelier-livret-promouvoir-protection-littoral-europe-v1',
    'branco-voie-denoncer-accord-venezuela-ile-aves-v1',
  ],
  'securite-service-militaire': [
    'philippe-rendre-le-service-national-obligatoire-avec-un-choix-entre-missions-civiles-et-v1',
    'melenchon-instaurer-neuf-mois-de-conscription-citoyenne-v2',
    'saforcada-charte-service-militaire-volontaire-dix-mois-v1',
    'branco-voie-referendum-service-national-obligatoire-v1',
  ],
  'climat-puits-carbone': [
    'branco-voie-plan-integre-foret-et-bois-v1',
    'melenchon-conditionner-aides-gestion-adaptee-forets-v1',
    'lisnard-services-environnementaux-agriculteurs-v2',
  ],
  'climat-transport-maritime': [
    'tondelier-livret-moderniser-electrifier-quais-climat-v1',
    'tondelier-livret-filiere-transport-propulsion-vent-v1',
    'branco-voie-interdire-pavillons-complaisance-v1',
    'branco-voie-moderniser-ports-position-europeenne-v1',
  ],
  'climat-aires-marines': [
    'ps-etendre-les-aires-marines-protegees-a-30-des-mers-et-oceans-v1',
    'saforcada-charte-proteger-sites-oceaniques-intacts-et-renforcer-suivi-v1',
    'saforcada-charte-conditionner-extraction-grands-fonds-maitrise-impacts-v1',
    'saforcada-charte-restaurer-habitats-marins-apres-diagnostic-v1',
    'tondelier-livret-mettre-a-lessai-droits-propres-ecosystemes-marins-v1',
    'branco-voie-lancer-plan-mer-national-v1',
  ],
  'climat-restrictions-publicite': [
    'villepin-synthese-interdire-publicite-aliments-trop-gras-sucre-sel-jeunes-v1',
    'tondelier-publicite-ecrans-numeriques-v1',
    'branco-voie-restreindre-publicite-espace-public-v1',
  ],
  'institutions-mandat-et-remuneration': [
    'bascunana-revocation-conseil-v1',
    'egger-engagement-notarie-biens-v1',
    'arthaud-remuneration-elus-salaire-moyen-v1',
    'roussel-lci-envisager-non-cumul-indemnites-mandats-v1',
    'hatchikian-fixer-indemnite-parlementaire-6000-francs-v1',
    'hatchikian-supprimer-retraites-a-vie-avantages-anciens-elus-v1',
    'hatchikian-limiter-immunite-parlementaire-v1',
    'hatchikian-candidature-elective-casier-vierge-v1',
    'hatchikian-interdire-emplois-familiaux-elus-v1',
    'hatchikian-limiter-mandats-remuneres-v1',
    'hatchikian-anciens-presidents-declaration-patrimoine-v1',
    'hatchikian-formation-ethique-ministres-elus-v1',
    'hatchikian-plafonner-elus-locaux-remuneres-habitant-v1',
    'hatchikian-exiger-casier-vierge-candidats-et-responsables-publics-v1',
    'hatchikian-interdire-cumul-mandats-politique-et-conseils-publics-v1',
    'hatchikian-interdire-conseil-et-lobbying-aux-elus-et-hauts-fonctionnaires-v1',
    'darboux-mandats-legislatifs-trois-ans-et-demi-v1',
    'darboux-cumul-mandats-temps-v1',
    'ps-societe-empecher-ministres-ineligibles-v1',
    'ps-societe-rendre-ineligibles-elus-condamnes-corruption-v1',
    'tondelier-livret-visites-inopinees-parlementaires-structures-enfants-v1',
    'branco-voie-interdire-cumul-indemnite-emploi-elus-executifs-v1',
    'branco-voie-tracer-patrimoine-elus-v1',
  ],
  'institutions-symboles-republique': [
    'branco-voie-federation-francaise-langues-officielles-v1',
    'branco-voie-ajouter-abeille-embleme-national-v1',
  ],
  'education-inclusion-scolaire': [
    'lisnard-agrement-ecoles-cahier-charges-ulis-v1',
    'lisnard-specialise-enfants-handicapes-departements-v1',
    'attal-corps-professionnel-aesh-v1',
    'philippe-loi-ecole-inclusive-coordonner-medico-social-v1',
    'melenchon-livre-developper-supports-adaptes-handicap-ecole-v1',
    'melenchon-livre-sensibiliser-discriminations-handicap-formation-v1',
    'melenchon-livre-coordonner-education-nationale-et-secteur-medico-social-v1',
    'melenchon-livre-rendre-accessibles-locaux-transports-scolaires-handicap-v1',
    'hatchikian-langue-signes-enseignement-v1',
    'hatchikian-institut-langue-signes-v1',
    'hatchikian-emission-educative-langue-signes-v1',
    'ps-egalite-diagnostic-precoce-troubles-neurodeveloppement-v1',
    'ps-egalite-augmenter-places-ime-itep-v1',
    'ps-egalite-inclure-handicap-periscolaire-v1',
    'tondelier-inclusion-dys-tdah-autisme-v1',
    'tondelier-salle-classe-accessible-ecoles-v1',
    'ecologistes-programme-maintenir-college-unique-inclusif-v1',
    'saforcada-charte-individualiser-parcours-scolaire-handicap-v1',
    'branco-voie-generaliser-classes-delocalisees-handicap-v1',
    'branco-voie-uniformiser-criteres-besoins-educatifs-particuliers-v1',
    'branco-voie-supprimer-plusieurs-dispositifs-formalisation-accompagnement-scolaire-v1',
    'villepin-programme-proposition-205-v1',
  ],
  'numerique-publicite': [
    'glucksmann-interdire-publicite-microciblee-plateformes-v2',
    'tondelier-livret-interdire-profilage-publicitaire-mineurs-jeux-v1',
  ],
  'institutions-information-referendaire': [
    'darboux-education-populaire-constitution-v1',
    'tondelier-referendum-auditions-contradictoires-v1',
    'egger-garantir-campagne-contradictoire-referendum-constitutionnel-v1',
    'villepin-programme-proposition-17-v1',
  ],
  'retraites-organisation-regimes-solidarite': [
    'mikolajczak-regime-unique-repartition-v1',
    'mourguy-udg-unifier-calcul-pensions-vingt-quatre-derniers-mois-v1',
    'mourguy-udg-envisager-retraite-points-plutot-annuites-v2',
    'mourguy-udg-dix-dernieres-annees-calcul-pension-v2',
    'attal-u2p-pilotage-retraites-base-partenaires-sociaux-v1',
    'philippe-confier-la-gestion-des-retraites-aux-partenaires-sociaux-apres-le-retour-a-lequ-v1',
    'lepen-conserver-age-acces-minimum-vieillesse-65-ans-v1',
    'villepin-prevoir-referendum-reforme-retraites-v1',
    'glucksmann-confier-pilotage-retraites-partenaires-sociaux-v1',
    'hatchikian-auditer-et-publier-placements-caisses-retraite-v1',
    'hatchikian-sanctionner-placements-interdits-caisses-retraite-v1',
    'hatchikian-comite-investissement-retraites-representants-v1',
    'hatchikian-supprimer-aspa-seule-residence-v1',
    'ncho-retraite-elus-regime-general-v1',
    'villepin-chronique-interoperabilite-retraites-carrieres-europe-v1',
    'place-publique-faciliter-acces-emploi-pour-accroitre-nombre-cotisants-v1',
    'villepin-programme-proposition-166-v1',
    'villepin-programme-proposition-162-v1',
    'attal-retraites-1-v2',
  ],
  'education-gouvernance-ecoles': [
    'lisnard-carte-scolaire-financement-v2',
    'melenchon-livre-reviser-carte-education-prioritaire-v1',
    'melenchon-livre-revoir-carte-scolaire-contre-segregation-v1',
    'melenchon-livre-interdire-interventions-fondations-entreprises-ecole-v1',
    'melenchon-livre-supprimer-evaluation-permanente-enseignants-v1',
    'melenchon-livre-droits-reunion-association-lyceens-participation-v1',
    'melenchon-livre-statut-parents-delegues-v1',
    'zemmour-confier-equipe-pedagogique-chefs-etablissement-v1',
    'hatchikian-instruction-nationale-mission-v1',
    'hatchikian-unifier-programmes-nationaux-v1',
    'hatchikian-commission-manuels-scolaires-v1',
    'hatchikian-primes-directions-discipline-v1',
    'hatchikian-supprimer-conseil-superieur-programmes-v1',
    'hatchikian-haut-conseil-neutralite-educative-v1',
    'hatchikian-consentement-parents-decisions-educatives-v1',
    'retailleau-tf1-sortir-college-unique-v1',
    'villepin-chronique-direction-ecole-autorite-periscolaire-v1',
    'villepin-chronique-delai-reformes-scolaires-deux-ans-v1',
    'villepin-chronique-reconvertir-ecoles-village-v1',
    'villepin-chronique-commission-laicite-ecoles-v1',
    'equinoxe-campagne-scrutin-instances-representation-eleves-v1',
    'equinoxe-campagne-pouvoir-decisionnel-instances-lyceennes-v1',
    'melenchon-plan-renforcer-poids-eleves-conseils-etablissements-secondaires-v1',
    'philippe-complement-organiser-localement-remplacements-absents-v1',
    'branco-voie-fusionner-etablissements-scolaires-et-conservatoires-v1',
    'tondelier-controles-enseignement-prive-contrat-v1',
    'tondelier-decharge-directeurs-ecoles-v1',
    'tondelier-conventions-citoyennes-dans-ecoles-v1',
    'saforcada-charte-renommer-ministere-enseignement-instruction-publique-v1',
    'tondelier-livret-projets-educatifs-territoriaux-obligatoires-v1',
    'saforcada-charte-rendre-visible-cout-horaire-missions-scolaires-v1',
    'saforcada-charte-supprimer-procedures-repetitives-et-appui-directions-ecoles-v1',
    'saforcada-charte-confier-organisation-scolaire-locale-departements-v1',
    'villepin-programme-proposition-192-v1',
  ],
  'climat-ressource-en-eau': [
    'melenchon-mayotte-reboisement-eau-v1',
    'batho-centres-donnees-ressources-v1',
    'ps-securites-vegetaliser-zones-tampons-moitie-rivieres-v1',
    'retailleau-2026-reutiliser-eaux-usees-adaptation-v1',
    'tondelier-montagne-reserver-retenues-collinaires-usages-agricoles-v1',
    'saforcada-charte-publier-budget-eau-par-bassin-et-regles-restriction-v1',
    'retailleau-lr-agriculture-renforcer-representation-agences-eau-v1',
    'retailleau-lr-agriculture-delais-opposables-stockage-eau-v1',
    'melenchon-ruralites-prioriser-eau-domestique-et-nourriciere-v1',
    'markovic-refuser-megabassines-modeles-intensifs-v1',
    'philippe-climat-2-v4',
    'attal-retenues-d-eau-agricoles-v1',
    'ps-interdire-les-mega-bassines-v1',
    'melenchon-imposer-moratoire-construction-mega-bassines-v1',
    'retailleau-reconnaitre-linteret-general-majeur-des-retenues-deau-agricoles-v1',
    'saforcada-programme-hydraulique-agricole-par-bassin-v1',
    'ecologistes-suspendre-les-projets-de-megabassines-v1',
    'philippe-retenues-collinaires-reunion-v1',
  ],
  'europe-cooperation-climat': [
    'melenchon-programme-prioriser-eau-cooperation-internationale-v1',
    'melenchon-programme-cooperer-transferts-technologies-adaptation-v1',
    'darboux-renforcer-pacte-vert-solidarite-regions-v1',
    'darboux-europe-plan-infrastructures-renouvelables-communes-v1',
    'villepin-chronique-agence-europeenne-souverainete-energetique-v1',
    'ps-international-proteger-defenseurs-environnement-droit-international-v1',
    'ps-international-reformer-litiges-investisseurs-etats-climat-v1',
    'ps-international-plafond-quotas-pollution-spatiale-v1',
    'ps-international-parite-negociateurs-cop-climat-v1',
    'ecologistes-programme-creer-coalition-verte-ue-et-partenaires-v1',
    'melenchon-livre-cooperation-internationale-trafic-bois-v1',
  ],
  'securite-justice-mineurs': [
    'lisnard-lyon-majorite-penale-seize-ans-v1',
    'lisnard-nov29-parents-mineurs-paiement-prejudice-v1',
    'ps-securites-abroger-loi-attal-justice-mineurs-2025-v1',
    'equinoxe-campagne-suivi-educatif-mineurs-interpelles-familles-v1',
    'melenchon-plan-rechercher-traite-mineurs-mis-en-cause-reseaux-v1',
    'melenchon-plan-ouvrir-postes-unites-educatives-milieu-ouvert-v1',
    'melenchon-plan-augmenter-places-centres-educatifs-renforces-v1',
    'tondelier-centres-educatifs-fermes-insertion-v1',
    'patriotes-projet-mineurs-homicide-juger-adulte-v1',
    'lisnard-ne-securite-comparution-immediate-mineurs-13-v1',
    'zemmour-reconquete-79-majorite-penale-16-v1',
    'saforcada-charte-repondre-manquements-parentaux-graves-par-mesures-graduees-v1',
    'patriotes-projet-rapprocher-jugement-sanction-mineurs-v1',
    'patriotes-projet-coordonner-services-delinquance-mineurs-v1',
    'tondelier-livret-fixer-responsabilite-penale-14-ans-v1',
    'tondelier-livret-statut-parent-protecteur-violences-familiales-v1',
    'melenchon-livre-recentrer-justice-mineurs-education-v1',
  ],
  'sante-protection-ivg': [
    'melenchon-livre-ivg-contraception-charte-europeenne-v1',
    'melenchon-livre-ivg-choix-methode-suppression-double-clause-conscience-v1',
    'tondelier-sante-reproductive-choix-methode-ivg-v1',
    'melenchon-ruralites-consultations-itinerantes-ivg-v1',
    'melenchon-garantir-avortement-ensemble-ue-v1',
  ],
  'climat-littoraux': [
    'melenchon-antilles-sargasses-collecte-large-v1',
    'villepin-preparer-un-plan-pour-le-littoral-a-lhorizon-2050-v2',
    'tondelier-solutions-naturelles-protection-cotes-v1',
    'tondelier-suivi-pollution-eaux-et-sediments-cotiers-v1',
    'tondelier-sante-environnementale-sargasses-ramassage-et-alerte-v1',
    'tondelier-livret-ouvrir-conseils-maritimes-facade-v1',
    'tondelier-livret-gerer-frequentation-touristique-cotes-v1',
    'tondelier-livret-restaurer-habitats-cotiers-adaptation-v1',
    'tondelier-livret-fonds-adaptation-collectivites-littoral-v1',
    'tondelier-livret-reviser-loi-littoral-construction-v1',
  ],
  'travail-metiers-mer': [
    'tondelier-livret-faciliter-installation-jeunes-pecheurs-v1',
    'tondelier-livret-strategie-emplois-competences-mer-v1',
  ],
  'climat-energies-marines': [
    'melenchon-martinique-geothermie-energies-marines-v1',
    'melenchon-livre-planifier-usages-espace-marin-v1',
    'villepin-synthese-industrialiser-eolien-en-mer-v1',
    'retailleau-lr-electricite-raccordement-eolien-mer-charge-producteurs-v1',
    'tondelier-livret-planifier-energies-mer-investissement-local-v1',
  ],
  'education-recherche-maritime': [
    'tondelier-financer-ifremer-ird-oceans-v1',
    'tondelier-livret-observation-ocean-climat-cryosphere-v1',
    'tondelier-livret-campus-mer-toutes-facades-v1',
  ],
  'numerique-services-publics': [
    'philippe-deployer-ia-instruction-dossiers-v1',
    'glucksmann-confier-taches-administratives-hopital-police-ia-souveraine-v1',
    'hatchikian-hebergement-donnees-electorales-france-v1',
    'hatchikian-numeriser-integralement-demarches-2028-v1',
    'ncho-presence-humaine-services-v1',
    'villepin-chronique-corps-specialistes-ia-administration-v1',
    'becht-chapitre-6-dossier-medical-partage-coordination-v1',
    'renaissance-economie-utiliser-ia-pour-deposer-et-verifier-demarches-v1',
    'renaissance-economie-ouvrir-assistant-albert-a-tous-v1',
    'lisnard-ia-instruction-dossiers-actes-administration-v1',
    'patriotes-projet-consacrer-par-la-loi-maitrise-donnees-etat-v1',
    'ecologistes-programme-prioriser-logiciels-libres-ia-souveraines-v1',
  ],
  'education-recrutement-enseignants': [
    'lisnard-faciliter-passerelles-enseignement-autres-metiers-v1',
    'melenchon-budget-2027-creer-10000-postes-dans-le-scolaire-v1',
    'melenchon-livre-planifier-concours-et-pre-recruter-enseignants-v1',
    'melenchon-livre-ecoles-universitaires-metiers-education-v1',
    'melenchon-livre-titulariser-contractuels-education-nationale-v1',
    'lisnard-recruter-nouveaux-enseignants-sous-contrat-v3',
    'hatchikian-formation-enseignants-pedagogie-langue-histoire-v1',
    'hatchikian-logement-jeunes-enseignants-mobilite-v1',
    'hatchikian-instructeurs-zones-difficulte-v1',
    'hatchikian-enseignants-langue-signes-capes-v1',
    'hatchikian-financements-prives-reaffecter-ecoles-v1',
    'ncho-recrutement-professeurs-v1',
    'villepin-chronique-bafa-formation-contre-violences-v1',
    'villepin-chronique-mobilite-professionnelle-enseignants-v1',
    'villepin-chronique-rendez-vous-enseignants-quinze-ans-v1',
    'equinoxe-campagne-stabiliser-effectifs-education-v1',
    'equinoxe-campagne-ameliorer-affectations-suivi-personnels-education-v1',
    'ecologistes-programme-tuteur-enseignants-trois-premieres-annees-v1',
    'saforcada-charte-inspection-enseignants-soutien-formation-v1',
    'saforcada-charte-revaloriser-carriere-enseignants-et-postes-exigeants-v1',
    'saforcada-charte-entree-progressive-metier-enseignant-formation-v1',
    'attal-education-enseignants-ia-v1',
    'ps-formation-inclusion-enseignants-v1',
    'branco-recruter-les-professeurs-des-ecoles-des-le-baccalaureat-v1',
    'dlf-enseignants-primaire-profils-scientifiques-v1',
    'philippot-revaloriser-formation-enseignants-v1',
    'becht-donner-aux-etablissements-scolaires-la-faculte-de-recruter-leurs-enseignants-v1',
    'polony-ecoles-normales-formation-enseignants-v2',
    'dubuisson-formation-enseignants-filieres-v1',
    'roussel-former-les-enseignants-a-intelligence-artificielle-v1',
    'lepen-former-enseignants-aux-filieres-professionnelles-orientation-v1',
  ],
  'numerique-decisions-automatisees': [
    'roussel-pcf-refuser-guidage-robotise-au-travail-v1',
    'hatchikian-interdire-credit-social-constitution-v1',
    'saforcada-charte-interdire-decisions-administratives-ia-seule-v1',
    'saforcada-charte-interdire-decisions-scolaires-par-algorithme-opaque-seul-v1',
  ],
  'education-maillage-rural': [
    'groupe-rn-enrayer-fermetures-classes-villages-v1',
    'melenchon-livre-etablissements-publics-quinze-minutes-v1',
    'glucksmann-moratoire-fermetures-ecoles-rurales-sans-concertation-v1',
    'glucksmann-eviter-ouvertures-classes-privees-fermetures-public-rural-v1',
    'glucksmann-ppj-limiter-regroupements-pedagogiques-ruraux-v1',
    'tondelier-montagne-moratoire-trois-ans-fermeture-classes-v1',
    'villepin-chronique-reconvertir-ecoles-village-v1',
  ],
  'travail-tourisme-rural': [
    'tondelier-montagne-fonds-perequation-fermeture-stations-taxe-remontees-v1',
    'tondelier-montagne-compagnie-des-alpes-tourisme-toute-annee-v1',
    'tondelier-montagne-fonds-public-refuges-montagne-v1',
    'tondelier-montagne-donner-priorite-tourisme-social-pour-aides-locales-v1',
  ],
  'sante-droits-reproductifs': [
    'tondelier-montagne-permanences-sages-femmes-gynecologues-montagne-v1',
    'tondelier-sante-environnementale-prevention-consultations-grossesse-v1',
    'tondelier-sante-reproductive-reperage-troubles-puberte-v1',
    'tondelier-sante-reproductive-continuite-soins-climat-v1',
    'tondelier-sante-reproductive-sante-reproductive-consultations-ado-v1',
    'tondelier-sante-reproductive-portail-public-sante-reproductive-v1',
    'tondelier-sante-reproductive-parcours-pathologies-gynecologiques-v1',
    'tondelier-sante-reproductive-recherche-contraception-masculine-v1',
    'tondelier-sante-reproductive-suivi-reproductif-apres-cancer-v1',
    'tondelier-sante-reproductive-maisons-naissance-domicile-v1',
    'tondelier-sante-reproductive-parcours-deuil-perinatal-v1',
    'tondelier-sante-reproductive-portail-deuil-perinatal-v1',
    'tondelier-sante-reproductive-parcours-menopause-v1',
    'tondelier-sante-reproductive-parcours-insuffisance-ovarienne-v1',
    'tondelier-sante-reproductive-formation-obligatoire-soins-reproductifs-v1',
    'tondelier-sante-reproductive-observatoire-inegalites-reproductives-v1',
    'tondelier-sante-reproductive-transport-et-hebergement-soins-reproductifs-v1',
    'tondelier-sante-reproductive-handicap-acces-reproductif-v1',
    'tondelier-sante-reproductive-financement-etat-pmi-v1',
    'melenchon-organiser-un-service-public-de-prevention-perinatale-v1',
    'ps-egalite-rendre-accueil-perinatal-accessible-handicap-v1',
    'villepin-proposer-trois-rendez-vous-de-prevention-aux-futurs-et-jeunes-parents-v1',
  ],
  'sante-expositions-environnementales': [
    'ps-securites-score-sante-substances-toxiques-v1',
    'ps-securites-interdire-perturbateurs-produits-vulnerables-v1',
    'ps-securites-registre-national-cancers-zones-exposees-v1',
    'ps-securites-depister-pfas-cartographie-contaminations-v1',
    'ps-securites-declaration-et-registre-emissions-pfas-v1',
    'tondelier-stocks-masques-fumees-incendies-v1',
    'tondelier-sante-environnementale-recherche-effets-polluants-femmes-v1',
    'tondelier-sante-environnementale-diagnostic-plomb-v1',
    'tondelier-sante-environnementale-consultations-pollutions-v1',
    'tondelier-sante-environnementale-chlordecone-indemnisation-v1',
    'tondelier-sante-environnementale-etiquetage-perturbateurs-et-cmr-v1',
    'tondelier-sante-environnementale-indemnisation-action-groupe-pollution-v1',
    'tondelier-sante-environnementale-evaluation-independante-reach-v1',
    'tondelier-sante-environnementale-classes-neurotoxicite-pollinisateurs-v1',
    'melenchon-creer-un-fonds-pour-les-victimes-du-chlordecone-v1',
    'melenchon-maladies-chroniques-pollutions-v1',
    'melenchon-formation-maladies-environnementales-v1',
  ],
  'travail-sante-au-travail': [
    'melenchon-livre-conditions-travail-forestiers-v1',
    'melenchon-livre-integrer-medecine-travail-service-public-sante-v1',
    'melenchon-plan-visite-annuelle-personnels-sante-v1',
    'melenchon-plan-tracer-expositions-travail-v1',
    'melenchon-plan-effectifs-120-remplacements-v1',
    'melenchon-plan-readaptation-retour-travail-v1',
    'tondelier-plans-canicule-obligatoires-grandes-entreprises-v1',
    'tondelier-conseils-gratuits-petites-entreprises-chaleur-v1',
    'tondelier-sante-environnementale-prevention-chimique-metiers-feminises-v1',
    'tondelier-sante-environnementale-suivi-expositions-travail-v1',
    'tondelier-sante-environnementale-mutualite-agricole-prevention-v1',
    'tondelier-sante-reproductive-adaptation-travail-sante-reproductive-v1',
    'lisnard-ne-sante-fiscalite-prevention-salaries-v1',
  ],
  'sante-prevention-pandemies': [
    'tondelier-sante-environnementale-reseau-alerte-medecins-veterinaires-v1',
    'melenchon-requisitionner-la-production-de-materiel-sanitaire-en-cas-de-pandemie-v1',
    'melenchon-etendre-licence-office-brevets-pandemies-v1',
    'dupont-aignan-constituer-des-stocks-publics-permanents-dequipements-sanitaires-v1',
  ],
  'institutions-transparence-probite': [
    'egger-engagement-notarie-biens-v1',
    'retailleau-2026-ministres-rendre-compte-trimestriellement-v1',
    'tondelier-durcir-prise-illegale-interets-v1',
    'tondelier-sante-environnementale-rendez-vous-lobby-ministres-v1',
    'patriotes-projet-interdire-charges-publiques-condamnation-corruption-v1',
    'villepin-permettre-a-la-hatvp-de-sanctionner-certaines-mobilites-irregulieres-v1',
    'equinoxe-prevoir-lineligibilite-definitive-pour-les-atteintes-graves-a-la-probite-v1',
    'saforcada-casier-vierge-candidats-v1',
    'dubuisson-parquet-probite-publique-v2',
    'dubuisson-charte-probite-conseillers-v1',
    'dlf-casier-vierge-elus-v1',
    'becht-fusionner-la-cnil-la-hatvp-et-la-cada-dans-une-autorite-constitutionnelle-v1',
    'melenchon-plan-national-corruption-delits-probite-v1',
    'branco-voie-tracer-patrimoine-elus-v1',
    'ps-societe-rendre-ineligibles-elus-condamnes-corruption-v1',
    'hatchikian-supprimer-hatvp-cour-des-comptes-v1',
  ],
  'institutions-regulation-audiovisuel': [
    'zemmour-reformer-loi-audiovisuel-pluralisme-v1',
    'zemmour-suppression-arcom-v1',
    'lisnard-refuser-regulation-influenceurs-arcom-seuil-audience-v1',
    'glucksmann-fixer-budget-audiovisuel-public-cinq-ans-v1',
    'glucksmann-donner-arcom-moyens-sanctionner-chaines-non-conformes-v1',
    'villepin-chronique-financement-creation-par-streaming-v1',
    'villepin-chronique-quota-programmation-culturelle-audiovisuel-public-v1',
    'villepin-chronique-culture-quotidienne-premiere-partie-soiree-v1',
    'villepin-chronique-captations-culturelles-gratuites-plateforme-publique-v1',
    'villepin-chronique-preserver-identites-editoriales-audiovisuel-v1',
    'villepin-chronique-plateforme-publique-information-internationale-v1',
    'tondelier-arpp-transfert-arcom-v1',
    'tondelier-sante-environnementale-arcom-sante-desinformation-v1',
  ],
  'sante-droits-des-patients': [
    'hatchikian-constitutionnaliser-consentement-medical-v1',
    'hatchikian-interdire-discriminations-sanitaires-v1',
    'hatchikian-recherche-mineurs-benefice-direct-v1',
    'melenchon-plan-consentement-revocable-actes-medicaux-v1',
    'tondelier-sante-environnementale-associations-usagers-ars-prefectures-v1',
    'tondelier-sante-reproductive-consentement-soins-obstetricaux-v1',
  ],
  'securite-politiques-penales-procedure': [
    'attal-nov28-reecrire-code-procedure-penale-v1',
    'philippe-confier-la-refonte-du-code-de-procedure-penale-a-un-comite-v1',
    'villepin-charger-des-juristes-de-reviser-la-procedure-penale-v1',
    'dupont-aignan-limoges-loi-anti-casseurs-v1',
    'dupont-aignan-limoges-prison-ferme-multirecidive-v1',
    'hatchikian-ineligibilite-fraude-financiere-v1',
    'tondelier-police-judiciaire-sous-procureurs-v1',
    'tondelier-aide-victimes-procedure-penale-v1',
    'tondelier-sante-environnementale-criminalite-environnementale-directive-v1',
  ],
  'sante-infertilite': [
    'ps-egalite-ouvrir-don-gametes-embryons-centres-amp-v1',
    'tondelier-sante-reproductive-evaluer-deux-partenaires-infertilite-v1',
    'tondelier-sante-reproductive-autoconservation-ovocytaire-v1',
    'tondelier-sante-reproductive-amp-delais-cartographie-v1',
    'tondelier-sante-reproductive-amp-accompagnement-psychologique-v1',
    'tondelier-sante-reproductive-don-gametes-delais-v1',
  ],
  'sante-pma-gpa-bioethique': [
    'melenchon-livre-constitution-non-marchandisation-corps-humain-v1',
    'tondelier-sante-reproductive-amp-marqueur-genre-v1',
    'tondelier-sante-reproductive-autoriser-dpi-a-v1',
    'tondelier-sante-reproductive-autoriser-ropa-v1',
    'tondelier-sante-reproductive-autoriser-amp-post-mortem-v1',
    'melenchon-ouvrir-davantage-de-centres-consacres-a-la-pma-v1',
    'melenchon-organiser-a-lechelle-nationale-la-gestion-des-dons-de-gametes-v1',
    'melenchon-feminisme-autoriser-diagnostic-preimplantatoire-aneuploidies-v1',
  ],
  'climat-hydrogene': [
    'renaissance-climat-exploration-hydrogene-natif-v1',
    'saforcada-charte-reserver-hydrogene-bas-carbone-usages-difficiles-electrifier-v1',
  ],
  'securite-occupation-sans-droit': [
    'saforcada-charte-mettre-abri-vulnerables-lors-resorption-campements-v1',
  ],
  'fiscalite-epargne-monnaie': [
    'patriotes-projet-convertir-contrats-droit-francais-franc-v1',
    'patriotes-projet-controler-temporairement-mouvements-capitaux-v1',
    'patriotes-projet-confier-taux-directeurs-banque-france-v1',
  ],
  'logement-attribution-et-occupation': [
    'attal-lci-privilegier-le-travail-dans-les-services-essentiels-pour-lattribution-de-no-v1',
    'philippe-permettre-au-prefet-de-mettre-fin-a-certaines-occupations-dun-logement-social-v1',
    'zemmour-nationalite-logement-social-v1',
    'retailleau-lr-logement-convention-hlm-duree-fixe-remplacement-v1',
    'retailleau-lr-logement-couper-aides-nouvelles-operations-hlm-au-dela-30-v1',
    'retailleau-lr-logement-exiger-avis-favorable-maire-attributions-hlm-v1',
    'retailleau-lr-logement-plafonner-ressources-hlm-au-cinquieme-decile-v1',
    'retailleau-lr-logement-organiser-sortie-hlm-revenus-depassent-plafond-v1',
    'retailleau-lr-logement-surloyer-solidarite-premier-euro-depassement-v1',
  ],
  'logement-protection-contre-squats': [
    'lisnard-squat-preuve-droit-occupation-v1',
    'lisnard-nov29-pouvoir-maires-expulsion-squat-trafic-v1',
    'hatchikian-loi-expulsion-immediate-squats-v1',
    'retailleau-lr-logement-suspendre-eau-electricite-occupation-illegale-v1',
    'becht-rendre-automatique-le-concours-de-la-force-publique-pour-expulser-les-squatteu-v1',
    'lepen-legiferer-contre-squat-restitution-bien-v1',
  ],
  'institutions-droit-vote': ['tondelier-vote-blanc-sieges-tirage-sort-v1'],
  'numerique-aide-cyber-locale': [
    'tondelier-renforcer-anssi-collectivites-entreprises-v1',
  ],
  'europe-traite-souverainete': [
    'zemmour-article-55-loi-posterieure-traite-v1',
    'tondelier-traites-europe-limites-droits-sociaux-v1',
  ],
  'climat-renovation-batiments-publics': [
    'philippe-climat-2-v4',
    'melenchon-programme-rafraichir-etablissements-espaces-publics-v1',
    'lepen-lcp-climatiser-ecoles-ehpad-hopitaux-v1',
    'ps-securites-adapter-priorite-ecoles-hopitaux-creches-v1',
    'roussel-accorder-cinq-milliards-collectivites-renovation-batiments-publics-ffb-v2',
    'retailleau-2026-equiper-ecoles-creches-hopitaux-ehpad-chaleur-v1',
    'retailleau-2026-lever-obstacles-mode-froid-pompes-chaleur-v1',
    'attal-complement-ecoles-adaptation-climat-cinq-ans-v1',
    'tondelier-vegetaliser-toutes-cours-2035-v1',
    'tondelier-restaurer-fonds-vert-25-milliards-v1',
    'tondelier-autoriser-aeration-nocturne-creches-ecoles-v1',
  ],
  'sante-conditions-des-soignants': [
    'lepen-mayotte-loger-personnel-hopital-v1',
    'lepen-mayotte-fideliser-soignants-v1',
    'lisnard-installation-medecins-incitations-v1',
    'retailleau-alleger-taches-administratives-generalistes-ia-v1',
    'retailleau-reduire-postes-administratifs-augmenter-postes-soins-v1',
    'hatchikian-reintegrer-soignants-suspendus-v1',
    'hatchikian-proteger-prescription-pressions-conseil-ethique-v1',
    'hatchikian-recruter-60000-soignants-trois-ans-v1',
    'hatchikian-revaloriser-personnels-hopitaux-v1',
    'melenchon-plan-repos-compensateurs-gardes-astreintes-v1',
    'melenchon-plan-contrats-soignants-ratios-minimaux-v1',
    'melenchon-plan-indexation-tarifs-infirmiers-inflation-v1',
    'tondelier-recruter-7500-infirmiers-scolaires-v1',
    'place-publique-encourager-exercice-mixte-hopital-ville-v1',
    'melenchon-revalorisation-salaires-soins-v1',
    'melenchon-titulariser-contractuels-hopital-v1',
    'lisnard-remuneration-responsabilites-soignants-v2',
    'lisnard-passerelles-emploi-public-prive-v1',
    'dupont-aignan-ameliorer-la-couverture-maternite-des-professionnelles-de-sante-v1',
    'dupont-aignan-simplifier-et-dematerialiser-les-demarches-des-medecins-v1',
  ],
  'education-outils-numeriques-scolaires': [
    'ps-outils-numeriques-scolaires-accessibles-v1',
    'tondelier-referents-numeriques-educatifs-v1',
  ],
  'fiscalite-regulation-bancaire-financiere': [
    'villepin-chronique-supervision-financiere-partagee-avec-aemf-v1',
    'tondelier-unifier-marches-europeens-capitaux-v1',
    'tondelier-obligations-prudentielles-crypto-v1',
    'tondelier-reserves-stablecoins-plafond-v1',
  ],
  'institutions-egalite-genre': [
    'melenchon-livre-imposer-parite-institutions-syndicats-associations-v1',
    'tondelier-soutenir-actions-education-egalite-hommes-v1',
  ],
  'securite-violences-discriminatoires': [
    'ps-mettre-a-labri-les-jeunes-en-rupture-familiale-en-raison-de-leur-orientation-sexuelle-v1',
    'ps-permanences-mobiles-violences-sexistes-v1',
    'melenchon-livre-plan-contre-violences-lgbti-v1',
    'tondelier-former-accueil-discrimination-lgbt-v1',
  ],
  'logement-adapter-logement-famille': [
    'mourguy-udg-quota-logements-adaptes-immeubles-importants-v1',
    'tondelier-accessibilite-rez-de-chaussee-v1',
  ],
  'travail-commerce-rural': [
    'place-publique-taxer-commerce-en-ligne-pour-soutien-tpe-v1',
  ],
  'social-protection-enfance': [
    'philippot-referent-jeunes-sortie-ase-v1',
    'renaissance-regalien-recentraliser-aide-sociale-enfance-v1',
    'retailleau-campagne-referent-protection-enfance-structure-v1',
    'melenchon-plan-perenniser-campagne-prevention-violences-enfants-v1',
    'melenchon-plan-financer-protocoles-protection-enfants-victimes-reseaux-v1',
    'melenchon-plan-ouvrir-petites-unites-foyer-urgence-et-pouponnieres-v1',
    'melenchon-plan-financer-accueils-hybrides-alternatifs-au-placement-v1',
    'melenchon-plan-financer-sejours-repit-pour-jeunes-proteges-v1',
    'melenchon-creer-un-controleur-independant-des-lieux-de-placement-des-enfants-v2',
    'branco-social-ase-pilotage-v1',
    'patriotes-transferer-la-protection-de-lenfance-des-departements-a-letat-v1',
    'ecologistes-systematiser-le-controle-des-lieux-de-placement-v1',
    'ecologistes-negocier-la-revalorisation-des-metiers-de-la-protection-de-lenfance-v1',
    'villepin-rendre-la-formation-et-la-certification-obligatoires-pour-les-familles-daccueil-v1',
    'villepin-creer-une-allocation-pour-les-jeunes-de-18-a-25-ans-ayant-ete-places-v1',
    'lepen-ministere-protection-enfance-v1',
    'lepen-prolonger-accompagnement-sortants-ase-v1',
    'becht-prolonger-laide-sociale-a-lenfance-jusqua-25-ans-v1',
    'roussel-congres-service-public-unifie-protection-enfance-v1',
    'ncho-refondre-aide-sociale-enfance-v1',
    'hatchikian-auditer-ase-creer-corps-enqueteurs-independants-v1',
  ],
  'travail-obligations-effectif-entreprise': [
    'melenchon-programme-plafonner-contrats-precaires-dix-et-cinq-pourcent-v2',
  ],
  'climat-foncier-agricole-transmission': [
    'philippe-creer-un-dispositif-fiscal-de-transmission-des-exploitations-v2',
    'retailleau-lr-agriculture-separer-portage-foncier-outil-v1',
    'melenchon-programme-planifier-la-protection-du-foncier-agricole-forestier-et-naturel-v1',
  ],
  'travail-actionnariat-salarie': [
    'retailleau-supprimer-la-contribution-patronale-sur-lactionnariat-salarie-v1',
    'villepin-synthese-generaliser-actionnariat-collectif-v1',
    'dupont-aignan-financement-creer-label-participation-gaullienne-v1',
  ],
  'institutions-organisation-gouvernement': [
    'bascunana-conseil-sept-collegial-v1',
    'bascunana-conseil-sept-composition-v1',
    'mlekuz-ecarter-nouvelle-dissolution-v1',
    'mlekuz-gestion-crise-transition-v1',
    'mourguy-udg-elire-premier-ministre-suffrage-universel-v2',
    'lepen-outremer-ministere-domaine-maritime-v1',
    'lepen-outremer-conseil-interministeriel-v1',
    'retailleau-nov29-pilotage-gouvernemental-ia-v1',
    'philippe-franceinfo-une-douzaine-de-ministeres-v1',
    'zemmour-evaluation-resultats-ministres-v1',
    'villepin-synthese-dissoudre-assemblee-apres-cent-jours-sans-investiture-v1',
    'villepin-synthese-demander-vote-confiance-chaque-gouvernement-v1',
  ],
  'logement-financement-propriete': [
    'philippe-foncieres-publiques-sol-bati-v1',
    'philippe-exonerer-de-droits-de-mutation-le-premier-achat-immobilier-avant-35-ans-v1',
    'attal-ffb-organisme-logement-relais-part-exconjoint-v1',
    'glucksmann-renforcer-pret-a-taux-zero-acces-propriete-v1',
    'glucksmann-developper-bail-reel-solidaire-acces-propriete-v1',
    'glucksmann-relancer-accession-progressive-propriete-v1',
    'dupont-aignan-vendre-logements-sociaux-locataires-v1',
    'dupont-aignan-fonds-public-accidents-vie-accession-v1',
    'dupont-aignan-financement-supprimer-droits-mutation-premier-achat-v1',
  ],
  'social-organisation-caisses-securite-sociale': [
    'dupont-aignan-financement-affecter-produit-crds-dependance-v1',
    'melenchon-fusionner-les-cotisations-sociales-et-la-csg-v1',
  ],
  'numerique-droits-et-plateformes': [
    'attal-nov28-reseaux-sociaux-moins-de-quinze-ans-v1',
    'glucksmann-fermer-tiktok-x-si-regles-europeennes-inappliquees-v1',
    'glucksmann-proposer-reseau-social-europeen-v2',
    'villepin-chronique-droits-cognitifs-preambule-constitution-v1',
    'villepin-chronique-droit-auteur-personne-physique-v1',
    'villepin-chronique-consentement-auteurs-entrainement-ia-v1',
    'villepin-chronique-interoperabilite-europeenne-numerique-v1',
    'villepin-chronique-coordonner-veille-desinformation-europe-v1',
  ],
  'numerique-contenu-synthetique': [
    'ps-societe-imposer-etiquetage-contenus-generes-ia-v1',
    'villepin-chronique-label-origine-contenus-en-ligne-v1',
    'lisnard-nov26-identifier-contenus-ia-v1',
    'melenchon-feminisme-criminaliser-deepfakes-sexuels-non-consentis-v1',
    'philippe-securite-mineurs-contenus-ia-v1',
    'pic-identification-systemes-automatises-v1',
    'tondelier-institutions-signalement-contenus-ia-v1',
  ],
  'fiscalite-tva-consommation': [
    'roussel-ffb-tva-materiaux-biosources-v1',
    'roussel-novembre-tva-energie-55-v2',
    'lepen-passer-tva-zero-panier-alimentation-hygiene-v1',
    'ncho-tva-necessite-energie-v1',
    'villepin-chronique-conserver-tva-reduite-produits-essentiels-v1',
    'dupont-aignan-fiscalite-tva-v2',
    'labib-fiscalite-tva-progressivite-v1',
    'lepen-climat-tva-energie-v2',
    'ecologistes-differencier-les-taux-de-tva-selon-les-effets-des-produits-sur-la-sante-et-l-v1',
    'melenchon-creer-un-taux-de-tva-specifique-au-grand-luxe-v1',
    'ps-appliquer-une-tva-stable-de-5-5-a-un-panier-de-premiere-necessite-v1',
    'delmur-tva-zero-hygiene-v1',
    'bouamrane-baisser-tva-construction-accession-v1',
    'tinland-tva-necessite-luxe-v1',
    'renaissance-climat-tva-vehicules-electriques-cinq-ans-v1',
    'branco-voie-tva-luxe-aliments-transformes-v1',
  ],
  'sante-prevention-suicide-addictions': [
    'melenchon-plan-soutien-centres-addictologie-equipes-mobiles-v1',
    'groupe-rn-supprimer-salles-consommation-moindre-risque-v1',
    'melenchon-salles-consommation-moindre-risque-v1',
    'melenchon-financer-la-reduction-des-risques-dans-les-festivals-et-concerts-v1',
    'ps-creer-un-plan-de-prise-en-charge-des-nouvelles-addictions-chez-les-jeunes-v1',
    'philippe-prevention-addictions-v1',
  ],
  'sante-ia-decision-clinique': [
    'melenchon-plan-transparence-ia-soins-v1',
    'philippe-assistant-medical-ia-gratuit-v2',
  ],
  'travail-reprise-entreprise-salaries': [
    'attal-u2p-utiliser-epargne-salariale-reprise-entreprise-v1',
    'melenchon-programme-droit-preemption-reprise-entreprise-cooperative-salaries-v1',
    'roussel-ess-preemption-salaries-cooperative-v1',
    'ecologistes-faciliter-les-reprises-dentreprise-sous-forme-de-cooperative-v1',
    'ps-permettre-aux-salaries-dun-commerce-ou-dune-entreprise-artisanale-de-presenter-une-of-v1',
    'lisnard-remplacer-information-cession-incitation-v1',
    'branco-voie-preemption-salaries-reprise-cooperative-v1',
  ],
  'institutions-age-droit-vote': [
    'ps-societe-abaisser-age-droit-vote-16-ans-v1',
    'melenchon-institutions-vote-seize-v2',
    'villepin-vote-seize-ans-v1',
    'place-publique-ouvrir-vote-local-a-16-ans-v1',
  ],
  'fiscalite-institutions-monetaires': [
    'melenchon-pole-bancaire-recourir-refinancement-bce-v1',
    'melenchon-budget-2027-creer-programmes-de-rachat-souverain-v1',
    'roussel-pcf-avance-100-milliards-services-publics-v1',
    'lepen-demander-intervention-bce-cout-emprunt-etats-zone-euro-v1',
    'villepin-chronique-reformer-architecture-financiere-bretton-woods-v1',
  ],
  'europe-paix-israel-palestine': [
    'melenchon-programme-relancer-diplomatie-paix-resolutions-onu-v1',
    'villepin-chronique-cadre-onu-sortie-impasse-a-gaza-v1',
    'villepin-chronique-conditionner-clauses-favorables-accord-israel-v1',
  ],
  'institutions-dialogue-executif-citoyens': [
    'villepin-chronique-etats-generaux-communes-six-mois-v1',
    'villepin-chronique-accord-anticrise-entre-candidats-v1',
  ],
  'institutions-laicite-et-neutralite': [
    'mourguy-udg-secretariat-etat-laicite-v1',
    'mourguy-udg-observatoire-independant-laicite-v1',
    'zemmour-interdire-voile-espace-public-sorties-sport-v1',
    'place-publique-mettre-fin-derogations-lois-laicite-v1',
    'lepen-inscrire-principe-communaute-nationale-constitution-v1',
  ],
  'travail-partage-participation-dividendes': [
    'darboux-participation-travailleurs-decisions-benefices-v1',
  ],
  'travail-emploi-outre-mer': [
    'melenchon-reunion-reprise-usines-sucre-v1',
    'rn-rouge-exonerer-charges-bas-salaires-outre-mer-v1',
    'lepen-outremer-soutenir-jeunes-entrepreneurs-v1',
    'darboux-outre-mer-poles-technologiques-v1',
  ],
  'europe-francophonie-cooperations': [
    'villepin-fonder-une-alliance-francophone-consacree-aux-langues-et-a-lia-v1',
    'ps-international-remplacer-accords-tutelle-afrique-francophone-v1',
    'darboux-outre-mer-campus-et-echanges-v1',
  ],
  'securite-protection-temoins-alertes': [
    'hatchikian-statut-lanceurs-alerte-constitution-v1',
    'hatchikian-fonds-temoins-publics-v1',
    'hatchikian-saisine-citoyenne-abus-gestion-v1',
    'polony-proteger-lanceurs-alerte-v2',
    'ps-inscrire-la-protection-des-lanceurs-dalerte-dans-la-constitution-v1',
    'tondelier-sante-environnementale-procedures-baillons-penal-v1',
  ],
  'fiscalite-regles-nouveaux-impots': [
    'attal-aucune-hausse-impots-v1',
    'philippe-fiscalite-2-v4',
    'hatchikian-supprimer-plus-400-niches-fiscales-v1',
  ],
  'fiscalite-transactions-financieres': [
    'ps-international-taxe-mondiale-transactions-sante-education-v1',
    'melenchon-budget-2027-augmenter-taxes-sur-crypto-actifs-v1',
    'melenchon-programme-instaurer-taxe-transactions-financieres-v1',
    'hatchikian-ttf-elargie-2-v1',
    'ecologistes-porter-la-taxe-sur-les-transactions-financieres-a-0-7-v1',
    'mikolajczak-porter-a-0-5-le-taux-de-la-taxe-sur-les-transactions-financieres-v1',
    'tinland-taxe-transactions-financieres-v1',
    'branco-voie-taxer-transactions-financieres-v1',
  ],
  'numerique-vie-privee-donnees': [
    'glucksmann-interdire-vente-donnees-personnelles-plateformes-v2',
    'melenchon-livre-former-protection-donnees-sensibles-v1',
    'melenchon-livre-traitement-donnees-consentement-seul-v1',
    'melenchon-livre-reduire-sous-traitance-traitement-donnees-v1',
    'hatchikian-restreindre-fichiers-croises-v1',
    'hatchikian-autorisation-judiciaire-donnees-biometriques-v1',
    'hatchikian-acces-correction-effacement-donnees-etat-v1',
    'hatchikian-autorite-nationale-protection-numerique-v1',
  ],
  'numerique-videosurveillance': [
    'lisnard-analyse-video-ia-maintien-ordre-v1',
    'hatchikian-encadrer-cameras-intelligentes-reconnaissance-faciale-v1',
    'hatchikian-retirer-cameras-publiques-hors-aeroports-sites-militaires-v1',
  ],
  'numerique-liberte-expression-moderation': [
    'glucksmann-faire-appliquer-regles-aux-grandes-plateformes-v2',
    'melenchon-contester-controle-discretionnaire-contenus-plateformes-v1',
    'villepin-donner-a-larcom-le-pouvoir-de-suspendre-des-contenus-de-plateformes-v1',
    'herlin-moderation-plateformes-v2',
    'pic-moderation-contenu-compte-v1',
    'philippot-liberte-expression-reglement-dsa-v1',
    'renaissance-regalien-arcom-analyse-biais-plateformes-v1',
    'ecologistes-obliger-les-reseaux-sociaux-a-moderer-les-contenus-racistes-et-negationniste-v1',
    'place-publique-limiter-viralites-contenus-nocifs-reseaux-v1',
    'lisnard-rejeter-controle-prealable-sanction-judiciaire-abus-expression-v1',
    'hatchikian-charte-liberte-numerique-constitution-v1',
    'hatchikian-sanctionner-censure-politique-plateformes-v1',
  ],
  'institutions-parrainages-presidentiels': [
    'bascunana-confidentialite-parrainages-v1',
    'hatchikian-parrainage-presidentielle-100000-electeurs-v1',
  ],
  'numerique-identite-numerique': [
    'hatchikian-interdire-identifiant-numerique-central-v1',
  ],
  'numerique-transferts-internationaux': [
    'hatchikian-interdire-delegation-donnees-prive-etranger-v1',
  ],
  'europe-israel-palestine': [
    'melenchon-bourget-escorter-flottilles-civiles-gaza-v1',
    'villepin-reunir-en-2027-une-conference-sur-la-mise-en-oeuvre-de-la-paix-en-palestine-v1',
    'melenchon-suspendre-accord-association-ue-israel-v1',
    'melenchon-obtenir-cessez-feu-palestine-levee-blocus-gaza-v1',
    'melenchon-defendre-souverainete-palestinienne-territoires-occupes-v1',
    'melenchon-embargo-armes-biens-double-usage-israel-v1',
    'melenchon-soutenir-elections-assemblee-gouvernement-palestinien-unique-v1',
    'ps-international-sanctionner-ministres-netanyahou-v1',
    'ps-international-renforcer-institutions-palestiniennes-v1',
  ],
  'numerique-souverainete-industrielle': [
    'melenchon-bourget-suspendre-equipements-etrangers-ia-v1',
    'retailleau-travail-data-centers-v1',
    'melenchon-livre-conditionner-aides-entreprises-quantiques-v1',
    'glucksmann-plan-europeen-investissement-ia-souveraine-v3',
    'attal-video-cloud-logiciels-europeens-v1',
    'attal-video-operateurs-telecoms-europeens-v1',
  ],
  'europe-politique-spatiale': [
    'attal-video-successeur-ariane-six-v1',
    'melenchon-nationaliser-arianegroup-v1',
    'melenchon-concentrer-les-aides-au-nouveau-lanceur-sur-maiaspace-v1',
  ],
  'europe-marche-epargne': [
    'philippe-achever-lunion-europeenne-des-marches-de-capitaux-v1',
    'attal-video-union-marches-capitaux-v1',
  ],
  'fiscalite-objectifs-dette-publique': [
    'polony-deficit-public-2032-v1',
    'riner-reorienter-depenses-publiques-v2',
    'melenchon-budget-2027-reduire-deficit-de-24-7-milliards-v1',
  ],
  'travail-statut-microentreprise': [
    'attal-u2p-microentreprise-principale-artisanat-duree-v1',
    'attal-u2p-controler-microentreprises-professions-reglementees-v1',
    'philippe-ffb-limiter-duree-statut-autoentrepreneur-v1',
  ],
  'logement-criteres-attribution-social': [
    'zemmour-nationalite-logement-social-v1',
    'philippe-ffb-renforcer-maires-attribution-hlm-v1',
    'dlf-attribution-hlm-presidence-locale-v1',
    'dupont-aignan-donner-la-priorite-aux-familles-avec-enfants-lors-de-lattribution-de-logements-v1',
    'attal-lci-privilegier-le-travail-dans-les-services-essentiels-pour-lattribution-de-no-v1',
  ],
  'logement-urbanisme-et-permis': [
    'philippot-permis-construire-communes-v1',
    'attal-ffb-recrire-regles-construction-v1',
    'roussel-ffb-adapter-normes-btp-outre-mer-v1',
  ],
  'institutions-transparence-decisions-publiques': [
    'retailleau-nov29-publier-gains-ia-services-publics-v1',
  ],
  'numerique-temps-ecran-mineurs': [
    'philippe-paliers-ecrans-mineurs-v1',
    'lisnard-nov29-restrictions-mineurs-pilotage-parents-plateformes-v1',
  ],
  'institutions-agences-autorites': [
    'zemmour-toulon-supprimer-centaine-agences-publiques-v1',
    'melenchon-autorite-accessibilite-numerique-v1',
    'melenchon-remplacer-les-inspections-de-la-police-et-de-la-gendarmerie-par-une-autorite-i-v1',
    'melenchon-creer-une-autorite-independante-de-surete-des-sites-industriels-v1',
    'ps-fusionner-la-cnil-et-larcom-pour-controler-les-acteurs-du-numerique-v1',
    'retailleau-transferer-missions-ademe-regions-v1',
    'philippe-nov29-reintegrer-agences-sous-autorite-ministres-v1',
    'zemmour-knafo-supprimer-organismes-consultatifs-v1',
    'dupont-aignan-institutions-agences-v2',
    'becht-fusionner-la-cnil-la-hatvp-et-la-cada-dans-une-autorite-constitutionnelle-v1',
    'lepen-supprimer-majorite-agences-v1',
    'retailleau-campagne-supprimer-ou-reintegrer-agences-operateurs-v1',
  ],
  'europe-presence-diplomatique': [
    'retailleau-nov29-normaliser-relations-france-algerie-v1',
    'melenchon-programme-rejoindre-front-refus-diplomatie-v1',
    'glucksmann-coordonner-position-europeenne-avant-negociations-trump-v1',
  ],
  'travail-vie-professionnelle-famille': [
    'roussel-horaires-meres-seules-v1',
    'attal-semaine-quatre-jours-heures-mensuelles-v2',
    'philippe-social-reprise-parentale-v1',
    'tondelier-social-conge-parental-v2',
    'dlf-formation-retour-conge-v1',
  ],
  'education-financement-prive': [
    'lisnard-credit-education-modulation-sociale-v1',
    'villepin-publier-chaque-annee-les-resultats-de-mixite-sociale-des-etablissements-prives-v1',
    'zemmour-financer-public-et-prive-selon-eleves-v1',
    'melenchon-livre-controle-direct-etat-ecoles-privees-sous-contrat-v1',
    'melenchon-livre-supprimer-subventions-facultatives-investissement-ecoles-privees-v1',
    'melenchon-livre-malus-financement-etablissements-prives-segregation-v1',
    'ps-lier-le-financement-du-prive-sous-contrat-a-des-objectifs-de-mixite-v1',
    'tinland-gratuit-scolaire-universitaire-v1',
    'glucksmann-conditionner-subventions-prive-mixite-v1',
    'roussel-congres-fin-financement-ecoles-privees-sous-contrat-v1',
  ],
  'sante-indemnites-arrets-travail': [
    'melenchon-livre-cesser-pressions-prescription-arrets-justifies-v1',
    'philippe-controler-arrets-maladie-sur-signalement-v1',
  ],
  'social-precarite-alimentaire': [
    'melenchon-alimentation-vendre-cent-produits-sains-prix-coutant-v1',
    'melenchon-alimentation-reconnaitre-droit-alimentation-dans-loi-v1',
    'melenchon-livre-experimenter-securite-sociale-alimentation-v1',
    'roussel-novembre-bloquer-prix-alimentaires-v1',
    'mikolajczak-social-alimentation-v1',
    'ecologistes-financer-des-experiences-de-securite-sociale-de-lalimentation-v1',
  ],
  'securite-protection-enfance': [
    'polony-soins-avocat-enfants-victimes-v1',
    'polony-doubler-unites-accueil-pediatrique-v1',
    'polony-interdire-travail-contact-enfants-v1',
    'polony-ordonnance-surete-enfant-v1',
    'polony-imprescriptibilite-violences-sexuelles-mineurs-v1',
    'attal-requisitions-prison-ferme-crimes-enfants-v1',
    'attal-peine-viol-mineur-meurtre-v1',
    'attal-controle-sortie-prison-crimes-sexuels-enfants-v1',
    'philippe-rendre-imprescriptibles-les-crimes-commis-sur-des-mineurs-v1',
    'retailleau-campagne-interdiction-definitive-activite-contact-enfants-v1',
    'melenchon-livre-plan-violences-sexuelles-enfants-preconisations-ciivise-v1',
    'villepin-parquet-national-violences-femmes-enfants-v1',
  ],
  'climat-souverainete-alimentaire': [
    'ps-constituer-des-stocks-strategiques-de-produits-alimentaires-v1',
    'melenchon-livre-viser-autosuffisance-alimentaire-outre-mer-v1',
  ],
  'travail-foncier-industriel': [
    'lepen-ref-classer-implantations-industrielles-projets-majeurs-v1',
    'lepen-ref-privilegier-reemploi-friches-industrielles-v1',
    'attal-ref-dispenser-formalites-projets-emprises-industrielles-v1',
  ],
  'europe-defense-commune': [
    'glucksmann-etendre-dissuasion-francaise-en-europe-v1',
    'mourguy-udg-envisager-armee-europeenne-apres-referendum-v1',
    'mourguy-udg-budget-europeen-defense-nucleaire-v1',
    'villepin-lenglet-coordonner-armements-et-interoperabilite-france-allemagne-v1',
    'philippe-consacrer-1-pourcent-richesse-equipements-europeens-v1',
    'villepin-chronique-achats-militaires-commun-commission-v1',
    'attal-darpa-europeenne-v1',
    'glucksmann-ref-lier-securite-europe-politique-commerciale-v1',
    'zemmour-septembre-conserver-dissuasion-avancee-europe-v1',
    'marchal-sortie-progressive-otan-v1',
    'rohou-defense-europeenne-autonome-v1',
    'glucksmann-otan-garantie-securite-autonomie-europeenne-v1',
  ],
  'sante-ehpad-qualite': [
    'roussel-pcf-empecher-privatisation-ehpad-v1',
    'melenchon-fixer-un-minimum-de-personnel-au-chevet-des-residents-en-ehpad-v1',
    'dupont-aignan-augmenter-les-effectifs-daide-et-daccompagnement-dans-les-ehpad-v1',
  ],
  'travail-rupture-contrat': [
    'lisnard-contrat-travail-unique-nouvelles-embauches-v1',
    'roussel-pcf-droit-preemption-collectivites-v1',
    'philippe-travail-rupture-arret-v1',
    'groupe-rn-rupture-conventionnelle-dix-ans-v1',
    'herlin-assouplir-licenciements-cdi-v2',
    'melenchon-veto-suspensif-licenciements-cessions-v1',
    'branco-voie-referendum-statuts-licenciement-preavis-v1',
    'tondelier-livret-relever-indemnites-licenciement-abusif-v1',
    'ncho-licenciements-automatisation-v1',
  ],
  'europe-diplomatie-moyen-orient': [
    'villepin-negocier-feuille-route-iran-pays-golfe-v1',
    'melenchon-bourget-moyen-orient-zone-sans-arme-nucleaire-v1',
    'roussel-sanctionner-francais-installant-colonies-israeliennes-v1',
    'roussel-interdire-promotion-vente-installation-colonies-israeliennes-v1',
    'lepen-ecarter-interdiction-survol-avions-americains-conflit-iran-v1',
    'patriotes-projet-porter-initiative-diplomatique-ukraine-moyen-orient-v1',
    'roussel-paix-zones-sans-armes-nucleaires-v1',
    'melenchon-soutenir-une-protection-onusienne-des-reacteurs-civils-situes-en-zone-de-guerr-v1',
  ],
  'europe-justice-internationale': [
    'roussel-poursuivre-crimes-guerre-sans-distinction-nationalite-v1',
    'ecologistes-programme-appliquer-mandats-cpi-crimes-ukraine-v1',
    'ecologistes-programme-soutenir-mandats-cpi-hamas-gouvernement-israel-v1',
    'villepin-chronique-immunite-effective-membres-cpi-v1',
    'melenchon-faire-appliquer-decisions-cpi-cij-v1',
  ],
  'fiscalite-assurance-risque-emeutes': [
    'dupont-aignan-refuser-taxe-assurances-degats-emeutes-v1',
  ],
  'sante-gouvernance-sanitaire': [
    'lisnard-pilotage-local-hopitaux-proximite-v1',
    'lisnard-lyon-suppression-ars-v1',
    'philippe-medicaments-production-essais-v1',
    'dupont-aignan-encadrer-conflits-interets-pouvoir-public-industrie-pharmaceutique-v1',
    'zemmour-supprimer-agences-regionales-sante-v1',
    'dupont-aignan-integrer-sante-publique-france-au-ministere-de-la-sante-v1',
  ],
  'sante-vaccination-organisation': [
    'dupont-aignan-refuser-obligation-vaccination-hpv-v1',
    'philippe-vaccination-grippe-ehpad-v1',
    'philippe-vaccination-papillomavirus-v1',
    'ps-rendre-la-vaccination-obligatoire-pour-les-soignants-au-contact-de-personnes-fragile-v1',
    'lisnard-ne-sante-vaccination-depistage-proximite-v1',
  ],
  'institutions-pouvoir-legislatif': [
    'mourguy-udg-privilegier-scrutins-diurnes-parlement-v1',
    'mourguy-udg-envisager-observatoire-civil-propositions-loi-v1',
    'mourguy-udg-supprimer-article-49-3-v1',
    'retailleau-institutions-2-v2',
    'roussel-pcf-debat-parlementaire-mission-ukraine-v1',
    'melenchon-institutions-quarante-neuf-trois-v1',
    'branco-soumettre-la-suppression-du-49-3-a-referendum-v1',
    'egger-institutions-ordonnances-v2',
    'egger-exception-49-3-v1',
    'becht-confier-lessentiel-de-linitiative-legislative-aux-parlementaires-v1',
    'tinland-supprimer-49-3-v1',
  ],
  'climat-stockage-electricite': [
    'retailleau-nov29-augmenter-stockage-pompage-montezic-v1',
    'retailleau-lr-electricite-micro-step-stockage-outremer-v1',
    'melenchon-projets-pilotes-energies-marines-et-stockage-v1',
    'renaissance-climat-appels-offres-stockage-reseau-v1',
    'place-publique-investir-reseau-stockage-electrique-v1',
  ],
  'logement-impayes-et-expulsions': [
    'mourguy-udg-double-signature-maire-prefet-expulsion-locative-v1',
    'mourguy-udg-aider-loyers-menages-menaces-expulsion-v1',
    'dupont-aignan-pap-associer-garantie-loyers-regles-expulsion-v1',
    'lepen-maintenir-garantie-visale-financement-retraites-v1',
    'branco-logement-garantie-universelle-v1',
    'tondelier-logement-garantie-universelle-v1',
    'melenchon-expulsion-logement-relogement-public-v1',
    'attal-extension-visale-v1',
    'villepin-garantie-locative-v1',
    'philippe-raccourcir-les-procedures-pour-loyers-impayes-v1',
    'dlf-garantie-loyers-impayes-v2',
    'roussel-creer-une-caisse-de-solidarite-contre-les-impayes-de-logement-v1',
  ],
  'europe-indo-pacifique': [
    'melenchon-maintenir-politique-chine-unique-dialogue-pekin-v1',
    'becht-construire-des-partenariats-technologiques-et-energetiques-dans-lindo-pacifiqu-v1',
  ],
  'climat-politique-energetique': [
    'batho-sortie-fossiles-usages-v1',
    'batho-reseaux-energie-adaptation-v1',
    'batho-ligne-aerienne-camargue-v1',
    'glucksmann-contrats-etat-regions-production-renouvelable-v1',
    'zemmour-supprimer-subventions-eoliennes-v1',
    'zemmour-relever-prix-vente-electricite-nucleaire-partenaires-v1',
    'melenchon-examiner-revision-contrats-producteurs-renouvelables-v1',
  ],
  'numerique-courtiers': [
    'glucksmann-interdire-vente-donnees-personnelles-plateformes-v2',
  ],
  'education-violences-protection-etablissements': [
    'riner-sanctionner-auteurs-violences-lycees-v2',
    'retailleau-lr-deplacer-harceleur-ecole-v1',
    'retailleau-lr-protection-juridique-professeurs-rectorats-v1',
    'retailleau-lr-controler-adultes-contact-enfants-avant-et-apres-prise-poste-v1',
    'retailleau-lr-donner-priorite-aux-femmes-animation-jeunes-enfants-v1',
    'retailleau-lr-amenager-locaux-visibles-protection-enfants-v1',
    'lepen-jeunes-exclure-auteurs-agressions-scolaires-apres-16-v1',
  ],
  'immigration-procedure-asile': [
    'retailleau-procedure-acceleree-asile-apres-quinze-jours-v1',
    'lisnard-figaro-examiner-asile-dans-des-poles-hors-de-france-v1',
    'becht-recevoir-a-letranger-les-demandes-dasile-et-les-recours-v2',
    'branco-immigration-traiter-demandes-asile-niveau-consulaire-v1',
    'collovati-asile-consulats-v1',
    'dupont-aignan-reserver-le-depot-dune-demande-dasile-aux-frontieres-v1',
    'philippe-nov28-suspendre-les-nouvelles-demandes-dasile-en-cas-de-pression-dun-etat-etrange-v1',
    'philippe-suspendre-nouvelles-demandes-asile-mayotte-guyane-v1',
    'place-publique-harmoniser-procedures-asile-repartition-europe-v1',
    'polony-deposer-demandes-asile-visa-hors-ue-v1',
    'renaissance-regalien-transposer-pacte-europeen-asile-v1',
  ],
  'institutions-organisation-scrutin': [
    'bascunana-vote-distance-papier-v1',
    'mourguy-udg-maintenir-le-vote-facultatif-v1',
    'villepin-recommencer-une-election-si-le-vote-blanc-atteint-50-v1',
    'place-publique-inscrire-automatiquement-electeurs-v1',
    'place-publique-instaurer-proportionnelle-regions-flechage-departements-v1',
    'place-publique-ouvrir-vote-local-a-16-ans-v1',
    'place-publique-ouvrir-vote-local-ressortissants-hors-ue-v1',
    'pic-verification-scrutins-v1',
    'ps-societe-vote-par-correspondance-et-sur-trois-jours-v1',
  ],
  'securite-fichiers-et-effacement': [
    'retailleau-rapprocher-fichiers-justice-police-gendarmerie-v1',
  ],
  'sante-fraude-assurance-maladie': [
    'philippe-controler-arrets-maladie-sur-signalement-v1',
    'lisnard-carte-vitale-biometrique-controle-fraudes-v1',
    'lepen-contre-budget-detecter-fraude-factures-sante-v1',
  ],
  'agriculture-aides-pac': [
    'mourguy-udg-reforme-participative-pac-v1',
    'melenchon-alimentation-renforcer-aides-agriculture-biologique-v1',
    'melenchon-alimentation-augmenter-aides-couplees-proteines-vegetales-alimentation-humaine-v1',
    'roussel-lettre-duplomb-degressivite-aides-pac-premiers-hectares-v1',
    'batho-orienter-psn-bio-adaptation-v1',
    'dlf-sortie-pac-v1',
    'place-publique-reorienter-aides-pac-petites-fermes-v1',
    'hatchikian-pac-nationale-fonds-souverain-agricole-v1',
    'lisnard-fusion-declarations-viticoles-pac-v1',
    'lisnard-pac-production-exportation-v1',
    'melenchon-reorienter-politique-agricole-commune-v1',
    'equinoxe-campagne-calculer-aides-pac-main-oeuvre-v1',
    'ncho-pac-fermes-familiales-v1',
    'patriotes-projet-remplacer-pac-financements-agricoles-francais-v1',
    'saforcada-charte-assurer-continuite-aides-si-politique-agricole-francaise-remplace-pac-v1',
  ],
  'agriculture-information-alimentaire': [
    'melenchon-alimentation-obliger-etiquetage-modes-production-aliments-animaux-v1',
    'roussel-lettre-duplomb-obliger-origine-aliments-bruts-transformes-v1',
    'batho-nutri-score-obligatoire-v1',
    'becht-generaliser-letiquetage-de-lorigine-des-aliments-v1',
    'ps-imposer-le-nutri-score-sur-les-produits-alimentaires-et-dans-leurs-publicites-v1',
    'melenchon-nutriscore-obligatoire-v1',
    'philippe-nutri-score-obligatoire-v1',
    'saforcada-afficher-origine-ingredients-preparation-restauration-v1',
    'ecologistes-appliquer-le-nutri-score-a-tous-les-aliments-v1',
    'pic-prix-plancher-agricole-v1',
  ],
  'agriculture-regles-abattage': [
    'dupont-aignan-negocier-avec-les-cultes-des-modalites-dabattage-avec-etourdissement-v1',
    'ps-reduire-les-cadences-dabattage-et-imposer-un-etourdissement-prealable-v1',
    'philippot-abattage-sans-etourdissement-v1',
    'place-publique-moderniser-abattoirs-et-experimenter-unites-mobiles-v1',
  ],
  'climat-production-chaleur-renouvelable': [
    'batho-reseaux-chaleur-froid-v1',
    'batho-geothermie-autoconsommation-v1',
    'bouamrane-nucleaire-geothermie-sortie-fossiles-v1',
    'philippe-geothermie-biomethane-v1',
    'rohou-chaleur-renouvelable-v1',
    'saforcada-charte-developper-chaleur-locale-et-moderniser-hydraulique-v1',
    'tinland-mix-renouvelable-v1',
  ],
  'climat-urbanisation-sols': [
    'philippot-abandonner-zan-v1',
    'tondelier-zan-adaptation-territoires-v1',
    'villepin-echanger-entre-communes-des-droits-a-artificialiser-v1',
    'becht-prevoir-des-derogations-au-zero-artificialisation-nette-pour-certaines-implant-v1',
    'bonnal-maintenir-zero-artificialisation-nette-v1',
    'branco-voie-durcir-limites-artificialisation-recycler-friches-v1',
    'dlf-zan-maisons-individuelles-v2',
    'herlin-abroger-loi-zan-v1',
    'lepen-logement-zan-v4',
    'lisnard-confier-zan-intercommunalites-v1',
    'retailleau-lr-normes-exclure-industrie-decompte-zan-v1',
    'retailleau-remplacer-le-zero-artificialisation-nette-par-des-objectifs-territoriaux-v1',
    'melenchon-programme-planifier-la-protection-du-foncier-agricole-forestier-et-naturel-v1',
    'melenchon-ruralites-critere-zan-nouvelles-grandes-surfaces-v1',
    'equinoxe-installer-les-nouvelles-industries-en-priorite-sur-des-friches-industrielles-v1',
    'rohou-encadrer-zones-commerciales-peripheriques-v1',
    'rohou-friches-pour-centres-donnees-v1',
    'rohou-referentiel-national-sol-vivant-v1',
    'tondelier-montagne-encadrer-hebergements-touristiques-residences-secondaires-v1',
  ],
  'europe-cooperation-sante': ['philippot-denoncer-accord-oms-pandemies-v1'],
  'institutions-vote-blanc': [
    'mourguy-udg-vote-blanc-suffrages-exprimes-v1',
    'equinoxe-attribuer-des-sieges-tires-au-sort-en-proportion-du-vote-blanc-v1',
    'melenchon-reconnaitre-le-vote-blanc-et-rendre-le-vote-obligatoire-v1',
    'villepin-recommencer-une-election-si-le-vote-blanc-atteint-50-v1',
    'becht-reconnaissance-vote-blanc-v2',
    'dlf-vote-blanc-majoritaire-v1',
    'branco-voie-prendre-en-compte-vote-blanc-et-nul-v1',
    'ps-societe-invalider-scrutin-vote-blanc-majoritaire-v1',
    'hatchikian-vote-blanc-rejouer-election-v1',
  ],
  'logement-droit-au-logement-opposable': [
    'herlin-abroger-droit-logement-opposable-v2',
    'dlf-resiliation-hlm-condamnation-v1',
    'roussel-ouvrir-le-droit-au-logement-opposable-des-la-majorite-aux-jeunes-pris-en-charg-v1',
    'melenchon-feminisme-dalo-ordonnance-protection-v1',
  ],
  'logement-droit-constitution': ['roussel-droit-logement-constitution-v1'],
  'logement-financement-parc-social': [
    'tondelier-logement-parc-social-v1',
    'roussel-porter-aides-pierre-15-milliards-v1',
    'philippe-maires-distribution-aides-renovation-pierre-v1',
  ],
  'logement-habitat-indigne': [
    'melenchon-permis-louer-generalise-v1',
    'saforcada-recenser-habitat-indigne-et-accelerer-travaux-office-v1',
  ],
  'logement-logement-etudiant': [
    'philippot-casernes-logements-etudiants-v1',
    'attal-garantie-loyers-residences-universitaires-v1',
    'melenchon-construire-30000-logements-jeunes-par-an-v1',
    'melenchon-retablir-egalite-aides-logement-etudiants-v1',
    'ecologistes-creer-150-000-places-pour-les-etudiants-et-jeunes-travailleurs-en-cinq-ans-v1',
    'dlf-foncier-public-logement-etudiant-v1',
    'lepen-priorite-nationale-logement-etudiant-v2',
  ],
  'numerique-acces-internet': [
    'mourguy-udg-former-enfants-adolescents-adultes-usages-internet-v1',
    'tinland-internet-tres-haut-debit-v1',
    'dlf-tres-haut-debit-territoire-v1',
    'branco-developper-avec-eutelsat-et-arianespace-une-offre-concurrente-de-starlink-v1',
  ],
  'numerique-compteurs-connectes': [
    'tinland-interdire-compteurs-intelligents-v1',
  ],
  'retraites-pension-de-reversion': [
    'tondelier-retraites-droits-familiaux-v1',
    'dupont-aignan-maintenir-integralement-les-pensions-de-reversion-v1',
    'tinland-indexation-pensions-reversion-v1',
  ],
  'securite-controles-routiers': [
    'branco-voie-radars-mobiles-accidentologie-v1',
  ],
  'securite-lutte-antiterroriste': [
    'becht-creer-un-delit-de-radicalisation-religieuse-liee-a-une-entreprise-terroriste-v1',
    'branco-voie-proteger-mouvements-syndicaux-politiques-procedures-speciales-v1',
    'branco-voie-retablir-procedure-droit-commun-antiterrorisme-v1',
    'branco-voie-separer-parquet-crimes-humanite-antiterrorisme-v1',
    'retailleau-prevoir-une-retention-de-surete-a-la-fin-de-certaines-peines-pour-terrorisme-v1',
    'dupont-aignan-renforcer-les-effectifs-du-renseignement-interieur-et-exterieur-v1',
    'ecologistes-renforcer-les-echanges-de-renseignements-entre-pays-europeens-v1',
    'place-publique-juger-en-france-djihadistes-rapatries-v1',
    'melenchon-controle-juge-judiciaire-antiterrorisme-v1',
    'melenchon-placer-antiterrorisme-autorite-premier-ministre-v1',
  ],
  'securite-violences-intrafamiliales': [
    'lisnard-hebergement-violences-conjugales-trois-jours-v1',
    'villepin-chronique-formation-violences-intrafamiliales-a-l-ecole-v1',
    'melenchon-feminisme-pole-violences-intrafamiliales-cour-appel-v1',
    'ps-egalite-eloigner-auteur-violences-intrafamiliales-v1',
    'ps-egalite-protection-familiale-renforcee-residentielle-v1',
  ],
  'social-lutte-solitude': [
    'mikolajczak-social-isolement-v1',
    'villepin-cartographier-les-situations-disolement-dans-les-plans-communaux-de-sauvegarde-v1',
    'melenchon-visites-a-domicile-et-reseaux-voisinage-contre-isolement-rural-v1',
  ],
  'travail-contrats-precarite': [
    'ecologistes-renforcer-le-bonus-malus-sur-les-contrats-courts-v1',
    'ps-majorer-les-cotisations-des-employeurs-qui-multiplient-les-contrats-courts-v1',
    'lisnard-visite-embauche-courts-contrats-sans-risque-v1',
    'melenchon-programme-plafonner-contrats-precaires-dix-et-cinq-pourcent-v2',
  ],
  'institutions-election-financement-campagnes': [
    'riner-avancer-election-presidentielle-v1',
    'lisnard-nov29-decaler-second-tour-apres-premier-mai-v2',
  ],
  'logement-regles-parc-locatif-prive': [
    'philippot-supprimer-dpe-v1',
    'roussel-programme-compenser-surfaces-locations-touristiques-v1',
    'attal-lci-creer-un-statut-fiscal-du-bailleur-prive-qui-favorise-linvestissement-locat-v1',
  ],
  'numerique-mecanismes-addictifs': [
    'renaissance-regalien-addict-score-reseaux-sociaux-v1',
  ],
  'fiscalite-accises-tabac': [
    'villepin-chronique-fusionner-taxes-comportementales-prevention-v1',
  ],
  'justice-familiale': [
    'villepin-informer-le-juge-aux-affaires-familiales-en-cas-de-violences-dun-parent-sur-son-v1',
  ],
  'institutions-modes-de-scrutin-citoyen': [
    'bascunana-referendums-trimestriels-v1',
    'bascunana-tirage-sort-questions-v1',
    'bascunana-vote-distance-papier-v1',
    'egger-initiative-texte-detaille-v1',
    'villepin-referendum-citoyen-v1',
  ],
  'institutions-nationalisations-secteurs-strategiques': [
    'roussel-pcf-nationaliser-arcelormittal-france-v1',
    'roussel-nationalisation-total-v1',
    'melenchon-nationaliser-arianegroup-v1',
    'melenchon-nationaliser-certaines-entreprises-detenant-un-savoir-faire-numerique-essentie-v1',
    'melenchon-renationaliser-autoroutes-aeroports-v1',
    'melenchon-reconstituer-pole-public-energie-engie-v1',
    'melenchon-nationaliser-arcelormittal-france-v1',
    'dupont-aignan-maintenir-les-barrages-hydroelectriques-dans-le-giron-dedf-v1',
  ],
  'fiscalite-pole-public-bancaire': [
    'melenchon-epargne-investissements-publics-v1',
    'roussel-pole-public-bancaire-prets-bonifies-v1',
  ],
  'climat-responsabilite-pollution': [
    'melenchon-renforcer-justice-penale-environnementale-v1',
    'melenchon-creer-fonds-victimes-pollutions-lanceurs-alerte-v1',
  ],
  'travail-statut-artistes': [
    'melenchon-etendre-le-regime-des-intermittents-du-spectacle-a-dautres-emplois-discontinus-v1',
  ],
  'numerique-portabilite': ['dlf-reversibilite-donnees-v1'],
  'europe-arbitrages-commerciaux': [
    'ps-international-reformer-litiges-investisseurs-etats-climat-v1',
  ],
  'numerique-droit-deconnexion': [
    'ps-sanctionner-les-manquements-au-droit-a-la-deconnexion-v1',
  ],
  'europe-francophonie': [
    'ps-international-remplacer-accords-tutelle-afrique-francophone-v1',
  ],
  'logement-aides-et-attribution': [
    'ps-logement-loyers-v1',
    'retailleau-modifier-les-priorites-dattribution-du-logement-social-v1',
    'zemmour-nationalite-logement-social-v1',
  ],
  'institutions-concertation-reformes': [
    'mathieu-citoyens-saisine-conventions-v1',
    'retailleau-lr-regles-commissions-reforme-avant-projets-publics-v1',
  ],
  'social-lutte-fraude-et-erreur': [
    'retailleau-comptes-compenser-creances-fraude-prestations-v1',
  ],
  'fiscalite-declaration-comptabilite': [
    'retailleau-lr-normes-simplifier-options-fiscales-declaration-v1',
  ],
  'education-neutralite-religieuse': [
    'retailleau-2026-voile-competitions-sorties-universites-v1',
  ],
  'europe-reserve-condition-militaire': [
    'attal-verdun-developper-reserves-militaires-service-volontaire-v1',
  ],
  'institutions-commemorations': [
    'place-publique-diversifier-noms-rues-memoire-colonisation-v1',
  ],
  'numerique-infrastructures-territoires': [
    'groupe-rn-resorber-zones-blanches-campagnes-v1',
  ],
  'fiscalite-acces-argent-liquide': [
    'dupont-aignan-programme-constitutionnaliser-argent-liquide-v1',
  ],
};
const coalitionComplements: Record<string, Record<string, string>> = {
  'climat-production-nucleaire': {
    'projet-coalition-lfi-ecologistes-surement-nucleaire-irsn-cigeo-v1':
      'Le projet prévoit la sortie du nucléaire, l’arrêt des nouveaux EPR2 et SMR et un moratoire sur Cigéo.',
    'projet-coalition-lfi-ecologistes-transition-energetique-calendrier-v1':
      'Le projet fixe à 2060 l’échéance du passage au tout renouvelable.',
  },
  'climat-risques-naturels': {
    'projet-coalition-lfi-ecologistes-argiles-protection-logements-v1':
      'Le texte prend pour exemple les dégâts causés aux maisons par le retrait-gonflement des argiles.',
  },
  'social-protection-risques': {
    'projet-coalition-lfi-ecologistes-argiles-protection-logements-v1':
      'Le texte envisage de mutualiser les risques climatiques, dont les dommages causés aux maisons par les mouvements d’argile.',
  },
  'climat-aires-marines': {
    'projet-coalition-lfi-ecologistes-zones-sans-prelevement-aires-protegees-v1':
      'Le projet prévoit des zones sans prélèvement dans les aires marines protégées et une protection stricte pour 10 % des espaces maritimes d’ici 2030.',
  },
  'climat-protection-biodiversite': {
    'projet-coalition-lfi-ecologistes-zones-sans-prelevement-aires-protegees-v1':
      'La mesure porte sur les aires marines et les fonds marins.',
  },
  'climat-renovation-batiments-publics': {
    'projet-coalition-lfi-ecologistes-rafraichir-batiments-publics-v1':
      'Le projet demande de végétaliser et rafraîchir notamment les hôpitaux, les crèches, les écoles et les Ehpad.',
  },
  'climat-agriculture-ecologie': {
    'projet-coalition-lfi-ecologistes-interdire-pesticides-nommes-v1':
      'L’acétamipride et le flupyradifurone sont les premières substances visées.',
    'projet-coalition-lfi-ecologistes-revenu-plancher-exploitants-et-conversion-bio-v1':
      'Le texte prévoit une aide à la conversion biologique et un revenu plancher pour les agriculteurs.',
  },
  'agriculture-remuneration-contrats': {
    'projet-coalition-lfi-ecologistes-revenu-plancher-exploitants-et-conversion-bio-v1':
      'Le projet vise un revenu plancher pour les agriculteurs. Ce passage n’en fixe pas le montant.',
  },
  'climat-responsabilite-pollution': {
    'projet-coalition-lfi-ecologistes-interdiction-pfas-perturbateurs-endocriniens-v1':
      'La proposition porte sur l’interdiction des substances au nom du principe de précaution.',
  },
  'fiscalite-pole-public-bancaire': {
    'projet-coalition-lfi-ecologistes-prets-entreprises-emissions-v1':
      'Le texte prévoit un pôle public bancaire alimenté par l’épargne réglementée pour financer notamment la baisse des émissions des PME et ETI.',
  },
  'securite-lutte-racisme': {
    'projet-coalition-lfi-ecologistes-tests-discrimination-poles-specialises-v1':
      'Le plan commun prévoit des tests de discrimination et des pôles spécialisés dans les services publics et les cours d’appel.',
  },
  'securite-violences-discriminatoires': {
    'projet-coalition-lfi-ecologistes-tests-discrimination-poles-specialises-v1':
      'Le texte prévoit des tests de discrimination pouvant entraîner des sanctions.',
  },
  'regularisation-sejour': {
    'projet-coalition-lfi-ecologistes-regulariser-travailleurs-etudiants-parents-v1':
      'Le projet de coalition élargit la piste de régularisation à trois publics explicitement cités.',
  },
  'immigration-travail': {
    'projet-coalition-lfi-ecologistes-regulariser-travailleurs-etudiants-parents-v1':
      'Le texte cite les travailleurs parmi les sans-papiers à régulariser.',
  },
  'immigration-aide-medicale-etat': {
    'projet-coalition-lfi-ecologistes-regulariser-travailleurs-etudiants-parents-v1':
      'Le projet prévoit de garantir aux personnes exilées l’accès à l’aide médicale de l’État.',
  },
  'immigration-droit-sol': {
    'projet-coalition-lfi-ecologistes-regulariser-travailleurs-etudiants-parents-v1':
      'Les deux formations proposent de rétablir le droit du sol. Le passage ne donne pas les conditions détaillées.',
  },
  'social-garde-jeunes-enfants': {
    'projet-coalition-lfi-ecologistes-moratoire-creches-privees-lucratives-v1':
      'Les formations proposent un service public de la petite enfance et veulent suspendre le développement des crèches privées lucratives.',
  },
  'retraites-conditions-depart': {
    'projet-coalition-lfi-ecologistes-retraite-penibilite-carrieres-discontinues-v1':
      'Le projet vise un départ à 60 ans avec 40 annuités et veut revoir le calcul des trimestres pour les parcours pénibles ou discontinus.',
  },
  'retraites-penibilite': {
    'projet-coalition-lfi-ecologistes-retraite-penibilite-carrieres-discontinues-v1':
      'Le projet demande une meilleure prise en compte de la pénibilité dans les trimestres de retraite.',
  },
  'travail-duree-travail': {
    'projet-coalition-lfi-ecologistes-discussion-temps-travail-metiers-penibles-v1':
      'Le projet rouvre la discussion sur la réduction des durées hebdomadaire et annuelle, avec une priorité aux métiers pénibles et en horaires décalés.',
  },
  'travail-sante-securite': {
    'projet-coalition-lfi-ecologistes-code-travail-adaptation-chaleur-v1':
      'Le passage propose d’adapter le code du travail aux fortes chaleurs et aux autres effets du changement climatique.',
  },
  'travail-egalite-professionnelle': {
    'projet-coalition-lfi-ecologistes-conference-sociale-salaires-conditions-travail-v1':
      'L’égalité salariale entre femmes et hommes figure à l’ordre du jour de la conférence sociale proposée.',
  },
  'social-lutte-solitude': {
    'projet-coalition-lfi-ecologistes-solitude-preserver-cafes-espaces-publics-v1':
      'Le projet cite les cafés, les espaces publics conviviaux et la réouverture de services publics comme leviers.',
  },
  'institutions-competences-territoires': {
    'projet-coalition-lfi-ecologistes-ecoregions-reglementation-perequation-v1':
      'Le projet attribuerait aux écorégions un pouvoir réglementaire encadré par une clause écologique et sociale.',
    'projet-coalition-lfi-ecologistes-accueil-services-publics-15-minutes-v1':
      'Le projet fixe un maximum de 15 minutes en voiture ou en transports en commun pour accéder à un accueil physique.',
  },
  'numerique-services-publics': {
    'projet-coalition-lfi-ecologistes-accueil-services-publics-15-minutes-v1':
      'Le projet prévoit des guichets physiques, avec un maximum de 15 minutes de trajet.',
  },
  'social-lien-rural': {
    'projet-coalition-lfi-ecologistes-accueil-services-publics-15-minutes-v1':
      'Le projet cite notamment les territoires ruraux pour le maillage des accueils physiques.',
  },
  'social-revenus-et-prestations': {
    'projet-coalition-lfi-ecologistes-garantie-autonomie-jeunes-lycees-pro-v2':
      'Le complément de revenu est prévu d’abord pour les jeunes à partir de 18 ans et les lycéens professionnels dès 16 ans.',
  },
  'education-acces-etudes': {
    'projet-coalition-lfi-ecologistes-places-superieur-apres-parcoursup-monmaster-v1':
      'Le projet associe la suppression de Parcoursup et de Mon Master à la création de places dans le supérieur.',
  },
  'sante-installation-medecins': {
    'projet-coalition-lfi-ecologistes-generaliser-contrats-etudes-medicaux-v1':
      'Régulation de l’installation et contrats d’études font partie des réponses communes proposées contre les déserts médicaux.',
  },
  'soins-de-proximite': {
    'projet-coalition-lfi-ecologistes-generaliser-contrats-etudes-medicaux-v1':
      'Le projet veut étendre les contrats d’études dans les filières médicales et paramédicales et faire participer tous les médecins à la permanence des soins.',
  },
  'institutions-liberte-medias': {
    'projet-coalition-lfi-ecologistes-deconcentration-propriete-medias-culture-v1':
      'La loi proposée porterait sur la déconcentration de la propriété dans les médias et les industries culturelles.',
  },
  'education-exception-culturelle': {
    'projet-coalition-lfi-ecologistes-deconcentration-propriete-medias-culture-v1':
      'Le projet lie la loi de déconcentration à la protection des droits d’auteur et de l’exception culturelle.',
  },
  'statuts-outre-mer': {
    'projet-coalition-lfi-ecologistes-kanaky-proposer-association-apres-independance-v1':
      'Le projet prévoit l’accession à l’indépendance avant tout éventuel accord d’association librement consenti.',
    'projet-coalition-lfi-ecologistes-corse-autonomie-non-regression-v1':
      'Le passage qui traite de la Corse prévoit aussi des discussions sur la forme juridique de chaque territoire ultramarin.',
  },
  'securite-police-et-controle': {
    'projet-coalition-lfi-ecologistes-controle-toutes-forces-defenseur-droits-v1':
      'La structure envisagée remplacerait les inspections de la police et de la gendarmerie nationales.',
  },
  'securite-polices-territoriales': {
    'projet-coalition-lfi-ecologistes-controle-toutes-forces-defenseur-droits-v1':
      'Le projet donne aussi à l’organisme compétence sur les polices municipales.',
  },
  'securite-enquetes-et-trafics': {
    'projet-coalition-lfi-ecologistes-enquetes-financieres-et-cyber-reseaux-criminels-v1':
      'Le renforcement des moyens financiers et numériques vise les organisateurs des réseaux criminels.',
  },
  'securite-organisation-justice': {
    'projet-coalition-lfi-ecologistes-parquet-independant-et-modernisation-tribunaux-v1':
      'Le projet lie indépendance du parquet, modernisation des tribunaux et moyens d’accès au droit.',
  },
  'europe-politique-monetaire': {
    'projet-coalition-lfi-ecologistes-evolution-mandat-bce-plein-emploi-v1':
      'Le projet veut intégrer le plein emploi, la transition et le bien-être social au mandat de la BCE.',
    'projet-coalition-lfi-ecologistes-gel-dette-detenue-bce-v1':
      'Le projet veut obtenir un gel des titres de dette publique détenus par la BCE.',
  },
  'fiscalite-objectifs-dette-publique': {
    'projet-coalition-lfi-ecologistes-gel-dette-detenue-bce-v1':
      'Le gel concerne seulement la dette détenue par la BCE. Le passage ne donne pas de durée.',
  },
  'europe-participation-union': {
    'projet-coalition-lfi-ecologistes-adapter-droit-europeen-au-cas-par-cas-v1':
      'Le projet prévoit de négocier des adaptations ou des dérogations avec la Commission et d’employer les clauses de sauvegarde.',
  },
  'europe-traite-souverainete': {
    'projet-coalition-lfi-ecologistes-adapter-droit-europeen-au-cas-par-cas-v1':
      'Le projet envisage des décisions temporaires dérogeant à certaines règles européennes, sous condition de respect de l’État de droit selon le texte.',
  },
  'france-otan': {
    'projet-coalition-lfi-ecologistes-otan-autonomie-europeenne-vote-assemblee-v1':
      'La sortie progressive commencerait par celle du commandement intégré. L’Assemblée doit se prononcer selon le texte.',
  },
  'europe-defense-commune': {
    'projet-coalition-lfi-ecologistes-otan-autonomie-europeenne-vote-assemblee-v1':
      'Le projet lie la sortie progressive de l’OTAN au développement de capacités autonomes avec les partenaires européens.',
    'projet-coalition-lfi-ecologistes-criteres-souverainete-achats-defense-ue-v1':
      'Le projet vise des partenariats volontaires et des conditions de souveraineté pour les achats européens.',
  },
  'europe-cooperations-industrielles': {
    'projet-coalition-lfi-ecologistes-criteres-souverainete-achats-defense-ue-v1':
      'Le périmètre de la condition d’achat est l’armement financé dans des programmes européens.',
  },
  'numerique-droits-et-plateformes': {
    'projet-coalition-lfi-ecologistes-loi-libertes-numeriques-v1':
      'Le texte prévoit une loi sur les libertés numériques et cite séparément la régulation des plateformes.',
  },
  'numerique-liberte-expression-moderation': {
    'projet-coalition-lfi-ecologistes-loi-libertes-numeriques-v1':
      'La loi annoncée n’est accompagnée d’aucune règle précise sur le retrait de contenus ou la modération.',
  },
  'numerique-centres-de-calcul': {
    'projet-coalition-lfi-ecologistes-moratoire-centres-donnees-non-souverains-v1':
      'Le projet vise les centres de données non souverains. Il ne donne pas de définition de la souveraineté dans ce passage.',
  },
  'numerique-souverainete-industrielle': {
    'projet-coalition-lfi-ecologistes-moratoire-centres-donnees-non-souverains-v1':
      'Le projet associe le moratoire à un plan sur le logiciel libre, les composants essentiels et les infrastructures décentralisées.',
  },
  'numerique-regulation-ia': {
    'projet-coalition-lfi-ecologistes-onu-cadre-gouvernance-ia-v1':
      'Le projet donne à l’ONU un rôle de coopération sur l’IA, sans proposer de règle technique particulière.',
  },
  'europe-israel-palestine': {
    'projet-coalition-lfi-ecologistes-embargo-armes-biens-double-usage-israel-v1':
      'L’embargo sur les armes et les biens à double usage serait complété par une suspension de l’accord UE–Israël.',
  },
  'europe-paix-israel-palestine': {
    'projet-coalition-lfi-ecologistes-embargo-armes-biens-double-usage-israel-v1':
      'Le projet associe l’embargo à la recherche d’un cessez-le-feu durable et à l’application des mesures de la Cour internationale de justice.',
  },
  'aide-ukraine': {
    'projet-coalition-lfi-ecologistes-aide-financiere-militaire-civile-ukraine-v1':
      'Le soutien français se poursuivrait tant que dure la guerre d’agression. Le projet cite l’aide financière et le matériel militaire et civil.',
  },
  'europe-negociation-ukraine': {
    'projet-coalition-lfi-ecologistes-garanties-ukraine-casques-bleus-deminage-v1':
      'Le projet prévoit que le peuple ukrainien fixe les modalités d’acceptation d’un accord de paix.',
  },
  'europe-indo-pacifique': {
    'projet-coalition-lfi-ecologistes-taiwan-liberte-circulation-et-paix-v1':
      'Le projet défend la liberté de circulation et le règlement pacifique dans le détroit de Taïwan.',
  },
};

const scopedComplements: Record<string, Record<string, string>> = {
  'numerique-videosurveillance': {
    'fauvergue-envisager-drones-ia-reconnaissance-faciale-narcotrafic-v1':
      'La tribune envisage ces outils pour lutter contre le narcotrafic. Elle ne précise pas les conditions de leur autorisation.',
  },
  'securite-violences-intrafamiliales': {
    'branco-voie-etendre-pharos-violences-intrafamiliales-sexuelles-v1':
      'La proposition étend le signalement à Pharos. La prise en charge après le signalement reste à documenter.',
  },
  'salaires-enseignants': {
    'branco-voie-revaloriser-professeurs-ecoles-baisser-effectifs-v1':
      'Ce passage concerne les enseignants du primaire. Il associe la hausse des salaires à une baisse du nombre d’élèves sans détailler ses modalités.',
  },
  'climat-restrictions-publicite': {
    'tondelier-sante-environnementale-publicite-aliments-supermarches-v1':
      'Le motif avancé dans ce passage concerne la santé et le marketing alimentaire.',
    'billetdoux-interdire-taxer-certaines-pratiques-publicites-v2':
      'Augustin Billetdoux évoque l’interdiction de certaines publicités. Il ne précise pas celles qui seraient visées.',
  },
  'social-garde-jeunes-enfants': {
    'melenchon-revaloriser-salaires-personnels-creches-v1':
      'Jean-Luc Mélenchon propose de mieux rémunérer le personnel pour pouvoir recruter et ouvrir des places.',
  },
  'numerique-identite-numerique': {
    'philippot-exclure-donnees-sante-identite-numerique-v1':
      'Le passage vise les catégories de données qu’un système d’identité numérique pourrait contenir.',
  },
  'agriculture-cantines': {
    'equinoxe-campagne-lieux-cuisine-partagee-v1':
      'Le passage porte sur des lieux de cuisine collective ouverts au-delà de la restauration scolaire.',
    'kazib-proposer-cantines-gratuites-dans-quartiers-v1':
      'Le passage porte sur des cantines de quartier, avec gratuité annoncée et conditions d’accès à préciser.',
    'polony-education-gout-cantines-v1':
      'Le passage porte sur les activités d’éducation au goût. Le financement des repas et les règles d’achat restent à préciser.',
  },
  'agriculture-remuneration-contrats': {
    'retailleau-lr-agriculture-soutenir-conservation-sols-v1':
      'Soutien à la diversification des revenus. Le passage ne change pas les contrats de vente.',
    'melenchon-programme-plafonner-prix-alimentaires-et-marges-intermediaires-v1':
      'Ce plafonnement cible les prix alimentaires et les marges des intermédiaires. Il complète les propositions sur la rémunération des producteurs.',
    'ecologistes-programme-faciliter-remplacement-conges-agricoles-v1':
      'La mesure concerne les conditions de travail et d’exercice des exploitants.',
    'polony-commande-production-v4':
      'La priorité dans les achats publics vise à garantir des débouchés aux producteurs. Le prix payé aux exploitations reste à préciser.',
  },
  'education-acces-etudes': {
    'lepen-publier-criteres-admission-superieur-v1':
      'L’entretien du 15 octobre traite de la transparence des critères. La vidéo du 14 novembre précise le remplacement de Parcoursup.',
    'lepen-jeunes-admission-commission-sans-affectation-v1':
      'La commission proposée interviendrait après l’affectation initiale.',
    'branco-voie-integrer-grandes-ecoles-poles-universitaires-v1':
      'La mesure réorganise les établissements. Les règles générales de candidature sont présentées dans la proposition sur Parcoursup.',
    'branco-voie-integrer-classes-preparatoires-universite-quotas-boursiers-v1':
      'Les quotas de boursiers portent sur les filières sélectives qui remplaceraient les classes préparatoires.',
    'attal-nov28-parcoursup-outil-accompagnement-v1':
      'Le candidat maintient Parcoursup et propose d’améliorer l’accompagnement en amont des candidatures.',
    'labib-creer-places-universite-recrutements-batiments-v1':
      'Augmenter les capacités d’accueil agit sur le nombre de places disponibles.',
    'bouamrane-renforcer-orientation-reorientation-lycee-v1':
      'Karim Bouamrane demande de revoir l’accompagnement des lycéens. Son intervention ne fixe pas de procédure d’admission.',
    'melenchon-rendre-gratuites-etudes-superieures-licence-doctorat-v1':
      'La mesure change les conditions financières d’accès aux études. Elle ne prévoit pas de règle d’admission.',
    'labib-sopposer-selection-parcoursup-v1':
      'Selma Labib s’oppose à la sélection dans Parcoursup. Elle ne précise pas quelles règles d’admission lui succéderaient.',
    'polony-evaluations-nationales-certifications-anonymes-v3':
      'Les niveaux atteints serviraient de repères à l’entrée dans le supérieur. Le livret ne précise pas leur poids dans les admissions.',
    'polony-reorganiser-filieres-insertion-v2':
      'La proposition porte sur l’offre de formations. Les règles de sélection des candidats sont traitées dans sa proposition sur Parcoursup.',
  },
  'agriculture-elevages': {
    'lassalle-evoquer-polyculture-diversifier-fermes-v1':
      'Jean Lassalle cite la polyculture comme une piste de diversification des exploitations. Il ne propose aucune nouvelle règle pour les élevages.',
    'markovic-reorienter-aides-publiques-cultures-vegetales-v1':
      'Dans le cadre de la sortie de l’élevage intensif, Mira Markovic propose de réorienter les aides publiques vers les cultures végétales destinées directement à l’alimentation humaine. Le discours ne fixe pas de règles nouvelles pour les exploitations d’élevage.',
    'markovic-parti-refuser-traite-ue-mercosur-v1':
      'Le Parti animaliste prend position sur les importations et l’accord commercial. Les règles pour les élevages français sont exposées dans d’autres fiches.',
    'markovic-parti-encadrer-plus-strictement-transport-animaux-v1':
      'Le Parti animaliste entend durcir l’encadrement du transport des animaux. Les règles à changer restent à préciser.',
    'markovic-parti-prioriser-productions-vegetales-alimentation-humaine-v1':
      'Le communiqué propose de privilégier les productions végétales destinées à l’alimentation humaine. Il ne précise pas de nouvelles règles pour les exploitations d’élevage.',
    'saforcada-exiger-reciprocite-methodes-production-importations-agricoles-v1':
      'Cette clause viserait les conditions de production des biens importés. Le passage ne modifie pas directement les règles des élevages en France.',
    'lisnard-mercosur-exclure-elevage-ou-clause-miroir-v1':
      'La proposition porte sur l’accord commercial avec le Mercosur et les conditions d’importation. Elle ne précise pas les règles d’exploitation des élevages français.',
  },
  'handicap-accompagnement-ecole': {
    'lisnard-developper-ulis-v2':
      'Le développement des unités d’inclusion scolaire concerne l’organisation de l’enseignement. Le passage ne précise pas le statut des accompagnants.',
  },
  'education-eleves-par-classe': {
    'saforcada-charte-etudier-repartition-besoins-intensifs-francais-par-classe-v1':
      'Le seuil porte sur la proportion d’élèves qui nécessitent un accompagnement intensif. Il ne fixe pas la taille totale des classes.',
    'lisnard-classes-rurales-plusieurs-niveaux-v1':
      'Le texte propose de regrouper plusieurs niveaux dans les classes rurales. Il ne fixe pas de nombre maximal d’élèves.',
  },
  'climat-production-nucleaire': {
    'branco-voie-stocker-dechets-nucleaires-subsurface-v1':
      'Le passage traite de la gestion des déchets liés au nucléaire.',
    'lepen-renegocier-prix-electricite-europe-v3':
      'Le tract prend pour base la production nucléaire et hydraulique française pour fixer le prix intérieur de l’électricité.',
    'lepen-relancer-euratom-reacteurs-francais-v1':
      'La proposition porte sur la construction de réacteurs français dans les pays européens. Le passage ne fixe pas de capacité de production supplémentaire en France.',
  },
  'travail-salaire-minimum': {
    'riner-smic-revalorisation-premiere-etape-v2':
      'Le passage porte sur la revalorisation déjà annoncée et laisse ouvert le niveau du SMIC qui serait retenu ensuite.',
    'attal-travail-1-v3':
      'Les 270 € illustrent le cas d’un salaire de 2 200 € nets par mois. La campagne ne donne pas le gain au SMIC dans cet exemple et ne propose ici aucun nouveau montant du salaire minimum.',
    'philippe-nov28-accelerer-lalignement-du-smic-de-mayotte-sur-celui-de-lhexagone-v1':
      'La réforme du minimum salarial concerne spécifiquement Mayotte.',
    'labib-parti-plancher-revenus-2200-octobre-v1':
      'La revendication porte sur tout revenu. Le communiqué ne fixe ni salaire horaire ni référence au SMIC.',
    'lisnard-exoneration-emploi-domicile-smic-v1':
      'L’exonération concerne les charges de l’employeur à domicile lorsque le salarié est payé au SMIC.',
    'lisnard-baisser-csg-revenus-activite-66-v3':
      'La baisse de CSG viserait les revenus d’activité, dont les salaires au SMIC. La mesure ne modifie pas le salaire minimum.',
  },
  'numerique-acces-communications': {
    'melenchon-droit-constitutionnel-chiffrement-v2':
      'La proposition inscrit la protection du chiffrement dans la Constitution. Les conditions d’accès aux communications sont traitées dans le dossier juridique.',
  },
  'numerique-signalement-cyber': {
    'renaissance-guichet-signalement-cyber-v1':
      'Le guichet proposé par Renaissance vise les signalements des victimes de cyberattaques.',
  },
  'aide-ukraine': {
    'riner-consulter-francais-poursuite-aide-ukraine-v2':
      'Le candidat consulterait les Français sur la poursuite du soutien financier et militaire. Il ne tranche pas sur le maintien de cette aide dans cet entretien.',
    'zemmour-france-mediateur-russie-ukraine-v2':
      'La déclaration porte sur une médiation et ne précise pas le sort de l’aide française.',
    'lisnard-nov29-ukraine-distinguer-soutien-troupes-combat-v1':
      'La déclaration précise le périmètre de l’aide. La livraison de matériel militaire figure dans une fiche distincte.',
    'roussel-pcf-demander-retrait-militaires-francais-ukraine-v1':
      'La demande porte sur le déploiement de militaires, et non sur la totalité de l’aide française.',
    'lepen-poursuivre-formation-soldats-ukrainiens-materiel-francais-v1':
      'La déclaration documente la formation au matériel et le maintien de l’aide humanitaire.',
    'patriotes-projet-porter-initiative-diplomatique-ukraine-moyen-orient-v1':
      'Le volet diplomatique est distinct de la proposition du parti d’arrêter les livraisons d’armes et les versements.',
    'asselineau-consulter-francais-referendum-soutien-ukraine-v1':
      'François Asselineau envisage de faire décider les électeurs par référendum. Le passage documente le mode de décision proposé.',
    'riner-contester-envoi-militaires-francais-ukraine-v2':
      'La déclaration concerne l’envoi de militaires français en Ukraine. Elle ne précise pas le sort de l’aide matérielle ou financière.',
    'arthaud-contester-livraisons-armes-ukraine-v1':
      'Nathalie Arthaud conteste la justification des livraisons d’armes françaises à l’Ukraine. Le discours ne détaille pas sa position sur les autres formes d’aide.',
    'melenchon-negocier-cessez-feu-retrait-russe-ukraine-v1':
      'Cette proposition expose les objectifs de négociation et les garanties de paix recherchées. Le passage ne définit aucun volume d’aide française.',
    'melenchon-reconvoquer-conference-paris-osce-apres-paix-ukraine-v1':
      'Le projet concerne l’architecture de sécurité européenne une fois la paix revenue en Ukraine.',
    'philippe-soutenir-ladhesion-de-lukraine-a-lotan-v1':
      'L’adhésion à l’OTAN est un volet distinct du soutien envisagé. La proposition ne précise pas le contenu de l’aide française.',
    'riner-interroger-consequences-aide-ukraine-v3':
      'Teddy Riner dit que la France resterait aux côtés des pays opprimés. Dans cet échange, il renvoie à son futur programme pour les modalités de l’aide.',
  },
  'france-otan': {
    'durif-inviter-brics-et-otan-gouvernance-paix-v1':
      'L’invitation à discuter porte sur un cadre diplomatique mondial. Le retrait de l’alliance est décrit dans une autre fiche.',
    'melenchon-refuser-alliance-militaire-permanente-asie-pacifique-v1':
      'La proposition porte sur la politique d’alliances au-delà de l’OTAN. Le retrait français de l’Alliance est traité dans une autre fiche du programme.',
    'glucksmann-otan-garantie-securite-autonomie-europeenne-v1':
      'La lettre de février 2025 discute la crédibilité de la garantie américaine. Elle ne demande pas de changement du statut de la France dans l’Alliance.',
    'philippe-soutenir-ladhesion-de-lukraine-a-lotan-v1':
      'Le volet défense soutient l’adhésion de l’Ukraine à l’Alliance. Ce passage ne se prononce pas sur le commandement intégré français.',
    'melenchon-centre-spatial-otan-toulouse-v1':
      'Le programme est explicite sur la fermeture du centre spatial de l’OTAN à Toulouse. La position sur l’appartenance de la France figure dans une autre fiche du dossier.',
  },
  'retraites-financement-regimes': {
    'retailleau-lr-epargne-cotisation-amorcage-un-pour-cent-v1':
      'Le programme personnel précise en plus un plafond d’assiette à hauteur du plafond de la Sécurité sociale.',
    'philippe-nov28-ecarter-une-hausse-des-cotisations-dans-la-reforme-des-retraites-v1':
      'L’engagement concerne le taux des cotisations de retraite et complète la position sur les modalités de financement.',
    'dubuisson-capitalisation-dans-modele-paie-v1':
      'Le prélèvement de 10 % figure dans une simulation de paie. Le document ne fixe pas le régime applicable à l’ensemble des revenus.',
  },
  'travail-duree-travail': {
    'ps-egalite-horaires-opposables-soins-handicap-v1':
      'Le passage traite des horaires de travail des personnes handicapées.',
    'renaissance-economie-horaires-journee-continue-agents-entretien-v1':
      'La proposition porte sur le placement des horaires dans la journée.',
    'renaissance-economie-compte-epargne-temps-universel-v1':
      'Le dispositif relèverait de l’organisation des temps de travail sur la carrière.',
    'branco-voie-fixer-objectifs-heures-et-emploi-jeunes-v1':
      'Les 1 800 heures sont un objectif par actif. Le passage ne modifie pas la durée légale du travail.',
    'branco-voie-controler-temps-travail-hauts-fonctionnaires-v1':
      'Le passage concerne le contrôle du temps de travail d’une catégorie d’agents, sans poser de durée générale.',
    'tondelier-livret-compenser-coupures-horaires-v1':
      'La proposition porte sur l’organisation et la compensation des horaires atypiques.',
    'arthaud-reduire-journees-cadences-canicule-v1':
      'Cette demande porte sur la journée pendant les périodes de fortes chaleurs, sans fixer une nouvelle durée hebdomadaire.',
    'groupe-rn-appliquer-35-heures-fonction-publique-territoriale-v1':
      'Cette disposition du contre-budget vise la fonction publique territoriale. La durée légale pour les autres salariés n’est pas traitée dans ce passage.',
  },
  'parents-isoles': {
    'riner-adapter-institutions-contraintes-parents-solos-v1':
      'Le texte formule une orientation d’organisation des institutions. Il ne donne pas de mesure précise d’aide ou de garde.',
    'tinland-soutien-financier-familles-v1':
      'La mesure ciblée sur les parents isolés en difficulté concerne la protection maternelle et infantile à domicile.',
  },
  'numerique-demarches-en-ligne': {
    'roussel-congres-rendre-accessibles-services-publics-physique-numerique-v1':
      'Fabien Roussel veut maintenir une possibilité d’accès physique et numérique aux services publics.',
    'renaissance-permettre-aux-victimes-de-suivre-leur-plainte-en-ligne-jusquau-jugement-v1':
      'Le suivi en ligne intervient une fois la plainte déposée, jusqu’au jugement.',
    'lisnard-guichet-ia-dossiers-urgents-v1':
      'Le dispositif proposé concerne le tri des dossiers urgents.',
    'philippe-deployer-un-plan-dutilisation-de-lia-dans-les-services-publics-v3':
      'Le projet prévoit de traiter certaines démarches simples avec l’IA. Le passage ne précise pas le canal de dépôt pour les usagers.',
    'place-publique-automatiser-acces-droits-dossier-social-unique-v2':
      'Le dossier social vise à ouvrir automatiquement certains droits. Le passage prévoit aussi des guichets physiques et ne décrit pas de procédure de dépôt en ligne.',
  },
  'sante-remboursement-soins': {
    'renaissance-rendre-obligatoire-la-complementaire-sante-des-salaries-de-particuliers-emp-v1':
      'La couverture complémentaire deviendrait obligatoire pour les salariés de particuliers employeurs.',
    'dubuisson-caisse-nationale-unique-sante-v1':
      'La proposition réorganise le circuit de remboursement, de la prescription au paiement.',
    'lisnard-libre-choix-assurance-panier-soins-v1':
      'Le candidat décrit une obligation de prise en charge et le choix de l’assureur. La composition du panier et les taux remboursés restent à préciser.',
  },
  'logement-obligations-parc-social': {
    'renaissance-economie-logements-sociaux-travailleurs-metiers-tension-v1':
      'Le texte concerne les critères d’attribution des logements sociaux existants.',
    'philippe-donner-aux-maires-la-decision-sur-lencadrement-des-loyers-v1':
      'Le volet logement transfère l’attribution des logements sociaux aux maires. Il ne donne pas de seuil de construction obligatoire.',
    'place-publique-rehausser-objectifs-logements-sociaux-v1':
      'Le projet prévoit des objectifs nationaux et des contrats territoriaux. Le passage ne fixe pas de nouveau quota légal par commune.',
  },
  'places-prison': {
    'roussel-congres-amenager-peines-et-suivre-probation-v1':
      'Le texte propose d’agir sur la surpopulation par l’aménagement des peines et le suivi en probation. Il ne se prononce pas ici sur la construction de places.',
    'melenchon-regulation-carcerale-contraignante-v1':
      'Le programme prévoit un autre levier pour réduire la surpopulation, la régulation carcérale. Ce passage ne tranche pas la construction de nouveaux établissements.',
  },
  'retraites-penibilite': {
    'attal-lci-tenir-compte-de-la-penibilite-et-de-leducation-des-enfants-dans-la-duree-de-v1':
      'La pénibilité entrerait dans le calcul de la durée cotisée dans un système sans âge légal. Le nombre de trimestres reste à préciser.',
    'riner-penibilite-reforme-retraites-v1':
      'Teddy Riner veut tenir compte de la pénibilité. Son entretien ne fixe ni critères ni âge de départ.',
    'melenchon-penibilite-travail-contraintes-retraite-v1':
      'Le plan santé précise les contraintes à retenir pour calculer les droits à la retraite. Il ne définit pas les conditions d’âge d’un départ anticipé.',
    'melenchon-reconnaitre-penibilite-metiers-feminises-v1':
      'Le plan féministe énumère les facteurs à prendre en compte pour les métiers majoritairement exercés par des femmes. L’effet sur l’âge de départ n’est pas précisé.',
    'lepen-preserver-carrieres-longues-plus-favorables-v3':
      'Le passage prévoit de conserver le dispositif des carrières longues quand il est plus favorable. Les critères d’un départ propre aux métiers pénibles ne sont pas détaillés.',
    'tinland-taux-plein-55-60-v1':
      'Le chapitre annonce des aménagements pour les métiers les plus pénibles. Il ne donne pas l’âge ni les critères propres à ces départs.',
  },
  'climat-avenir-eolien': {
    'saforcada-plan-autonomie-energetique-par-territoire-outre-mer-v1':
      'L’éolien flottant figure parmi les moyens envisagés selon la situation de chaque territoire.',
    'rohou-distance-dix-hauteurs-eoliennes-terrestres-v1':
      'La règle porte sur la distance d’implantation des éoliennes terrestres. Le document ne fixe pas de capacité à installer.',
    'zemmour-supprimer-subventions-eoliennes-v1':
      'Éric Zemmour veut retirer le soutien financier aux éoliennes. Il ne précise pas le sort des autorisations de nouveaux parcs dans ce passage.',
    'glucksmann-climat-doublement-renouvelables-v2':
      'Le livret fixe un objectif pour l’ensemble des énergies renouvelables. La capacité propre à l’éolien reste à préciser.',
    'groupe-rn-fiscalite-eolien-foncier-mer-v1':
      'Le contre-budget du groupe parlementaire traite de la fiscalité de l’éolien. Le passage ne fixe pas le nombre de nouveaux parcs.',
    'philippe-climat-1-v3':
      'Le volet énergie défend le développement des renouvelables là où elles sont jugées efficaces. Il ne fixe pas d’objectif propre à l’éolien.',
    'herlin-demantelement-eolien-solaire-v1':
      'La proposition porte sur les installations existantes. Elle aide à situer l’orientation du candidat sur ces équipements.',
  },
  'institutions-ecrire-constitution': {
    'darboux-securite-publique-principe-constitutionnel-v1':
      'Disposition que le candidat souhaite inscrire dans la Constitution, sans indication sur l’organe qui la rédigerait.',
    'tondelier-inscrire-habitabilite-constitution-v1':
      'Le passage précise le contenu proposé pour la Constitution.',
    'mlekuz-voie-parlementaire-referendum-constituant-v1':
      'Le texte décrit une voie de lancement conditionnelle. Il examine aussi d’autres procédures en cas de blocage.',
    'mlekuz-constituer-administration-dediee-assemblee-v1':
      'Ce volet précise les moyens de l’instance chargée de rédiger la Constitution.',
    'mlekuz-mediation-constituants-garants-v1':
      'Ce volet porte sur les garanties d’indépendance pendant la rédaction de la Constitution.',
    'branco-voie-pouvoirs-requisitions-expropriations-nationalisations-v1':
      'Cet alinéa porte sur le contenu du bloc de constitutionnalité. La procédure de rédaction figure dans une autre proposition.',
    'delmur-nouvelle-constitution-v1':
      'As de Cœur prévoit une nouvelle Constitution sans désigner dans ce passage l’instance qui la rédigerait.',
    'markovic-inscrire-protection-animaux-constitution-v1':
      'Mira Markovic propose d’inscrire la protection animale dans la Constitution. Le discours ne précise pas qui conduirait la révision ni selon quelle procédure.',
    'mlekuz-autoriser-constituante-proposer-lois-reglements-v1':
      'Le livre blanc définit aussi le pouvoir de l’assemblée de proposer les textes nécessaires au fonctionnement du nouveau régime.',
    'mathieu-demissionner-organiser-nouvelles-elections-apres-transition-v1':
      'La démission et les nouvelles élections sont prévues après la rédaction du texte et son approbation.',
    'asselineau-referendum-dispositions-constitutionnelles-sortie-ue-v1':
      'Le candidat propose un vote sur des dispositions constitutionnelles concernant l’Union européenne, dans le cadre des négociations de retrait.',
    'mathieu-consultations-territoires-v2':
      'Le candidat prévoit des contributions du public aux travaux. La composition de la convention est documentée dans une fiche distincte.',
  },
  'statuts-outre-mer': {
    'darboux-outre-mer-accords-commerciaux-apres-independance-v1':
      'Cette mesure concerne les accords qui suivraient un éventuel changement de statut.',
    'villepin-programme-proposition-86-v1':
      'Le candidat fixe une méthode de négociation en Nouvelle-Calédonie. Ce passage ne choisit pas un statut.',
    'lepen-outremer-priorite-economie-avant-statuts-v1':
      'Le passage fixe une priorité économique et sociale. Il ne donne pas la procédure permettant de choisir un statut.',
    'place-publique-reprendre-dialogue-nouvelle-caledonie-v1':
      'Le mouvement demande de reprendre le dialogue politique en Nouvelle-Calédonie. Le texte ne fixe pas la procédure de révision du statut.',
    'batho-etats-generaux-outre-mer-v1':
      'La candidate propose une concertation avec la société civile ultramarine. Le passage ne fixe pas de nouveau statut institutionnel.',
    'tinland-autonomie-outre-mer-v1':
      'Le chapitre défend l’autonomie économique des territoires ultramarins. Il ne donne pas le mode de consultation ni le statut proposé territoire par territoire.',
  },
  'immigration-aide-medicale-etat': {
    'legendre-questionner-ame-sans-reforme-v1':
      'Le manifeste critique le dispositif. Il ne précise pas le sort de l’AME ni les soins qui resteraient couverts.',
  },
  'regroupement-familial': {
    'legendre-interroger-pays-regroupement-familial-v1':
      'Le manifeste questionne le pays de regroupement. Il ne formule pas de nouvelle condition.',
    'lepen-contester-regroupement-familial-octobre-2026-v1':
      'La candidate met en cause la charge du dispositif. Elle ne précise pas dans cet échange ce qu’elle changerait dans ses conditions.',
  },
  'sante-aide-a-mourir': {
    'delmur-aide-a-mourir-consentement-v1':
      'L’orientation ne précise ni conditions d’éligibilité ni modifications législatives.',
    'asselineau-consulter-francais-referendum-euthanasie-v1':
      'François Asselineau évoque un référendum. Le passage documente une consultation des électeurs.',
    'attal-soutenir-le-droit-a-l-aide-a-mourir-v1':
      'Gabriel Attal soutient le texte lors de son adoption définitive et annonce sa mise en œuvre. La déclaration précède la promulgation de la loi.',
    'melenchon-constitutionnaliser-droit-mourir-dignite-v1':
      'Le programme propose une garantie constitutionnelle. Le passage ne détaille pas les articles de la loi en vigueur qu’il faudrait modifier.',
    'lisnard-prioriser-soins-palliatifs-2025-v1':
      'L’entretien date de janvier 2025 et précède l’adoption de la loi du 18 août 2026. Il documente une position dans le débat antérieur.',
    'saforcada-referendum-fin-de-vie-v1':
      'David Saforcada propose un débat et un référendum sur la fin de vie. La charte n’indique pas quelle modification apporter à la loi.',
    'villepin-garantir-une-unite-de-soins-palliatifs-et-une-maison-daccompagnement-par-depart-v1':
      'La proposition concerne l’accès territorial aux soins palliatifs et aux structures d’accompagnement. Elle ne précise pas de droit à l’aide à mourir.',
  },
  'mobilite-territoires': {
    'attal-nov28-leasing-electrique-premiere-ligne-v1':
      'Le leasing viserait les travailleurs de première ligne, dont les besoins de déplacement dépassent les seules zones rurales.',
    'philippe-developper-ferroviaire-reunion-guyane-v1':
      'Cette position vise deux territoires ultramarins. Le passage ne fixe ni dessertes ni modalités de financement.',
    'saforcada-plafonner-tarifs-continuite-territoriale-outre-mer-v1':
      'Les liaisons entre îles et communes isolées sont visées dans le cadre ultramarin.',
    'polony-soutenir-fret-ferroviaire-dessertes-territoires-v1':
      'Cette prise de parole souligne la dégradation des liaisons ferroviaires avec Paris et du fret. Aucun nouveau service local n’est annoncé.',
    'batho-reduire-dependance-voiture-v1':
      'La candidate prévoit des investissements pour réduire la dépendance à la voiture. Le volet ne choisit pas de service local de transport à développer.',
  },
  'soins-de-proximite': {
    'riner-simplifier-acces-aux-soins-v1':
      'Le texte fixe un objectif d’accès. Il ne détaille aucun mode d’organisation territoriale des soins.',
    'batho-ppl-deserts-medicaux-premiere-annee-sante-departements-v1':
      'Le texte agit sur la répartition territoriale de la formation des futurs soignants.',
    'labib-defendre-acces-effectif-ivg-v1':
      'Selma Labib cite le manque de médecins en zone rurale parmi les obstacles à l’accès à l’IVG. L’entretien ne précise pas où seraient implantés de nouveaux services.',
    'saforcada-relier-maisons-sport-sante-soins-clubs-v1':
      'Le réseau orienterait vers une activité physique adaptée proche ou mobile, en lien avec les professionnels de santé.',
    'dubuisson-dossier-medical-pros-autorises-v1':
      'La proposition concerne le partage des informations entre les professionnels qui interviennent dans les soins.',
  },
  'institutions-declenchement-referendum': {
    'philippe-bfmtv-referendums-lois-cadres-v1':
      'Le vote porterait sur le cadre de la loi. Le Parlement en préciserait les dispositions.',
    'philippe-bfmtv-votations-article-11-bis-v1':
      'Les électeurs se prononceraient chaque année sur des questions d’orientation. Les modalités de déclenchement restent à préciser.',
    'hatchikian-referendum-national-reorganisation-territoriale-v1':
      'Il s’agit d’un référendum prévu pour ce projet territorial. Le passage ne reprend pas les règles de déclenchement des référendums nationaux.',
    'branco-voie-referendum-rupture-dans-six-mois-v1':
      'Cette proposition fixe un calendrier de consultation au début du mandat. Elle ne modifie pas à elle seule les modalités de déclenchement d’un référendum.',
    'attal-nov28-reforme-institutionnelle-referendum-v1':
      'La proposition prévoit de soumettre au vote une réforme institutionnelle portée par l’exécutif.',
    'asselineau-referendum-sanctions-et-securite-v1':
      'Le référendum envisagé porterait sur la justice et la sécurité. Le passage décrit le sujet de la consultation.',
    'labib-decisions-travailleurs-assemblees-generales-v1':
      'Selma Labib défend les assemblées générales de travailleurs. Elle juge insuffisant le RIC constituant proposé par Clara Egger pour leur donner le pouvoir de décision dans le système économique actuel.',
    'rohou-ric-local-environnemental-v1':
      'Le projet porte sur les référendums locaux en matière environnementale. Le seuil de 5 % des inscrits est donné à titre d’exemple.',
    'philippe-fiscalite-2-v4':
      'Le candidat prévoit de soumettre la règle d’or budgétaire au vote au début du quinquennat. Ce volet ne propose pas de modifier les règles de déclenchement du référendum.',
    'lepen-recourir-au-referendum-expression-citoyens-v1':
      'Marine Le Pen défend le recours au référendum dans ce discours. Elle ne décrit pas de nouveau dispositif d’initiative citoyenne dans le passage cité.',
  },
  'numerique-enseignement-numerique': {
    'tondelier-solitude-former-professionnels-enfance-sante-numerique-v1':
      'La formation s’adresse aux professionnels qui accompagnent les mineurs.',
    'saforcada-charte-instruction-medias-sources-primaires-et-liberte-expression-v1':
      'L’éducation à l’information s’applique notamment aux sources et contenus numériques.',
    'melenchon-droit-deconnexion-eleves-personnels-v1':
      'Le programme précise les conditions d’usage du numérique à l’école. Le passage ne donne pas de programme d’apprentissage des outils.',
  },
  'numerique-hebergement-sante': {
    'philippe-assistant-medical-ia-gratuit-v2':
      'Le programme précise que son assistant médical serait hébergé en France. La proposition se limite à cet outil.',
  },
  'agriculture-installation-fermes': {
    'saforcada-controler-prises-controle-indirectes-foncier-agricole-v1':
      'Le contrôle vise les transactions foncières par prise de contrôle de société. Il complète les dispositifs d’installation des exploitants.',
  },
  'institutions-logiciels-publics': {
    'saforcada-exiger-interface-francaise-marches-logiciels-publics-v1':
      'Le critère de sélection porte sur la langue de l’interface et de la documentation.',
    'saforcada-financer-outils-libres-langue-francaise-v1':
      'Le financement de logiciels libres inclut certains outils linguistiques destinés aux services publics.',
    'saforcada-proteger-cloud-donnees-sensibles-extraterritorialite-v1':
      'La charte privilégie les logiciels libres maintenus en France pour l’hébergement des données sensibles. Ce passage porte sur ce périmètre.',
    'roussel-congres-pole-public-numerique-logiciel-libre-v1':
      'Le logiciel libre est prévu comme base d’un pôle public du numérique. Le passage ne détaille pas les règles d’achat de logiciels pour les administrations.',
  },
  'fiscalite-transmission-patrimoine': {
    'dupont-aignan-cahier-reduire-delais-donation-v1':
      'Le passage porte sur le délai à respecter pour bénéficier de l’exonération des donations.',
    'saforcada-faciliter-transmission-entreprises-productives-v1':
      'Cette mesure facilite la transmission des entreprises productives. Le passage ne fixe pas de barème général de succession.',
  },
  'climat-prix-energie': {
    'zemmour-relever-prix-vente-electricite-nucleaire-partenaires-v1':
      'La proposition concerne le prix de vente à des partenaires étrangers et le financement d’EDF.',
    'hatchikian-supprimer-cheque-energie-v1':
      'La suppression du chèque modifie les aides aux ménages. La baisse annoncée des prix dépend de la renationalisation.',
    'ncho-carburant-120-v1':
      'Objectif de prix à la pompe après une baisse des taxes sur le carburant. La mesure ne fixe aucun tarif de gaz ou d’électricité.',
    'darboux-sortir-marche-europeen-energie-v1':
      'La proposition concerne l’organisation du marché; la page ne fixe aucun tarif.',
    'attal-complement-plan-prix-nucleaire-industrie-v1':
      'Les montants sont des cibles de campagne différenciées.',
    'renaissance-garantir-dix-ans-de-prix-industriels-de-lelectricite-autour-de-50-euros-par-v1':
      'Le prix annoncé concerne les industriels qui respectent des objectifs de décarbonation et d’électrification.',
    'polony-refuser-cession-production-nucleaire-fournisseurs-tiers-v1':
      'Le communiqué porte sur les obligations d’EDF vis-à-vis de fournisseurs concurrents dans le projet EPR2. Il ne définit pas de tarif pour les ménages.',
    'roussel-congres-pole-public-energie-edf-engie-total-v1':
      'Le texte associe maîtrise des prix et contrôle public de l’énergie, avec un pôle réunissant les grands opérateurs. Il ne chiffre pas de nouveau tarif.',
    'melenchon-reconstituer-pole-public-energie-engie-v1':
      'Le programme veut reprendre le contrôle public d’opérateurs et revenir sur la libéralisation. Il ne fixe pas de tarif dans ce passage.',
  },
  'logement-offre-bati': {
    'ncho-ascenseurs-immeubles-neufs-v1':
      'Règle de construction et d’accessibilité pour les immeubles neufs, sans objectif annoncé de production.',
    'branco-voie-supprimer-aides-logement-specifiques-agents-publics-v1':
      'La proposition concerne des aides et dispositifs spécifiques à certaines catégories d’agents.',
    'branco-voie-droits-opposables-travail-logement-v1':
      'Le passage porte sur la possibilité d’invoquer un droit au logement. Il ne prévoit pas de programme de construction ou de mobilisation de logements.',
    'retailleau-lr-normes-seisme-etudes-zones-exposees-v1':
      'La règle concerne les études préalables à certains projets de construction.',
    'attal-lci-creer-un-statut-fiscal-du-bailleur-prive-qui-favorise-linvestissement-locat-v1':
      'La fiscalité proposée vise à encourager les propriétaires privés à mettre des logements en location.',
    'rohou-fiscalite-materiaux-construction-economes-v1':
      'Le texte privilégie certains matériaux dans le bâti neuf.',
    'philippe-maires-distribution-aides-renovation-pierre-v1':
      'Le candidat précise qui distribuerait les aides à la rénovation énergétique et les aides à la pierre. Le passage ne fixe pas les montants ni les critères d’accès.',
    'rohou-justifier-absence-alternative-fonciere-v1':
      'Le MEI veut examiner la rénovation, la densification et le réemploi des friches avant de consommer du foncier. Le passage ne fixe aucun objectif de production de logements.',
  },
  'institutions-contributions-citoyennes': {
    'mlekuz-recueillir-en-ligne-contributions-debat-initial-v1':
      'Cette proposition porte sur le débat public avant la rédaction. Elle se distingue des échanges avec l’assemblée après son installation.',
    'mlekuz-integrer-concertations-passees-constitution-v1':
      'La mesure traite du devenir des contributions déjà recueillies.',
    'durif-associer-citoyens-aux-priorites-budgetaires-v1':
      'Sylvain Durif applique la participation citoyenne aux choix de crédits sans présenter de procédure pour formuler ces choix.',
    'cheve-estimer-cout-remontee-citoyenne-v1':
      'Le rapport du collectif éclaire les coûts déclarés de sa plateforme de participation et donne deux estimations différentes des économies attendues.',
    'legendre-voter-en-ligne-consultations-gouvernementales-v1':
      'Le manifeste détaille une participation en ligne aux consultations. Il ne fixe pas de droit d’initiative ni de seuil de déclenchement.',
  },
  'travail-demarches-entreprises': {
    'attal-u2p-accompagner-createurs-entreprise-modules-en-ligne-v1':
      'La déclaration porte sur la préparation des créateurs, avec un refus de rendre à nouveau obligatoire le stage d’installation.',
    'renaissance-economie-droit-derogation-experimenter-v1':
      'Le droit annoncé vise des projets expérimentaux ; les procédures et bénéficiaires précis restent à définir.',
    'branco-voie-integrer-repression-fraudes-regulation-travail-v1':
      'La proposition porte sur l’organisation des administrations de contrôle.',
    'branco-voie-ordres-professions-liberales-participation-citoyenne-v1':
      'Cette mesure porte sur l’organisation des professions libérales et de leurs ordres.',
    'retailleau-lr-industrie-limiter-extension-automatique-accords-branche-v1':
      'La mesure porte sur la portée des accords collectifs et leurs effets pour les entreprises.',
    'retailleau-lr-industrie-circonscrire-controle-juge-accords-v1':
      'Le passage porte sur le contentieux des accords collectifs.',
    'retailleau-lr-normes-autoriser-revente-perte-hors-soldes-v1':
      'La proposition porte sur une règle de vente et non une démarche déclarative.',
    'saforcada-proposer-un-accord-type-participation-aux-pme-v1':
      'Le modèle et la déclaration en ligne simplifieraient un dispositif volontaire de participation pour les PME.',
  },
  'climat-eau-potable': {
    'roussel-congres-eau-sous-controle-public-v1':
      'Le passage traite du contrôle public de l’eau. Il laisse à préciser les modalités d’accès et de rénovation des réseaux.',
    'ps-securites-filtres-microplastiques-stations-epuration-2030-v1':
      'La mesure porte sur les rejets des stations d’épuration.',
    'melenchon-plan-renforcer-sanctions-coupures-eau-interdites-v1':
      'Le passage donne une mesure sectorielle liée à la question.',
    'tondelier-sante-environnementale-effluents-hospitaliers-pharmaceutiques-v1':
      'Cette mesure porte sur l’assainissement, avec des effets attendus sur la qualité des eaux.',
    'lepen-outremer-suppleance-etat-eau-potable-v1':
      'Marine Le Pen a soutenu la proposition dans son communiqué du 8 octobre 2026. Elle n’a pas été adoptée.',
    'saforcada-rattraper-acces-services-de-base-outre-mer-v1':
      'L’accès à l’eau et à l’assainissement est un volet d’un rattrapage de plusieurs services essentiels en outre-mer.',
    'melenchon-reconnaitre-crise-sanitaire-eau-guadeloupe-martinique-v1':
      'La reconnaissance de la crise vise la Guadeloupe et la Martinique, notamment la contamination de l’eau et l’assainissement. Les travaux sur les réseaux sont abordés dans une autre fiche.',
  },
  'numerique-recommandations': {
    'tondelier-solitude-contribution-plateformes-captation-attention-v1':
      'Ce financement complète les règles proposées sur la captation de l’attention.',
    'tondelier-livret-limiter-design-addictif-en-ligne-mineurs-v1':
      'La mesure vise la conception des services et les réglages des comptes.',
    'saforcada-auditer-recommandations-culturelles-et-mesurer-exposition-v1':
      'L’audit concerne les recommandations qui orientent fortement l’accès aux œuvres culturelles.',
  },
  'europe-participation-union': {
    'riner-reduire-normes-europeennes-competitivite-v1':
      'Le passage porte sur le rôle de la France dans les institutions et la simplification des normes. Aucun texte n’est cité.',
    'attal-verdun-adhesion-ukraine-ue-programmes-par-etapes-v1':
      'La proposition concerne l’adhésion de l’Ukraine et les conditions d’accès aux dispositifs de l’Union.',
    'melenchon-reexaminer-relation-franco-allemande-v1':
      'La déclaration porte sur la relation avec l’Allemagne au sein de l’Union européenne.',
    'ps-societe-debat-vote-resolution-avant-conseil-europeen-v1':
      'La mesure organise le contrôle parlementaire sur la politique européenne et extérieure.',
    'tondelier-conseil-europe-etat-de-droit-v1':
      'Le Conseil de l’Europe est l’institution visée par la mesure.',
    'asselineau-convertir-euro-nouveau-franc-parite-v1':
      'La déclaration fixe une parité de conversion dans le scénario de sortie de l’euro.',
    'asselineau-consulter-francais-elargissement-union-europeenne-v1':
      'La déclaration porte sur les nouvelles adhésions à l’Union européenne.',
    'patriotes-projet-refuser-transferts-competences-sante-ue-v1':
      'Le passage concerne cette compétence précise et ne constitue pas à lui seul le projet général de sortie de l’Union.',
    'branco-voie-fin-regimes-exception-luxembourg-monaco-andorre-v1':
      'Le passage concerne trois États européens. Il ne propose aucun changement de statut à l’égard de l’Union européenne dans cet alinéa.',
    'retailleau-lr-industrie-creer-veille-reglementaire-bruxelles-v1':
      'La cellule renforcerait le suivi des textes par la France. Elle ne modifierait pas le fonctionnement des institutions européennes.',
    'attal-nov28-retour-royaume-uni-union-europeenne-v1':
      'La proposition concerne les relations avec le Royaume-Uni et la création de coopérations entre États volontaires.',
    'asselineau-referendum-dispositions-constitutionnelles-sortie-ue-v1':
      'Cette révision adapte la Constitution à la sortie de l’Union. La notification prévue dès la première semaine est traitée dans une autre fiche.',
    'melenchon-restituer-souverainete-budgetaire-parlements-nationaux-v1':
      'Cette disposition est un objectif de négociation des traités. Le passage prévoit un référendum sur un éventuel accord.',
    'melenchon-refuser-application-pacte-europeen-migration-asile-v1':
      'Le programme traite ici de l’application d’une législation européenne précise relative à l’asile et à la migration.',
    'polony-envisager-suspension-contribution-budget-ue-v1':
      'Lors de l’entretien, la suspension est citée comme un levier de négociation. La candidate dit par ailleurs vouloir rester dans l’Union.',
    'asselineau-organiser-debats-audiovisuels-sortie-ue-v1':
      'Il s’agit d’un débat public sur la sortie européenne déjà défendue séparément par le candidat.',
  },
  'numerique-cloud-sensible': {
    'melenchon-proposer-services-en-ligne-heberges-en-france-v1':
      'Le passage traite d’une offre hébergée en France et soumise au droit français pour les citoyens et les entreprises. Les données souveraines et sensibles de l’État relèvent de mesures distinctes.',
  },
  'regularisation-sejour': {
    'arthaud-sopposer-aux-expulsions-sans-papiers-v1':
      'La brochure s’oppose aussi aux expulsions dans le passage qui appelle à régulariser les personnes sans papiers.',
  },
  'travail-aides-cooperatives': {
    'lisnard-remplacer-information-cession-incitation-v1':
      'La mesure concerne spécifiquement la reprise d’une entreprise par ses salariés.',
    'billetdoux-debattre-perimetre-aides-cooperatives-v2':
      'Augustin Billetdoux pose la question d’un accès réservé aux coopératives ou ouvert aussi à des entreprises classiques. Il laisse le critère d’éligibilité à débattre.',
  },
  'securite-lutte-racisme': {
    'renaissance-publier-les-resultats-de-tests-de-discrimination-a-lembauche-v1':
      'La convention propose des tests de discriminations à l’embauche dans son chapitre consacré à la lutte contre le racisme, l’antisémitisme et les discriminations.',
    'renaissance-permettre-des-tests-individuels-pour-apporter-la-preuve-dune-discrimination-v1':
      'Le test individuel serait un moyen d’établir une discrimination. Le document le présente dans son chapitre consacré aussi au racisme et à l’antisémitisme.',
    'riner-encourager-plaintes-victimes-racisme-v1':
      'Teddy Riner appelle les victimes à porter plainte. Il ne présente aucune modification de la procédure.',
  },
  'education-rythmes-scolaires': {
    'mathieu-appliquer-propositions-convention-temps-scolaires-v1':
      'Benoît Mathieu demande de suivre les recommandations de la convention. Le passage ne choisit aucun horaire.',
  },
  'retraites-conditions-depart': {
    'hatchikian-retraites-planchers-cotisation-v1':
      'Deux seuils différents sont indiqués dans deux sous-sections du même chapitre.',
    'villepin-programme-proposition-162-v1':
      'Le candidat propose de permettre à chacun de choisir son âge de départ selon ses points et l’espérance de vie par métier. Le passage ne fixe ni âge minimum ni durée de cotisation.',
    'delmur-penibilite-depart-v1':
      'Le texte prévoit un examen de la pénibilité et de la carrière. Il ne fixe aucun âge légal ni durée de cotisation pour le départ.',
    'delmur-autoriser-poursuite-activite-sans-age-limite-v1':
      'Le programme veut permettre de poursuivre son activité sans âge limite. Il ne fixe ni âge légal d’ouverture des droits ni durée de cotisation.',
    'mathieu-confier-debat-retraites-citoyens-tires-au-sort-v1':
      'Benoît Mathieu propose de faire délibérer des citoyens tirés au sort. Il ne décide ni de l’âge de départ ni du montant des pensions.',
    'riner-penibilite-reforme-retraites-v1':
      'L’entretien demande de tenir compte de la pénibilité, sans préciser d’âge de départ ni de durée de cotisation.',
  },
  'europe-cooperations-industrielles': {
    'attal-nov29-droit-commun-europe-affaires-v1':
      'Le candidat traite du cadre juridique commun aux entreprises et aux banques.',
    'melenchon-programme-reinvestir-cnuced-v1':
      'Le passage identifie l’enceinte dans laquelle le programme veut défendre sa politique de coopération économique.',
    'place-publique-surveiller-investissements-etrangers-secteurs-strategiques-v1':
      'Le passage porte sur la protection des secteurs européens face aux investissements étrangers.',
    'renaissance-tripler-la-taille-du-conseil-europeen-de-linnovation-v1':
      'Il s’agit d’un soutien commun à l’innovation au niveau européen. La convention ne précise pas de projet industriel bilatéral.',
    'polony-nouer-alliances-avec-espagne-et-italie-v1':
      'L’entretien évoque des rapprochements entre gouvernements. Il ne désigne pas de coopération industrielle précise.',
  },
  'education-financement-des-etudes': {
    'renaissance-economie-orienter-financements-formation-vers-filieres-prioritaires-v1':
      'Le passage concerne l’allocation de moyens aux formations de l’enseignement supérieur et de l’apprentissage.',
    'retailleau-lr-logement-exclure-apl-etudiants-deux-deciles-revenus-v1':
      'Ce volet traite spécifiquement de l’aide au logement des étudiants, dans le cadre du financement de leurs études.',
    'renaissance-creer-un-contrat-de-travail-etudiant-plafonne-a-15-heures-par-semaine-v1':
      'Le financement des études est ici abordé à travers un emploi salarié encadré, avec une limite hebdomadaire de quinze heures.',
    'retailleau-relever-droits-inscription-etudiants-etrangers-v1':
      'Le passage concerne les droits d’inscription des étudiants étrangers visés par son volet migratoire.',
    'legendre-moyens-universites-recherche-v1':
      'Le passage propose d’examiner les difficultés financières des universités et de la recherche avant de fixer les moyens.',
  },
  'numerique-centres-de-calcul': {
    'hatchikian-groupe-national-du-numerique-cloud-centres-donnees-v1':
      'Le programme définit un opérateur public, sans fixer de norme environnementale ou technique.',
    'dubuisson-datacenters-souverains-outre-mer-v1':
      'Le texte traite de souveraineté et d’implantation des centres de données, notamment outre-mer.',
  },
  'institutions-liberte-medias': {
    'hatchikian-fusion-audiovisuel-public-spi-v1':
      'Le texte ne précise pas le statut de la mission patrimoniale de l’INA après la fusion.',
    'hatchikian-temps-parole-candidats-medias-v1':
      'Le programme ne désigne pas l’autorité de remplacement pour le contrôle des chaînes privées.',
    'ps-societe-interdire-controle-instituts-sondages-grands-groupes-prives-v1':
      'Le texte porte sur l’indépendance des instituts de sondage.',
    'becht-livre-developper-medias-publics-etranger-v1':
      'Le passage porte sur la présence des médias publics à l’étranger.',
    'tondelier-solitude-soutien-medias-associatifs-locaux-v1':
      'La proposition concerne les moyens des médias associatifs locaux.',
    'ecologistes-programme-donner-arcep-role-alerte-environnementale-v1':
      'Le passage porte sur le régulateur des communications électroniques et de la distribution de la presse.',
    'ecologistes-programme-publier-algorithmes-redressement-sondages-v1':
      'La mesure traite de la transparence des sondages diffusés dans l’espace public.',
    'asselineau-refuser-suspension-reseaux-sociaux-troubles-v1':
      'Le passage porte sur l’accès aux réseaux sociaux pendant des troubles graves.',
  },
  'retraites-protection-revenus': {
    'legendre-ajuster-montant-retraites-v1':
      'Le montant des pensions fait partie des paramètres évoqués ; l’ajustement n’est ni défini ni tranché dans le texte.',
    'retailleau-lr-epargne-sous-indexation-retraites-elevees-v1':
      'Le scénario chiffré concerne la note collective sur l’épargne.',
    'branco-retraites-supprimer-abattement-fiscal-10-pour-cent-v1':
      'La mesure porte sur la fiscalité des pensions. Le texte ne fixe pas de nouveau montant brut de pension.',
    'collovati-retraite-bon-comportement-v1':
      'La proposition porte sur les droits supplémentaires acquis selon un critère de comportement.',
  },
  'numerique-decisions-automatisees': {
    'patriotes-projet-cible-decisions-publiques-verifiables-v1':
      'Le livret formule une exigence de transparence et de vérifiabilité dans la décision publique.',
    'renaissance-autoriser-certaines-transcriptions-policieres-avec-une-ia-souveraine-contro-v1':
      'Le dispositif porte sur la transcription de certains actes policiers et exige une validation humaine.',
  },
  'numerique-contenu-synthetique': {
    'renaissance-accompagner-les-victimes-de-diffusion-dimages-sexuelles-sans-consentement-v1':
      'L’accompagnement vise les personnes victimes de publications sexuelles sans consentement, dont les hypertrucages.',
    'villepin-taxer-a-lacte-les-contenus-de-divertissement-ou-de-culture-generes-par-ia-v1':
      'La mesure concerne la fiscalité des contenus culturels ou de divertissement générés par IA et le financement de la création humaine. Elle ne prévoit pas de marquage ni de règle de diffusion des hypertrucages.',
  },
  'immigration-entree-sejour': {
    'hatchikian-recruter-douanes-police-frontieres-techniciens-v1':
      'Cette mesure concerne les moyens des contrôles aux frontières.',
    'tondelier-transfert-tutelle-ofpra-v1':
      'La proposition porte sur l’organisation administrative de l’asile.',
    'philippe-nov28-mettre-fin-a-ce-que-le-programme-appelle-lasile-a-vie-v1':
      'Le programme souhaite revoir la durée de protection. Les échéances et critères de réexamen restent à préciser.',
  },
  'securite-enquetes-et-trafics': {
    'philippe-securite-controles-stupefiants-discotheques-festivals-v1':
      'Cette mesure vise les consommateurs dans certains lieux. Les autres volets du programme portent sur les réseaux de trafic.',
    'zemmour-amende-5000-consommation-drogue-flagrant-v1':
      'Ce volet vise les consommateurs. Le candidat présente séparément ses mesures contre les réseaux de trafic.',
    'lisnard-proportionner-obligations-antiblanchiment-v1':
      'Le passage traite de la prévention du blanchiment et des obligations de mise en conformité pour les petites structures.',
  },
  'climat-risques-naturels': {
    'melenchon-programme-creer-garde-nationale-regionale-commandement-civil-v1':
      'La garde regrouperait notamment la réserve de sécurité civile dans le dispositif de secours décrit par le programme.',
    'roussel-pompiers-21000-professionnels-supplementaires-v1':
      'Ces recrutements renforceraient la réponse aux risques naturels et les autres missions des pompiers.',
    'roussel-pompiers-statut-volontaires-v1':
      'Cette mesure vise les capacités de secours et porte sur le statut des volontaires.',
    'philippe-pompiers-250000-volontaires-fin-quinquennat-v1':
      'Cet objectif renforce les effectifs chargés des secours, notamment en cas de risques climatiques.',
    'tondelier-montagne-40000-nouveaux-pompiers-2040-v1':
      'Ce renfort viserait notamment les feux de forêt.',
    'tondelier-montagne-faciliter-disponibilite-pompiers-volontaires-v1':
      'Cette mesure vise la disponibilité des secours, notamment face aux feux de forêt.',
    'lisnard-adapter-ventilation-microstations-v1':
      'Le passage concerne les normes d’assainissement non collectif.',
  },
  'immigration-eloignement': {
    'becht-livre-police-frontieres-confederale-v1':
      'Le passage traite du contrôle des frontières.',
    'branco-immigration-reduire-retention-et-prevoir-tig-infractions-sejour-v1':
      'La proposition modifie la durée de rétention administrative et le traitement des infractions au séjour. Le passage ne fixe pas de règle d’exécution des OQTF.',
    'lisnard-tester-centres-retention-administrative-etranger-v1':
      'Le candidat propose de tester des centres de rétention hors du territoire.',
    'zemmour-gouvernement-dix-ministeres-v2':
      'Le passage précise le ministère auquel Éric Zemmour confierait cette politique.',
  },
  'logement-performance-energetique': {
    'retailleau-reporter-paliers-re2020-2028-2031-v2':
      'Le passage concerne la réglementation environnementale des bâtiments neufs.',
  },
  'climat-sources-electricite': {
    'hatchikian-biogaz-forestier-agricole-chauffage-communes-rurales-v1':
      'La piste porte sur le chauffage des communes rurales.',
    'saforcada-charte-developper-chaleur-locale-et-moderniser-hydraulique-v1':
      'L’hydraulique fournit de l’électricité. Les autres techniques de cette mesure relèvent surtout de la production de chaleur.',
    'roussel-congres-associer-usagers-gestion-service-energie-v1':
      'Cette proposition organise la gouvernance de l’énergie. Elle ne fixe ni un mix de production ni un objectif de capacité.',
    'lepen-diversifier-sources-approvisionnement-energie-v1':
      'Le tract vise l’approvisionnement énergétique au sens large. Il ne détaille pas le futur bouquet électrique.',
    'lepen-investir-recherche-energies-futures-v1':
      'Le tract porte sur la recherche en énergie au sens large et ne prévoit pas de nouvelles capacités électriques chiffrées.',
  },
  'sante-protection-ivg': {
    'melenchon-feminisme-interdire-habilitations-fondations-anti-ivg-v1':
      'Cette proposition concerne les interventions de fondations dans les établissements scolaires.',
    'delmur-maintenir-ivg-recours-v1':
      'Le passage expose une position de principe. Il ne précise aucune mesure d’accès à l’IVG ni les critères juridiques de sa restriction.',
  },
  'sante-expositions-environnementales': {
    'branco-voie-enqueter-scandales-sanitaires-v1':
      'Ce passage prévoit des enquêtes et des poursuites. L’indemnisation des victimes est traitée dans d’autres propositions.',
    'retailleau-lr-normes-supprimer-declaration-r-nano-v1':
      'La proposition porte sur le suivi réglementaire des substances.',
    'melenchon-livre-evaluation-sante-environnement-projets-et-lois-v1':
      'La mesure concerne l’évaluation préventive des effets des projets et des textes sur la santé et l’environnement.',
    'delmur-surveiller-air-eau-sante-v1':
      'La surveillance concerne les sources d’exposition. Ce passage ne prévoit pas de prise en charge des personnes exposées.',
  },
  'travail-conditions-aides-entreprises': {
    'branco-voie-contraindre-quatre-grandes-centrales-achats-v1':
      'La mesure concerne la concurrence commerciale et les relations entre distributeurs et fournisseurs.',
    'delmur-condition-investissement-emploi-france-v1':
      'Le livret indique quels comportements l’État devrait favoriser, sans établir les règles d’une aide précise.',
  },
  'institutions-competences-territoires': {
    'groupe-rn-loi-cadre-demetropolisation-v1':
      'La loi annoncée porte sur la répartition des moyens d’aménagement. L’intervention ne propose pas un transfert précis de compétences.',
    'riner-donner-aux-maires-moyens-de-leurs-responsabilites-v2':
      'Le candidat demande des moyens d’action pour les maires. La déclaration ne distribue pas de nouvelles compétences.',
    'philippe-franceinfo-decentraliser-le-sport-ordinaire-v1':
      'La prise de parole distingue les compétences en matière de sport.',
    'dupont-aignan-retablir-datar-v1':
      'Le candidat décrit une instance nationale d’aménagement et un outil économique territorial.',
    'lepen-reequilibrer-moyens-territoires-hors-metropoles-v1':
      'La déclaration porte sur la répartition des moyens entre territoires.',
    'branco-voie-implanter-services-regaliens-centre-ville-v1':
      'Ce passage traite de l’implantation des bâtiments publics, sans transférer de compétence entre collectivités.',
    'delmur-ruralite-commerces-proximite-v1':
      'Le passage donne une priorité pour les territoires ruraux. Il ne répartit pas les compétences entre les collectivités et l’État.',
  },
  'logement-hebergement-precaire': {
    'delmur-interdire-mobilier-anti-sdf-v1':
      'La mesure porte sur l’usage de l’espace public par les personnes sans abri. Elle ne précise ni le nombre de places ni les modalités d’hébergement.',
  },
  'institutions-controle-depense-publique': {
    'hatchikian-registre-public-condamnations-haute-trahison-v1':
      'Ce projet relève de la transparence sur les sanctions et restitutions.',
    'saforcada-charte-rapport-annuel-souverainete-debat-v1':
      'Ce rapport éclaire le contrôle des capacités et des engagements. Le financement détaillé relève d’un document distinct.',
    'delmur-recompenser-communes-depenses-budgetaires-v1':
      'Le texte propose un mécanisme de récompense pour les communes. Il ne désigne pas de nouvelle institution de contrôle des dépenses.',
  },
  'fiscalite-depenses-publiques': {
    'attal-u2p-annee-blanche-prestations-sociales-v1':
      'La proposition concerne la revalorisation des prestations sociales. Cet entretien ne répartit pas l’effort entre les autres postes de dépenses.',
    'lisnard-cavous-affecter-economies-remuneration-agents-missions-essentielles-v1':
      'La proposition porte sur le réemploi d’une partie des économies pour rémunérer certains agents. L’effort n’est pas réparti entre les postes.',
    'riner-reorienter-depenses-publiques-v2':
      'La proposition fixe une trajectoire de dette et un principe de dépenses. Le candidat ne désigne pas de poste à réduire.',
    'attal-nov29-collectif-budgetaire-debut-quinquennat-v1':
      'La proposition porte sur le calendrier législatif de la trajectoire budgétaire.',
    'retailleau-lci-collectif-budgetaire-ete-election-v1':
      'Cette proposition précise le calendrier du premier ajustement budgétaire. La trajectoire de dépenses figure dans les mesures budgétaires du candidat.',
    'hatchikian-loi-annuelle-souverainete-budgetaire-v1':
      'Le programme définit une procédure budgétaire. Il ne fixe pas ici de réduction chiffrée.',
    'hatchikian-budget-audiovisuel-public-25-v1':
      'Plafond annoncé pour le service public de l’information ; le programme ne présente pas de trajectoire détaillée de dépenses.',
    'branco-voie-supprimer-niches-mecenat-v1':
      'Cette proposition touche une dépense fiscale plutôt qu’un poste de dépense budgétaire directe.',
    'delmur-financement-nouvelles-grandes-depenses-v1':
      'Le programme prévoit de rechercher un financement pour chaque grande dépense nouvelle. Il ne répartit pas l’effort de réduction entre les postes du budget.',
  },
  'travail-cotisations-salaires': {
    'hatchikian-plafonner-remuneration-dirigeants-entreprises-publiques-v1':
      'La mesure vise la rémunération des dirigeants des entreprises publiques.',
    'roussel-pcf-garantir-emplois-salaires-arcelormittal-dunkerque-v1':
      'Cette exigence de rémunération vise les salariés touchés par l’arrêt de la cokerie.',
    'tondelier-livret-reunir-conventions-collectives-metiers-ecologiques-v1':
      'Le passage vise les conventions collectives et les conditions de travail dans les filières de la transition.',
    'delmur-revenu-pompiers-volontaires-v1':
      'La mesure porte sur le revenu des sapeurs-pompiers volontaires. Le programme ne modifie pas un taux de cotisation ni le salaire des autres actifs.',
  },
  'travail-indemnisation-chomage': {
    'tondelier-livret-assurance-chomage-climatique-v1':
      'La mesure vise les interruptions d’activité dues à un aléa climatique précis.',
    'delmur-renforcer-controles-recherche-emploi-v1':
      'Le programme veut renforcer les contrôles sur la recherche d’emploi. Le passage ne précise aucun effet sur l’ouverture, la durée ou le montant des allocations.',
  },
  'climat-mobilite-electrique': {
    'branco-voie-abolir-zones-faibles-emissions-v1':
      'La proposition supprime un système de restriction de circulation, sans fixer de nouveau dispositif d’aide à la mobilité électrique.',
    'retailleau-lr-industrie-appliquer-nouvelles-normes-auto-modeles-neufs-v1':
      'La règle concerne l’ensemble des modèles automobiles et ne constitue pas une aide à l’électrique.',
    'delmur-aide-remplacement-vehicules-polluants-v1':
      'Le parti prévoit une aide pour remplacer les véhicules polluants. Le document ne réserve pas cette aide à l’achat d’un véhicule électrique.',
  },
  'securite-justice-mineurs': {
    'lisnard-nov29-lever-excuse-minorite-pour-tous-crimes-v1':
      'Cette déclaration du candidat vise tous les crimes. La fiche de programme du parti propose une inversion du principe dès 13 ans.',
    'darboux-mediation-sociale-quartiers-v1':
      'La médiation proposée vise les conflits du quartier, y compris avant toute procédure pénale.',
    'saforcada-charte-parcours-intensifs-remobilisation-mineurs-v1':
      'Le passage vise l’accompagnement éducatif en amont. Il ne détermine ni procédure pénale ni nouvelle peine.',
    'branco-voie-plan-pedocriminalite-renseignement-protection-enfance-v1':
      'Le passage porte sur la protection des mineurs victimes, sans modifier leur responsabilité pénale.',
    'delmur-prevention-precoce-delinquance-jeunes-v1':
      'Le programme prévoit une intervention avant le passage à l’acte. Ce passage ne précise pas de règle de procédure pénale pour les mineurs.',
  },
  'social-revenus-et-prestations': {
    'roussel-pcf-preserver-revalorisation-allocations-prime-activite-apl-v1':
      'Position de la commission du PCF sur la revalorisation prévue dans le projet de loi de financement de la Sécurité sociale pour 2027.',
    'renaissance-economie-complementaires-collectives-assurance-mobilite-v1':
      'Le dispositif relève des garanties collectives de protection sociale des salariés.',
    'retailleau-comptes-compenser-creances-fraude-prestations-v1':
      'Ce point traite du recouvrement après constat de fraude et touche le versement des prestations plutôt que l’ouverture des droits.',
    'saforcada-charte-integrer-sans-domicile-et-outre-mer-indicateurs-pauvrete-v1':
      'Cette mesure documente le suivi des besoins, qui peut éclairer l’accès aux prestations.',
    'saforcada-charte-evaluer-reste-a-vivre-avant-reforme-depenses-contraintes-v1':
      'La mesure concerne l’évaluation du pouvoir d’achat dans ces secteurs.',
    'saforcada-charte-programmer-politiques-de-pauvrete-et-evaluer-leur-resultat-v1':
      'La proposition organise le pilotage des politiques sociales et leur publication.',
    'branco-voie-fusion-organismes-protection-sociale-v1':
      'Cette mesure modifie l’organisation des organismes gestionnaires. Les conditions d’accès aux prestations sont décrites dans des alinéas distincts.',
    'roussel-secu-faire-participer-associations-aux-caisses-v1':
      'La proposition concerne le pouvoir de décision au sein des caisses. Elle ne modifie ni les critères d’accès aux prestations ni leurs montants.',
  },
  'fiscalite-patrimoine-et-revenus': {
    'darboux-contribution-hauts-patrimoines-superprofits-v1':
      'La contribution viserait les très hauts patrimoines et les superprofits des grandes entreprises.',
    'branco-voie-tva-luxe-aliments-transformes-v1':
      'Cette proposition porte sur la consommation. Elle ne modifie pas un barème d’impôt sur les revenus ou le patrimoine.',
  },
  'travail-agents-publics': {
    'lisnard-supprimer-redeployer-postes-publics-octobre-v3':
      'Le projet porte sur les postes administratifs et leur redéploiement. Les conditions de recrutement ne sont pas détaillées dans ce passage.',
    'branco-voie-rattacher-dreets-direction-generale-travail-v1':
      'Cette proposition réorganise les administrations chargées du travail. Elle ne modifie pas le statut des agents dans le passage cité.',
  },
  'travail-representation': {
    'renaissance-economie-anact-regrouper-pratiques-management-v1':
      'Le passage porte sur l’organisation du travail et la participation des équipes aux décisions.',
    'arthaud-abolir-salariat-objectif-long-terme-v1':
      'Le passage expose un objectif politique de long terme sans définir de réforme de la représentation des salariés.',
    'branco-voie-referendum-statuts-licenciement-preavis-v1':
      'Le projet modifie les statuts et le licenciement. Il ne précise pas les attributions des représentants des salariés.',
    'branco-voie-reformer-interim-controler-abus-v1':
      'Le passage concerne surtout les règles de l’intérim et leur contrôle.',
    'branco-voie-integrer-intermittence-reforme-interim-v1':
      'Le passage concerne le régime de l’intermittence et les conditions de son usage.',
    'tondelier-livret-separer-direction-conseil-surveillance-v1':
      'Le passage vise la gouvernance des entreprises.',
    'tondelier-livret-conseils-administration-representer-nature-v1':
      'Le passage introduit une représentation environnementale dans la gouvernance des entreprises.',
  },
  'fiscalite-epargne': {
    'darboux-reorienter-epargne-investissements-productifs-v1':
      'Le passage indique un objectif d’allocation de l’épargne, sans engagement fiscal ou garantie précise.',
    'ps-societe-interdire-frais-bancaires-rsa-jeunes-precaires-v1':
      'Le passage porte sur les frais bancaires de certains ménages.',
    'ps-societe-interdire-credit-renouvelable-v1':
      'Le passage porte sur le crédit aux ménages.',
    'branco-voie-taxer-transactions-financieres-v1':
      'Le texte porte sur les transactions financières. Il ne décrit pas le régime des placements des ménages.',
  },
  'securite-police-et-controle': {
    'fauvergue-coordonner-polices-et-securite-privee-narcotrafic-v1':
      'La tribune demande une coordination des acteurs de la sécurité contre le narcotrafic. Elle ne détaille pas leurs missions respectives.',
    'lisnard-figaro-preserver-droit-manifester-lors-du-maintien-ordre-v1':
      'Le passage précise le périmètre des interventions souhaitées. Il ne fixe ni doctrine opérationnelle ni nouveau mode de contrôle des forces de l’ordre.',
    'villepin-backseat-laisser-manifestants-se-disperser-librement-v1':
      'La position vise la doctrine de maintien de l’ordre pendant les manifestations.',
    'ncho-protection-automatique-agents-v1':
      'La mesure couvre aussi pompiers et soignants. Le texte ne permet pas d’en déduire une règle particulière d’usage de la force ou de responsabilité.',
    'branco-voie-restreindre-controle-technique-points-essentiels-v1':
      'Le passage vise les obligations de contrôle technique. Il ne change pas directement le régime des contrôles exercés par les forces de l’ordre.',
  },
  'institutions-regulation-audiovisuel': {
    'tondelier-moyens-regulateurs-application-rgpd-dsa-dma-v1':
      'Le carnet vise les autorités compétentes pour ces textes européens.',
    'branco-voie-reduire-droits-patrimoniaux-auteurs-v1':
      'Le passage éclaire la diffusion des œuvres sans définir une règle propre à l’audiovisuel.',
  },
  'logement-aides-et-attribution': {
    'branco-voie-engager-politique-penale-bailleurs-publics-v1':
      'Cette mesure vise la conduite des bailleurs publics. Elle ne définit pas un nouveau critère d’attribution.',
  },
  'institutions-revocation-elus': {
    'branco-voie-soumettre-revocation-ministres-referendum-v1':
      'Cet alinéa vise les ministres, dont la fonction ne découle pas d’une élection directe.',
  },
  'sante-prevention': {
    'branco-voie-comite-poursuites-crise-covid-v1':
      'Le passage prévoit des enquêtes sur la préparation et la gestion de la crise. Il ne décrit pas une nouvelle stratégie de prévention sanitaire.',
  },
  'sante-organisation-hospitaliere': {
    'riner-reinvestir-hopitaux-donner-moyens-soignants-v1':
      'La campagne fait du réinvestissement une priorité. Elle ne fixe ni budget ni organisation des soins.',
    'becht-chapitre-6-transferer-missions-ars-prefets-v1':
      'Le passage porte sur la gouvernance territoriale de la santé, au-delà du seul hôpital.',
    'branco-voie-renforcer-controle-arrets-maladie-v1':
      'Le passage relève du contrôle de l’assurance maladie et ne réorganise pas la prise en charge par les hôpitaux.',
  },
  'education-vie-scolaire': {
    'glucksmann-relancer-colonies-vacances-v1':
      'La déclaration concerne un dispositif de vacances et de vie collective pour les enfants.',
    'becht-chapitre-7-simplifier-encadrement-activites-jeunesse-v1':
      'Le passage porte sur l’accompagnement des jeunes hors de l’école.',
    'branco-voie-democratiser-acces-installations-sportives-v1':
      'Le passage concerne l’accès aux équipements sportifs en général et ne fixe pas de règle scolaire.',
  },
  'institutions-services-outre-mer': {
    'rn-tolassy-affecter-part-tva-collectivites-outre-mer-v1':
      'Mesure de financement local dans le volet de lutte contre la vie chère et de réforme de l’octroi de mer.',
    'rn-tolassy-encadrer-vente-rachat-or-outre-mer-v1':
      'Position sur la sécurité dans les outre-mer. Le mécanisme de contrôle reste à préciser.',
    'kazib-mettre-fin-regimes-exception-territoires-outre-mer-v1':
      'La revendication porte sur le cadre institutionnel des territoires concernés.',
    'roussel-congres-co-developpement-territoires-ultramarins-v1':
      'Il s’agit de la capacité des territoires à coopérer avec leurs voisins. Le passage ne fixe pas de nouveaux services publics.',
  },
  'numerique-regulation-ia': {
    'roussel-soutenir-presomption-exploitation-oeuvres-par-ia-v1':
      'Le soutien exprimé concerne une proposition de loi française et la protection des œuvres.',
    'tondelier-preuve-bienfaits-technologie-domaines-sensibles-v1':
      'La proposition concerne les technologies numériques et inclut les usages sensibles de l’IA.',
    'tondelier-livret-encadrer-ia-creation-auteurs-v1':
      'Les mesures visent les œuvres et droits culturels. Le livret ne fixe pas le cadre de l’ensemble des systèmes d’IA.',
  },
  'numerique-services-publics': {
    'hatchikian-agence-numerique-souverain-fusion-v1':
      'La relation entre l’agence du chapitre 22 et la haute autorité du chapitre 41 n’est pas détaillée.',
    'tondelier-livret-limiter-visuels-ia-finances-publics-v1':
      'La proposition concerne la communication et les visuels des organismes financés par des fonds publics.',
  },
  'climat-pilotage-transition': {
    'becht-livre-planete-bleue-cite-vie-v1':
      'Le passage décrit un projet pédagogique et architectural.',
    'attal-complement-plan-transition-fossiles-v1':
      'Les pourcentages de 40 % et de 30 % concernent la consommation d’énergie, dont l’électricité n’est qu’une composante.',
    'herlin-remettre-en-cause-principe-precaution-v1':
      'Le passage porte sur l’encadrement de l’action publique face à des risques environnementaux et reste général sur la mise en œuvre.',
    'branco-voie-abroger-plafond-chauffage-locaux-dix-neuf-degres-v1':
      'Le passage porte sur les règles de consommation énergétique des bâtiments.',
    'tondelier-livret-mesurer-energie-cloud-gaming-v1':
      'Le passage documente l’évaluation des impacts d’un usage numérique précis.',
    'retailleau-lr-industrie-supprimer-principe-non-regression-v1':
      'Le passage propose de retirer une règle générale. Il ne définit pas le pilotage d’un plan de transition.',
  },
  'travail-automatisation-intelligence-artificielle': {
    'lepen-robotisation-ia-emplois-conditions-travail-v1':
      'Le discours énonce un objectif pour le déploiement de l’IA et de la robotisation.',
    'renaissance-economie-credit-impot-adoption-ia-pour-entreprises-v1':
      'La mesure soutiendrait financièrement l’adoption de l’IA et la formation en entreprise.',
    'tondelier-salariat-plateformes-subordination-v1':
      'La mesure vise d’abord le statut des travailleurs des plateformes.',
    'tondelier-livret-droit-non-surveillance-teletravail-v1':
      'Le passage porte sur l’usage de la technologie pour surveiller les salariés à distance.',
  },
  'numerique-espaces-donnees': {
    'retailleau-lr-agriculture-ouvrir-standards-donnees-agricoles-v1':
      'Le livret cible les données des équipements et exploitations agricoles. Il ne précise pas les règles de partage entre administrations et entreprises.',
  },
  'securite-organisation-justice': {
    'riner-donner-moyens-justice-v1':
      'La priorité porte sur les moyens de la justice. Le texte ne traite pas de son indépendance ni de son organisation.',
    'philippe-nov29-simplifier-code-penal-v1':
      'La proposition porte sur le contenu du droit pénal dans une discussion sur le fonctionnement de la justice.',
    'herlin-procedures-judiciaires-gestion-covid-v1':
      'Le programme demande des suites judiciaires sur la gestion sanitaire sans proposer de réorganisation de la justice.',
    'mlekuz-inviter-constituante-garantir-independance-justice-v1':
      'Le livre blanc énonce des principes de rédaction et laisse la future assemblée décider de leur traduction institutionnelle.',
    'retailleau-lr-agriculture-restreindre-delit-favoritisme-v1':
      'La proposition modifie la définition d’une infraction liée aux marchés publics. Elle ne porte pas sur l’organisation ou l’indépendance des juridictions.',
  },
  'logement-premier-achat': {
    'retailleau-lr-famille-rendre-portables-prets-immobiliers-v1':
      'Le transfert vise les ménages déjà emprunteurs qui déménagent.',
  },
  'travail-industrie-et-innovation': {
    'darboux-plan-numerique-souverainete-europe-v1':
      'Le texte place le plan numérique européen dans un ensemble de mesures sur la défense et l’autonomie stratégique.',
    'becht-livre-rayonnement-jeu-video-animation-v1':
      'Le programme désigne deux filières et un objectif d’influence culturelle. Il ne détaille pas les aides aux entreprises.',
    'retailleau-lr-normes-exclure-industrie-decompte-zan-v1':
      'Le livret précise le traitement souhaité pour le foncier industriel.',
  },
  'travail-conges-evenements-familiaux': {
    'retailleau-lr-normes-limiter-report-conges-acquis-maladie-v1':
      'Le passage porte sur les congés acquis pendant l’arrêt maladie.',
  },
  'travail-sante-securite': {
    'villepin-fixer-lobjectif-de-zero-deces-par-accident-du-travail-en-2032-v1':
      'Le programme annonce un objectif et un calendrier. Ce passage ne détaille pas les mesures de prévention.',
    'ps-egalite-conge-sante-reproductive-v1':
      'Le passage porte sur le droit à un congé pour raison de santé reproductive.',
    'tondelier-solitude-ratios-personnel-metiers-soin-accompagnement-v1':
      'Les effectifs peuvent agir sur les conditions de travail. Le livret rattache la mesure à la qualité du soin et du lien social.',
    'tondelier-solitude-salles-repos-temps-pause-travail-v1':
      'Ces dispositions visent l’isolement et les conditions de travail.',
    'melenchon-feminisme-enquetes-cse-sur-signalements-v1':
      'Cette mesure traite des risques liés aux violences sexistes et sexuelles sur le lieu de travail.',
    'melenchon-feminisme-inscrire-violences-duerp-v1':
      'Cette mesure traite des risques liés aux violences sexistes et sexuelles sur le lieu de travail.',
  },
  'travail-commerce-rural': {
    'attal-u2p-accompagner-elus-pour-developper-commerces-proximite-v1':
      'Le dispositif serait territorialisé et la déclaration vise aussi des communes urbaines ou périurbaines.',
    'legendre-recreer-services-publics-ruraux-v1':
      'Le programme évoque le retour de commerces de proximité parmi ses priorités pour les campagnes.',
  },
  'logement-regulation-loyers': {
    'hatchikian-logement-social-sanctions-incivilites-v1':
      'Le passage traite du maintien dans le parc social, pas du montant des loyers.',
    'tondelier-livret-limiter-locations-touristiques-littoral-v1':
      'La mesure encadre la disponibilité des logements en zone littorale tendue.',
    'hatchikian-construire-million-maisons-accession-v1':
      'Le loyer de 500 € concerne les maisons du projet d’accession progressive, sans règle générale annoncée pour les loyers du parc privé.',
  },
  'education-gouvernance-ecoles': {
    'lisnard-analyse-cout-avantages-eloignement-ecoles-v1':
      'La proposition concerne l’évaluation d’une réorganisation territoriale des écoles. Le passage ne redéfinit pas qui prend la décision.',
    'philippe-complement-ordonnances-ecole-justice-sante-2027-v1':
      'La proposition porte sur la méthode et l’échéance des réformes.',
    'glucksmann-ppj-renforcer-democratie-scolaire-v1':
      'Le texte traite de la participation dans les établissements scolaires.',
    'tondelier-livret-parcours-citoyen-mer-v1':
      'Le parcours porte sur le contenu scolaire et les séjours éducatifs liés à la mer.',
  },
  'travail-commande-publique': {
    'hatchikian-office-national-centraliser-achats-publics-v1':
      'Le projet concerne l’organisation des marchés publics.',
    'retailleau-lr-commande-anticiper-rendre-visibles-achats-v1':
      'Cette proposition porte sur la programmation des achats.',
    'retailleau-lr-commande-mission-achats-premier-ministre-v1':
      'Cette proposition porte sur le pilotage des achats.',
    'retailleau-lr-commande-garder-expertise-achat-en-interne-v1':
      'Cette proposition porte sur l’organisation des équipes d’achat.',
    'retailleau-lr-commande-elargir-negociation-petits-marches-v1':
      'Cette proposition porte sur la procédure de négociation des petits contrats.',
    'retailleau-lr-commande-hausser-avance-tresorerie-pme-v1':
      'Cette proposition porte sur les conditions financières de la commande.',
    'retailleau-lr-commande-revoir-garanties-et-chiffre-affaires-v1':
      'Cette proposition porte sur l’accès aux appels d’offres.',
    'retailleau-lr-commande-passeport-fiscal-social-pme-v1':
      'Cette proposition porte sur les documents demandés lors des candidatures aux appels d’offres.',
    'retailleau-lr-commande-professionnaliser-commissions-appel-offres-v1':
      'Cette proposition porte sur la prévention des conflits d’intérêts.',
    'retailleau-lr-commande-notifier-marches-pertinents-entreprises-v1':
      'Cette proposition porte sur l’information des entreprises.',
  },
  'climat-agriculture-ecologie': {
    'retailleau-lr-fonds-dissoudre-agence-bio-v1':
      'Cette mesure collective figure dans le volet agricole de la note LR. La fiche personnelle de Bruno Retailleau du 11 septembre 2026 prévoit un Fonds France Production exclusivement industriel.',
  },
  'institutions-services-mode-gestion': {
    'saforcada-charte-garantir-socle-territorial-services-essentiels-v1':
      'La proposition définit un socle de services et un accueil de proximité. Elle ne précise pas le statut de leurs gestionnaires.',
    'saforcada-charte-conserver-publiques-fonctions-regaliennes-v1':
      'Le passage porte sur les fonctions régaliennes et n’établit pas un mode de gestion général des services locaux.',
  },
  'institutions-finances-communes': {
    'saforcada-charte-ingenierie-publique-departement-communes-v1':
      'La proposition porte sur l’appui et les coûts de gestion. Elle ne crée pas une nouvelle recette pour les communes.',
  },
  'education-enseignements': {
    'roussel-former-les-enseignants-a-intelligence-artificielle-v1':
      'La proposition concerne la formation des enseignants.',
    'saforcada-charte-cours-francais-gratuits-pour-parents-v1':
      'Cette mesure vise les parents. Il s’agit d’un accompagnement des familles, distinct des enseignements dispensés aux élèves.',
  },
  'sante-installation-medecins': {
    'riner-simplifier-acces-aux-soins-v1':
      'La campagne veut faire reculer les déserts médicaux. Elle ne propose pas de règle d’installation.',
    'lisnard-ne-sante-remplacer-pass-las-v1':
      'Le levier concerne l’entrée dans les études de santé, en amont de l’installation des praticiens.',
    'saforcada-charte-stages-soignants-territoires-et-postes-partages-v1':
      'La mesure améliore les conditions de formation et de début de carrière. Elle complète le contrat d’installation Horizon Santé.',
  },
  'sante-urgences': {
    'tondelier-doubler-materiel-securite-civile-v1':
      'Le passage porte sur les capacités d’intervention de la sécurité civile en cas d’incendie.',
    'tondelier-remplacer-location-flotte-incendies-v1':
      'La mesure vise les moyens aériens de la sécurité civile.',
    'tondelier-base-aerienne-sud-ouest-securite-civile-v1':
      'La mesure vise les moyens d’intervention de la sécurité civile en cas d’incendie.',
    'saforcada-charte-exercices-crises-sanitaires-et-controle-parlementaire-v1':
      'Cette mesure porte sur la coordination des secours en crise sanitaire.',
  },
  'education-enseignement-professionnel': {
    'lepen-ouvrir-filieres-professionnelles-prepas-grandes-ecoles-v1':
      'Le passage porte sur les parcours professionnels dans le supérieur.',
    'attal-nov29-permis-apprentis-aide-financement-v1':
      'L’aide vise la mobilité des apprentis.',
    'saforcada-charte-moderniser-plateaux-voie-technologique-v1':
      'La mesure vise la voie technologique et ses liens avec la formation aux métiers.',
  },
  'europe-defense-moyens': {
    'melenchon-etudier-systemes-defense-complementaires-dissuasion-v1':
      'La déclaration énonce une piste d’étude en complément de la dissuasion.',
    'melenchon-programme-refuser-infrastructures-logistiques-aux-belligerants-guerres-illegales-v1':
      'Le passage précise les moyens de soutien militaire et logistique que la France refuserait.',
    'asselineau-maintenir-dissuasion-strictement-nationale-v1':
      'La prise de position porte sur le cadre national de la dissuasion nucléaire.',
    'kazib-retirer-projet-budget-2027-financer-services-publics-v1':
      'La prise de position porte sur le budget en débat et la destination des crédits publics.',
    'labib-contester-livraisons-armes-francaises-israel-v1':
      'La déclaration porte sur les exportations françaises d’armes à destination d’Israël.',
    'dupont-aignan-cahier-doubler-budget-renseignement-v1':
      'Le cahier place cette enveloppe dans le volet régalien sans en détailler la répartition par service.',
  },
  'institutions-service-civique-obligatoire': {
    'hatchikian-service-national-defense-volontaire-v1':
      'Le programme décrit un dispositif volontaire.',
    'revillon-apreval-horizon-service-civique-universel-apres-automatisation-v1':
      'Le manifeste présente un horizon lié à l’automatisation. Il ne précise pas si ce service serait obligatoire.',
  },
  'climat-mobilite-collective': {
    'hatchikian-sncf-unifiee-desendettee-publique-v1':
      'Le projet porte sur l’organisation du groupe ferroviaire.',
    'kazib-travail-armement-v1':
      'Le passage propose d’affecter des crédits militaires aux services publics, dont des transports collectifs gratuits.',
    'labib-contester-ouverture-concurrence-bus-ile-de-france-v1':
      'La déclaration porte sur le mode de gestion des transports collectifs franciliens.',
    'revillon-apreval-soumettre-reseau-tres-haute-vitesse-a-vote-separe-v1':
      'Le manifeste évoque un réseau pour les trajets longs. Il ne précise pas ici sa technologie, son tracé ou son prix.',
  },
  'institutions-information-referendaire': {
    'mlekuz-emissions-audiovisuel-public-debat-constituant-v1':
      'Ces émissions éclaireraient le débat de société en amont des travaux de la constituante.',
    'mlekuz-restituer-a-la-television-conclusions-debat-constituant-v1':
      'La présentation interviendrait au début des travaux constituants, avant la campagne du référendum final.',
  },
  'education-orientation-metiers': {
    'melenchon-programme-developper-cours-langue-francaise-non-francophones-v1':
      'Ces cours peuvent préparer l’accès à d’autres formations, en particulier pour les adultes non francophones.',
    'renaissance-economie-option-creation-activite-au-college-et-au-lycee-v1':
      'Le cours proposé vise la découverte de projets et d’activités entrepreneuriales pendant la scolarité.',
    'roussel-donner-statut-protecteur-stagiaires-lycee-pro-v1':
      'Cette fiche documente les protections réclamées pendant le stage, une étape de la formation professionnelle.',
    'bouamrane-renforcer-orientation-reorientation-lycee-v1':
      'Karim Bouamrane demande des garanties d’accompagnement pour les lycéens qui s’orientent ou se réorientent, sans détailler de dispositif.',
  },
  'education-universites': {
    'glucksmann-ppj-antennes-universitaires-villes-moyennes-v1':
      'Cette mesure porte sur l’implantation des établissements.',
  },
  'education-acces-culture': {
    'tondelier-solitude-pass-activites-seniors-sous-conditions-v1':
      'Le dispositif vise des personnes âgées, dans un passage qui propose aussi de renforcer les dispositifs pour les jeunes.',
  },
  'travail-acces-emploi': {
    'lepen-avancer-entree-jeunes-marche-travail-v1':
      'Le discours donne une orientation pour l’insertion des jeunes.',
    'ps-egalite-revaloriser-droits-remuneration-esat-v1':
      'Le passage concerne le travail en ESAT.',
    'retailleau-comptes-groupes-intervention-travail-dissimule-v1':
      'Ce dispositif vise le contrôle des emplois dissimulés. Il ne modifie pas directement les conditions d’accès à l’emploi.',
    'tondelier-solitude-tiers-lieux-pour-independants-v1':
      'La proposition vise les conditions d’exercice des indépendants.',
  },
  'numerique-compagnons-ia': {
    'tondelier-solitude-rappels-pauses-et-signal-ia-plateformes-v1':
      'Le passage prévoit une signalisation sur les réseaux sociaux. Il ne définit pas un régime juridique pour les compagnons conversationnels.',
  },
  'numerique-reseaux-sociaux-identification': {
    'tondelier-solitude-limitations-par-defaut-comptes-jeunes-v1':
      'La mesure porte sur le paramétrage des comptes et laisse ouverte la méthode de vérification de l’âge.',
  },
  'travail-tourisme-rural': {
    'tondelier-montagne-financer-retrait-equipements-obsoletes-v1':
      'La disposition accompagne la conversion des territoires touristiques de montagne.',
  },
  'fiscalite-regulation-bancaire-financiere': {
    'mourguy-udg-informer-citoyens-fonctionnement-marches-financiers-v1':
      'Le programme vise l’information des citoyens sur les marchés. Il ne précise aucune règle de surveillance ou de fonctionnement des marchés.',
    'tondelier-sante-environnementale-comptabilite-care-et-dividendes-v1':
      'Le texte vise la comptabilité des entreprises.',
  },
  'sante-droits-reproductifs': {
    'place-publique-contraception-gratuite-protections-periodiques-v1':
      'La proposition répond au volet sur la contraception. Elle ne précise pas la prise en charge après la naissance.',
    'tondelier-sante-reproductive-badge-priorite-grossesse-v1':
      'Cette mesure concerne la vie quotidienne pendant la grossesse.',
  },
  'fiscalite-commerce': {
    'darboux-exiger-normes-sociales-et-environnementales-commerce-europe-v1':
      'Le livret donne les objectifs commerciaux, sans spécifier de régime de taxation ou de contrôle.',
    'melenchon-programme-appliquer-clause-sauvegarde-et-prix-minimum-aux-importations-v1':
      'Le passage détaille les conditions d’importation dans son volet agricole.',
    'saforcada-charte-viser-equilibre-commercial-hors-energie-v1':
      'La charte fixe une cible commerciale et publie un suivi. Elle ne fixe pas ici une taxe particulière.',
  },
  'securite-polices-territoriales': {
    'saforcada-charte-confier-prefets-coordination-services-regaliens-territoriaux-v1':
      'La proposition porte sur les services régaliens de l’État et leur coordination locale.',
    'renaissance-faire-de-la-police-municipale-la-regle-au-dela-de-10-000-habitants-v1':
      'Renaissance propose de généraliser la présence des polices municipales au-delà du seuil indiqué. La fiche sur leurs compétences judiciaires précise le changement de pouvoirs proposé par le parti.',
  },
  'institutions-fiscalite-locale': {
    'egger-prevoir-ressources-equivalentes-pour-competences-deleguees-v1':
      'Le texte expose des modes de financement possibles. Il ne désigne aucun impôt ni taux particulier.',
  },
  'securite-violences-sexistes': {
    'kazib-abroger-loi-2016-systeme-prostitutionnel-v1':
      'Cette revendication concerne le cadre légal de la prostitution dans le programme contre les violences patriarcales.',
  },
  'institutions-associations-et-libertes': {
    'labib-sopposer-assimilation-antisionisme-antisemitisme-v1':
      'La déclaration porte sur la liberté d’expression et de mobilisation.',
  },
  'climat-politique-agricole': {
    'equinoxe-campagne-protection-strategique-filieres-agricoles-v1':
      'L’article traite des clauses miroir dans les accords commerciaux en général. Le passage ne nomme pas l’accord du Mercosur.',
    'patriotes-projet-remplacer-pac-financements-agricoles-francais-v1':
      'Le passage précise un mode de financement du dispositif national qui remplacerait la PAC.',
  },
  'sante-fraude-assurance-maladie': {
    'retailleau-comptes-evaluer-risque-fraude-nouvelles-aides-v1':
      'La mesure vise les aides sociales en général. L’assurance maladie fait partie du périmètre de la politique antifraude du dossier.',
  },
  'institutions-haute-administration': {
    'branco-voie-publier-avis-hatvp-retroactivement-v1':
      'Cette disposition vise la publication des avis plutôt que les règles d’accès à la haute fonction publique.',
  },
  'social-droits-familles-enfants': {
    'zemmour-nationalite-prestations-non-contributives-v2':
      'La campagne annonce une condition de nationalité pour les aides sociales non contributives et les allocations familiales.',
    'roussel-pcf-refuser-attente-un-an-prestations-familiales-v1':
      'Position de la commission du PCF sur une disposition du projet de loi de financement de la Sécurité sociale pour 2027.',
    'roussel-pcf-preserver-ars-et-majoration-familiale-ados-v1':
      'Position de la commission du PCF en réponse au projet de loi de financement de la Sécurité sociale pour 2027.',
    'hatchikian-plafonner-aides-trois-enfants-v1':
      'Le chapitre donne un principe de plafonnement et présente des cas qui varient selon l’activité.',
    'melenchon-plan-consulter-enfants-amenagement-espaces-quils-frequentent-v1':
      'La mesure précise la place des enfants dans les décisions publiques qui les concernent.',
    'tondelier-fonds-100-millions-caisses-alimentaires-v1':
      'Le fonds est destiné aux caisses locales et vise l’accès à une alimentation de qualité.',
  },
  'fiscalite-ecologique': {
    'tondelier-taxe-sodas-caisses-paniers-bio-v1':
      'La taxe est proposée au titre du financement de mesures alimentaires et sanitaires.',
  },
  'europe-solidarite-internationale': {
    'lepen-maintenir-siege-france-conseil-securite-onu-v1':
      'La déclaration concerne la représentation de la France à l’ONU.',
    'hatchikian-retrait-fmi-banque-mondiale-v1':
      'Retrait d’institutions de financement international ; le texte ne détaille pas les procédures de retrait.',
    'bouamrane-confier-liens-diplomatiques-fonctionnaires-binationaux-v1':
      'La proposition porte sur les relations bilatérales et le rôle des agents publics dans leur mise en œuvre.',
    'kazib-reparer-crimes-lies-domination-francaise-v1':
      'La revendication figure dans le volet international et anticolonial du programme.',
  },
  'sante-conditions-des-soignants': {
    'tondelier-statut-volontaires-vav-v1':
      'La proposition concerne les volontaires de la sécurité civile.',
  },
  'climat-renovation-batiments-publics': {
    'tondelier-durcir-confort-ete-re2020-v1':
      'La mesure vise la construction neuve, dont les immeubles de bureaux et commerces.',
  },
  'social-protection-enfance': {
    'melenchon-plan-inscription-fijais-crimes-et-delits-mineurs-v1':
      'Le passage détaille un mécanisme de protection des enfants, dans le volet consacré à leur santé ou à leur protection judiciaire.',
    'melenchon-plan-former-officiers-audition-enfants-protocole-nichd-v1':
      'Le passage détaille un mécanisme de protection des enfants, dans le volet consacré à leur santé ou à leur protection judiciaire.',
    'melenchon-plan-prioriser-enquetes-violences-sexuelles-enfants-v1':
      'Le passage détaille un mécanisme de protection des enfants, dans le volet consacré à leur santé ou à leur protection judiciaire.',
    'melenchon-plan-allonger-prescription-non-denonciation-violences-enfant-v1':
      'Le passage détaille un mécanisme de protection des enfants, dans le volet consacré à leur santé ou à leur protection judiciaire.',
    'melenchon-plan-renforcer-enquetes-fugues-enfants-reseaux-v1':
      'Le passage détaille un mécanisme de protection des enfants, dans le volet consacré à leur santé ou à leur protection judiciaire.',
    'melenchon-plan-exclure-syndrome-alienation-parentale-justice-v1':
      'Le passage détaille un mécanisme de protection des enfants, dans le volet consacré à leur santé ou à leur protection judiciaire.',
    'melenchon-plan-generaliser-enquetes-sociales-et-familiales-enfants-v1':
      'Le passage détaille un mécanisme de protection des enfants, dans le volet consacré à leur santé ou à leur protection judiciaire.',
    'melenchon-plan-ouvrir-centres-medico-psycho-pedagogiques-v1':
      'Le passage détaille un mécanisme de protection des enfants, dans le volet consacré à leur santé ou à leur protection judiciaire.',
  },
  'numerique-droits-et-plateformes': {
    'zemmour-preserver-anonymat-internet-v1':
      'Le discours défend l’anonymat des internautes. Il ne détaille pas les obligations des plateformes.',
    'melenchon-plan-renforcer-cnaip-cooperation-banques-operateurs-v1':
      'Le plan détaille un mécanisme de protection des enfants dans le volet sur les plateformes et les infractions en ligne.',
    'melenchon-plan-obliger-plateformes-espace-enfants-adapte-v1':
      'Le plan détaille un mécanisme de protection des enfants dans le volet sur les plateformes et les infractions en ligne.',
  },
  'social-precarite-alimentaire': {
    'melenchon-plan-creer-stocks-tampons-matieres-premieres-alimentaires-v1':
      'Il s’agit d’un mécanisme d’approvisionnement destiné à limiter la hausse des prix en période de crise.',
  },
  'education-recrutement-enseignants': {
    'hatchikian-charte-neutralite-enseignants-v1':
      'Engagement de neutralité attaché à l’entrée dans la fonction publique ; la charte ne précise pas de mode de recrutement.',
    'darboux-revaloriser-remuneration-et-formation-enseignants-v1':
      'La formation continue est précisée. Le passage ne fixe pas de mode de recrutement.',
    'philippe-complement-permettre-mobilite-carriere-enseignants-v1':
      'La fiche documente la diversification des parcours des enseignants en poste.',
  },
  'travail-formation-professionnelle': {
    'melenchon-programme-enseigner-basses-technologies-et-ecoconception-v1':
      'Le programme présente la formation des ingénieurs et designers comme un moyen d’appliquer l’écoconception.',
  },
  'sante-sante-mentale': {
    'equinoxe-campagne-secourisme-sante-mentale-ecole-v1':
      'Le passage concerne en premier lieu la formation dans les établissements scolaires.',
  },
  'travail-financement-entreprises': {
    'renaissance-economie-reviser-solvabilite-ii-et-bale-iii-v1':
      'Le passage porte sur les conditions prudentielles qui peuvent orienter le financement des investissements.',
    'renaissance-economie-creer-un-marche-europeen-cotation-technologique-v1':
      'Le passage vise un canal de financement en capitaux pour les entreprises technologiques.',
    'renaissance-economie-creer-autorite-regulation-financiere-europeenne-v1':
      'La proposition concerne la surveillance des marchés de capitaux, rattachée ici au contrôle public de la finance.',
    'renaissance-economie-alleger-sanctions-delais-faillites-v1':
      'Le passage concerne le risque associé aux garanties personnelles dans le financement d’une entreprise.',
  },
  'institutions-demarches-et-recours': {
    'hatchikian-traduction-langue-signes-debats-publics-v1':
      'Obligation de traduction des communications et des débats, au-delà des seules démarches administratives.',
    'becht-livre-formation-fonctionnaires-obligation-resultat-v1':
      'Le passage décrit la formation des agents et les obligations des services publics.',
    'renaissance-economie-limiter-mots-reglementaires-v1':
      'Le passage propose de limiter le volume de production réglementaire, au titre de la simplification.',
    'renaissance-economie-revoir-entites-regulation-v1':
      'La mesure concerne l’organisation des régulateurs qui encadrent les procédures.',
  },
  'education-sport': {
    'riner-acces-sport-culture-associations-v1':
      'Le recours aux associations vise tous les publics. Ce passage ne prévoit pas de dispositif propre aux jeunes.',
    'riner-activite-physique-contre-sedentarite-jeunes-v1':
      'La déclaration relie le sport à la santé des jeunes, sans définir de mesure scolaire.',
    'ps-societe-inscrire-un-pour-cent-sport-urbanisme-v1':
      'Le texte porte sur l’aménagement des équipements sportifs pour l’ensemble des habitants.',
    'ps-societe-conditionner-subventions-sport-diffusion-en-clair-femmes-v1':
      'La mesure porte sur la diffusion et le financement des événements sportifs.',
    'equinoxe-detail-mobilite-quotidienne-primaire-v1':
      'Le passage porte sur le mouvement quotidien à l’école.',
  },
  'logement-foncier-et-quartiers': {
    'ps-egalite-aide-apport-jeunes-primo-accedants-v1':
      'La proposition porte sur le financement de l’accès à la propriété.',
  },
  'securite-reinsertion-prison': {
    'ps-securites-fonds-national-prevention-delinquance-v1':
      'Le passage traite d’un plan de prévention plus large que la prévention de la récidive.',
  },
  'education-arts-et-culture': {
    'ps-societe-ratifier-charte-langues-regionales-et-modifier-constitution-v1':
      'La mesure porte sur la reconnaissance et la transmission des langues régionales.',
  },
  'institutions-dialogue-executif-citoyens': {
    'riner-consulter-citoyens-decisions-quotidien-v1':
      'La lettre fixe un principe de consultation. Elle ne précise ni procédure ni mode de dialogue avec l’exécutif.',
    'roussel-conference-sociale-organisations-jeunesse-v1':
      'La conférence concernerait les organisations de jeunesse et vise des décisions avant 2027.',
  },
  'numerique-cybersecurite': {
    'roussel-budget-securite-numerique-dix-pour-cent-v1':
      'Il s’agit d’une exigence budgétaire pour les administrations et entreprises identifiées comme défaillantes.',
  },
  'europe-negociation-ukraine': {
    'ncho-cessez-le-feu-conference-europe-est-v1':
      'Le texte parle d’Europe de l’Est et n’indique pas le contenu d’une éventuelle aide à l’Ukraine.',
  },
  'education-recherche': {
    'place-publique-doubler-budget-horizon-europe-v1':
      'L’Acte I propose de doubler le budget du programme européen de recherche Horizon Europe.',
    'darboux-financer-recherche-nouvelles-technologies-agricoles-v1':
      'Le passage situe les programmes de recherche dans le développement agricole.',
  },
  'europe-politique-monetaire': {
    'darboux-financer-infrastructures-europe-par-euro-obligations-v1':
      'Proposition de financement commun des investissements européens. Le passage ne confie pas explicitement l’émission à la BCE.',
  },
  'immigration-travail': {
    'darboux-cartographie-travail-regions-branches-v1':
      'Cartographie des métiers et besoins destinée à préparer les recrutements du parcours d’immigration économique.',
    'darboux-accords-quotas-formation-travail-v1':
      'Piste de négociation avec les pays partenaires, sans quota national arrêté.',
  },
  'fiscalite-epargne-monnaie': {
    'hatchikian-separer-franc-interieur-franc-international-v1':
      'Cette fiche décrit l’organisation du change. Le passage ne fixe pas de garantie pour les dépôts des particuliers.',
  },
  'climat-matieres-premieres-recyclage': {
    'hatchikian-compagnie-nationale-hydrocarbures-minerais-v1':
      'La mesure concerne l’exploitation de ressources nationales, dont les minerais.',
  },
  'institutions-protection-patrimoine': {
    'hatchikian-fonds-restauration-patrimoine-immobilier-v1':
      'Les pages 71 et 101 donnent des noms différents au fonds et n’expliquent pas leur articulation. Le taux de 0,5 % concerne le premier volet seulement.',
  },
  'climat-puits-carbone': {
    'hatchikian-interdire-export-bois-brut-non-transforme-v1':
      'La proposition concerne la transformation du bois et les filières forestières. Le passage ne chiffre pas d’effet sur le stockage de carbone.',
  },
  'securite-detention-et-peines': {
    'fauvergue-examiner-minima-peine-narcotrafic-v1':
      'La tribune invite à examiner des minima de peine. Elle ne fixe ni seuil ni règle d’exécution.',
    'hatchikian-prescription-crimes-sexuels-mineurs-v1':
      'Le texte n’explique pas l’articulation entre l’absence de prescription et le délai de quarante ans.',
  },
  'agriculture-controles-exploitations': {
    'dupont-aignan-sauvetage-moratoire-normes-agricoles-ue-v1':
      'Le moratoire concerne les obligations réglementaires des exploitants. La proposition ne précise pas ses effets sur les contrôles.',
  },
  'agriculture-aides-pac': {
    'dupont-aignan-sauvetage-reduire-delais-versement-aides-v1':
      'Le communiqué vise les aides agricoles sans préciser les dispositifs concernés.',
    'attal-refuser-mercosur-v1':
      'Le candidat demande davantage de moyens pour la PAC. Le passage ne précise ni leur répartition, ni les modalités de versement.',
    'tinland-sortie-politique-agricole-commune-v1':
      'Le chapitre propose de sortir de la PAC. Il ne décrit pas de barème national de remplacement pour les aides.',
  },
  'institutions-organisation-scrutin': {
    'lisnard-nov29-decaler-second-tour-apres-premier-mai-v2':
      'La prise de parole porte sur le calendrier du scrutin.',
    'glucksmann-revoir-date-election-presidentielle-autour-premier-mai-v1':
      'La position porte sur le calendrier de la présidentielle.',
  },
  'europe-marche-epargne': {
    'attal-video-systemes-paiement-europeens-v1':
      'Le candidat traite des infrastructures de paiement dans le cadre de son projet économique européen.',
  },
  'institutions-normes-evaluation': {
    'riner-simplifier-action-administrative-v1':
      'Le texte annonce une simplification de l’action administrative. Il ne désigne pas de norme à revoir.',
    'glucksmann-limiter-ajouts-normes-europeennes-constructeurs-v1':
      'La déclaration donne un principe de transposition avec examen au cas par cas.',
  },
  'social-organisation-caisses-securite-sociale': {
    'place-publique-guichets-securite-sociale-france-solidarite-v1':
      'La proposition concerne l’accueil pour les démarches de Sécurité sociale. Elle n’arrête pas les règles de gouvernance des caisses.',
    'roussel-pcf-refuser-transfert-cotisations-vers-impot-maladie-famille-v1':
      'Prise de position de la commission Santé et Protection sociale du PCF sur une proposition du Medef.',
  },
  'education-evaluation-diplomes': {
    'legendre-etudier-lavenir-du-baccalaureat-v1':
      'Jean-François Legendre propose d’examiner l’avenir du baccalauréat avec les enseignants, sans se prononcer sur le maintien ni sur la forme des épreuves.',
  },
  'education-maillage-rural': {
    'ncho-moratoire-fermetures-classes-v1':
      'Brigitte N’Cho annonce un moratoire sur les fermetures de classes, sans préciser de dispositif propre aux communes rurales.',
  },
  'immigration-procedure-asile': {
    'hatchikian-zones-attente-asile-consulats-ambassades-v1':
      'Le texte situe les zones d’attente dans les consulats et ambassades. Il laisse à préciser les modalités de dépôt et d’examen.',
  },
  'institutions-pouvoir-legislatif': {
    'place-publique-renforcer-controle-parlement-application-lois-et-budget-v1':
      'Place publique propose de renforcer le contrôle de l’application des lois et du budget par le Parlement.',
    'zemmour-surmonter-censure-conseil-constitutionnel-v1':
      'Le passage vise le cas d’une censure constitutionnelle.',
    'philippe-complement-ordonnances-ecole-justice-sante-2027-v1':
      'Édouard Philippe indique le calendrier et les domaines dans lesquels il entend recourir aux ordonnances, sans annoncer une modification générale du partage des pouvoirs.',
  },
  'institutions-vote-blanc': {
    'asselineau-institutions-1-v1':
      'Le programme de l’Union populaire républicaine prévoit de reconnaître le vote blanc et ne détaille pas dans ce passage son effet sur le résultat du scrutin.',
  },
  'institutions-concertation-reformes': {
    'villepin-ouvrir-convention-citoyenne-jeunesse-v1':
      'La chronique évoque la participation des jeunes à la vie démocratique. Le rôle de cette convention dans la préparation d’une réforme reste à préciser.',
  },
  'institutions-nationalisations-secteurs-strategiques': {
    'roussel-franceinfo-financer-rachat-energeticiens-obligations-livret-a-v1':
      'Cette fiche documente le financement du rachat des titres. Les fiches sur le pôle public indiquent les groupes visés.',
  },
  'europe-defense-commune': {
    'attal-nov28-bouclier-antimissile-parapluie-nucleaire-v1':
      'La proposition vise la protection des alliés européens. Gabriel Attal maintient la décision nucléaire au niveau français.',
  },
  'securite-condition-animale': {
    'dupont-aignan-creer-une-delegation-interministerielle-pour-la-protection-animale-v1':
      'La proposition porte sur la création d’une délégation interministérielle chargée de la protection animale.',
  },
  'numerique-vie-privee-donnees': {
    'glucksmann-proposer-reseau-social-europeen-v2':
      'Le candidat propose une plateforme européenne soumise aux règles qu’il préconise. Cette fiche porte sur la création du service, sans détailler le régime juridique des données collectées.',
    'zemmour-preserver-anonymat-internet-v1':
      'Le discours porte sur l’anonymat en ligne et ne précise pas de changement aux règles de traitement des données personnelles.',
  },
  'securite-controles-routiers': {
    'place-publique-lancer-plan-national-securite-routiere-priorites-v1':
      'Le plan cite la vitesse parmi ses priorités. Le passage ne précise ni la méthode de contrôle ni les sanctions.',
  },
  'institutions-voile-espace-public': {
    'retailleau-2026-voile-competitions-sorties-universites-v1':
      'La proposition vise les compétitions sportives, les sorties scolaires et les universités publiques. Le passage ne propose pas d’interdiction générale dans la rue.',
  },
  'retraites-cumul-emploi': {
    'zemmour-medecins-retraites-exoneration-ir-v1':
      'L’exonération annoncée vise les médecins retraités qui reprennent une activité.',
  },
  'social-handicap-et-autonomie': {
    'mourguy-udg-retirer-point-stationnement-place-handicap-v1':
      'La mesure vise le respect des places de stationnement réservées aux personnes handicapées.',
    'riner-priorite-accompagnement-handicap-v1':
      'Le texte fixe une priorité d’accompagnement. Les aides et leurs conditions restent à préciser.',
    'zemmour-septembre-investir-robotique-aide-personnes-agees-v1':
      'Il évoque l’aide aux personnes âgées et ne détaille ni les usages ni le financement.',
  },
  'climat-production-chaleur-renouvelable': {
    'glucksmann-climat-recuperation-chaleur-v1':
      'Le livret prévoit de réutiliser la chaleur dégagée par les centres de données dans les réseaux locaux. Il ne précise pas de mesure de géothermie.',
  },
  'numerique-liberte-expression-moderation': {
    'philippe-le-point-envisager-regulation-temporaire-reseaux-sociaux-violences-v1':
      'La réponse concerne une situation exceptionnelle de violences et ne précise pas le fonctionnement de la modération ordinaire.',
  },
  'securite-surveillance-et-urgence': {
    'philippe-le-point-envisager-militaires-gardes-statiques-v1':
      'Le passage traite du rôle de l’armée en période de violences et écarte son emploi pour le maintien de l’ordre.',
  },
  'institutions-laicite-et-neutralite': {
    'villepin-reunir-commission-nationale-laicite-v1':
      'Cette déclaration propose une commission nationale sur la laïcité. Le candidat ne fixe pas de nouvelle règle propre aux services publics ou au sport dans ce passage.',
  },
  'travail-gouvernance-multinationales-europe': {
    'dupont-aignan-20261112-reduire-is-sieges-salaries-voix-deliberative-v1':
      'La mesure est formulée pour les entreprises en général. Elle éclaire la voix des salariés sans viser spécifiquement les multinationales européennes.',
  },
  'education-violences-protection-etablissements': {
    'retailleau-lr-conditionner-admission-contrat-familles-v1':
      'Le contrat encadre plus largement la relation avec les familles et les sanctions scolaires.',
  },
  'retraites-organisation-regimes-solidarite': {
    'lisnard-franceinfo-augmenter-emploi-jeunes-50-65-retraites-v1':
      'Cette orientation vise à élargir le nombre de cotisants. Le passage ne change aucun régime ni droit à pension.',
  },
  'securite-droits-defense-et-presomption': {
    'villepin-backseat-relier-interpellations-et-gardes-a-vue-au-travail-judiciaire-v1':
      'Le passage traite du lien entre les actes de police et la procédure judiciaire. Il ne propose pas de modifier l’exercice des droits de la défense.',
  },
  'climat-protection-biodiversite': {
    'retailleau-lr-agriculture-gendarmerie-police-environnement-hors-chasse-v1':
      'Le passage concerne l’organisation des contrôles environnementaux hors chasse.',
  },
  'immigration-accueil-integration': {
    'place-publique-acte-i-abroger-loi-immigration-2024-v1':
      'Cette fiche documente une orientation générale. Le chantier détaille séparément les modalités d’accueil et d’accès aux droits.',
  },
};
const searchTerms: Record<string, string> = {
  'logement-obligations-parc-social': 'logement social communes loi SRU',
  'fiscalite-csg-salaires':
    'suppression de la CSG contribution sociale généralisée fiche de paie salaires actifs salaire brut revenu brut',
  'regroupement-familial': 'regroupement familial immigration familiale',
  'regularisation-sejour': 'sans-papiers titre de séjour régularisation',
};
// These subject phrases identify a precise question. Search terms can be broader.
export const questionAnswerAliases: Record<string, string[]> = {
  'agriculture-aides-pac': [
    'aides de la PAC',
    'aides de la politique agricole commune',
  ],
  'agriculture-information-alimentaire': [
    'Nutri-Score',
    'étiquetage de l’origine des aliments',
  ],
  'climat-urbanisation-sols': [
    'zéro artificialisation nette',
    'ZAN',
    'artificialisation des sols',
  ],
  'education-financement-prive': [
    'financement de l’enseignement privé sous contrat',
  ],
  'europe-negociation-ukraine': [
    'négocier un cessez-le-feu en Ukraine',
    'cessez-le-feu en Ukraine',
  ],
  'fiscalite-patrimoine-et-revenus': ['barème de l’impôt sur le revenu'],
  'institutions-vote-blanc': ['vote blanc', 'comptabilisation du vote blanc'],
  'logement-droit-au-logement-opposable': [
    'droit au logement opposable',
    'DALO',
  ],
  'numerique-compteurs-connectes': ['compteurs Linky', 'compteurs connectés'],
  'securite-cannabis': [
    'légaliser le cannabis',
    'dépénaliser le cannabis',
    'cadre légal du cannabis',
  ],
  'travail-indemnisation-chomage': [
    'indemnisation du chômage',
    'durée de l’indemnisation du chômage',
  ],
  'numerique-liberte-expression-moderation': [
    'liberté d’expression',
    'contrôle préalable de la liberté d’expression',
    'liberté d’expression en ligne',
    'modération des contenus',
    'censure sur internet',
    'numérique et la liberté d’expression',
  ],
  'institutions-politique-spatiale': [
    'politique spatiale',
    'programme spatial',
  ],
  'numerique-acces-internet': [
    'couverture mobile en zone rurale',
    'zones blanches mobiles',
  ],
  'education-maillage-rural': [
    'maintien des écoles rurales',
    'fermetures d’écoles rurales',
  ],
  'securite-prostitution-et-traite': ['parcours de sortie de la prostitution'],
  'retraites-organisation-regimes-solidarite': [
    'fusion des caisses de retraite',
    'organisation des caisses de retraite',
    'part des retraites financée par la solidarité nationale',
    'confier la gestion des retraites aux partenaires sociaux',
    'pilotage des retraites par les partenaires sociaux',
    'qui gérerait les caisses de retraite',
  ],
  'climat-restrictions-publicite': [
    'publicité et écologie',
    'interdiction de certaines publicités',
    'interdire certaines publicités',
  ],
  'institutions-duree-mandat-presidentiel': [
    'septennat',
    'durée du mandat présidentiel',
  ],
  'institutions-haute-administration': [
    'haute fonction publique',
    'grands corps de l’État',
  ],
  'institutions-dissolution-assemblee': [
    'dissolution de l’Assemblée nationale',
  ],
  'climat-condition-animale': ['protection animale'],
  'securite-service-militaire': ['service militaire obligatoire'],
  'institutions-conseil-prive-etat': [
    'cabinets qui conseillent gratuitement l’État',
    'cabinets de conseil privés',
    'recours de l’État aux cabinets',
  ],
  'institutions-controle-depense-publique': [
    'pouvoirs de la Cour des comptes',
    'contrôle de la gestion publique',
  ],
  'institutions-age-eligibilite-president': [
    'âge minimum pour être président',
    'âge requis pour la présidence',
  ],
  'institutions-liberte-medias': ['liberté des médias', 'fermeture des médias'],
  'europe-cooperations-industrielles': [
    'coopération industrielle avec la Chine',
    'coopération industrielle internationale',
  ],
  'institutions-protection-patrimoine': ['protection du patrimoine culturel'],
  'education-acces-culture': [
    'visites scolaires du patrimoine',
    'accès des jeunes à la culture',
  ],
  'sante-protection-ivg': [
    'accès à l’IVG',
    'protection constitutionnelle de l’IVG',
    'soutient la protection constitutionnelle de l’IVG',
  ],
  'securite-lutte-racisme': [
    'lutte contre le racisme',
    'plaintes pour des faits racistes',
    'dit au sujet des plaintes pour des faits racistes',
  ],
  'logement-attribution-nationalite': [
    'préférence nationale pour le logement social',
    'nationalité et attribution des HLM',
    'soutient la préférence nationale pour le logement social',
  ],
  'institutions-finances-communes': [
    'financement des communes',
    'moyens financiers des communes',
    'visibilité budgétaire des communes',
    'vote avant d’augmenter les impôts communaux',
  ],
  'travail-conditions-aides-entreprises': [
    'conditions des aides aux entreprises',
    'conditionner les aides publiques aux entreprises',
  ],
  'institutions-service-civique-obligatoire': ['service civique obligatoire'],
  'education-rythmes-scolaires': ['rythmes scolaires', 'temps de l’enfant'],
  'institutions-information-referendaire': [
    'information avant un référendum',
    'médias pendant une campagne référendaire',
  ],
  'travail-aides-cooperatives': [
    'conditionner les aides aux coopératives',
    'comment prévoit-il de conditionner les aides aux sociétés coopératives',
    'soutien aux coopératives',
    'aides aux coopératives',
    'aides publiques aux coopératives',
  ],
  'sante-experimentation-animale': [
    'expérimentation animale',
    'recherche sans expérimentation animale',
  ],
  'sante-vaccination-organisation': [
    'organisation de la vaccination',
    'vaccination contre les papillomavirus',
    'vaccination contre le papillomavirus',
  ],
  'sante-ia-decision-clinique': [
    'ia dans les décisions de soin',
    'intelligence artificielle dans les décisions de soin',
  ],
  'institutions-voile-espace-public': [
    'voile dans l’espace public',
    'port du voile dans l’espace public',
    'interdiction du voile dans l’espace public',
  ],
  'travail-automatisation-intelligence-artificielle': [
    'ia et emploi',
    'automatisation du travail',
    'remplacement du travail par l’ia',
    'veut-elle interdire les licenciements économiques fondés uniquement sur l’automatisation',
    'interdire les licenciements dus à l’automatisation',
    'licenciement économique lié à l’automatisation',
  ],
  'fiscalite-remboursement-tva-menages': [
    'rembourser une partie de la TVA aux ménages',
    'restitution partielle de TVA aux particuliers',
    'remboursement de TVA pour les ménages',
  ],
  'europe-accord-mercosur': [
    'accord avec le Mercosur',
    'accord UE-Mercosur',
    'traité UE-Mercosur',
    'Mercosur',
    'accord commercial avec le Mercosur',
    'accord commercial entre l’Union européenne et le Mercosur',
  ],
  'institutions-revocation-elus': [
    'révocation des élus',
    'mandats révocables',
    'référendum révocatoire',
  ],
  'aide-ukraine': [
    'aide à l’Ukraine',
    'aide française à l’Ukraine',
    'l’aide à l’Ukraine et les moyens des communes',
    'dit sur l’aide à l’Ukraine et les moyens des communes',
  ],
  'france-otan': [
    'OTAN',
    'place de la France dans l’OTAN',
    'commandement intégré de l’OTAN',
    'sortir du commandement intégré de l’OTAN',
  ],
  'europe-participation-union': [
    'sortie de l’Union européenne',
    'sortir de l’Union européenne',
    'prévoit-il de sortir de l’Union européenne',
    'rester dans l’Union européenne',
    'Frexit',
  ],
  'retraites-conditions-depart': [
    'âge légal de la retraite',
    'âge de départ à la retraite',
    'conditions de départ à la retraite',
    'taux plein à la retraite',
  ],
  'retraites-penibilite': [
    'pénibilité des carrières',
    'retraite pour les métiers pénibles',
  ],
  'retraites-regimes-particuliers': ['régimes spéciaux de retraite'],
  'retraites-protection-revenus': [
    'montant des pensions',
    'niveau des pensions',
    'valeur du point de retraite',
    'fixer la valeur du point de retraite',
  ],
  'retraites-financement-regimes': [
    'répartition et capitalisation',
    'répartition et capitalisation des retraites',
    'retraite par capitalisation',
    'financement des retraites',
  ],
  'travail-salaire-minimum': [
    'SMIC',
    'hausse du SMIC',
    'salaire minimum',
    'salariés au SMIC',
    'salarié au SMIC',
  ],
  'travail-reprise-entreprise-salaries': [
    'reprise de leur entreprise par les salariés',
    'droit de préemption des salariés pour reprendre leur entreprise en coopérative',
    'donnent aux salariés un droit de préemption pour reprendre leur entreprise en coopérative',
  ],
  'travail-duree-travail': [
    'temps de travail',
    'durée légale du travail',
    '35 heures',
    'durée du travail dans la fonction publique',
    'quelle durée du travail annuelle propose-t-il pour la fonction publique',
  ],
  'fiscalite-csg-salaires': [
    'CSG des salaires',
    'baisse de la CSG des salaires',
    'CSG sur les revenus du travail',
  ],
  'fiscalite-transmission-patrimoine': [
    'droits de succession',
    'fiscalité des successions',
  ],
  'climat-production-nucleaire': [
    'nucléaire',
    'production d’électricité nucléaire',
  ],
  'climat-avenir-eolien': ['nouvelles éoliennes', 'développement de l’éolien'],
  'climat-prix-energie': [
    'prix de l’énergie',
    'prix de l’électricité',
    'suspendre les CEE pendant six mois',
    'certificats d’économies d’énergie sur les carburants',
    'baisser le prix du carburant avec les CEE',
  ],
  'sante-remboursement-soins': [
    'remboursement des soins',
    'reste à charge en santé',
  ],
  'sante-installation-medecins': [
    'installation des médecins',
    'installation des médecins dans les déserts médicaux',
    'contre les déserts médicaux',
    'déserts médicaux et installation des médecins',
    'contre les déserts médicaux et pour l’installation des médecins',
    'déserts médicaux',
    'faire pour les déserts médicaux',
  ],
  'soins-de-proximite': ['accès aux soins de proximité', 'soins de proximité'],
  'logement-regulation-loyers': ['encadrement des loyers'],
  'logement-obligations-parc-social': [
    'loi SRU',
    'quotas de logements sociaux',
  ],
  'logement-offre-bati': [
    'construction de logements',
    'offre de logements',
    'objectif annuel de 400 000 logements',
    'les 400 000 logements par an incluent-ils les maisons à un euro',
  ],
  'regroupement-familial': ['regroupement familial'],
  'regularisation-sejour': [
    'régularisation des sans-papiers',
    'durée de travail pour régulariser les travailleurs sans papiers',
    'quel critère de durée de travail soutient-il pour régulariser les travailleurs sans papiers',
  ],
  'immigration-travail': [
    'immigration de travail',
    'immigration professionnelle',
  ],
  'immigration-procedure-asile': [
    'créer des pôles à l’étranger pour examiner les demandes d’asile',
    'dépôt des demandes d’asile à l’étranger',
    'examiner les demandes d’asile à l’étranger',
    'pôles d’examen des demandes d’asile hors de France',
  ],
  'institutions-declenchement-referendum': [
    'référendum d’initiative citoyenne',
    'RIC',
    'déclenchement du référendum',
  ],
  'institutions-ecrire-constitution': [
    'rédaction de la Constitution',
    'Assemblée constituante',
  ],
  'institutions-contributions-citoyennes': [
    'initiatives citoyennes',
    'participation aux décisions publiques',
    'transmission des contributions citoyennes à la présidence',
  ],
  'social-garde-jeunes-enfants': [
    'places de crèche',
    'garde des jeunes enfants',
  ],
  'parents-isoles': [
    'aides aux parents isolés',
    'soutien aux familles monoparentales',
  ],
  'education-acces-etudes': [
    'Parcoursup',
    'admission dans l’enseignement supérieur',
  ],
  'salaires-enseignants': [
    'salaires des enseignants',
    'rémunération des professeurs',
  ],
  'handicap-accompagnement-ecole': ['statut des AESH'],
  'places-prison': [
    'places de prison',
    'construction de prisons',
    'construire de nouvelles places de prison',
  ],
  'agriculture-cantines': ['cantines scolaires'],
  'agriculture-remuneration-contrats': ['rémunération des agriculteurs'],
  'immigration-aide-medicale-etat': [
    'AME',
    'aide médicale de l’État',
    'aide médicale d’État',
  ],
  'immigration-droit-sol': [
    'droit du sol',
    'modifier l’accès à la nationalité par le droit du sol',
  ],
  'education-eleves-par-classe': [
    'élèves par classe',
    'nombre d’élèves par classe',
    'effectifs par classe',
  ],
  'sante-aide-a-mourir': ['aide à mourir', 'loi sur l’aide à mourir'],
  'agriculture-elevages': ['élevage intensif', 'avenir de l’élevage'],
  'agriculture-ogm': ['OGM', 'nouvelles techniques génomiques'],
  'statuts-outre-mer': ['statut des outre-mer', 'statuts ultramarins'],
  'mobilite-prix-trajets-outre-mer': [
    'billets d’avion entre les outre-mer et l’Hexagone',
    'billet d’avion entre les outre-mer et l’Hexagone',
    'prix des billets d’avion entre les outre-mer et la métropole',
    'prix des billets d’avion entre les outre-mer et l’Hexagone',
    'billets d’avion outre-mer',
    'continuité territoriale outre-mer',
    'un aller-retour annuel vers l’Hexagone',
  ],
  'mobilite-territoires': ['transports de proximité'],
  'climat-eau-potable': [
    'eau potable',
    'réseaux d’eau',
    'fuites des réseaux d’eau',
    'eau potable à Mayotte',
    'accès à l’eau potable à Mayotte',
  ],
  'numerique-hebergement-sante': ['hébergement des données de santé'],
  'numerique-demarches-en-ligne': [
    'démarches administratives en ligne',
    'démarches en ligne',
  ],
  'numerique-enseignement-numerique': [
    'former les jeunes à l’intelligence artificielle',
    'pour former les jeunes à l’intelligence artificielle',
  ],
  'education-arts-et-culture': [
    'éveil musical des enfants',
    'pour l’éveil musical des enfants',
  ],
  'fiscalite-tva-consommation': [
    'TVA sur les matériaux biosourcés',
    'TVA pour les matériaux biosourcés dans le bâtiment',
    'taux de TVA sur les matériaux de construction biosourcés',
  ],
  'logement-performance-energetique': [
    'supprimer MaPrimeRénov’ et l’Anah',
    'MaPrimeRénov et l’Agence nationale de l’habitat',
    'avenir de MaPrimeRénov et de l’Anah',
  ],
  'travail-foncier-industriel': [
    'statut pour les nouvelles implantations industrielles',
    'quel statut propose-t-elle pour les nouvelles implantations industrielles',
    'projets d’intérêt national majeur pour les usines',
    'statut des implantations industrielles',
    'formalités pour les travaux sur une friche industrielle',
  ],
  'logement-financement-propriete': [
    'crédit immobilier d’un ex-conjoint après une séparation',
    'pour le crédit immobilier d’un ex-conjoint après une séparation',
    'prendre le relais du crédit d’un ex-conjoint',
    'financer le logement après une séparation',
  ],
  'education-sport': [
    'sur le sport à l’école à Béziers',
    'sport à l’école',
    'augmenter le sport à l’école',
    'plus de sport à l’école',
  ],
  'fiscalite-pole-public-bancaire': [
    'pôle public bancaire',
    'organisation du pôle public bancaire',
  ],
  'education-orientation-metiers': [
    'orientation professionnelle au collège',
    'découverte des métiers au collège',
    'faire découvrir les métiers dès le collège',
  ],
  'travail-emploi-outre-mer': [
    'emploi dans les outre-mer',
    'formation professionnelle outre-mer',
    'soutenir l’emploi ultramarin',
  ],
  'travail-rupture-contrat': [
    'indemnités de licenciement',
    'règles pour les indemnités de licenciement',
    'rupture du contrat de travail',
  ],
  'numerique-centres-de-calcul': [
    'centres de données',
    'data centers',
    'implantation des centres de données',
  ],
  'climat-politique-energetique': [
    'rôle des régions dans la production d’énergie renouvelable',
    'rôle pour les régions dans la production d’énergie renouvelable',
    'contrats entre l’État et les régions pour la production d’énergie renouvelable',
  ],
  'sante-urgences': [
    'urgences hospitalières',
    'orientation des patients à l’entrée des urgences',
    'tri des patients aux urgences',
  ],
  'securite-enquetes-et-trafics': [
    'lutte contre le narcotrafic',
    'contrôles douaniers contre le narcotrafic',
    'empêcher l’entrée de stupéfiants en France',
    'faire pour empêcher l’entrée de stupéfiants en France',
  ],
  'europe-consultation-aide-ukraine': [
    'consulter les Français sur la poursuite de l’aide à l’Ukraine',
    'consulter les Français sur l’aide à l’Ukraine',
    'propose une consultation sur le soutien à l’Ukraine',
  ],
  'education-evaluation-diplomes': [
    'rendre publiques les évaluations des écoles',
  ],
  'climat-zones-faibles-emissions': [
    'supprimer les zones à faibles émissions',
    'abolir les ZFE',
    'souhaite-t-elle supprimer les zones à faibles émissions',
  ],
  'institutions-lutte-derives-sectaires': ['renforcer la Miviludes'],
  'education-notation-eleves': [
    'rétablir les notes chiffrées à l’école',
    'notation chiffrée des élèves',
  ],
  'institutions-mandat-et-remuneration': [
    'rémunération des mandats',
    'indemnités des élus',
  ],
  'logement-accession-propriete': [
    'accès à la propriété',
    'accession à la propriété',
  ],
  'numerique-regulation-ia': [
    'réguler l’intelligence artificielle',
    'réguler l’IA',
  ],
  'travail-conge-menstruel': [
    'instaurer un congé menstruel',
    'créer un congé menstruel',
  ],
  'fiscalite-financer-dette-aupres-francais': [
    'financer la dette publique',
    'emprunter auprès des Français',
    'financer la dette auprès des Français',
  ],
  'europe-transparence-et-controle-aide-ukraine': [
    'transparence de l’aide à l’Ukraine',
    'contrôler l’usage de l’aide à l’Ukraine',
  ],
  'travail-refonte-code-travail': [
    'réécrire le Code du travail',
    'simplifier le Code du travail',
  ],
  'agriculture-controles-importations': [
    'contrôles des importations agricoles',
    'contrôler les importations agricoles',
  ],
  'social-precarite-alimentaire': [
    'accès à une alimentation abordable',
    'produits sains à prix coûtant',
  ],
  'fiscalite-acces-argent-liquide': [
    'protéger les paiements en espèces',
    'protéger l’argent liquide dans la Constitution',
  ],
  'securite-police-et-controle': ['contrôle des inspections de police'],
  'securite-politique-freres-musulmans': [
    'politique envers les Frères musulmans',
  ],
  'sante-organisation-hospitaliere': [
    'réinvestir dans les hôpitaux',
    'recrutements dans les hôpitaux',
  ],
  'education-vie-scolaire': [
    'investir dans les infrastructures scolaires',
    'infrastructures scolaires',
  ],
  'institutions-dialogue-executif-citoyens': [
    'consulter les citoyens sur les décisions du quotidien',
    'consulter les Français sur les décisions qui touchent leur quotidien',
  ],
  'education-violences-protection-etablissements': [
    'sanctionner les auteurs des violences dans les lycées',
    'violences dans les lycées',
  ],
  'fiscalite-objectifs-dette-publique': [
    'réduire la dette publique',
    'stabiliser puis réduire la dette',
  ],
};
// The legal dossiers retain their consultation date. The current question
// can cite a rechecked version of the same campaign passage.
const digitalQuestionVersions: Record<string, string> = {
  'melenchon-droit-constitutionnel-chiffrement-v1':
    'melenchon-droit-constitutionnel-chiffrement-v2',
  'philippe-enseignement-ia-par-niveau-v1':
    'philippe-enseignement-ia-par-niveau-v2',
};
const digitalQuestionVersion = (id: string) =>
  digitalQuestionVersions[id] ?? id;

const definitions: Definition[] = [
  ...positionDivergences.map((t) => ({
    id: t.id,
    title: labels[t.id] ?? t.label,
    theme: t.theme,
    terms: [t.label, searchTerms[t.id]].filter(Boolean).join(' '),
    versions: t.positions.flatMap((p) => p.entries.map((e) => e.version.id)),
    explanations: Object.fromEntries(
      t.positions.flatMap((p) =>
        p.entries.map((e) => [e.version.id, p.label + '. ' + t.context]),
      ),
    ),
    related: { label: 'Carte des positions', href: '/divergences/#' + t.id },
  })),
  ...digitalLawSections.flatMap((section) =>
    section.cases.map((item) => ({
      id: 'numerique-' + item.id,
      title: item.question,
      theme: 'numerique',
      terms: section.title + ' ' + item.label + ' ' + item.context,
      versions: item.changes.map((c) => digitalQuestionVersion(c.versionId)),
      explanations: Object.fromEntries(
        item.changes.map(({ versionId, body }) => [
          digitalQuestionVersion(versionId),
          body,
        ]),
      ),
      relatedByVersion: Object.fromEntries(
        (item.relatedMeasures ?? []).map((id) => [
          digitalQuestionVersion(id),
          'Le dossier juridique cite ce passage en complément.',
        ]),
      ),
      related: { label: 'Droit en vigueur et propositions', href: item.href },
    })),
  ),
  ...additions,
];
export const questionThemes = [
  ...themes.map((t) => ({ id: t.id, label: t.label, icon: t.id })),
  { id: 'agriculture', label: 'Agriculture et alimentation', icon: 'climat' },
  { id: 'numerique', label: 'Numérique', icon: 'chiffrement' },
];

export type QuestionProposalRelation = {
  id: string;
  type: 'question-proposition';
  origin: { id: string; type: 'question'; url: string };
  target: { id: string; type: 'version'; url: string };
  qualification: 'reponse' | 'complement';
  justification: string;
  date: { type: 'observation-version'; value: string };
  statut: 'version-courante' | 'version-depassee';
  versionCitee: string;
  versionCourante: string;
  regleVersion: 'version-citee';
  sources: { id: string; url: string; passage: string }[];
};

const housingProductionReview = {
  previous: 'roussel-campagne-produire-200000-logements-sociaux-par-an-v1',
  current: 'roussel-campagne-produire-200000-logements-sociaux-par-an-v2',
  note: 'La production de deux millions en cinq ans comprend 200 000 logements sociaux par an. La remise sur le marché d’un million de logements inoccupés est un objectif distinct.',
};
const housingSupplyReviews = [
  housingProductionReview,
  {
    previous: 'philippe-construire-quatre-millions-de-logements-en-dix-ans-v1',
    current: 'philippe-construire-quatre-millions-de-logements-en-dix-ans-v2',
    note: 'Au congrès de la FNAIM du 8 décembre, les quatre millions sur dix ans comprennent les constructions neuves et les conversions de bâtiments, notamment de bureaux, sans ventilation annoncée.',
  },
];
const reviewsByQuestion: Record<string, typeof retirementQuestionReviews> = {
  [reviewedRetirementQuestion]: retirementQuestionReviews,
  'logement-offre-bati': housingSupplyReviews,
  'logement-financement-parc-social': [housingProductionReview],
};

export const questions = definitions.map((q) => {
  if (!questionThemes.some((t) => t.id === q.theme))
    throw new Error('Thème inconnu : ' + q.theme);
  const href = '/questions/' + q.id + '/';
  const answers = new Set([...q.versions, ...(additionalAnswers[q.id] ?? [])]);
  const context = new Map(
    Object.entries({
      ...q.relatedByVersion,
      ...scopedComplements[q.id],
      ...coalitionComplements[q.id],
    }),
  );
  for (const versionId of context.keys()) {
    if (answers.has(versionId))
      throw new Error(
        'Version déclarée comme réponse et complément : ' + versionId,
      );
  }
  const reviewed = reviewsByQuestion[q.id] ?? [];
  function relate(
    id: string,
    review?: (typeof retirementQuestionReviews)[number],
    historic = false,
  ) {
    const entry = resolveEntry(id);
    const { measure, version, refs } = entry;
    const current = versionMap.get(measure.id + '-v' + measure.revision);
    if (!current || current.measureId !== version.measureId)
      throw new Error('Version courante introuvable : ' + measure.id);
    const relation: QuestionProposalRelation = {
      id: `question-proposition:${q.id}:${id}`,
      type: 'question-proposition',
      origin: { id: q.id, type: 'question', url: href },
      target: {
        id,
        type: 'version',
        url: `/mesures/${measure.id}/#version-${version.number}`,
      },
      qualification: context.has(id) ? 'complement' : 'reponse',
      justification: historic
        ? (q.explanations?.[review!.current] ?? 'Réponse du dossier.')
        : (review?.note ??
          context.get(id) ??
          q.explanations?.[id] ??
          'Réponse du dossier.'),
      date: { type: 'observation-version', value: version.observedOn },
      statut: id === current.id ? 'version-courante' : 'version-depassee',
      versionCitee: id,
      versionCourante: current.id,
      regleVersion: 'version-citee',
      sources: refs.map(({ source, locator, fragment }) => ({
        id: source.id,
        url: fragment ? source.url.split('#')[0] + '#' + fragment : source.url,
        passage: locator,
      })),
    };
    const productionTarget =
      q.id === 'logement-offre-bati' && review?.current === id;
    return { ...entry, relation, productionTarget };
  }
  const historicalRelations = reviewed.map((review) => {
    const { relation, version } = relate(review.previous, review, true);
    if (
      !answers.has(review.current) ||
      versionMap.get(review.current)?.measureId !== version.measureId
    )
      throw new Error('Relation à relire : ' + review.current);
    return relation;
  });
  const relatedEntries = [...answers, ...context.keys()]
    .map((id) =>
      relate(
        id,
        reviewed.find(({ current }) => current === id),
      ),
    )
    .filter((entry) => !entry.candidate.withdrawnOn)
    .sort(
      (a, b) =>
        candidates.indexOf(a.candidate) - candidates.indexOf(b.candidate) ||
        Number(b.productionTarget) - Number(a.productionTarget) ||
        a.version.snapshot.title.localeCompare(b.version.snapshot.title, 'fr'),
    );
  const entries = relatedEntries.filter(
    ({ relation }) => relation.qualification === 'reponse',
  );
  const complements = relatedEntries.filter(
    ({ relation }) => relation.qualification === 'complement',
  );
  const candidateIds = [...new Set(entries.map((e) => e.candidate.id))];
  const reviews = (examinedDocuments[q.id] ?? [])
    .filter((r) =>
      candidates.some((c) => c.id === r.candidate && !c.withdrawnOn),
    )
    .map((r) => ({
      ...r,
      source: sourceById(r.sourceId),
    }));
  const coverage: Record<string, string> = {};
  const alerts: Record<string, string> = {};
  function recordChecks(candidate: string, sourceIds: string[]) {
    const states = sourceIds.map((s) => latestSourceCheck(s)?.status);
    const notices = [];
    if (states.includes('modifie')) notices.push('Document à relire');
    if (states.includes('bloque') || states.includes('indisponible'))
      notices.push('Accès automatique en échec');
    if (notices.length) alerts[candidate] = notices.join(' · ');
  }
  for (const id of candidateIds) {
    const positions = entries.filter((e) => e.candidate.id === id);
    recordChecks(
      id,
      positions.flatMap((e) => e.refs.map((r) => r.sourceId)),
    );
    const campaign = positions.filter(
      (e) => e.version.snapshot.scope === 'campagne',
    );
    coverage[id] = campaign.some(
      (e) =>
        e.refs.every((r) => !r.source.originalFormat) ||
        e.refs.some(
          ({ source }) =>
            !source.originalFormat &&
            ['campagne', 'parti'].includes(source.kind),
        ),
    )
      ? 'mesure'
      : campaign.length
        ? 'declaration'
        : positions.some((e) => e.version.snapshot.scope === 'orientation')
          ? 'orientation'
          : 'parti';
  }
  for (const r of reviews) {
    if (
      !r.source ||
      !candidates.some((c) => c.id === r.candidate) ||
      r.candidate in coverage
    )
      throw Error('Revue sans source ou contradictoire : ' + q.id);
    coverage[r.candidate] = 'revue';
    recordChecks(r.candidate, [r.sourceId]);
  }
  return {
    ...q,
    entries,
    complements,
    relations: relatedEntries.map(({ relation }) => relation),
    comparisonContext:
      q.id === 'logement-offre-bati'
        ? positionDivergences.find((d) => d.id === q.id)?.context
        : undefined,
    historicalRelations,
    candidateIds,
    reviews,
    coverage,
    alerts,
    href,
  };
});
if (new Set(questions.map((q) => q.id)).size !== questions.length)
  throw new Error('Identifiant de question dupliqué');

type Question = (typeof questions)[number];
const questionsByMeasure = new Map<string, Set<Question>>();
const questionsByVersion = new Map<
  string,
  { measureId: string; questions: Set<Question> }
>();
for (const question of questions) {
  for (const { measure, version } of [
    ...question.entries,
    ...question.complements,
  ]) {
    const measureQuestions =
      questionsByMeasure.get(measure.id) ?? new Set<Question>();
    measureQuestions.add(question);
    questionsByMeasure.set(measure.id, measureQuestions);
    const linked = questionsByVersion.get(version.id) ?? {
      measureId: measure.id,
      questions: new Set<Question>(),
    };
    linked.questions.add(question);
    questionsByVersion.set(version.id, linked);
  }
}

export function questionsForMeasure(id: string) {
  return [...(questionsByMeasure.get(id) ?? [])];
}

export function questionsForMeasureVersion(id: string, versionId: string) {
  const linked = questionsByVersion.get(versionId);
  return linked?.measureId === id ? [...linked.questions] : [];
}
