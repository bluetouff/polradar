import type { APIRoute, GetStaticPaths } from 'astro';
import {
  englishCandidates,
  englishComparisonRecords,
  englishPolicy,
} from '../../../../lib/english';
import { englishQuestionTopics } from '../../../../lib/english-questions';

export const getStaticPaths: GetStaticPaths = () =>
  englishQuestionTopics.flatMap((topic) =>
    englishCandidates
      .filter(({ id }) => englishComparisonRecords(id, topic.id).length > 0)
      .map((candidate) => ({
        params: { topic: topic.slug, candidate: candidate.id },
        props: { candidate: candidate.id, topic: topic.id },
      })),
  );

export const GET: APIRoute<{ candidate: string; topic: string }> = ({
  props: { candidate, topic },
}) =>
  Response.json(englishComparisonRecords(candidate, topic).map(englishPolicy));
