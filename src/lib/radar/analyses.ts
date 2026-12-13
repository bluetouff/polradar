import { observations, radarCore, methodologyReviewedThrough } from './data';
import { leadScope } from './polls.mjs';
import { explorer } from './explorer-data';
import { pathData } from './path-index';
import { buildAnalysis } from './analysis-index.mjs';
import { candidates, sourceById } from '../data';
import { englishPollCopy } from '../english-poll-labels';
import strength from '../../data/radar-solidite.json';

const withdrawals = radarCore.candidates.flatMap((person) => {
  if (person.status !== 'Candidature retirée') return [];
  const candidate = candidates.find((c) => c.id === person.id);
  if (!candidate) return [];
  const source = sourceById(candidate.statusSource);
  return source.published && source.published <= explorer.asOf
    ? [{ id: person.id, date: source.published, source: person.source }]
    : [];
});
const core = buildAnalysis(explorer, pathData, strength, withdrawals);
const methods = observations.map((r) => ({
  id: r.id,
  method: r.method,
  population: r.population,
  wording: r.question.wording,
  base: r.question.base,
  sample: r.sampleSize,
  registered: r.registeredSample ?? null,
  noIntention: r.noIntention,
  noIntentionNote: r.noIntentionNote ?? null,
}));
for (const entry of [...strength.abstention, ...strength.turnout]) {
  if (methods.find((m) => m.id === entry.id)?.registered !== entry.sample)
    throw Error('Base des inscrits incohérente ' + entry.id);
}
export const analysisIndex = {
  ...core,
  methods: methods.map((m, i) => ({
    ...m,
    ...leadScope(observations[i], methodologyReviewedThrough),
  })),
};
export const englishAnalysisIndex = {
  ...core,
  methods: methods.map((r) => ({
    ...r,
    method: englishPollCopy(r.method, 'methods').text,
    population: englishPollCopy(r.population, 'populations').text,
    wording: englishPollCopy(r.wording, 'questions').text,
    base: englishPollCopy(r.base, 'bases').text,
    original: {
      method: r.method,
      population: r.population,
      wording: r.wording,
      base: r.base,
    },
  })),
};
