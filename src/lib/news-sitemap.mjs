import { publication } from './publication.mjs';
import { escapeXml } from './escape-html.mjs';

export function newsSitemap(articles, today) {
  const previousDay = new Date(Date.parse(today + 'T12:00:00Z') - 86400000)
    .toISOString()
    .slice(0, 10);
  const items = articles
    .filter((a) => a.day === today || a.day === previousDay)
    .sort((a, b) => b.day.localeCompare(a.day) || a.path.localeCompare(b.path));
  const locations = new Set();
  for (const article of items) {
    const url = new URL(article.path, publication.url);
    if (
      url.origin !== new URL(publication.url).origin ||
      url.search ||
      url.hash ||
      !/^\/(?:breves|dossiers|en\/(?:briefs|explainers))\/[^/]+\/$/.test(
        url.pathname,
      )
    ) {
      throw new Error(
        `URL éditoriale invalide dans le sitemap Actualités : ${article.path}`,
      );
    }
    if (locations.has(url.href)) {
      throw new Error(
        `URL dupliquée dans le sitemap Actualités : ${article.path}`,
      );
    }
    locations.add(url.href);
  }
  if (items.length > 1000)
    throw new Error('Le sitemap Actualités dépasse 1 000 entrées.');
  return (
    '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:news="http://www.google.com/schemas/sitemap-news/0.9">' +
    items
      .map(
        (a) =>
          '<url><loc>' +
          escapeXml(new URL(a.path, publication.url).href) +
          '</loc><news:news><news:publication><news:name>' +
          escapeXml(publication.name) +
          '</news:name><news:language>' +
          (a.language === 'en' ? 'en' : 'fr') +
          '</news:language></news:publication><news:publication_date>' +
          a.day +
          '</news:publication_date><news:title>' +
          escapeXml(a.title) +
          '</news:title></news:news></url>',
      )
      .join('') +
    '</urlset>\n'
  );
}
