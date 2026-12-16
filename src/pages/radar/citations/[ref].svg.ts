import type { APIRoute } from 'astro';
import { citations } from '../../../lib/radar/citations-data';
import { pressKit } from '../../../lib/questions-suivies/presse';
export const getStaticPaths = () =>
  citations.flatMap((c) => {
    const kit = pressKit(c);
    return kit
      ? [{ params: { ref: c.ref }, props: { svg: kit.graphic.svg } }]
      : [];
  });
export const GET: APIRoute = ({ props }) =>
  new Response(props.svg, {
    headers: { 'Content-Type': 'image/svg+xml; charset=utf-8' },
  });
