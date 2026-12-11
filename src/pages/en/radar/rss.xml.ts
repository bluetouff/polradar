import { editionFeed } from '../../../lib/radar/publication';
export const GET = () =>
  new Response(editionFeed('en'), {
    headers: { 'Content-Type': 'application/rss+xml; charset=utf-8' },
  });
