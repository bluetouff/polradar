import type { APIRoute, GetStaticPaths } from 'astro';
import {
  englishCandidates,
  englishPolicySelection,
  englishTopics,
  type EnglishTopic,
} from '../../../lib/english';

export const getStaticPaths: GetStaticPaths = () =>
  englishTopics.map((topic) => ({
    params: { topic: topic.slug },
    props: { topic },
  }));

export const GET: APIRoute<{ topic: EnglishTopic }> = ({
  props: { topic },
}) => {
  const rows = Object.fromEntries(
    englishCandidates.map(({ id }) => [
      id,
      englishPolicySelection(id, topic.id, true),
    ]),
  );
  return Response.json(rows);
};
