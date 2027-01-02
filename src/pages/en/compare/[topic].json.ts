import type { APIRoute, GetStaticPaths } from 'astro';
import { englishComparisonArchive } from '../../../lib/english-compare';
import {
  englishCandidates,
  englishComparisonRecords,
  englishPolicy,
  type EnglishTopic,
} from '../../../lib/english';
import { englishQuestionTopics } from '../../../lib/english-questions';
import { measurePreviews } from '../../../lib/measure-previews';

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
      // Include only chart-backed policies beyond the initial two excerpts.
      const additionalCharts = measures
        .slice(2)
        .filter((measure) => measurePreviews.has('mesure-' + measure.id))
        .map(englishPolicy);
      return [
        id,
        {
          count: measures.length,
          excerpts: measures.slice(0, 2).map(englishPolicy),
          additionalCharts: additionalCharts.length
            ? additionalCharts
            : undefined,
          archives: englishComparisonArchive(id, topic.id),
        },
      ];
    }),
  );
  return Response.json(rows);
};
