import type { APIRoute } from 'astro';
import logo from '../../../public/marque/polradar.svg?raw';

export const GET: APIRoute = () =>
  new Response(
    logo
      .replace('color="#193744"', 'color="#f5f8f9"')
      .replace('fill="#8d3934"', 'fill="#f5f8f9"'),
    { headers: { 'Content-Type': 'image/svg+xml; charset=utf-8' } },
  );
