import { foldAct } from './parliament-search-types';

export const englishParliamentChambers: Record<string, string> = {
  assemblee: 'National Assembly',
  senat: 'Senate',
  'parlement-europeen': 'European Parliament',
};
export const englishActKinds: Record<string, string> = {
  vote: 'Roll-call vote',
  depot: 'Tabled text',
  rapport: 'Report or opinion',
  intervention: 'Speech',
  cosignature: 'Co-signature',
  'mise-au-point': 'Voting clarification or stated intention',
};
export const englishMentions: Record<string, string> = {
  pour: 'For',
  contre: 'Against',
  abstention: 'Abstained',
  'non-votant': 'Did not vote',
  'non-votant-volontaire': 'Chose not to vote',
  'primo-signataire': 'Lead signatory',
  coauteur: 'Co-author',
  signataire: 'Signatory',
  président: 'Chair',
  intervention: 'Speech',
};
export function englishRecordedChoice(vote: string | null) {
  return vote === null ? 'Vote not recorded' : (englishMentions[vote] ?? vote);
}
const englishTerms: Record<number, string> = {
  15: '15th',
  16: '16th',
  17: '17th',
};
export const englishAssemblyTerm = (term: number) =>
  englishTerms[term] ?? String(term);

export const englishVoteDecision: Record<string, string> = {
  adopté: 'Adopted',
  adoptée: 'Adopted',
  rejeté: 'Rejected',
  rejetée: 'Rejected',
};
export const englishArchiveCoverage: Record<string, string> = {
  'seance-examinee':
    'This European Parliament sitting was reviewed. The roll-call lists contain no entries matching these filters.',
  'session-examinee':
    'This Senate session was reviewed. No vote in the register matches these filters.',
  'scrutin-isole':
    'The register covers one vote from this European Parliament sitting.',
  'periode-hors-registre': 'The register does not cover this period.',
  'couverture-partielle':
    'Coverage varies by member, institution and date. A missing entry cannot establish whether a member attended the sitting.',
};

// Match common English archive queries against the terms in the official index.
const terms: Record<string, string[]> = {
  agriculture: ['agricol', 'agriculture'],
  amendment: ['amendement'],
  budget: ['budget', 'loi de finances'],
  climate: ['climat'],
  censure: ['censure'],
  citizenship: ['nationalite', 'citoyen'],
  defence: ['defense'],
  defense: ['defense'],
  employment: ['emploi'],
  energy: ['energie'],
  health: ['sante', 'maladie'],
  housing: ['logement', 'habitat'],
  immigration: ['immigration', 'asile'],
  inheritance: ['succession', 'heritage', 'mutation a titre gratuit'],
  pension: ['retrait', 'pension'],
  pensions: ['retrait', 'pension'],
  privacy: ['vie privee', 'donnees personnelles'],
  reform: ['reforme'],
  retirement: ['retrait'],
  security: ['securite'],
  tax: ['impot', 'fiscal', 'droits'],
  taxation: ['fiscal', 'impot'],
  trade: ['commerce', 'commercial'],
};

export function archiveSearchTerms(query: string, english: boolean) {
  const tokens = foldAct(query).split(' ').filter(Boolean);
  return tokens.map((token) =>
    english && Object.hasOwn(terms, token) ? [token, ...terms[token]] : [token],
  );
}

const documents: Record<string, string> = {
  'Texte soumis au vote': 'Text put to the vote',
  'Point du procès-verbal': 'Item in the minutes',
  'Compte rendu de séance · majorité requise pour la censure':
    'Sitting record · majority required for the motion of no confidence',
};

export function englishParliamentDocument(title: string) {
  if (Object.hasOwn(documents, title)) return documents[title];
  const threshold =
    /^Assemblée nationale · (VTANR5L17V\d+) · syntheseVote\.nbrSuffragesRequis$/u.exec(
      title,
    );
  if (threshold)
    return (
      'National Assembly · ' + threshold[1] + ' · Votes required for a majority'
    );
}

const individualActs = new Map([
  [
    'Motion de censure déposée par Mathilde Panot, Cyrielle Chatelain, Stéphane Peu et 115 députés après le 49.3 sur l’article liminaire et la première partie du PLFSS 2027',
    'Motion of no confidence by Mathilde Panot, Cyrielle Chatelain, Stéphane Peu and 115 MPs after Article 49.3 was invoked on the introductory article and Part One of the 2027 social security budget bill',
  ],
  [
    'Motion de censure déposée par Boris Vallaud et 59 députés après le 49.3 sur l’article liminaire et la première partie du PLFSS 2027',
    'Motion of no confidence by Boris Vallaud and 59 MPs after Article 49.3 was invoked on the introductory article and Part One of the 2027 social security budget bill',
  ],
  [
    'Proposition de résolution visant à garantir un accès continu à l’eau potable dans les territoires ultramarins',
    'Draft resolution to guarantee continuous access to drinking water in France’s overseas territories',
  ],
  [
    'Ensemble du projet de loi de finances pour 2027',
    'Full text of the 2027 budget bill',
  ],
  [
    'Amendement II-31 sur les crédits de la mission Recherche et enseignement supérieur du PLF 2027',
    'Amendment II-31 to the research and higher education appropriations in the 2027 budget bill',
  ],
  [
    'Amendement II-1889 rectifié bis sur les crédits de la mission Recherche et enseignement supérieur du PLF 2027',
    'Amendment II-1889 (second revision) to the research and higher education appropriations in the 2027 budget bill',
  ],
  [
    'Amendement 39 au rapport A8-0319/2017 sur le détachement des travailleurs effectué dans le cadre d’une prestation de services',
    'Amendment 39 to report A8-0319/2017 on the posting of workers in the provision of services',
  ],
  [
    'Ensemble du projet de loi relatif à la protection des données personnelles en nouvelle lecture',
    'Full text of the personal data protection bill (further reading)',
  ],
  [
    'Il conteste la procédure accélérée et le recours aux ordonnances pour réécrire la loi de 1978. Il demande un débat public sur l’utilisation des données personnelles.',
    'Loïc Prud’homme objects to fast-tracking the bill and using government ordinances to rewrite the 1978 law. He calls for a public debate on the use of personal data.',
  ],
  [
    'Il soutient le texte et met en avant la réparation des préjudices par l’action de groupe et la possibilité, pour les présidents de groupe, de saisir la CNIL.',
    'Rémy Rebeyrotte supports the bill. He highlights compensation through group actions and the right of parliamentary group leaders to refer matters to the CNIL, France’s data protection authority.',
  ],
  [
    'Approbation de l’accord économique et commercial global entre l’Union européenne et le Canada (CETA)',
    'Approval of the Comprehensive Economic and Trade Agreement between the European Union and Canada (CETA)',
  ],
  [
    "L'ensemble du projet de loi relatif à la transition énergétique pour la croissance verte (première lecture)",
    'Full text of the bill on the energy transition for green growth (first reading)',
  ],
  [
    'Ensemble du projet de loi garantissant l’avenir et la justice du système de retraites',
    'Full text of the bill to safeguard the pension system’s future and make it fairer',
  ],
]);

export function englishIndividualAct(original: string) {
  return individualActs.get(original);
}
