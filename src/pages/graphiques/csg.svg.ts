import type { APIRoute } from 'astro';
import { salaryGraphic } from '../../lib/csg-paie.mjs';
import { creditStudioGraphic } from '../../lib/studio-rights';
export const GET: APIRoute = () =>
  new Response(creditStudioGraphic(salaryGraphic(), 'fiscalite').svg, {
    headers: { 'Content-Type': 'image/svg+xml; charset=utf-8' },
  });
