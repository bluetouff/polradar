import { catalogue } from './catalogue';
import { corpus, el, anchor, publicData } from './ui';
import { filterEntries } from '../lib/features.mjs';
import { DataEditionError } from './data-edition-error';
import { isPublicSourceUrl } from '../lib/source-url.mjs';
import {
  attributionLabel,
  unspecifiedCollective,
} from '../lib/attribution.mjs';

type Copy = {
  versionId: string;
  title: string;
  summary: string;
  detailUrl?: string;
};
const form = document.querySelector<HTMLFormElement>('#en-proposal-filters');
const scopes: Record<string, string> = {
  campagne: 'Campaign proposal',
  parti: 'Party position',
  orientation: 'Stated position',
  archive: '2022 archive',
};

if (form)
  catalogue({
    form,
    results: document.querySelector<HTMLElement>('#en-proposal-results')!,
    count: document.querySelector<HTMLElement>('#en-proposal-count')!,
    noun: 'proposal',
    async load() {
      const [data, book] = await Promise.all([
        corpus(),
        publicData<{ sourceCommit: string; policies: Copy[] }>(
          '/api/presentations-en.json',
        ),
      ]);
      if (form.dataset.revision && book.sourceCommit !== form.dataset.revision)
        throw new DataEditionError('Translation edition changed');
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
          ...measure,
          type: 'mesure',
          title: local?.title ?? measure.title,
          text: local?.summary ?? measure.description,
          author: author === unspecifiedCollective ? 'Party document' : author,
          language: local ? 'en' : 'fr',
          url:
            local?.detailUrl ??
            '/mesures/' + measure.id + '/#version-' + measure.revision,
          sources: measure.sourceRefs.flatMap(
            ({ sourceId, fragment, locator }) => {
              const source = sourceById.get(sourceId);
              if (!source || !isPublicSourceUrl(source.url)) return [];
              const href = new URL(source.url);
              if (fragment) href.hash = fragment;
              return [{ title: source.title, url: href.href, locator }];
            },
          ),
        };
      });
    },
    select: (records, filters) =>
      filterEntries(records, Object.fromEntries(filters)),
    card(record) {
      const article = el('article', undefined, 'en-policy en-stack');
      const heading = el('h3');
      const title = anchor(record.title, record.url);
      title.lang = record.language;
      heading.append(title);
      const summary = el('p', record.text);
      summary.lang = record.language;
      const details = el('details');
      const sources = el('ul', undefined, 'en-sources');
      for (const source of record.sources) {
        const item = el('li');
        const link = anchor(source.title, source.url);
        link.lang = 'fr';
        const locator = el('span', source.locator, 'en-source-locator');
        locator.lang = 'fr';
        item.append(link, locator);
        sources.append(item);
      }
      details.append(el('summary', 'Original sources'), sources);
      article.append(
        el('p', scopes[record.scope] + ' · ' + record.author, 'en-note'),
        heading,
        summary,
        details,
      );
      return article;
    },
  });
