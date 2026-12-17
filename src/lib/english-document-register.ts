import coverageCopy from '../data/english-document-coverage.json';
import additionalSections from '../data/english-section-labels.json';
import sectionCopy from '../data/english-document-sections.json';
import { measures } from './data';
import type { RegisteredDocument } from './document-register';
import { englishPolicy, englishPolicyDetail } from './english';
import { sourceTitle } from './english-source-titles';

const perimeters: Record<string, string> = coverageCopy;
const sectionTitles: Record<string, string> = sectionCopy;
const measureById = new Map(measures.map((measure) => [measure.id, measure]));
const policies = new Map<string, ReturnType<typeof englishPolicy>>();
const details = new Map<string, ReturnType<typeof englishPolicyDetail>>();

export function englishDocumentRecord(id: string) {
  const measure = measureById.get(id)!;
  const policy = policies.get(id) ?? englishPolicy(measure);
  policies.set(id, policy);
  return {
    href: policy.recordHref ?? '/mesures/' + id + '/',
    lang: policy.recordHref ? 'en' : 'fr',
    title: policy.title,
    titleLang: policy.lang,
  };
}

function translatedLocator(id: string, index: number) {
  if (index < 0) return undefined;
  if (!details.has(id))
    details.set(id, englishPolicyDetail(measureById.get(id)!));
  return details.get(id)?.locators[index];
}

export function englishDocumentPassage(
  sourceId: string,
  passage: RegisteredDocument['passages'][number],
) {
  const { measureId, locator, fragment } = passage;
  const measure = measureById.get(measureId)!;
  const index = measure.sourceRefs.findIndex(
    (ref) =>
      ref.sourceId === sourceId &&
      ref.locator === locator &&
      (ref.fragment ?? null) === fragment,
  );
  const translated = translatedLocator(measureId, index);
  return {
    record: englishDocumentRecord(measureId),
    locator: translated ?? locator,
    locatorLang: translated ? 'en' : 'fr',
  };
}

export function englishDocumentSection(
  unit: NonNullable<RegisteredDocument['coverage']>['units'][number],
) {
  const original = unit.title;
  if (Object.hasOwn(sectionTitles, original))
    return { text: sectionTitles[original], lang: 'en' };
  for (const id of unit.measureIds) {
    if (measureById.get(id)?.title === original) {
      const { title, titleLang } = englishDocumentRecord(id);
      if (titleLang === 'en') return { text: title, lang: titleLang };
    }
  }
  const title = sourceTitle(original, 'en');
  const extra: Record<string, string> = additionalSections;
  return title.lang === 'fr' && Object.hasOwn(extra, original)
    ? { text: extra[original], lang: 'en' }
    : title;
}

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
  entretien: 'Interview',
  debat: 'Debate',
  declaration: 'Statement',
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
  'La Force Citoyenne autorise la citation et le partage des textes, chiffrages et fiches sans en modifier le sens et avec mention de france-2027.fr.':
    'La Force Citoyenne allows readers to quote and share its texts, cost estimates and proposals provided they preserve the meaning and credit france-2027.fr.',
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
