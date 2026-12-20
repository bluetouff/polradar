import rows from '../data/legislative-votes.json';
import ceta from '../data/parlement/ceta-2017.json';
import {
  legislativeVotesSchema,
  withArchivedEuropeanPositions,
  validateLegislativeReferences,
} from './legislative-votes.mjs';
import { dataset } from './data';

export const legislativeVotes = legislativeVotesSchema.parse(
  withArchivedEuropeanPositions(rows, ceta),
);
export const cetaArchive = ceta;
export const contextualBallots = legislativeVotes.ballots.filter(
  (ballot) => ballot.contextOnly && !ballot.positions.length,
);
export const relatedProposalsByBallot = new Map(
  legislativeVotes.ballots.flatMap((ballot) =>
    ballot.relatedProposals?.length
      ? [
          [
            ballot.id,
            ballot.relatedProposals.map(({ versionId, context }) => ({
              version: dataset.versions.find(({ id }) => id === versionId)!,
              context,
            })),
          ] as const,
        ]
      : [],
  ),
);
const measuresById = new Map(
  dataset.measures.map((measure) => [measure.id, measure]),
);
export function ballotThemes(ballotId: string) {
  return (relatedProposalsByBallot.get(ballotId) ?? []).map(
    ({ version }) => measuresById.get(version.measureId)!.theme,
  );
}
export function contextualBallotPath(id: string) {
  return `/votes/#scrutin-${id}`;
}
export function historicReceipt(id: string, candidate: string) {
  if (id !== ceta.ballotId) return null;
  return ceta.positions.find((p) => p.candidate === candidate) ?? null;
}

const errors = validateLegislativeReferences(legislativeVotes, dataset);
if (errors.length) throw new Error(errors.join('\n'));
export const readingSources = new Map(
  legislativeVotes.readingSources.map((s) => [s.ballotId, s]),
);
export const voteCases = legislativeVotes.cases.map((record) => ({
  ...record,
  candidateRecord: dataset.candidates.find((c) => c.id === record.candidate)!,
  measure: dataset.measures.find((m) => m.id === record.measureId)!,
  version: dataset.versions.find((v) => v.id === record.versionId)!,
  ballots: record.links
    .map((link) => {
      const ballot = legislativeVotes.ballots.find(
        (b) => b.id === link.ballotId,
      )!;
      return {
        ...ballot,
        rollCall: readingSources.get(ballot.id) ?? ballot.source,
        link,
        position: ballot.positions.find(
          (p) => p.candidate === record.candidate,
        )!,
      };
    })
    .sort((a, b) => a.date.localeCompare(b.date)),
}));

// A recorded vote can exist without a contemporary proposal on the same object.
const linked = new Set(
  voteCases.flatMap((v) => v.ballots.map((b) => b.id + '/' + v.candidate)),
);
export const independentVotes = legislativeVotes.ballots.flatMap((b) =>
  b.positions
    .filter((p) => !linked.has(b.id + '/' + p.candidate))
    .map((p) => {
      const archive = historicReceipt(b.id, p.candidate);
      return {
        ballot: b,
        position: p,
        candidate: dataset.candidates.find((c) => c.id === p.candidate)!,
        id: b.id + '--' + p.candidate,
        source: archive
          ? { ...b.source, locator: archive.locator }
          : (readingSources.get(b.id) ?? b.source),
        archive,
      };
    }),
);

export const independentGroups = legislativeVotes.ballots.flatMap((ballot) => {
  const records = independentVotes.filter((v) => v.ballot.id === ballot.id);
  return records.length || !ballot.positions.length
    ? [{ ballot, records, proposals: relatedProposalsByBallot.get(ballot.id) }]
    : [];
});
