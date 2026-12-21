import { historyPath } from './selection-links.mjs';
import { attributionLabel } from './attribution.mjs';
import { campaignBriefs } from './briefs';
import { rssDocuments } from './rss-xml.mjs';
import { publication } from './publication.mjs';
import { getCollection } from 'astro:content';
import { englishDate, englishPolicyVersion, englishTopics } from './english';
import { englishBriefPresentations, englishBriefs } from './english-briefs';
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
} from './data';
interface FeedItem {
  title: string;
  url: string;
  guid: string;
  description: string;
  day: string;
  timestamp: string | null;
}
type FeedFilter = {
  candidate?: string;
  theme?: string;
  briefsOnly?: boolean;
  editorialOnly?: boolean;
};
const byMeasure = new Map(measures.map((measure) => [measure.id, measure]));

async function frenchItems(filter?: FeedFilter) {
  const kind: Record<string, string> = {
    import: 'Fiche intégrée',
    enrichissement: 'Fiche précisée',
    correction: 'Correction',
    programme: 'Programme modifié',
  };
  const items: FeedItem[] = (
    filter?.briefsOnly || filter?.editorialOnly ? [] : versions
  )
    .filter((version) => {
      const measure = byMeasure.get(version.measureId)!;
      return (
        (!filter?.candidate || measure.candidate === filter.candidate) &&
        (!filter?.theme || measure.theme === filter.theme)
      );
    })
    .map((version) => {
      const measure = byMeasure.get(version.measureId)!;
      return {
        title: `${kind[version.kind]} · ${attributionLabel(version.snapshot, candidateById(measure.candidate).name)} · ${version.snapshot.title}`,
        url:
          'https://polradar.fr' +
          historyPath({ mesure: measure.id, apres: version.number }),
        guid: `https://polradar.fr/mesures/${measure.id}/#version-${version.number}`,
        description: `${version.summary}\n${version.snapshot.description}\n${themeById(measure.theme).label} · date de suivi : ${formatDate(version.observedOn)}`,
        day: version.observedOn,
        timestamp: version.recordedAt,
      };
    });
  if (!filter?.theme) {
    for (const { article, event, href, entry } of await campaignBriefs()) {
      if (filter?.editorialOnly && !entry) continue;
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
  return items;
}

const site = new URL(publication.url).origin;
async function englishItems(filter?: FeedFilter) {
  const items: FeedItem[] = (
    filter?.briefsOnly || filter?.editorialOnly ? [] : versions
  ).flatMap((version) => {
    const measure = byMeasure.get(version.measureId)!;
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
  });
  if (!filter?.theme) {
    const briefs = filter?.editorialOnly
      ? (await englishBriefs()).filter(({ body }) => body)
      : await englishBriefPresentations();
    for (const brief of briefs) {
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
  return items;
}

export function rssResponse(xml: string) {
  return new Response(xml, {
    headers: { 'Content-Type': 'application/rss+xml;charset=utf-8' },
  });
}

export async function editorialRss(language: 'fr' | 'en') {
  const english = language === 'en';
  const items = await (english ? englishItems : frenchItems)({
    editorialOnly: true,
  });
  const title = english ? 'Editorial publications' : 'Publications éditoriales';
  return rssResponse(
    rssDocuments(
      items,
      `${publication.name} · ${title}`,
      english ? '/en/' : '/',
      english
        ? 'Polradar briefs and analysis in English'
        : 'Brèves et dossiers de Polradar',
      language,
      false,
      true,
    )[0],
  );
}

export async function rss(title: string, filter: FeedFilter) {
  return rssResponse(
    rssDocuments(
      await frenchItems(filter),
      title,
      filter.briefsOnly ? '/breves/' : '/',
      filter.briefsOnly
        ? 'Brèves de la présidentielle de 2027'
        : 'Fiches et publications Polradar',
      'fr',
    )[0],
  );
}

export async function englishRss(title: string, filter: FeedFilter) {
  const topic = englishTopics.find(({ id }) => id === filter?.theme);
  const page = filter?.briefsOnly
    ? '/en/briefs/'
    : filter?.candidate
      ? '/en/candidates/' + filter.candidate + '/'
      : topic
        ? '/en/topics/' + topic.slug + '/'
        : '/en/';
  return rssResponse(
    rssDocuments(
      await englishItems(filter),
      title,
      page,
      filter?.briefsOnly
        ? 'French presidential campaign briefs'
        : 'Polradar records and publications',
      'en',
    )[0],
  );
}

export async function publicationPages(language: 'fr' | 'en') {
  const en = language === 'en';
  return rssDocuments(
    en ? await englishItems() : await frenchItems(),
    en
      ? 'Polradar · Publications and updates'
      : 'Polradar : publications et modifications',
    en ? '/en/' : '/',
    en
      ? 'Polradar records and publications'
      : 'Fiches et publications Polradar',
    language,
    true,
  );
}

export async function rssPagePaths(language: 'fr' | 'en') {
  const pages = await publicationPages(language);
  return pages.slice(1).map((xml, index) => ({
    params: { page: String(index + 2) },
    props: { xml },
  }));
}
