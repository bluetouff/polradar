import {
  chamberLabels,
  kindLabels,
  mentionLabels,
  coverage,
  coverageLabels,
  findAct,
  officialParliamentURL,
  pageSize,
} from '../lib/parliament-search-types';
import type {
  ActFilters,
  ActIndex,
  ParliamentaryAct,
} from '../lib/parliament-search-types';

import {
  archiveSearchTerms,
  englishActKinds,
  englishArchiveCoverage,
  englishMentions,
  englishParliamentChambers,
  englishParliamentDocument,
} from '../lib/english-parliament';

const en = document.documentElement.lang === 'en';
const chambers = en ? englishParliamentChambers : chamberLabels;
const kinds = en ? englishActKinds : kindLabels;
const mentionsLabel = en ? englishMentions : mentionLabels;
const coverageText = en ? englishArchiveCoverage : coverageLabels;
const locale = en ? 'en-GB' : 'fr-FR';
const form = document.querySelector<HTMLFormElement>('[data-act-form]')!;
const status = document.querySelector<HTMLElement>('[data-act-status]')!;
const list = document.querySelector<HTMLElement>('[data-act-list]')!;
const nav = document.querySelector<HTMLElement>('[data-act-nav]')!;
const pageLabel = document.querySelector<HTMLElement>('[data-act-page]')!;
const previous = document.querySelector<HTMLButtonElement>('[data-act-prev]')!;
const next = document.querySelector<HTMLButtonElement>('[data-act-next]')!;
const dates = new Intl.DateTimeFormat(locale, {
  dateStyle: 'long',
  timeZone: 'UTC',
});
const count = new Intl.NumberFormat(locale);
const keys = [
  'query',
  'candidat',
  'institution',
  'debut',
  'fin',
  'position',
  'nature',
  'theme',
] as const;
const control = (key: string) =>
  form.elements.namedItem(key) as HTMLInputElement | HTMLSelectElement;
