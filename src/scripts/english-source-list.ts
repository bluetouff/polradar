import { anchor, el, publicData } from './ui';
import { isPublicSourceUrl } from '../lib/source-url.mjs';

type Index = {
  titles: Record<string, string>;
  locators: Record<string, string>;
};
type Source = { url: string; title: string; locator?: string };
let pending: Promise<Index> | undefined;

// The static pages already contain both readings. Filtered results only need
// the shared index when the reader opens a list of sources.
export function englishSourceList(
  sources: Source[],
  digest: string | undefined,
) {
  const details = el('details');
  const list = el('ul', undefined, 'en-sources');
  list.setAttribute('role', 'list');
  details.append(el('summary', 'Original sources'), list);
  const rows: {
    source: Source;
    link: HTMLAnchorElement;
    item: HTMLLIElement;
    original: HTMLSpanElement | null;
  }[] = [];
  for (const source of sources) {
    if (!isPublicSourceUrl(source.url)) continue;
    const link = anchor(source.title, source.url);
    link.lang = 'fr';
    const item = el('li');
    item.append(link);
    const original = source.locator
      ? el('span', source.locator, 'en-source-locator')
      : null;
    if (original) {
      original.lang = 'fr';
      item.append(original);
    }
    list.append(item);
    rows.push({ source, link, item, original });
  }
  if (!digest) return details;
  let loading = false;
  async function translate() {
    if (!details.open || loading) return;
    loading = true;
    let index: Index;
    try {
      pending ??= publicData<Index>(
        '/en/proposals/references.json',
        digest,
      ).catch((error) => {
        pending = undefined;
        throw error;
      });
      index = await pending;
    } catch {
      loading = false;
      if (!details.querySelector('[role="status"]')) {
        const warning = el(
          'p',
          'English references are unavailable. The original French sources are shown.',
          'en-note',
        );
        warning.setAttribute('role', 'status');
        details.append(warning);
      }
      return;
    }
    details.removeEventListener('toggle', translate);
    details.querySelector('[role="status"]')?.remove();
    for (const { source, link, item, original } of rows) {
      if (Object.hasOwn(index.titles, source.title)) {
        const title = index.titles[source.title];
        if (title !== source.title) link.title = source.title;
        link.textContent = title;
        link.lang = 'en';
      }
      if (
        !original ||
        !source.locator ||
        !Object.hasOwn(index.locators, source.locator)
      )
        continue;
      const note = el(
        'span',
        index.locators[source.locator],
        'en-source-locator',
      );
      note.lang = 'en';
      const french = el('details');
      french.append(el('summary', 'Source reference (French)'), original);
      item.append(note, french);
    }
  }
  details.addEventListener('toggle', translate);
  return details;
}
