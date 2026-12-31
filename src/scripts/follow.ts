import {
  corpus,
  publicData,
  el,
  anchor,
  icon,
  measureCard,
  download,
} from './ui';
import { safePreferences } from '../lib/features.mjs';
import {
  exportFollowChoices,
  followFileLimit,
  importFollowChoices,
} from '../lib/follow-transfer.mjs';
import {
  clearSavedViews,
  readSavedViews,
  removeSavedView,
  savedViewLink,
  savedViewsKey,
} from './saved-views';
import { localPager } from './pager';
import { pageSize, type PageRange } from '../lib/pagination';
import { english, t } from './browser-copy';
import { collectiveLabel, unspecifiedCollective } from '../lib/attribution.mjs';

import { visitKey, watchKey } from '../lib/radar/watch-key.mjs';
const key = 'polradar.follow.v1';
type EnglishRecord = {
  id: string;
  versionId: string;
  summary: string;
  title: string;
  detailUrl?: string;
};

function englishCard(
  measure: Awaited<ReturnType<typeof corpus>>['measures'][number],
  name: string,
  record?: EnglishRecord,
  chart?: HTMLAnchorElement,
) {
  const article = el('article', undefined, 'measure-row compact');
  const symbol = el('span', undefined, 'measure-symbol');
  symbol.append(icon(measure.theme));
  const content = el('div', undefined, 'measure-content');
  const heading = el('h3');
  const author = collectiveLabel(measure);
  const scope = {
    campagne: '2027 campaign',
    parti: 'Party programme',
    orientation: 'Policy position',
    archive: '2022 archive',
  }[measure.scope];
  const frenchPath = '/mesures/' + measure.id + '/';
  const englishPath = '/en/records/' + measure.id + '/';
  const translated =
    record?.versionId === measure.id + '-v' + measure.revision
      ? record
      : undefined;
  const link = translated?.detailUrl === englishPath ? englishPath : frenchPath;
  const title = anchor(translated?.title ?? measure.title, link);
  if (!translated) title.lang = 'fr';
  if (link === frenchPath) title.hreflang = 'fr';
  heading.append(title);
  const details = el('div', undefined, 'measure-meta');
  details.append(
    author
      ? el(
          'strong',
          author === unspecifiedCollective ? 'Party document' : author,
        )
      : anchor(name, '/en/candidates/' + measure.candidate + '/'),
    el('span', scope, 'tag'),
  );
  content.append(details, heading);
  if (translated) content.append(el('p', translated.summary));
  if (chart) content.append(chart);
  article.append(symbol, content);
  return article;
}

