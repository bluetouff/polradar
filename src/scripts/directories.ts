import { attributionLabel, collectiveLabel } from '../lib/attribution.mjs';
import { catalogue } from './catalogue';
import { el, anchor, icon, date, corpus } from './ui';
import { normalize } from '../lib/features.mjs';
import { packed, readDirectory } from './filter-data';
import type { Engagement, Corpus } from '../lib/data';
import {
  scopes,
  sourceKinds,
  sourceKindsEnglish,
  sourceIcons,
} from '../lib/labels';
function directory<T>(
  id: string,
  load: () => Promise<T[]>,
  text: (row: T) => string,
  card: (row: T) => HTMLElement,
) {
  catalogue({
    form: document.querySelector<HTMLFormElement>('#' + id + '-filters')!,
    results: document.getElementById(id)!,
    count: document.getElementById(id + '-count')!,
    load,
    card,
    select: (rows, params) => {
      const q = normalize(params.get('q') || '');
      return q ? rows.filter((row) => normalize(text(row)).includes(q)) : rows;
    },
  });
}
function external(label: string, url: string) {
  const a = anchor(label, url);
  a.target = '_blank';
  a.rel = 'noopener noreferrer';
  return a;
}
if (document.getElementById('sources-list')) {
  type Source = Corpus['sources'][number] & {
    label?: { text: string; lang: string };
  };
  const en = document.documentElement.lang === 'en';
  const kinds = en ? sourceKindsEnglish : sourceKinds;
  const labels = en
    ? {
        published: 'Published',
        checked: 'Checked',
        updated: 'Updated',
        unknown: 'Date not stated',
        notice: 'Publisher’s notice ↗',
        previous: 'Previous reference',
      }
    : {
        published: 'Publication',
        checked: 'Consultation',
        updated: 'Mise à jour du document',
        unknown: 'Date non indiquée',
        notice: 'Notice de l’éditeur ↗',
        previous: 'Référence précédente',
      };
  const dateEN = new Intl.DateTimeFormat('en-GB', {
    dateStyle: 'long',
    timeZone: 'UTC',
  });
  directory<Source>(
    'sources-list',
    async () => {
      if (packed) return readDirectory<Source[]>();
      const { sources } = await corpus();
      if (!en) return sources;
      const { sourceTitle } = await import('../lib/english-source-titles');
      return sources.map((row) => ({
        ...row,
        label: sourceTitle(row.title, 'en'),
      }));
    },
    (s) =>
      [
        s.label?.text ?? s.title,
        s.title,
        s.url,
        s.previousUrl,
        kinds[s.kind],
      ].join(' '),
    (s) => {
      const card = el('article', undefined, 'source-card'),
        h = el('h2'),
        dl = el('dl');
      const sourceLink = external('', s.url);
      const direction = el('span', '↗', 'source-open');
      direction.setAttribute('aria-hidden', 'true');
      const label = s.label ?? { text: s.title, lang: 'fr' };
      const title = el('span', label.text);
      title.lang = label.lang;
      sourceLink.append(title, direction);
      h.append(sourceLink);
      for (const [label, value] of [
        [labels.published, s.published],
        [labels.checked, s.checked],
        ...(s.updated ? [[labels.updated, s.updated]] : []),
      ]) {
        const div = el('div');
        const dateValue = el('dd');
        if (value) {
          const timestamp = el(
            'time',
            en ? dateEN.format(new Date(value)) : date(value),
          );
          timestamp.dateTime = value;
          dateValue.append(timestamp);
        } else {
          dateValue.textContent =
            label === labels.published && s.publishedYear
              ? s.publishedYear
              : labels.unknown;
        }
        div.append(el('dt', label!), dateValue);
        if (label === labels.published && s.publicationReference)
          div.lastElementChild?.append(
            ' · ',
            external(labels.notice, s.publicationReference),
          );
        dl.append(div);
      }
      const kind = el(
        'span',
        kinds[s.kind],
        s.kind === 'archive' ? 'tag archive' : 'tag',
      );
      kind.prepend(icon(sourceIcons[s.kind]));
      card.append(kind, h);
      if (en && label.text !== s.title) {
        const original = el('details');
        const text = el('span', s.title);
        text.lang = 'fr';
        original.append(el('summary', 'Original title'), text);
        card.append(original);
      }
      card.append(el('p', new URL(s.url).hostname), dl);
      if (s.previousUrl) {
        const details = el('details');
        details.append(
          el('summary', labels.previous),
          external(new URL(s.previousUrl).hostname + ' ↗', s.previousUrl),
        );
        card.append(details);
      }
      return card;
    },
  );
}
if (document.getElementById('engagement-list')) {
  type Directory = {
    candidates: Pick<Corpus['candidates'][number], 'id' | 'name'>[];
    themes: Pick<Corpus['themes'][number], 'id' | 'label'>[];
    engagements: Engagement[];
  };
  let data: Directory;
  const dossier = (e: Engagement) =>
    data.candidates.find((c) => c.id === e.candidate)!.name;
  const author = (e: Engagement) => attributionLabel(e, dossier(e));
  const theme = (e: Engagement) =>
    data.themes.find((t) => t.id === e.theme)!.label;
  directory<Engagement>(
    'engagement-list',
    async () => {
      data = packed ? await readDirectory<Directory>() : await corpus();
      return data.engagements.filter((e) => e.scope !== 'archive');
    },
    (e) => [author(e), dossier(e), theme(e), e.title, ...e.bullets].join(' '),
    (e) => {
      const card = el('article', undefined, 'engagement-card'),
        meta = el('div', undefined, 'card-meta'),
        subject = anchor(' ' + theme(e), '/themes/' + e.theme + '/'),
        h = el('h3'),
        footer = el('div', undefined, 'engagement-author');
      const url = '/engagements/' + e.id + '/';
      subject.prepend(icon(e.theme));
      meta.append(subject, el('span', scopes[e.scope], 'tag'));
      h.append(anchor(e.title, url));
      const link = anchor('Lire la fiche ↗', url);
      link.setAttribute('aria-label', 'Lire la fiche ' + e.title);
      footer.append(
        collectiveLabel(e)
          ? el('strong', author(e))
          : anchor(author(e), '/candidats/' + e.candidate + '/'),
        link,
      );
      card.append(meta, h, el('p', e.bullets[0]), footer);
      return card;
    },
  );
}
