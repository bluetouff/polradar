import { createHash } from 'node:crypto';
import copy from '../data/documentary-english.json';
import canonical from '../data/indicateurs-documentaires.json';
import tracks from '../data/proposal-evolution.json';
import {
  documentaryEvolution,
  documentaryRepers,
} from './documentary-indicators';
import { englishDate, englishPolicyPresentations } from './english';
import { englishQuestionPresentations } from './english-questions';
import { englishRetirementLaw } from './retirement-law-english';
import {
  englishEvolutionPath,
  englishMethodPath,
  englishRetirementPath,
} from './english-evidence-links.mjs';
import { sourceCommit } from '../../scripts/release-revision.mjs';

export const englishEvidenceVersion = 1;
const fingerprint = (value: unknown) =>
  createHash('sha256').update(JSON.stringify(value)).digest('hex');
const checkedCopy = <T extends { from: string }>(
  translations: Record<string, T>,
  id: string,
  reviewed: unknown,
) => {
  const translation = translations[id];
  if (!translation || translation.from !== fingerprint(reviewed))
    throw Error('Review the English translation for ' + id);
  return translation;
};
if (copy.version !== englishEvidenceVersion)
  throw Error('Unknown English evidence version');

export const retirementFacets = {
  age: [
    'Retirement age',
    'The text specifies an age or says what would happen to the statutory retirement age.',
  ],
  duree: [
    'Contribution period',
    'The text specifies a threshold for retirement or for claiming a pension.',
  ],
  acces: [
    'Eligibility',
    'The text spells out a workable eligibility condition or an exception.',
  ],
  pension: [
    'Pension adjustments',
    'The text explains how departing from those conditions affects the pension.',
  ],
  calendrier: [
    'Timing',
    'The text gives an effective date or a timeframe for the transition.',
  ],
};
export const facetStates = {
  D: 'Documented',
  M: 'Missing from the sources reviewed',
  R: 'Review pending',
  C: 'Conflicting sources',
  N: 'Not applicable',
  U: 'Applicability unclear',
};
const transitionStates = {
  evolution: 'Substantive change',
  retrait: 'Explicit withdrawal',
  precision: 'Further detail',
  maintien: 'Condition retained',
  'mise-a-jour-documentaire': 'Source record updated',
  'non-comparable': 'Cannot be compared',
  'a-relire': 'Review pending',
};
const dateTypes = {
  depot: 'Filed',
  publication: 'Published',
  'mise-a-jour': 'Updated',
  edition: 'Campaign edition',
  consultation: 'Accessed',
};

function editionDate(date: { value: string; kind: string }) {
  const { value, kind } = date;
  const label = dateTypes[kind as keyof typeof dateTypes];
  if (!label) throw Error('Unknown evidence date type ' + kind);
  const formatted =
    value.length === 4
      ? value
      : value.length === 7
        ? new Intl.DateTimeFormat('en-GB', {
            year: 'numeric',
            month: 'long',
            timeZone: 'UTC',
          }).format(new Date(value + '-01'))
        : englishDate(value);
  return { value, kind, label, formatted };
}

export const retirementLimits =
  'These counts describe what the cited campaign documents specify. They do not estimate pension outcomes or assess whether a reform could be implemented.';

export const englishRetirement = documentaryRepers.map((item) => {
  const versionId = item.references.version;
  const raw = canonical.repers.find(({ version }) => version === versionId);
  const translation = checkedCopy(copy.retirement, versionId, raw?.facets);
  const { numerator, denominator } = item;
  return {
    id: item.id,
    versionId,
    author: item.references.author,
    candidate: item.filters.candidate,
    originalUrl: item.references.urlVersion,
    url: englishRetirementPath + '#' + item.filters.candidate,
    value: item.value,
    numerator,
    denominator,
    categories: item.categories,
    summary:
      denominator === null
        ? 'Coverage is still under review.'
        : `${numerator} of ${denominator} applicable criteria documented.`,
    limits: retirementLimits,
    dates: item.dates,
    method: { ...item.method, url: englishMethodPath + '#pension-criteria' },
    conditions: item.repers.map(({ id, state, sources }) => {
      const [label, criterion] = retirementFacets[id];
      const text = translation.facets[id];
      if (!text)
        throw Error('Missing English translation for ' + versionId + '/' + id);
      return {
        id,
        label,
        criterion,
        state,
        stateLabel: facetStates[state],
        text,
        sources,
      };
    }),
  };
});

const states = new Map(tracks.states.map((state) => [state.id, state]));
const rawEvents = new Map(
  canonical.evolution.transitions.map((row) => [row.id, row]),
);
const events = documentaryEvolution.events.map((event) => {
  const raw = rawEvents.get(event.id);
  const translation = checkedCopy(copy.evolution, event.id, [
    raw,
    states.get(event.before.id),
    states.get(event.after.id),
  ]);
  const { author, title, facet, note } = translation;
  return {
    id: event.id,
    kind: event.kind,
    kindLabel: transitionStates[event.kind],
    track: event.track,
    inWindow: event.inWindow,
    author,
    title,
    facet,
    note,
    delta: event.delta,
    originalUrl: event.url,
    before: {
      id: event.before.id,
      date: editionDate(event.before.date),
      text: translation.before,
      source: event.before.source,
    },
    after: {
      id: event.after.id,
      date: editionDate(event.after.date),
      text: translation.after,
      source: event.after.source,
    },
  };
});
const { id, window, categories, value, cohort, dates, method, url } =
  documentaryEvolution;
export const englishEvolution = {
  id,
  window,
  categories,
  value,
  dates,
  method: { ...method, url: englishMethodPath + '#documentary-changes' },
  originalUrl: url,
  url: englishEvolutionPath,
  cohort: cohort.tracks.map((track) => ({
    ...track,
    title:
      events.find(({ track: id }) => id === track.id)?.title ?? track.title,
  })),
  events,
};

export function englishEvidencePublication() {
  return {
    version: englishEvidenceVersion,
    language: 'en',
    sourceCommit,
    retirement: englishRetirement,
    retirementLaw: englishRetirementLaw,
    evolution: englishEvolution,
    policies: englishPolicyPresentations(),
    questions: englishQuestionPresentations(),
  };
}
