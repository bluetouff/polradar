import type { APIRoute, GetStaticPaths } from 'astro';
import { editionId } from '../../../lib/chart-publication';
import { studioEmbedEditions } from '../../../lib/studio';

export const getStaticPaths = (() =>
  [...studioEmbedEditions.values()].flatMap(({ original, frozen }) =>
    [original, frozen].map((graphic) => ({
      params: { empreinte: editionId(graphic) },
      props: { svg: graphic.svg },
    })),
  )) satisfies GetStaticPaths;

export const GET: APIRoute = ({ props }) =>
  new Response(props.svg, {
    headers: { 'Content-Type': 'image/svg+xml; charset=utf-8' },
  });
