import { attributionLabel } from './attribution.mjs';
import {
  candidateById,
  measureById,
  type Engagement,
  type Measure,
  type MeasureVersion,
} from './data';
import { digitalTopicByMeasure } from './digital-data';
import { measureDiscovery } from './measure-discovery';
import { proposalTracks } from './proposal-data';
import { budgetIdsByMeasure } from './visual-data';
import { voteCases } from './votes-data';

export const publicCredit = <T extends Measure | Engagement>(record: T) => ({
  ...record,
  displayAuthor: attributionLabel(record, candidateById(record.candidate).name),
});

export function publicMeasure(measure: Measure) {
  const discovery = measureDiscovery(measure);
  const digitalTopic = digitalTopicByMeasure.get(measure.id);
  return {
    ...publicCredit(measure),
    ...(digitalTopic ? { digitalTopic } : {}),
    ...(discovery.themes.length ? { secondaryThemes: discovery.themes } : {}),
    ...(discovery.terms.length ? { discoveryTerms: discovery.terms } : {}),
    voteCaseIds: voteCases
      .filter((vote) => vote.measureId === measure.id)
      .map((vote) => vote.id),
    evolutionIds: proposalTracks
      .filter((track) => track.measureIds.includes(measure.id))
      .map((track) => track.id),
    ...(budgetIdsByMeasure.has(measure.id)
      ? { budgetEntryIds: budgetIdsByMeasure.get(measure.id) }
      : {}),
  };
}

export function publicVersion(version: MeasureVersion) {
  return {
    ...version,
    displayAuthor: attributionLabel(
      version.snapshot,
      candidateById(measureById(version.measureId).candidate).name,
    ),
  };
}
