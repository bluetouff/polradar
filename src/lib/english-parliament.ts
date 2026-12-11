import { foldAct } from './parliament-search-types';

export const englishParliamentChambers: Record<string, string> = {
  assemblee: 'National Assembly',
  senat: 'Senate',
  'parlement-europeen': 'European Parliament',
};
export const englishActKinds: Record<string, string> = {
  vote: 'Vote',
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
};

export function englishParliamentDocument(title: string) {
  return Object.hasOwn(documents, title) ? documents[title] : undefined;
}
