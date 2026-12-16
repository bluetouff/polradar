import { meta } from '../../../lib/data';
import { fluxSemaines } from '../../../lib/questions-suivies/semaine.mjs';
import { semaines } from '../../../lib/questions-suivies/semaines';

export const GET = () =>
  new Response(fluxSemaines(semaines, meta.site), {
    headers: { 'Content-Type': 'application/rss+xml; charset=utf-8' },
  });
