import { englishDocumentAuthor } from './english-document-author.mjs';
import { collectiveLabel } from './attribution.mjs';
import { measures, type Measure, type MeasureVersion } from './data';
import { matchesComparisonTheme } from './compare-selection';
import {
  englishDate,
  englishPolicy,
  englishPolicyVersion,
  englishScope,
  englishSource,
  type EnglishPolicy,
} from './english';
import type { EnglishQuestion } from './english-questions';

export type ComparisonPolicy = EnglishPolicy & {
  author?: string;
  supplementary?: boolean;
};

const archive = Map.groupBy(
  measures.filter(({ scope }) => scope === 'archive'),
  ({ candidate }) => candidate,
);

function documentAuthor(record: MeasureVersion['snapshot']) {
  const author = collectiveLabel(record);
  return author ? englishDocumentAuthor(author) : undefined;
}

export function englishComparisonArchive(candidate: string, topic: string) {
  return (archive.get(candidate) ?? [])
    .filter((measure) => matchesComparisonTheme(measure, topic))
    .map((measure) => ({
      ...englishPolicy(measure),
      author: documentAuthor(measure),
    }));
}

function policyAt(measure: Measure, version: MeasureVersion): ComparisonPolicy {
  const copy = englishPolicyVersion(measure, version);
  return {
    ...copy,
    scope: englishScope[version.snapshot.scope],
    href: '/mesures/' + measure.id + '/#version-' + version.number,
    checked: englishDate(version.snapshot.checked),
    sources: version.snapshot.sourceRefs.map((ref) =>
      englishSource(ref.sourceId, ref),
    ),
    author: documentAuthor(version.snapshot),
  };
}

export function englishQuestionComparison({
  original,
  title,
  comparisonContext,
  url,
}: EnglishQuestion) {
  const answers = [...original.entries, ...original.complements].map(
    ({ measure, version, candidate, relation }) => ({
      candidate: candidate.id,
      policy: {
        ...policyAt(measure, version),
        supplementary: relation.qualification === 'complement',
      },
    }),
  );
  return {
    title,
    url,
    context: comparisonContext,
    documented: original.candidateIds.length,
    candidates: Object.fromEntries(
      [...Map.groupBy(answers, ({ candidate }) => candidate)].map(
        ([id, entries]) => [id, entries.map(({ policy }) => policy)],
      ),
    ),
  };
}
