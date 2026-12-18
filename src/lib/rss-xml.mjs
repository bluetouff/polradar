import { Buffer } from 'node:buffer';
import { escapeXml } from './escape-html.mjs';
import { publication } from './publication.mjs';

export const rssPageBytes = 512 * 1024;
const site = new URL(publication.url).origin;

// Use the escaped UTF-8 bytes that subscribers actually receive.
function itemXml(item, includeCivilDates) {
  // A publication day alone does not establish a time.
  const date = item.timestamp
    ? `<pubDate>${new Date(item.timestamp).toUTCString()}</pubDate>`
    : includeCivilDates
      ? `<dc:date>${escapeXml(item.day)}</dc:date>`
      : '';
  return `<item><title>${escapeXml(item.title)}</title><link>${escapeXml(item.url)}</link><guid>${escapeXml(item.guid)}</guid><description>${escapeXml(item.description)}</description>${date}</item>`;
}

export function rssDocuments(
  items,
  title,
  page,
  description,
  language,
  paginate = false,
  includeCivilDates = false,
) {
  const built = new Date().toUTCString();
  const base = site + (language === 'en' ? '/en' : '');
  function link(rel, number) {
    const path = number === 1 ? '/rss.xml' : `/rss/pages/${number}.xml`;
    return `<atom:link rel="${rel}" type="application/rss+xml" href="${base}${path}"/>`;
  }
  function document(body, number, more) {
    const namespace =
      (paginate ? ' xmlns:atom="http://www.w3.org/2005/Atom"' : '') +
      (includeCivilDates ? ' xmlns:dc="http://purl.org/dc/elements/1.1/"' : '');
    const links = paginate
      ? link('self', number) +
        (number > 1 ? link('previous', number - 1) : '') +
        (more ? link('next', number + 1) : '')
      : '';
    return `<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"${namespace}><channel><title>${escapeXml(title)}</title><link>${site}${escapeXml(page)}</link><description>${escapeXml(description)}</description><language>${language}</language><lastBuildDate>${built}</lastBuildDate>${links}${body}</channel></rss>`;
  }

  items.sort(
    (a, b) =>
      b.day.localeCompare(a.day) ||
      (b.timestamp || '').localeCompare(a.timestamp || ''),
  );
  if (!paginate)
    return [
      document(
        items.map((item) => itemXml(item, includeCivilDates)).join(''),
        1,
        false,
      ),
    ];

  const pages = [];
  // Reserve room for the navigation links before appending whole items.
  const capacity = () =>
    rssPageBytes - Buffer.byteLength(document('', pages.length + 1, true));
  let remaining = capacity();
  let body = '';
  for (const item of items) {
    const xml = itemXml(item, includeCivilDates);
    const bytes = Buffer.byteLength(xml);
    if (bytes > remaining && body) {
      pages.push(document(body, pages.length + 1, true));
      body = '';
      remaining = capacity();
    }
    if (bytes > remaining)
      throw new Error('Une entrée dépasse la taille maximale d’une page RSS.');
    body += xml;
    remaining -= bytes;
  }
  pages.push(document(body, pages.length + 1, false));
  return pages;
}
