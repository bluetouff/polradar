import type { APIRoute } from 'astro';
import logo from '../../../public/marque/polradar.svg?raw';

// Keep the source logo free of styles for standalone Studio exports.
export const GET: APIRoute = () =>
  new Response(
    logo
      .replace('color="#193744"', 'color="#fafafa"')
      .replace('fill="#8d3934"', 'fill="#ff666b"')
      .replace('stroke="#10b6df"', 'stroke="#ff666b"')
      .replace('stroke="#d8dad2"', 'stroke="#555"'),
    { headers: { 'Content-Type': 'image/svg+xml; charset=utf-8' } },
  );
