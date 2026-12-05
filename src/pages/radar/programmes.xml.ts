import { documentaryChanges } from '../../lib/radar/data';
import { escapeXml } from '../../lib/escape-html.mjs';
export function GET() {
  const items = documentaryChanges.map(
    (item) =>
      '<item><title>' +
      escapeXml(item.title) +
      '</title><link>https://polradar.fr' +
      escapeXml(item.url) +
      '</link><guid isPermaLink="false">polradar:programme:' +
      escapeXml(item.id) +
      '</guid><description>Document daté du ' +
      escapeXml(item.date) +
      '.</description></item>',
  );
  return new Response(
    '<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel>' +
      '<title>Évolutions documentées des programmes · Polradar</title>' +
      '<link>https://polradar.fr/radar/#modifications</link>' +
      '<description>Rapprochements relus de deux documents programmatiques.</description>' +
      items.join('') +
      '</channel></rss>',
    { headers: { 'Content-Type': 'application/rss+xml; charset=utf-8' } },
  );
}
