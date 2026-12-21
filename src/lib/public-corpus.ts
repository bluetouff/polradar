import { pollCoverage } from './features.mjs';
import { questionThemes } from './questions';
import { dataset } from './data';
import {
  publicCredit,
  publicMeasure,
  publicVersion,
} from './public-corpus-records';

export function publicCorpus() {
  return {
    ...dataset,
    pollCoverage: pollCoverage(dataset.polls),
    programmeBudgetsUrl: '/api/budgets-programmes.json',
    searchThemes: questionThemes.map(({ id, label }) => ({ id, label })),
    measures: dataset.measures.map(publicMeasure),
    versions: dataset.versions.map(publicVersion),
    engagements: dataset.engagements.map(publicCredit),
  };
}