const text = <T extends keyof HTMLElementTagNameMap>(
  tag: T,
  value: string,
  cl = '',
) => {
  const item = document.createElement(tag);
  item.textContent = value;
  if (cl) item.className = cl;
  return item;
};
const translatedDossiers = new Set(
  (form.dataset.translatedDossiers ?? '').split(' '),
);
const dossierURL = (value: string) => {
  const url = new URL(value, location.origin);
  if (
    url.origin === location.origin &&
    url.pathname === '/votes/' &&
    !url.search &&
    /^#scrutin-(?:an17-\d+|senat-\d{4}-\d+)$/u.test(url.hash)
  ) {
    if (en) {
      url.pathname = '/en/votes/';
      url.hash = url.hash.replace(/^#scrutin-/u, '#');
    }
    return url;
  }
  if (
    url.origin === location.origin &&
    url.pathname.startsWith('/votes/dossiers/')
  ) {
    const id = url.pathname.split('/')[3];
    if (en && translatedDossiers.has(id)) {
      url.pathname = '/en/votes/' + id + '/';
      url.hash = url.hash.replace(/^#scrutin-/u, '#roll-call-');
    }
    return url;
  }
  throw Error('Lien invalide');
};
function card(row: ParliamentaryAct, data: ActIndex) {
  const item = text('article', '', 'parl-card'),
    meta = text('div', '', 'parl-meta'),
    day = text('time', dates.format(new Date(row.date + 'T00:00:00Z')));
  day.dateTime = row.date;
  meta.append(
    day,
    ' · ' + chambers[row.institution] + ' · ' + kinds[row.nature],
  );
  const reviewed = en ? row.titreEn : undefined;
  const heading = text('h2', reviewed ?? row.intitule ?? row.titre);
  heading.lang = reviewed ? 'en' : 'fr';
  item.append(meta, heading);
  if (reviewed || row.intitule) {
    const original = text('p', row.titre);
    original.lang = 'fr';
    if (reviewed) {
      const details = text('details', '', 'parl-original');
      details.append(text('summary', 'Original French title'), original);
      item.append(details);
    } else {
      item.append(original);
    }
  }
  if (row.intervenant) item.append(text('p', row.intervenant));
  if (row.mentions.length) {
    const mentions = text('ul', '', 'parl-positions');
    for (const [p, v, k] of row.mentions)
      mentions.append(
        text(
          'li',
          data.candidats[p] +
            ' · ' +
            (k === 'note' ? kinds['mise-au-point'] + ' · ' : '') +
            (mentionsLabel[v] ?? v),
        ),
      );
    item.append(mentions);
  } else if (row.nature === 'vote')
    item.append(
      text(
        'p',
        en
          ? 'This roll call has no named vote for the candidates covered.'
          : 'Aucune mention nominative pour les candidats suivis dans ce relevé.',
      ),
    );
  const source = text(
    'a',
    en ? 'Official record ↗' : 'Document officiel ↗',
    'parl-source',
  );
  source.href = officialParliamentURL(row.source);
  source.rel = 'noreferrer';
  item.append(source);
  if (row.dossier) {
    const url = dossierURL(row.dossier);
    const inEnglish = url.pathname.startsWith('/en/');
    const label = en
      ? 'Dossier and vote' + (inEnglish ? '' : ' (French)')
      : 'Dossier et scrutin';
    const a = text('a', label, 'parl-source');
    a.href = url.href;
    a.hreflang = inEnglish ? 'en' : 'fr';
    item.append(a);
  }
  if (row.documents?.length) {
    const documents = text('details', '', 'parl-documents');
    documents.append(
      text('summary', en ? 'Texts and minutes' : 'Textes et procès-verbaux'),
    );
    const links = text('ul', '');
    for (const doc of row.documents) {
      const title = en ? englishParliamentDocument(doc.title) : undefined;
      const link = text('a', title ?? doc.title);
      link.lang = title ? 'en' : 'fr';
      link.href = officialParliamentURL(doc.url);
      link.rel = 'noreferrer';
      const li = text('li', '');
      li.append(link);
      links.append(li);
    }
    documents.append(links);
    item.append(documents);
  }
  return item;
}
let request: Promise<ActIndex> | undefined;
let seq = 0;
function readFilters() {
  // Previously shared addresses may still have filters in the query string.
  const fragment = new URLSearchParams(location.hash.slice(1));
  if ([...keys, 'page', 'edition'].some((key) => fragment.has(key)))
    return fragment;
  return new URLSearchParams(location.search);
}
function restore(q: URLSearchParams) {
  for (const k of keys) control(k).value = q.get(k) ?? '';
}
function href(q: URLSearchParams) {
  return location.pathname + (q.size ? '#' + q : '');
}
async function show(q: URLSearchParams, write: boolean) {
  const s = ++seq;
  const filters = Object.fromEntries(
    keys.filter((k) => q.get(k)).map((k) => [k, q.get(k)!]),
  ) as ActFilters;
  if (filters.debut && filters.fin && filters.debut > filters.fin) {
    status.textContent = en
      ? 'The end date is before the start date.'
      : 'La date de fin précède la date de début.';
    return;
  }
  if (write) history.pushState(null, '', href(q));
  status.textContent = en
    ? 'Loading the parliamentary index…'
    : 'Lecture de l’index parlementaire…';
  try {
    request ??= fetch('/api/parlement/recherche.json', {
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
    })
      .then(async (res) => {
        if (!res.ok) throw new Error('Index indisponible');
        const data = (await res.json()) as ActIndex;
        if (
          data.version !== 1 ||
          !/^[a-f0-9]{64}$/.test(data.empreinte) ||
          !Array.isArray(data.actes)
        )
          throw new Error('Édition invalide');
        return data;
      })
      .catch((e) => {
        request = undefined;
        throw e;
      });
    const data = await request;
    if (s !== seq) return;
    const terms = archiveSearchTerms(filters.query || '', en);
    const hits = data.actes.filter((row) =>
      findAct(row, filters, terms, en ? row.titreEn : undefined),
    );
    const pages = Math.max(1, Math.ceil(hits.length / pageSize));
    const changed = q.has('edition') && q.get('edition') !== data.empreinte;
    const asked = Number(q.get('page') || 1);
    const page =
      changed || !Number.isSafeInteger(asked)
        ? 1
        : Math.min(pages, Math.max(1, asked));
    if (changed || page !== asked) {
      q.set('edition', data.empreinte);
      q.set('page', String(page));
      history.replaceState(null, '', href(q));
    }
    list.replaceChildren(
      ...hits
        .slice((page - 1) * pageSize, page * pageSize)
        .map((row) => card(row, data)),
    );
    const pageStatus = en
      ? `${count.format(hits.length)} result${hits.length === 1 ? '' : 's'} · page ${page} of ${pages}`
      : `${count.format(hits.length)} résultat${hits.length === 1 ? '' : 's'} · page ${page} sur ${pages}`;
    const empty =
      (en ? 'No results. ' : 'Aucun résultat. ') +
      coverageText[coverage(data, filters)];
    const updated = en
      ? 'The index has been updated. '
      : 'L’index a été actualisé. ';
    status.textContent =
      (changed ? updated : '') + (hits.length ? pageStatus : empty);
    nav.hidden = pages <= 1;
    previous.disabled = page === 1;
    next.disabled = page === pages;
    pageLabel.textContent = page + ' / ' + pages;
    const move = (step: number) => {
      q.set('page', String(page + step));
      q.set('edition', data.empreinte);
      void show(q, true);
      status.scrollIntoView({ block: 'start' });
    };
    previous.onclick = () => move(-1);
    next.onclick = () => move(1);
  } catch {
    if (s === seq) {
      nav.hidden = true;
      status.textContent = en
        ? 'Search is unavailable. You can still browse the registers by institution below.'
        : 'Recherche indisponible. Les registres par institution restent consultables ci-dessous.';
    }
  }
}
form.hidden = false;
form.addEventListener('submit', (e) => {
  e.preventDefault();
  const q = new URLSearchParams();
  for (const k of keys) {
    const v = control(k).value.trim();
    if (v) q.set(k, v);
  }
  void show(q, true);
});
addEventListener('popstate', () => {
  const q = readFilters();
  restore(q);
  void show(q, false);
});
const current = readFilters();
restore(current);
if (current.size) void show(current, false);
else {
  // Start with the HTML delivered by the server. Fetch the combined index only on use.
  nav.hidden = false;
  previous.disabled = true;
  pageLabel.textContent = 'Page 1';
  next.onclick = () => {
    const q = new URLSearchParams({ page: '2' });
    void show(q, true);
  };
}
