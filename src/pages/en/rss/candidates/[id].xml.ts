import type { APIRoute, GetStaticPaths } from 'astro';
import { candidates } from '../../../../lib/data';
import { englishRss } from '../../../../lib/rss';
export const getStaticPaths = (() =>
  candidates.map((candidate) => ({
    params: { id: candidate.id },
    props: { candidate },
  }))) satisfies GetStaticPaths;
export const GET: APIRoute<{ candidate: (typeof candidates)[number] }> = ({
  props: { candidate },
}) => englishRss('Polradar · ' + candidate.name, { candidate: candidate.id });
