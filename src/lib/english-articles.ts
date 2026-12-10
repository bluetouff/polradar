import { getCollection, type CollectionEntry } from 'astro:content';
import { explainerVersion } from './english-article-version.mjs';
import { englishQuestionTopics } from './english-questions';
import { englishSource } from './english';

const categories = {
  Comprendre: 'Policy guide',
  Campagne: 'Campaign',
  Méthode: 'Methodology',
  Économie: 'Economy',
} as const;

export function englishExplainer(
  original: CollectionEntry<'articles'>,
  copy: CollectionEntry<'englishArticles'> | undefined,
) {
  if (
    original.data.draft ||
    copy?.id !== original.id ||
    !copy.body?.trim() ||
    copy.data.from !== explainerVersion(original)
  )
    return undefined;
  const { id } = original;
  const { published, updated, themes, sources, category } = original.data;
  return {
    id,
    title: copy.data.title,
    description: copy.data.description,
    category: categories[category],
    url: `/en/explainers/${id}/`,
    originalUrl: `/dossiers/${id}/`,
    originalVersion: copy.data.from,
    published,
    updated,
    themes,
    topic: englishQuestionTopics.find((topic) => topic.id === themes[0])?.label,
    sources: sources.map((id) => ({ id, ...englishSource(id) })),
    original,
    copy,
  };
}

export async function englishExplainerRoutes() {
  const [originals, copies] = await Promise.all([
    getCollection('articles', ({ data }) => !data.draft),
    getCollection('englishArticles'),
  ]);
  const french = new Map(originals.map((original) => [original.id, original]));
  return copies.map((copy) => {
    const original = french.get(copy.id);
    return {
      id: copy.id,
      frenchPath: original ? `/dossiers/${original.id}/` : undefined,
      item: original ? englishExplainer(original, copy) : undefined,
    };
  });
}
export async function englishExplainers() {
  return (await englishExplainerRoutes())
    .flatMap(({ item }) => (item ? [item] : []))
    .sort(
      (a, b) =>
        b.published.localeCompare(a.published) ||
        a.title.localeCompare(b.title, 'en'),
    );
}

export async function englishExplainerPresentations() {
  return (await englishExplainers()).map(({ original, copy, ...item }) => item);
}
