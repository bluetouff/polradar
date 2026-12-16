import type { APIRoute } from 'astro';
import { citations } from '../../../../lib/radar/citations-data';
import { actualisation } from '../../../../lib/questions-suivies/presse';

export const getStaticPaths = () =>
  citations.flatMap((c) => {
    const current = actualisation(c);
    return current
      ? [{ params: { ref: c.ref }, props: { svg: current.graphic.svg } }]
      : [];
  });
export const GET: APIRoute = ({ props }) =>
  new Response(props.svg, {
    headers: { 'Content-Type': 'image/svg+xml; charset=utf-8' },
  });
