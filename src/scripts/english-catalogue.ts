import { csvValue, matchesSearchFilters } from '../lib/features.mjs';
import { pageRange } from '../lib/pagination';
import { englishSearchKinds } from '../lib/search-kinds';
import type { SearchEntry } from '../lib/search';
import { download, el, publicData } from './ui';
import { record, rows, safeAnswerLink, text } from './english-answer-view';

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
type Book = {
  sourceCommit: string;
  policies: CatalogueCopy[];
  questions: CatalogueCopy[];
  explainers: CatalogueCopy[];
  briefs: CatalogueCopy[];
  simulators: CatalogueCopy[];
  consultations?: CatalogueCopy[];
};
type Entry = Pick<
  SearchEntry,
  'id' | 'type' | 'title' | 'summary' | 'url' | 'year' | 'scope'
> & { language: 'en' | 'fr' };

function exportActions(entries: Entry[], revision: string, label: string) {
  const actions = el('div', undefined, 'en-evidence-actions');
  for (const format of ['CSV', 'JSON'] as const) {
    const button = el('button', label + ' (' + format + ')', 'en-action');
    button.type = 'button';
    button.addEventListener('click', () => {
      const content =
        format === 'JSON'
          ? JSON.stringify(
              { sourceCommit: revision || null, results: entries },
              null,
              2,
            ) + '\n'
          : '\uFEFF' +
            [
              [
                'ID',
                'Type',
                'Title',
                'Summary',
                'URL',
                'Year',
                'Scope',
                'Language',
                'Edition',
              ],
              ...entries.map((entry) => [
                entry.id,
                entry.type,
                entry.title,
                entry.summary,
                entry.url,
                entry.year,
                entry.scope,
                entry.language,
                revision,
              ]),
            ]
              .map((row) => row.map(csvValue).join(','))
              .join('\r\n') +
            '\r\n';
      download(
        content,
        format === 'CSV'
          ? 'text/csv;charset=utf-8'
          : 'application/json;charset=utf-8',
        'polradar-search.' + format.toLowerCase(),
      );
    });
    actions.append(button);
  }
  return actions;
}

export function englishAnswerExport(payload: unknown, revision: string) {
  const data = record(record(payload).donnees);
  const translations = new Map(
    rows(record(data.presentation).items).map((item) => [
      text(item.id) + ':' + text(item.versionId),
      item,
    ]),
  );
  const entries = rows(data.resultats).map((item): Entry => {
    const id = text(item.id);
    const local = translations.get(id + ':' + text(item.versionId));
    return {
      id,
      type: text(item.type),
      title: text(local?.title) || text(item.titre),
      summary: text(local?.summary) || text(item.resume),
      url: text(local?.detailUrl) || text(local?.url) || text(item.url),
      scope: text(item.statut),
      year: text(item.date).slice(0, 4),
      language: local ? 'en' : 'fr',
    };
  });
  return entries.length
    ? exportActions(entries, revision, 'Export this page')
    : undefined;
}

export async function englishCatalogue(
  filters: URLSearchParams,
  revision: string,
) {
  const [index, book] = await Promise.all([
    publicData<SearchEntry[]>('/api/recherche.json'),
    publicData<Book>('/api/presentations-en.json'),
  ]);
  if (revision && book.sourceCommit !== revision)
    throw new Error('Edition changed');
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
  const selection = Object.fromEntries(filters);
  const entries = index
    .filter((entry) => matchesSearchFilters(entry, selection))
    .map((row): Entry => {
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
  const content = el('div', undefined, 'en-panel en-stack');
  const heading = el('h2', 'Document catalogue');
  heading.tabIndex = -1;
  const count = el('p', undefined, 'en-note');
  count.setAttribute('role', 'status');
  const list = el('ul', undefined, 'en-sources');
  const navigation = el('div', undefined, 'en-evidence-actions');
  const previous = el('button', 'Previous page', 'en-action');
  const next = el('button', 'Next page', 'en-action');
  navigation.append(previous, next);
  let page = 1;
  function show(value: number) {
    const range = pageRange(entries.length, value);
    page = range.page;
    count.textContent = entries.length
      ? `${entries.length.toLocaleString('en-GB')} documents · Page ${range.page} of ${range.pages}`
      : 'No documents match these filters.';
    previous.disabled = page <= 1;
    next.disabled = page >= range.pages;
    list.replaceChildren(
      ...entries.slice(range.start, range.end).map((entry) => {
        const item = el('li');
        const title =
          safeAnswerLink(entry.title, entry.url) ?? el('span', entry.title);
        title.lang = entry.language;
        item.append(
          el(
            'p',
            [englishSearchKinds[entry.type], entry.year]
              .filter(Boolean)
              .join(' · '),
            'en-note',
          ),
          title,
        );
        if (entry.summary) {
          const summary = el('p', entry.summary);
          summary.lang = entry.language;
          item.append(summary);
        }
        return item;
      }),
    );
  }
  previous.type = next.type = 'button';
  previous.addEventListener('click', () => {
    show(page - 1);
    heading.focus();
  });
  next.addEventListener('click', () => {
    show(page + 1);
    heading.focus();
  });
  show(1);
  content.append(heading, count, list);
  if (entries.length)
    content.append(
      navigation,
      exportActions(entries, book.sourceCommit, 'Export matching documents'),
    );
  return { content, heading };
}
