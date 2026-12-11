import type { APIRoute, GetStaticPaths } from 'astro';
import { englishTopics, type EnglishTopic } from '../../../../lib/english';
import { englishRss } from '../../../../lib/rss';
export const getStaticPaths = (() =>
  englishTopics.map((topic) => ({
    params: { id: topic.id },
    props: { topic },
  }))) satisfies GetStaticPaths;
export const GET: APIRoute<{ topic: EnglishTopic }> = ({ props: { topic } }) =>
  englishRss('Polradar · ' + topic.label, { theme: topic.id });
