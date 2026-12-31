import { englishSourceList } from './english-source-list';

import { catalogue } from './catalogue';
import { corpus, el, anchor, publicData } from './ui';
import {
  measureChartPositions,
  measureCharts,
  measureInsight,
} from './measure-charts';
import { DataEditionError } from './data-edition-error';
import {
  proposalEntries,
  type ProposalEntry,
  type Copy,
} from '../lib/catalogue-entries';
import {
  packed,
  filterIndex,
  filterPage,
  selection,
  fullRows,
} from './filter-data';

const form = document.querySelector<HTMLFormElement>('#en-proposal-filters');
const scopes: Record<string, string> = {
  campagne: 'Campaign proposal',
  parti: 'Party position',
  orientation: 'Stated position',
  archive: '2022 archive',
};

if (form)
  catalogue<ProposalEntry>({
    form,
    results: document.querySelector<HTMLElement>('#en-proposal-results')!,
    count: document.querySelector<HTMLElement>('#en-proposal-count')!,
    noun: 'proposal',
    facetPage: packed
      ? async (filters, page) => {
          const index = await filterIndex(form.dataset.revision);
          return filterPage<ProposalEntry>(
            index,
            selection(index, filters, measureChartPositions),
            page,
          );
        }
      : undefined,
    async load() {
      if (packed)
        return fullRows<ProposalEntry>(
          await filterIndex(form.dataset.revision),
        );
      const [data, book] = await Promise.all([
        corpus(),
        publicData<{ sourceCommit: string; policies: Copy[] }>(
          '/api/presentations-en.json',
        ),
      ]);
      if (form.dataset.revision && book.sourceCommit !== form.dataset.revision)
        throw new DataEditionError('Translation edition changed');
      return proposalEntries(data, book);
    },
    ...measureCharts<ProposalEntry>(),
    card(record) {
      const article = el('article', undefined, 'en-policy en-stack');
      const heading = el('h3');
      const title = anchor(record.title, record.url);
      title.lang = record.language;
      heading.append(title);
      const summary = el('p', record.text);
      summary.lang = record.language;
      const details = englishSourceList(
        record.sources,
        form.dataset.references,
      );
      article.append(
        el('p', scopes[record.scope] + ' · ' + record.author, 'en-note'),
        heading,
        summary,
        details,
      );
      const chart = measureInsight(record);
      if (chart) summary.after(chart);
      return article;
    },
  });
