import { createHash } from 'node:crypto';
import translations from '../data/english-votes.json';
import { independentVotes, legislativeVotes, voteCases } from './votes-data';

export const englishChambers = {
  assemblee: 'National Assembly',
  senat: 'Senate',
  'parlement-europeen': 'European Parliament',
} as const;

export const englishVoteKinds = {
  declaration: 'Government statement',
  article: 'Article',
  amendement: 'Amendment',
  ensemble: 'Whole text',
  'motion-rejet': 'Motion to reject',
  'motion-censure': 'Motion of no confidence',
} as const;

export const englishVoteChoices = {
  pour: 'For',
  contre: 'Against',
  abstention: 'Abstained',
  'non-votant': 'Recorded as not voting',
} as const;

const digest = (value: unknown) =>
  createHash('sha256').update(JSON.stringify(value)).digest('hex');
type CaseText = {
  from: string;
  title: string;
  note: string;
  links: Record<string, string>;
};
type BallotText = {
  from: string;
  title: string;
  context: string;
  correction?: string;
};
const caseText: Record<string, CaseText> = translations.cases;
const ballotText: Record<string, BallotText> = translations.ballots;

export const englishVoteCasePath = (id: string) => '/en/votes/' + id + '/';

export const englishVoteCases = voteCases.flatMap((record) => {
  const copy = caseText[record.id];
  const from = digest([
    record.title,
    record.note,
    record.links.map(({ ballotId, relation, context }) => [
      ballotId,
      relation,
      context,
    ]),
  ]);
  if (copy?.from !== from) return [];
  return [{ ...record, copy, href: englishVoteCasePath(record.id) }];
});

export type EnglishBallot = (typeof legislativeVotes.ballots)[number];

export function englishBallot(ballot: EnglishBallot) {
  const copy = ballotText[ballot.id];
  if (
    copy?.from !==
    digest([ballot.shortTitle, ballot.context, ballot.rectification])
  ) {
    return {
      title: ballot.shortTitle,
      context: ballot.context,
      correction: ballot.rectification,
      language: 'fr',
    } as const;
  }
  return { ...copy, language: 'en' } as const;
}

export const englishBallotRegister = legislativeVotes.ballots
  .map((ballot) => ({
    ballot,
    copy: englishBallot(ballot),
    cases: englishVoteCases.filter(({ ballots }) =>
      ballots.some(({ id }) => id === ballot.id),
    ),
    independent: independentVotes.filter(
      ({ ballot: original }) => original.id === ballot.id,
    ),
  }))
  .sort(
    (a, b) =>
      b.ballot.date.localeCompare(a.ballot.date) ||
      a.ballot.id.localeCompare(b.ballot.id),
  );
