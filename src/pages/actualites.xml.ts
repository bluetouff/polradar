import type { APIRoute } from 'astro';
import { getCollection } from 'astro:content';
import { campaignBriefs } from '../lib/briefs';
import { englishExplainers } from '../lib/english-articles';
import { englishBriefs } from '../lib/english-briefs';
import { civilDateInParis } from '../lib/schema.mjs';
import { newsSitemap } from '../lib/news-sitemap.mjs';
export const GET: APIRoute = async () => {
  const [originals, translations, dossiers, explainers] = await Promise.all([
    campaignBriefs(),
    englishBriefs(),
    getCollection('articles', ({ data }) => !data.draft),
    englishExplainers(),
  ]);
  const articles = originals
    .filter((b) => b.entry)
    .map((b) => ({
      path: b.href,
      title: b.article.data.title,
      day: b.article.data.published,
      language: 'fr',
    }));
  articles.push(
    ...translations
      .filter((b) => b.body)
      .map((b) => ({
        path: b.url,
        title: b.title,
        day: b.published,
        language: 'en',
      })),
    ...dossiers.map(({ id, data }) => ({
      path: `/dossiers/${id}/`,
      title: data.title,
      day: data.published,
      language: 'fr',
    })),
    ...explainers.map(({ url, title, published }) => ({
      path: url,
      title,
      day: published,
      language: 'en',
    })),
  );
  return new Response(newsSitemap(articles, civilDateInParis()), {
    headers: { 'Content-Type': 'application/xml; charset=utf-8' },
  });
};
