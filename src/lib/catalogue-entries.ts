import type { Corpus } from './data';
import type { SearchEntry } from './search';
import { englishDocumentAuthor } from './english-document-author.mjs';
import { isPublicSourceUrl } from './source-url.mjs';
import { attributionLabel } from './attribution.mjs';

export type Copy = {
  versionId: string;
  title: string;
  summary: string;
  detailUrl?: string;
};
type CatalogueCopy = {
  id: string;
  title: string;
  summary?: string;
  description?: string;
  date?: string;
  url?: string;
  detailUrl?: string;
  originalUrl?: string;
};
export type Book = {
  sourceCommit: string;
  policies: CatalogueCopy[];
  questions: CatalogueCopy[];
  explainers: CatalogueCopy[];
  briefs: CatalogueCopy[];
  simulators: CatalogueCopy[];
  consultations?: CatalogueCopy[];
};
export type Entry = Pick<
  SearchEntry,
  'id' | 'type' | 'title' | 'summary' | 'url' | 'year' | 'scope'
> & { language: 'en' | 'fr' };

export function proposalEntries(data: Corpus, book: { policies: Copy[] }) {
  const copyByVersion = new Map(
    book.policies.map((row) => [row.versionId, row]),
  );
  const sourceById = new Map(data.sources.map((row) => [row.id, row]));
  const names = new Map(data.candidates.map((row) => [row.id, row.name]));
  return data.measures.map((measure) => {
    const local = copyByVersion.get(measure.id + '-v' + measure.revision);
    const author = attributionLabel(
      measure,
      names.get(measure.candidate) ?? measure.candidate,
    );
    return {
      candidate: measure.candidate,
      theme: measure.theme,
      scope: measure.scope,
      type: 'mesure',
      title: local?.title ?? measure.title,
      text: local?.summary ?? measure.description,
      author: englishDocumentAuthor(author),
      language: local ? 'en' : 'fr',
      url:
        local?.detailUrl ??
        '/mesures/' + measure.id + '/#version-' + measure.revision,
      sources: measure.sourceRefs.flatMap(({ sourceId, fragment, locator }) => {
        const source = sourceById.get(sourceId);
        if (!source || !isPublicSourceUrl(source.url)) return [];
        const href = new URL(source.url);
        if (fragment) href.hash = fragment;
        return [{ title: source.title, url: href.href, locator }];
      }),
    };
  });
}
export type ProposalEntry = ReturnType<typeof proposalEntries>[number];

export function documentEntries(index: SearchEntry[], book: Book) {
  const currentPolicies = new Map<string, CatalogueCopy>();
  for (const copy of book.policies) {
    if (!currentPolicies.has(copy.id)) currentPolicies.set(copy.id, copy);
  }
  const byUrl = new Map(
    [
      ...book.questions,
      ...book.explainers,
      ...book.briefs,
      ...book.simulators,
      ...(book.consultations ?? []),
    ]
      .filter(({ originalUrl }) => originalUrl)
      .map((copy) => [copy.originalUrl, copy]),
  );

  return index.map((row): Entry => {
    const copy =
      row.type === 'mesure'
        ? currentPolicies.get(row.id.replace(/^mesure-/, ''))
        : byUrl.get(row.url);
    return {
      id: row.id,
      type: row.type,
      title: copy?.title ?? row.title,
      summary: copy ? (copy.summary ?? copy.description) : row.summary,
      url: copy?.detailUrl ?? copy?.url ?? row.url,
      scope: row.scope,
      year: row.year,
      language: copy ? 'en' : 'fr',
    };
  });
}
