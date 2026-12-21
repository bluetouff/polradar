import type { APIRoute } from 'astro';
import { publicCorpus } from '../../lib/public-corpus';

export const GET: APIRoute = () =>
  new Response(JSON.stringify(publicCorpus()), {
    headers: { 'Content-Type': 'application/json;charset=utf-8' },
  });
