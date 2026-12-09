import type { APIRoute, GetStaticPaths } from 'astro';
import {
  englishPolicyGroups,
  englishPolicyList,
} from '../../../../lib/english';

export const getStaticPaths: GetStaticPaths = () =>
  englishPolicyGroups().map(({ candidate, topic }) => ({
    params: { topic: topic.slug, candidate: candidate.id },
    props: { candidate: candidate.id, topic: topic.id },
  }));

export const GET: APIRoute<{ candidate: string; topic: string }> = ({
  props: { candidate, topic },
}) => Response.json(englishPolicyList(candidate, topic));
