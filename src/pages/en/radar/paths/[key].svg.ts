import type { APIRoute } from 'astro';
import { chartRoutes } from '../../../../lib/radar/path-graphics';
export const getStaticPaths = () => chartRoutes('en');
export const GET: APIRoute = ({ props }) =>
  new Response(props.svg, {
    headers: { 'Content-Type': 'image/svg+xml; charset=utf-8' },
  });
