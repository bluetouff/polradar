import { measureChanges } from '../lib/follow-measures.mjs';
import { detailDate, type Change, type ChangeState } from '../lib/follow-view';
import {
  followWindow,
  withinWindow,
  sharedChange,
} from '../lib/follow-window.mjs';
import { el, anchor, corpus } from './ui';
import { localPager } from './pager';
import { english, t } from './browser-copy';

type Prefs = { candidates: string[]; themes: string[] };
type Period = '24' | '168' | 'visit';
function localized<T extends HTMLElement>(node: T, lang?: 'fr' | 'en') {
  if (english && lang) node.lang = lang;
  return node;
}

function statePanel(side: 'before' | 'after', state: ChangeState | null) {
  const panel = el('section', undefined, 'change-side change-' + side);
  panel.append(
    el('h4', side === 'before' ? t('Avant', 'Before') : t('Après', 'After')),
  );
  if (!state) {
    panel.append(
      el(
        'p',
        side === 'before'
          ? t(
              'Première inscription dans Polradar.',
              'First recorded in Polradar.',
            )
          : t('Fiche retirée du corpus.', 'Record withdrawn from the corpus.'),
      ),
    );
    return panel;
  }
  const info = el('dl');
  for (const field of state.fields)
    info.append(
      el('dt', field.label),
      localized(el('dd', field.text), field.lang),
    );
  panel.append(info);
  if (state.sources.length) {
    const sources = el('details', undefined, 'change-sources'),
      list = el('ul');
    sources.append(
      el(
        'summary',
        state.sources.length > 1
          ? 'Sources (' + state.sources.length + ')'
          : 'Source',
      ),
    );
    for (const ref of state.sources) {
      const item = el('li');
      item.append(localized(anchor(ref.label, ref.url), ref.lang ?? 'fr'));
      if (ref.locator) item.append(localized(el('small', ref.locator), 'fr'));
      list.append(item);
    }
    sources.append(list);
    panel.append(sources);
  }
  return panel;
}
function changeCard(row: Change, names: Map<string, string>) {
  const card = el('article', undefined, 'change-card');
  const meta = el('div', undefined, 'change-meta'),
    time = el('time', detailDate(row, english ? 'en' : 'fr'), 'since-time');
  time.dateTime = row.at || row.day;
  const kind = english
    ? {
        mesure: 'Policy record',
        agenda: 'Campaign event',
        vote: 'Vote',
        evolution: 'Programme change',
      }[row.kind]
    : row.label;
  meta.append(el('span', kind, 'since-kind'), time);
  const person = names.get(row.candidate) ?? row.candidate;
  const author = row.author
    ? row.author + t(' · dossier ', ' · in the dossier for ') + person
    : person;
  card.append(
    meta,
    el('p', author, 'change-author'),
    localized(el('h3', row.title), row.titleLang),
    localized(el('p', row.context, 'change-context'), row.contextLang),
  );
  const states = el('div', undefined, 'change-states');
  states.append(
    statePanel('before', row.before),
    statePanel('after', row.after),
  );
  const links = el('div', undefined, 'change-links');
  const permalink = anchor(
    t('Lien permanent', 'Permanent link'),
    t('/suivi/', '/en/watchlist/') + '#changement=' + row.day + ':' + row.id,
  );
  permalink.setAttribute(
    'aria-label',
    t('Lien permanent · ', 'Permanent link · ') + row.title,
  );
  const source = anchor(
    row.kind === 'agenda'
      ? t('Ouvrir le rendez-vous', 'Open the event')
      : row.kind === 'vote'
        ? t('Consulter le scrutin', 'Open the vote')
        : row.kind === 'evolution'
          ? t('Comparer les documents', 'Compare the documents')
          : t('Consulter la fiche', 'Open the record'),
    row.href,
  );
  links.append(source, permalink);
  card.append(states, links);
  return card;
}
export function mountChangeFeed(
  names: Map<string, string>,
  recordVisit: () => void,
) {
  let byVersion: Map<string, Change> | undefined;
  async function expand(entries: (Change | string)[], day: string) {
    const hasReferences = entries.some((entry) => typeof entry === 'string');
    if (
      (hasReferences && !byVersion) ||
      entries.some(
        (entry) => typeof entry !== 'string' && !names.has(entry.candidate),
      )
    ) {
      const data = await corpus();
      for (const candidate of data.candidates)
        names.set(candidate.id, candidate.name);
      if (hasReferences)
        byVersion ??= new Map(
          measureChanges(data).map((row: Change) => [row.id, row]),
        );
    }
    return entries.map((entry) => {
      if (typeof entry !== 'string') return entry;
      const row = byVersion?.get(entry);
      if (!row || row.day !== day) throw Error('Version de suivi indisponible');
      return row;
    });
  }
  const root = document.getElementById('depuis-hier')!,
    dates = root.dataset.days!.split(',').filter(Boolean);
  const cards = document.getElementById('since-cards')!,
    status = document.getElementById('since-status')!;
  const all = document.querySelector<HTMLButtonElement>('#since-all')!,
    back = document.getElementById('since-return')!,
    visitOption = document.getElementById('since-visit-period')!,
    inputs = root.querySelectorAll<HTMLInputElement>('input[name=since-hours]');
  const cache = new Map<string, Promise<Change[]>>();
  let prefs: Prefs | undefined,
    previousVisit: number | null = null,
    period: Period = '24',
    generation = 0,
    everyone = false;
  let shown: Change[] = [];
  let visiblePage = 1;
  const paginate = localPager(
    document.getElementById('since-pages')!,
    ({ start, end, page }) => {
      visiblePage = page;
      cards.replaceChildren(
        ...shown.slice(start, end).map((row) => changeCard(row, names)),
      );
    },
    6,
  );
  const loadDay = (day: string) => {
    let data = cache.get(day);
    if (!data) {
      data = fetch(t('/api/suivi/', '/en/watchlist/changes/') + day + '.json', {
        credentials: 'omit',
        redirect: 'error',
      })
        .then(async (r) => {
          if (!r.ok) throw Error('Journal indisponible');
          if (!english)
            return expand((await r.json()) as (Change | string)[], day);
          const journal = (await r.json()) as {
            sourceCommit: string | null;
            entries: Change[];
          };
          if (
            journal.sourceCommit !==
            document.getElementById('follow-app')?.dataset.revision
          )
            throw Error('Journal edition changed');
          await expand(journal.entries, day);
          return journal.entries;
        })
        .catch((err) => {
          cache.delete(day);
          throw err;
        });
      cache.set(day, data);
    }
    return data;
  };
  async function render(requestedPage = 1) {
    if (!prefs) return;
    const { candidates, themes } = prefs;
    const turn = ++generation,
      shared = sharedChange(location.hash, dates);
    const selection = candidates.length + themes.length;
    const now = Date.now();
    const canUseVisit =
      selection > 0 &&
      previousVisit !== null &&
      previousVisit <= now &&
      !everyone;
    const activePeriod = period === 'visit' && !canUseVisit ? '24' : period;
    const visitRange = followWindow(now, 168, previousVisit);
    const range =
      activePeriod === 'visit'
        ? visitRange
        : followWindow(now, Number(activePeriod));
    shown = [];
    paginate(0);
    back.hidden = !shared;
    all.hidden = Boolean(shared);
    all.setAttribute('aria-pressed', String(everyone));
    all.textContent = everyone
      ? t('Afficher mon suivi', 'Show my watchlist')
      : t('Toute la campagne', 'Entire campaign');
    visitOption.hidden = !canUseVisit;
    for (const input of inputs) {
      input.disabled =
        Boolean(shared) || (input.value === 'visit' && !canUseVisit);
      input.checked = input.value === activePeriod;
    }
    if (shared && !shared.day) {
      status.textContent = t(
        'Ce lien ne correspond à aucun changement publié.',
        'This link does not match a published change.',
      );
      return;
    }
    if (!shared && !selection && !everyone) {
      status.textContent = t(
        'Choisissez un candidat ou un thème, ou consultez toute la campagne.',
        'Choose a candidate or topic, or show the entire campaign.',
      );
      return;
    }
    status.textContent = t('Chargement des changements…', 'Loading changes…');
    const days = shared
      ? [shared.day as string]
      : dates.filter((day) => day >= range.first && day <= range.last);
    try {
      const rows = (await Promise.all(days.map(loadDay))).flat();
      if (turn !== generation) return;
      shown = shared
        ? rows.filter((row) => row.id === shared.id)
        : rows.filter(
            (row) =>
              withinWindow(row, range) &&
              (everyone ||
                candidates.includes(row.candidate) ||
                row.themes.some((t) => themes.includes(t))),
          );
      shown.sort(
        (a, b) =>
          b.day.localeCompare(a.day) ||
          (Date.parse(b.at ?? '') || 0) - (Date.parse(a.at ?? '') || 0) ||
          a.title.localeCompare(b.title, 'fr') ||
          a.id.localeCompare(b.id),
      );
      const count = shown.length;
      const includesUndatedHours =
        range.usesVisit &&
        shown.some((row) => row.day === range.first && !row.at);
      const periodLabel =
        activePeriod === 'visit'
          ? range.usesVisit
            ? t(' depuis votre dernière visite.', ' since your last visit.')
            : t(
                ' sur les 7 derniers jours. Votre dernière visite est plus ancienne.',
                ' in the past seven days. Your last visit was earlier.',
              )
          : activePeriod === '24'
            ? t(' sur les dernières 24 heures.', ' in the past 24 hours.')
            : t(' sur les 7 derniers jours.', ' in the past seven days.');
      status.textContent = shared
        ? count
          ? t('Changement partagé.', 'Shared change.')
          : t(
              'Ce changement est introuvable.',
              'This change could not be found.',
            )
        : (count
            ? count + t(' changement', ' change') + (count > 1 ? 's' : '')
            : t('Aucun changement', 'No changes')) +
          (everyone
            ? t(' pour toute la campagne', ' across the campaign')
            : t(' dans votre sélection', ' in your selection')) +
          periodLabel +
          (includesUndatedHours
            ? t(
                ' Les éléments du jour de votre visite dont l’heure est inconnue sont inclus.',
                ' Entries from the day of your visit with no recorded time are included.',
              )
            : '');
      paginate(shown.length, requestedPage);
      if (
        !shared &&
        !everyone &&
        root.dataset.complete === 'true' &&
        (previousVisit === null || range.start <= visitRange.start)
      )
        recordVisit();
    } catch {
      if (turn === generation)
        status.textContent = t(
          'Le journal de cette période est indisponible. Rechargez la page pour réessayer.',
          'The log for this period is unavailable. Reload the page to try again.',
        );
    }
  }
  all.addEventListener('click', () => {
    everyone = !everyone;
    void render();
  });
  for (const input of inputs)
    input.addEventListener('change', () => {
      period =
        input.value === '168' || input.value === 'visit' ? input.value : '24';
      void render();
    });
  const onHash = () => {
    void render();
    if (location.hash.startsWith('#changement='))
      root.scrollIntoView({ block: 'start' });
  };
  window.addEventListener('hashchange', onHash);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) void render(visiblePage);
  });
  if (location.hash.startsWith('#changement='))
    root.scrollIntoView({ block: 'start' });
  return (value: Prefs, visit: number | null) => {
    if (
      !prefs &&
      visit !== null &&
      (value.candidates.length || value.themes.length)
    )
      period = 'visit';
    prefs = value;
    previousVisit = visit;
    everyone = false;
    void render();
  };
}
