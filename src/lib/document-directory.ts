import { allDocuments, documentFacets } from './documents';
import { pagesFor } from './pagination';

export type DocumentFacet = typeof allDocuments;
const englishPrefixes: Record<string, string> = {
  candidats: 'candidates',
  themes: 'topics',
  auteurs: 'authors',
};

export function documentDirectoryBase(path: string, language: 'en' | 'fr') {
  if (language === 'fr') return '/documents/' + (path ? path + '/' : '');
  if (!path) return '/en/documents/';
  const [kind, id] = path.split('/');
  return '/en/documents/' + englishPrefixes[kind] + '/' + id + '/';
}

export function documentDirectoryPaths(language: 'en' | 'fr') {
  return [allDocuments, ...documentFacets].flatMap((facet) => {
    const base = documentDirectoryBase(facet.path, language)
      .replace(language === 'en' ? '/en/documents/' : '/documents/', '')
      .replace(/\/$/, '');
    return pagesFor(facet.rows.length).map((page) => ({
      params: {
        path:
          [base, page > 1 ? 'page/' + page : ''].filter(Boolean).join('/') ||
          undefined,
      },
      props: { facet, page },
    }));
  });
}
