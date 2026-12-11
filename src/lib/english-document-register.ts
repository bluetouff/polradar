import coverageCopy from '../data/english-document-coverage.json';

const perimeters: Record<string, string> = coverageCopy;

const types: Record<string, string> = {
  Communiqué: 'Press release',
  'Lettre ouverte': 'Open letter',
  Discours: 'Speech',
  'Livret du programme': 'Programme booklet',
  'Chapitre de programme': 'Programme chapter',
  'Projet de parti': 'Party proposal',
  'Contre-budget': 'Alternative budget',
  Programme: 'Programme',
  'Programme synthétique': 'Programme summary',
  'Page du programme': 'Programme page',
  'Livret thématique': 'Thematic booklet',
  Entretien: 'Interview',
  'Livre blanc': 'White paper',
  'Livret de campagne · PDF': 'Campaign booklet (PDF)',
  Pétition: 'Petition',
  'Discours de campagne · Transcription': 'Campaign speech transcript',
  'Réponses de la candidate à la presse': 'Candidate’s answers to the press',
  'Charte du programme · PDF': 'Programme charter (PDF)',
  'Annexe de la charte économique · PDF': 'Economic charter appendix (PDF)',
  'Plan de campagne': 'Campaign plan',
  'Brochure de campagne': 'Campaign brochure',
  'Transcription de déclaration': 'Statement transcript',
  'Entretien filmé': 'Video interview',
  'Cahier thématique': 'Policy booklet',
  'Chapitre du programme': 'Programme chapter',
  'Discours retranscrit': 'Speech transcript',
  'Grand oral': 'Public policy Q&A',
  'Programme ou document de campagne': 'Programme or campaign document',
  'Simulateur de campagne et présentation des engagements':
    'Campaign calculator and description of commitments',
  'Compte rendu d’entretien': 'Interview report',
  'Plan thématique': 'Sector plan',
  'Index des publications de campagne': 'Campaign publication index',
  'Tract de campagne au format PDF': 'Campaign leaflet (PDF)',
  'Présentation du mouvement': 'About the movement',
  'Sommaire du projet constitutionnel': 'Constitutional proposal contents',
  'Journal des versions': 'Version log',
  Manifeste: 'Manifesto',
  'Projet de transition ouvert aux amendements':
    'Draft transition plan open to amendments',
  'Volet du projet provisoire': 'Section of the draft plan',
  'Dossier de presse': 'Press pack',
  'Catalogue de questions ouvertes': 'List of open questions',
  'Présentation de campagne': 'Campaign introduction',
  'Projet constitutionnel': 'Constitutional proposal',
  'Manifeste illustré · PDF': 'Illustrated manifesto (PDF)',
  'Communiqué de campagne': 'Campaign press release',
  'Présentation du mouvement citoyen': 'About the citizens’ movement',
  'Questionnaire · réponses écrites du candidat':
    'Questionnaire with the candidate’s written answers',
  'Déclaration de candidature · vidéo et transcription':
    'Candidacy announcement with video and transcript',
  'Feuille de route du projet': 'Project roadmap',
  'Projet de protocole d’accord': 'Draft memorandum of understanding',
  'Programme de campagne': 'Campaign programme',
  'Essai politique': 'Political essay',
  'Extrait d’essai politique': 'Excerpt from a political essay',
  'Tribune cosignée': 'Joint opinion piece',
};

const reuse: Record<string, string> = {
  'Équinoxe réserve les droits sur les contenus de son site.':
    'Équinoxe reserves the rights to the content on its website.',
  'Le site de campagne réserve les droits sur son contenu.':
    'The campaign website reserves the rights to its content.',
  'Les auteurs ont autorisé Trajectoire à diffuser le livre blanc sur son site.':
    'The authors allowed Trajectoire to publish the white paper on its website.',
};
const units: Record<string, [string, string]> = {
  étape: ['step', 'steps'],
  demande: ['request', 'requests'],
  mesure: ['measure', 'measures'],
  'proposition phare': ['flagship proposal', 'flagship proposals'],
  section: ['section', 'sections'],
  passage: ['passage', 'passages'],
  chapitre: ['chapter', 'chapters'],
  rubrique: ['section', 'sections'],
  publication: ['publication', 'publications'],
  chantier: ['workstream', 'workstreams'],
  titre: ['part', 'parts'],
  volet: ['strand', 'strands'],
  entrée: ['entry', 'entries'],
  thème: ['topic', 'topics'],
  page: ['page', 'pages'],
  partie: ['part', 'parts'],
  point: ['item', 'items'],
};
export function englishDocumentType(value: string) {
  return Object.hasOwn(types, value) ? types[value] : value;
}
export function englishDocumentReuse(value: string) {
  return Object.hasOwn(reuse, value) ? reuse[value] : value;
}
export function englishCoverageUnit(unit: string, total: number) {
  return (Object.hasOwn(units, unit) ? units[unit] : units.point)[
    total === 1 ? 0 : 1
  ];
}

export function englishCoveragePerimeter(original: string) {
  return Object.hasOwn(perimeters, original)
    ? { text: perimeters[original], lang: 'en' as const }
    : { text: original, lang: 'fr' as const };
}
