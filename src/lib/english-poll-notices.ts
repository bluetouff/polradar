import auditCopy from '../data/english-poll-notice-audits.json';

const reviewed: Record<string, { source: string; text: string }> = auditCopy;

export function englishNoticeAudit(id: string, reason: string) {
  const copy = reviewed[id];
  return copy?.source === reason ? copy.text : undefined;
}

export const englishNoticeCoverage: Record<string, string> = {
  integree: 'All scenarios verified',
  hors_series: 'Surveys with a separate scope',
  partielle: 'Scenarios published, coverage under review',
  a_relire: 'Voting intentions awaiting extraction',
  identifiee: 'Survey topic awaiting review',
  non_pertinente: 'Outside voting intentions',
  format: 'File format under review',
  inaccessible: 'Notice unavailable',
};

export const englishNoticeBackfill: Record<string, string> = {
  indisponible: 'Download unavailable',
  format: 'File format under review',
  'lecture-requise': 'PDF received, tables awaiting review',
  importe: 'Scenarios extracted, coverage under review',
};
