import type { APIRoute, GetStaticPaths } from 'astro';
import { englishComparisonArchive } from '../../../lib/english-compare';
import {
  englishCandidates,
  englishComparisonRecords,
  englishPolicy,
  type EnglishTopic,
} from '../../../lib/english';
import { englishQuestionTopics } from '../../../lib/english-questions';

export const getStaticPaths: GetStaticPaths = () =>
  englishQuestionTopics.map((topic) => ({
    params: { topic: topic.slug },
    props: { topic },
  }));

export const GET: APIRoute<{ topic: EnglishTopic }> = ({
  props: { topic },
}) => {
  const rows = Object.fromEntries(
    englishCandidates.map(({ id }) => {
      const measures = englishComparisonRecords(id, topic.id);
      return [
        id,
        {
          count: measures.length,
          excerpts: measures.slice(0, 2).map(englishPolicy),
          archives: englishComparisonArchive(id, topic.id),
        },
      ];
    }),
  );
  return Response.json(rows);
};