function mountSavedViews(clearButton: HTMLButtonElement) {
  const section = document.querySelector<HTMLElement>('#saved-views')!;
  const shortcut = document.querySelector<HTMLAnchorElement>(
    'a[href="#saved-views"]',
  )!;
  const title = document.querySelector<HTMLElement>('#saved-views-title')!;
  const list = document.querySelector<HTMLUListElement>('#saved-views-list')!;
  const status = document.querySelector<HTMLElement>('#saved-views-status')!;
  let page = 1;
  const paginate = localPager(
    document.getElementById('saved-view-pages')!,
    (range) => {
      page = range.page;
      [...list.children].forEach((row, i) => {
        (row as HTMLElement).hidden = i < range.start || i >= range.end;
      });
    },
  );

  function render(requested = 1) {
    list.replaceChildren();
    status.textContent = '';
    try {
      const views = readSavedViews();
      shortcut.hidden = section.hidden = !views.length;
      for (const view of views) {
        const item = el('li');
        const link = anchor(view.title, savedViewLink(view));
        link.hreflang = view.language ?? 'fr';
        link.prepend(
          el(
            'span',
            view.kind === 'reading'
              ? t('Lecture', 'Reading')
              : view.kind === 'search'
                ? t('Recherche', 'Search')
                : t('Comparaison', 'Comparison'),
          ),
        );
        const button = el('button', t('Retirer', 'Remove'), 'button small');
        button.type = 'button';
        button.setAttribute(
          'aria-label',
          t('Retirer ', 'Remove ') + view.title,
        );
        button.addEventListener('click', async () => {
          if (button.disabled) return;
          button.disabled = true;
          try {
            await removeSavedView(view);
            render(page);
            if (section.hidden) clearButton.focus();
            else {
              title.focus();
              status.textContent = t(
                'Sélection retirée.',
                'Saved view removed.',
              );
            }
          } catch {
            status.textContent = t(
              'La sélection est toujours enregistrée. Réessayez.',
              'The view is still saved. Try removing it again.',
            );
            button.disabled = false;
            button.focus();
          }
        });
        item.append(link, button);
        list.append(item);
      }
      paginate(views.length, requested);
    } catch {
      paginate(0);
      shortcut.hidden = section.hidden = false;
      status.textContent = t(
        'Le stockage local des sélections est indisponible.',
        'Saved selections are unavailable in this browser.',
      );
    }
  }
  window.addEventListener('storage', (event) => {
    if (event.key === savedViewsKey || event.key === null) render();
  });
  render();
  return render;
}
async function start() {
  const buttons = Array.from(
    document.querySelectorAll<HTMLButtonElement>('[data-follow-kind]'),
  );
  const app = document.querySelector<HTMLElement>('#follow-app');
  if (!buttons.length && !app) return;
  const openedAt = Date.now();
  const status = document.querySelector<HTMLElement>('#follow-status');
  const clear = document.querySelector<HTMLButtonElement>('#follow-clear');
  let resetFollow: ((failed: boolean) => void) | undefined;
  let clearing = false;
  if (app && clear) {
    const renderSavedViews = mountSavedViews(clear);
    const radarCount = document.querySelector('[data-radar-count]');
    const showRadarCount = () => {
      if (!radarCount) return;
      try {
        const raw = localStorage.getItem(watchKey);
        const saved = raw && raw.length <= 1000000 ? JSON.parse(raw) : [];
        radarCount.textContent =
          Array.isArray(saved) && saved.length && saved.length <= 16
            ? '(' + saved.length + ')'
            : '';
      } catch {
        radarCount.textContent = '';
      }
    };
    showRadarCount();
    window.addEventListener('pageshow', showRadarCount);
    window.addEventListener('storage', showRadarCount);
    clear.disabled = false;
    clear.addEventListener('click', async () => {
      clearing = true;
      clear.disabled = true;
      let failed = false;
      try {
        localStorage.removeItem(key);
        localStorage.removeItem(watchKey);
        localStorage.removeItem(visitKey);
        showRadarCount();
      } catch {
        failed = true;
      }
      try {
        await clearSavedViews();
      } catch {
        failed = true;
      }
      resetFollow?.(failed);
      clearing = false;
      clear.disabled = false;
      renderSavedViews();
      if (failed && status)
        status.textContent = t(
          'L’effacement du stockage a échoué. Effacez les données du site dans les réglages de votre navigateur.',
          'The watchlist could not be cleared. Clear this site’s data in your browser settings.',
        );
    });
  }
  let englishRecords: Promise<Map<string, EnglishRecord>> | undefined;
  const choices = await publicData<{ candidates: string[]; themes: string[] }>(
    '/data/choix-suivi.json',
  );
  let raw = '';
  let available = true;
  try {
    raw = localStorage.getItem(key) || '';
  } catch {
    available = false;
  }
  let prefs = safePreferences(raw, choices.candidates, choices.themes);
  const visit = Date.parse(prefs.lastVisit ?? '');
  let previousVisit = visit <= openedAt ? visit : null;
  let generation = 0;
  if (app) {
    const transfer = document.querySelector<HTMLElement>('#follow-transfer')!;
    const transferStatus = document.querySelector('#follow-transfer-status')!;
    const importForm =
      document.querySelector<HTMLFormElement>('#follow-import')!;
    const fileInput = document.querySelector<HTMLInputElement>('#follow-file')!;
    const importButton = importForm.querySelector('button')!;
    transfer.hidden = false;
    document.querySelector('#follow-export')!.addEventListener('click', () => {
      download(
        exportFollowChoices(prefs),
        'application/json;charset=utf-8',
        'polradar-suivi.json',
      );
      transferStatus.textContent = t(
        'Fichier de choix exporté.',
        'Watchlist file exported.',
      );
    });
    importForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      const file = fileInput.files?.[0];
      if (!file || clearing || importButton.disabled) return;
      if (file.size > followFileLimit) {
        transferStatus.textContent = t(
          'Le fichier dépasse la limite de 8 Kio.',
          'The file exceeds the 8 KiB limit.',
        );
        return;
      }
      const before = generation;
      importButton.disabled = true;
      try {
        const selected = importFollowChoices(await file.text(), choices);
        if (clearing || generation !== before) {
          transferStatus.textContent = t(
            'Les choix ont changé. Validez de nouveau l’import.',
            'Your watchlist changed. Submit the import again.',
          );
          return;
        }
        const replacement = { ...selected, lastVisit: prefs.lastVisit };
        try {
          localStorage.setItem(key, JSON.stringify(replacement));
        } catch {
          transferStatus.textContent = t(
            'Le navigateur n’a pas pu enregistrer les choix importés.',
            'The browser could not save the imported choices.',
          );
          return;
        }
        available = true;
        prefs = replacement;
        importForm.reset();
        transferStatus.textContent = t(
          'Les choix ont été remplacés.',
          'Your watchlist choices were replaced.',
        );
        void render();
      } catch {
        transferStatus.textContent = t(
          'Ce fichier ne contient pas une sélection Polradar valide.',
          'This file does not contain a valid Polradar watchlist.',
        );
      } finally {
        importButton.disabled = false;
      }
    });
  }
  let updateFeed:
    | ((
        preferences: { candidates: string[]; themes: string[] },
        visit: number | null,
      ) => void)
    | undefined;
  if (app)
    void import('./follow-since')
      .then(({ mountChangeFeed }) => {
        const names = new Map(
          buttons
            .filter((button) => button.dataset.followKind === 'candidate')
            .map((button) => [
              button.dataset.followId!,
              button.dataset.followName!,
            ]),
        );
        updateFeed = mountChangeFeed(names, recordVisit);
        updateFeed(prefs, previousVisit);
      })
      .catch(() => {
        const notice = document.getElementById('since-status');
        if (notice)
          notice.textContent = t(
            'Le journal des changements est indisponible.',
            'The change log is unavailable.',
          );
      });
  function save() {
    try {
      localStorage.setItem(key, JSON.stringify(prefs));
      return true;
    } catch {
      available = false;
      return false;
    }
  }
  function recordVisit() {
    if (!available || clearing) return;
    const lastVisit = new Date(openedAt).toISOString();
    if (prefs.lastVisit === lastVisit) return;
    try {
      const stored = safePreferences(
        localStorage.getItem(key) || '',
        choices.candidates,
        choices.themes,
      );
      for (const kind of ['candidates', 'themes'] as const) {
        if (
          stored[kind].length !== prefs[kind].length ||
          !stored[kind].every((id: string) => prefs[kind].includes(id))
        )
          return;
      }
      const newerVisit = Date.parse(stored.lastVisit ?? '');
      if (newerVisit >= openedAt && newerVisit <= Date.now()) return;
      localStorage.setItem(key, JSON.stringify({ ...stored, lastVisit }));
      prefs.lastVisit = lastVisit;
    } catch {
      available = false;
    }
  }
  let drawMeasures: ((range: PageRange) => void) | undefined;
  const measurePages = document.getElementById('follow-measure-pages');
  const chartFilter = document.getElementById('follow-chart-filter');
  const chartsOnly = chartFilter?.querySelector('input');
  const paginateMeasures =
    measurePages && localPager(measurePages, (range) => drawMeasures?.(range));
  const feedPages = document.getElementById('follow-selected-feed-pages');
  let selectedFeeds: HTMLAnchorElement[] = [];
  const paginateFeeds =
    feedPages &&
    localPager(feedPages, ({ start, end }) => {
      selectedFeeds.forEach(
        (link, index) => (link.hidden = index < start || index >= end),
      );
    });
  async function render() {
    const turn = ++generation;
    for (const button of buttons) {
      button.disabled = false;
      const kind =
          button.dataset.followKind === 'candidate' ? 'candidates' : 'themes',
        id = button.dataset.followId!;
      const active = prefs[kind].includes(id);
      button.setAttribute('aria-pressed', String(active));
      const span = button.querySelector('span')!;
      span.textContent = active
        ? available
          ? t('Suivi activé', 'Following')
          : t('Suivi temporaire', 'Following on this page')
        : kind === 'candidates'
          ? t('Suivre ce candidat', 'Follow this candidate')
          : t('Suivre ce thème', 'Follow this topic');
      button.setAttribute(
        'aria-label',
        `${span.textContent} · ${button.dataset.followName}`,
      );
    }
    if (!app) return;
    for (const kind of ['candidates', 'themes'] as const) {
      const count = app.querySelector<HTMLElement>(
        `[data-follow-count="${kind}"]`,
      );
      if (count)
        count.textContent =
          count
            .closest('section')!
            .querySelectorAll('[data-follow-kind][aria-pressed="true"]')
            .length + ' /';
    }
    updateFeed?.(prefs, previousVisit);
    const result = document.querySelector<HTMLElement>('#follow-results')!,
      feeds = document.querySelector<HTMLElement>('#follow-feeds')!;
    drawMeasures = undefined;
    if (chartFilter && chartsOnly) {
      chartFilter.hidden = true;
      chartsOnly.onchange = null;
      chartsOnly.checked = false;
    }
    paginateMeasures?.(0);
    selectedFeeds = [];
    paginateFeeds?.(0);
    const choices = document.getElementById('choisir-suivi');
    const changes = document.getElementById('depuis-hier');
    if (choices && changes && !choices.contains(document.activeElement)) {
      if (prefs.candidates.length || prefs.themes.length)
        choices.before(changes);
      else choices.after(changes);
    }
    if (!prefs.candidates.length && !prefs.themes.length) {
      result.replaceChildren(
        el(
          'p',
          t(
            'Sélectionnez un candidat ou un thème.',
            'Choose a candidate or topic.',
          ),
          'notice',
        ),
      );
      feeds.replaceChildren(
        el(
          'p',
          t(
            'Les flux apparaîtront selon votre sélection.',
            'Your selected feeds will appear here.',
          ),
        ),
      );
      if (status)
        status.textContent = available
          ? t('0 fiche dans votre suivi', 'No followed records')
          : t(
              'Le stockage local est indisponible. Votre sélection fonctionne pour cette page uniquement.',
              'Browser storage is unavailable. Your choices apply to this page only.',
            );
      return;
    }
    let data, economy;
    result.replaceChildren();
    feeds.replaceChildren();
    if (status)
      status.textContent = t(
        'Chargement des fiches suivies…',
        'Loading followed records…',
      );
    try {
      [data, economy] = await Promise.all([
        corpus(),
        import('./comparison-insight').catch(() => undefined),
      ]);
    } catch {
      if (turn === generation && status)
        status.textContent = t(
          'Les fiches suivies sont indisponibles. Réessayez en rechargeant cette page.',
          'Followed records are unavailable. Reload the page to try again.',
        );
      return;
    }
    if (turn !== generation) return;
    const rows = data.measures.filter(
      (measure) =>
        prefs.candidates.includes(measure.candidate) ||
        prefs.themes.includes(measure.theme),
    );
    let translations: Map<string, EnglishRecord> | undefined;
    if (english && rows.length) {
      englishRecords ??= publicData<{
        sourceCommit: string;
        policies: EnglishRecord[];
      }>('/api/presentations-en.json')
        .then(({ sourceCommit, policies }) => {
          if (sourceCommit !== app.dataset.revision)
            throw Error('Translation edition changed');
          return new Map(policies.map((row) => [row.versionId, row]));
        })
        .catch(() => {
          englishRecords = undefined;
          return new Map();
        });
      translations = await englishRecords;
      if (turn !== generation) return;
    }
    const names = new Map(data.candidates.map(({ id, name }) => [id, name]));
    if (rows.length) {
      // Only reviewed versions in this edition can contribute to the filter.
      const charts = new Map<string, HTMLAnchorElement>();
      for (const measure of rows) {
        const version = measure.id + '-v' + measure.revision;
        const chart = economy?.comparisonInsight(version);
        if (!chart) continue;
        if (
          english &&
          translations?.get(version)?.detailUrl !==
            '/en/records/' + measure.id + '/'
        )
          continue;
        charts.set(measure.id, chart);
      }
      let visible = rows;
      let allPage = 1;
      if (chartFilter && chartsOnly && charts.size && rows.length > pageSize) {
        chartFilter.querySelector('span')!.textContent = String(charts.size);
        chartFilter.hidden = false;
        chartsOnly.onchange = () => {
          visible = chartsOnly.checked
            ? rows.filter((m) => charts.has(m.id))
            : rows;
          paginateMeasures?.(visible.length, chartsOnly.checked ? 1 : allPage);
        };
      }
      drawMeasures = ({ start, end, page }) => {
        if (visible === rows) allPage = page;
        result.replaceChildren(
          ...visible
            .slice(start, end)
            .map((measure) =>
              english
                ? englishCard(
                    measure,
                    names.get(measure.candidate)!,
                    translations?.get(measure.id + '-v' + measure.revision),
                    charts.get(measure.id),
                  )
                : measureCard(
                    measure,
                    data,
                    true,
                    'h3',
                    undefined,
                    undefined,
                    charts.get(measure.id),
                  ),
            ),
        );
      };
      paginateMeasures?.(rows.length);
    } else
      result.append(
        el(
          'p',
          t(
            'Aucune fiche disponible pour votre sélection.',
            'There are no records for the current selection.',
          ),
          'notice',
        ),
      );
    for (const [kind, ids] of [
      ['candidats', prefs.candidates],
      ['themes', prefs.themes],
    ] as const) {
      for (const id of ids) {
        const name =
          kind === 'candidats'
            ? data.candidates.find((row) => row.id === id)!.name
            : ((english
                ? buttons.find(
                    (button) =>
                      button.dataset.followId === id &&
                      button.dataset.followKind === 'theme',
                  )?.dataset.followName
                : undefined) ??
              data.themes.find((row) => row.id === id)!.label);
        const englishKind = kind === 'candidats' ? 'candidates' : 'topics';
        const link = anchor(
          name,
          t(`/rss/${kind}/${id}.xml`, `/en/rss/${englishKind}/${id}.xml`),
        );
        link.prepend(icon('rss'));
        selectedFeeds.push(link);
      }
    }
    feeds.append(...selectedFeeds);
    paginateFeeds?.(selectedFeeds.length);
    if (status)
      status.textContent = available
        ? english
          ? String(rows.length) +
            ' followed record' +
            (rows.length === 1 ? '' : 's')
          : `${rows.length} fiche${rows.length > 1 ? 's' : ''} dans votre suivi`
        : t(
            'Le stockage local est indisponible. Votre sélection fonctionne pour cette page uniquement.',
            'Browser storage is unavailable. Your choices apply to this page only.',
          );
  }
  for (const button of buttons)
    button.addEventListener('click', () => {
      if (clearing) return;
      const kind =
          button.dataset.followKind === 'candidate' ? 'candidates' : 'themes',
        id = button.dataset.followId!;
      prefs[kind] = prefs[kind].includes(id)
        ? prefs[kind].filter((value: string) => value !== id)
        : [...prefs[kind], id];
      save();
      void render();
    });
  resetFollow = (failed) => {
    prefs = { candidates: [], themes: [], lastVisit: null };
    previousVisit = null;
    if (failed) available = false;
    const transferStatus = document.querySelector('#follow-transfer-status');
    if (transferStatus) transferStatus.textContent = '';
    void render();
  };
  void render();
}
start().catch(() => {
  document
    .querySelectorAll<HTMLButtonElement>('[data-follow-kind]')
    .forEach((button) => {
      button.disabled = true;
      button.title = t(
        'Suivi indisponible. Les flux RSS restent accessibles.',
        'The watchlist is unavailable. RSS feeds are still available.',
      );
    });
  const journal = document.getElementById('since-status');
  if (journal)
    journal.textContent = t(
      'Le journal des changements est indisponible.',
      'The change log is unavailable.',
    );
  const status = document.querySelector('#follow-status');
  if (status)
    status.textContent = t(
      'Le suivi n’a pas pu être chargé. Les dossiers et les flux RSS restent accessibles.',
      'The watchlist failed to load. Research folders and RSS feeds are still available.',
    );
});
