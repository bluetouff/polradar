import type { APIRoute, GetStaticPaths } from 'astro';
import { rssPagePaths, rssResponse } from '../../../../lib/rss';
export const getStaticPaths = (() =>
  rssPagePaths('en')) satisfies GetStaticPaths;
export const GET: APIRoute<{ xml: string }> = ({ props }) =>
  rssResponse(props.xml);
