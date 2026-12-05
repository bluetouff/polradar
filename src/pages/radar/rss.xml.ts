import { editionFeed } from '../../lib/radar/publication';
export const GET = () =>
  new Response(editionFeed(), {
    headers: { 'Content-Type': 'application/rss+xml; charset=utf-8' },
  });
