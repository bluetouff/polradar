import { attributionLabel } from './attribution.mjs';
import { campaignBriefs } from './briefs';
import { escapeXml } from './escape-html.mjs';
import { getCollection } from 'astro:content';
import { englishDate, englishPolicyVersion, englishTopics } from './english';
import { englishBriefPresentations } from './english-briefs';
import { englishExplainerPresentations } from './english-articles';
import {
  englishVersionKinds,
  policyRevisionNote,
} from './english-policy-history';
import {
  versions,
  measures,
  candidateById,
  themeById,
  formatDate,
  measureById,
} from './data';
interface FeedItem {
  title: string;
  url: string;
  guid: string;
  description: string;
  day: string;
  timestamp: string | null;
}
type FeedFilter = { candidate?: string; theme?: string; briefsOnly?: boolean };
export async function rss(title: string, filter?: FeedFilter) {
  const kind: Record<string, string> = {
    import: 'Fiche intégrée',
    enrichissement: 'Fiche précisée',
    correction: 'Correction',
    programme: 'Programme modifié',
  };
  const items: FeedItem[] = (filter?.briefsOnly ? [] : versions)
    .filter((version) => {
      const measure = measures.find(
        (measure) => measure.id === version.measureId,
      )!;
      return (
        (!filter?.candidate || measure.candidate === filter.candidate) &&
        (!filter?.theme || measure.theme === filter.theme)
      );
    })
    .map((version) => {
      const measure = measures.find(
        (measure) => measure.id === version.measureId,
      )!;
      return {
        title: `${kind[version.kind]} · ${attributionLabel(version.snapshot, candidateById(measure.candidate).name)} · ${version.snapshot.title}`,
        url: `https://polradar.fr/historique/?mesure=${measure.id}&apres=${version.number}`,
        guid: `https://polradar.fr/mesures/${measure.id}/#version-${version.number}`,
        description: `${version.summary}\n${version.snapshot.description}\n${themeById(measure.theme).label} · date de suivi : ${formatDate(version.observedOn)}`,
        day: version.observedOn,
        timestamp: version.recordedAt,
      };
    });
  if (!filter?.theme) {
    for (const { article, event, href } of await campaignBriefs()) {
      if (filter?.candidate && !event.candidates.includes(filter.candidate))
        continue;
      const url = new URL(href, 'https://polradar.fr').href;
      items.push({
        title: article.data.title,
        description: [
          article.data.description,
          event.candidates.map((id) => candidateById(id).name).join(' · '),
        ]
          .filter(Boolean)
          .join('\n'),
        url,
        guid: url,
        day: article.data.published,
        timestamp: null,
      });
    }
  }
  const articles = filter?.briefsOnly
    ? []
    : await getCollection('articles', ({ data }) => !data.draft);
  if (!filter?.candidate)
    for (const article of articles) {
      if (filter?.theme && !article.data.themes.includes(filter.theme))
        continue;
      items.push({
        title: article.data.title,
        url: `https://polradar.fr/dossiers/${article.id}/`,
        guid: `https://polradar.fr/dossiers/${article.id}/`,
        description: [
          article.data.description,
          article.data.themes.map((id) => themeById(id).label).join(' · '),
          `Publication : ${formatDate(article.data.published)}`,
        ]
          .filter(Boolean)
          .join('\n'),
        day: article.data.published,
        timestamp: null,
      });
    }
  return feedResponse(
    items,
    title,
    filter?.briefsOnly ? '/breves/' : '/',
    filter?.briefsOnly
      ? 'Brèves de la présidentielle de 2027'
      : 'Fiches et publications Polradar',
    'fr',
  );
}

function feedResponse(
  items: FeedItem[],
  title: string,
  page: string,
  description: string,
  language: 'en' | 'fr',
) {
  items.sort(
    (a, b) =>
      b.day.localeCompare(a.day) ||
      (b.timestamp || '').localeCompare(a.timestamp || ''),
  );
  // Day-only source dates must not be turned into invented publication hours.
  return new Response(
    `<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>${escapeXml(title)}</title><link>https://polradar.fr${page}</link><description>${escapeXml(description)}</description><language>${language}</language><lastBuildDate>${new Date().toUTCString()}</lastBuildDate>${items.map((item) => `<item><title>${escapeXml(item.title)}</title><link>${escapeXml(item.url)}</link><guid>${escapeXml(item.guid)}</guid><description>${escapeXml(item.description)}</description>${item.timestamp ? `<pubDate>${new Date(item.timestamp).toUTCString()}</pubDate>` : ''}</item>`).join('')}</channel></rss>`,
    { headers: { 'Content-Type': 'application/rss+xml;charset=utf-8' } },
  );
}

const site = 'https://polradar.fr';
export async function englishRss(title: string, filter?: FeedFilter) {
  const items: FeedItem[] = (filter?.briefsOnly ? [] : versions).flatMap(
    (version) => {
      const measure = measureById(version.measureId);
      if (
        (filter?.candidate && measure.candidate !== filter.candidate) ||
        (filter?.theme && measure.theme !== filter.theme)
      )
        return [];
      const copy = englishPolicyVersion(measure, version);
      if (copy.lang !== 'en' || !copy.recordHref) return [];
      const author = attributionLabel(
        version.snapshot,
        candidateById(measure.candidate).name,
      );
      const note = policyRevisionNote(version.summary, 'en');
      return [
        {
          title: [
            englishVersionKinds[version.kind],
            author === 'Document de parti' ? 'Party document' : author,
            copy.title,
          ].join(' · '),
          url: site + copy.recordHref,
          guid: site + '/en/records/' + measure.id + '/#' + version.id,
          description: [
            note.lang === 'en' ? note.text : '',
            copy.summary,
            'Observed on ' + englishDate(version.observedOn),
          ]
            .filter(Boolean)
            .join('\n'),
          day: version.observedOn,
          timestamp: version.recordedAt,
        },
      ];
    },
  );
  if (!filter?.theme)
    for (const brief of await englishBriefPresentations()) {
      if (filter?.candidate && !brief.candidates.includes(filter.candidate))
        continue;
      const url = site + brief.url;
      items.push({
        title: brief.title,
        url,
        guid: url,
        description: brief.description,
        day: brief.published,
        timestamp: null,
      });
    }
  if (!filter?.candidate && !filter?.briefsOnly)
    for (const article of await englishExplainerPresentations()) {
      if (filter?.theme && !article.themes.includes(filter.theme)) continue;
      const url = site + article.url;
      items.push({
        title: article.title,
        url,
        guid: url,
        description: article.description,
        day: article.published,
        timestamp: null,
      });
    }
  const topic = englishTopics.find(({ id }) => id === filter?.theme);
  const page = filter?.briefsOnly
    ? '/en/briefs/'
    : filter?.candidate
      ? '/en/candidates/' + filter.candidate + '/'
      : topic
        ? '/en/topics/' + topic.slug + '/'
        : '/en/';
  return feedResponse(
    items,
    title,
    page,
    filter?.briefsOnly
      ? 'French presidential campaign briefs'
      : 'Polradar records and publications',
    'en',
  );
}
