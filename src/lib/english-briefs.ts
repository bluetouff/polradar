import { createHash } from 'node:crypto';
import { getCollection } from 'astro:content';
import copy from '../data/english-briefs.json';
import { campaignBriefs, type CampaignBrief } from './briefs';
import { englishSource } from './english';

const summaries = new Map(Object.entries(copy));
const digest = (text: string) =>
  createHash('sha256').update(text).digest('hex');

export function englishBriefSummary(article: CampaignBrief['article']) {
  const { id, data } = article;
  const summary = summaries.get(id);
  if (
    !summary ||
    summary[0] !==
      digest(JSON.stringify([id, data.published, data.title, data.description]))
  )
    return undefined;
  return {
    title: summary[1],
    description: summary[2],
    url: '/en/briefs/' + id + '/',
  };
}

export async function englishBriefs() {
  const [briefs, translated] = await Promise.all([
    campaignBriefs(),
    getCollection('englishBriefs'),
  ]);
  const articles = new Map(translated.map((entry) => [entry.id, entry]));
  return briefs.flatMap(({ article, entry, event, href, illustration }) => {
    const summary = englishBriefSummary(article);
    if (!summary) return [];
    const copy = articles.get(article.id);
    const original = entry?.body?.trim();
    const body =
      original && copy?.data.from === digest(original) ? copy : undefined;
    return [
      {
        ...summary,
        id: article.id,
        originalUrl: href,
        published: article.data.published,
        candidates: event.candidates,
        sources: event.sources.map((id) => ({ id, ...englishSource(id) })),
        coverage: body ? 'full' : 'summary',
        illustration: body
          ? { src: illustration.src, alt: body.data.alt }
          : undefined,
        body,
      },
    ];
  });
}

export async function englishBriefPresentations() {
  return (await englishBriefs()).map(({ body, ...brief }) => brief);
}
