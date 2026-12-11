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
import type { PageRange } from '../lib/pagination';

const key = 'polradar.follow.v1';

function mountSavedViews(clearButton: HTMLButtonElement) {
  const section = document.querySelector<HTMLElement>('#saved-views')!;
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
      section.hidden = !views.length;
      for (const view of views) {
        const item = el('li');
        const link = anchor(view.title, savedViewLink(view));
        link.prepend(
          el('span', view.kind === 'search' ? 'Recherche' : 'Comparaison'),
        );
        const button = el('button', 'Retirer', 'button small');
        button.type = 'button';
        button.setAttribute('aria-label', 'Retirer ' + view.title);
        button.addEventListener('click', async () => {
          if (button.disabled) return;
          button.disabled = true;
          try {
            await removeSavedView(view);
            render(page);
            if (section.hidden) clearButton.focus();
            else {
              title.focus();
              status.textContent = 'Sélection retirée.';
            }
          } catch {
            status.textContent =
              'La sélection est toujours enregistrée. Réessayez.';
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
      section.hidden = false;
      status.textContent =
        'Le stockage local des recherches et comparaisons est indisponible.';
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
  const app = document.querySelector('#follow-app');
  if (!buttons.length && !app) return;
  const openedAt = Date.now();
  const status = document.querySelector<HTMLElement>('#follow-status');
  const clear = document.querySelector<HTMLButtonElement>('#follow-clear');
  let resetFollow: ((failed: boolean) => void) | undefined;
  let clearing = false;
  if (app && clear) {
    const renderSavedViews = mountSavedViews(clear);
    clear.disabled = false;
    clear.addEventListener('click', async () => {
      clearing = true;
      clear.disabled = true;
      let failed = false;
      try {
        localStorage.removeItem(key);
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
        status.textContent =
          'L’effacement du stockage a échoué. Effacez les données du site dans les réglages de votre navigateur.';
    });
  }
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
      transferStatus.textContent = 'Fichier de choix exporté.';
    });
    importForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      const file = fileInput.files?.[0];
      if (!file || clearing || importButton.disabled) return;
      if (file.size > followFileLimit) {
        transferStatus.textContent = 'Le fichier dépasse la limite de 8 Kio.';
        return;
      }
      const before = generation;
      importButton.disabled = true;
      try {
        const selected = importFollowChoices(await file.text(), choices);
        if (clearing || generation !== before) {
          transferStatus.textContent =
            'Les choix ont changé. Validez de nouveau l’import.';
          return;
        }
        const replacement = { ...selected, lastVisit: prefs.lastVisit };
        try {
          localStorage.setItem(key, JSON.stringify(replacement));
        } catch {
          transferStatus.textContent =
            'Le navigateur n’a pas pu enregistrer les choix importés.';
          return;
        }
        available = true;
        prefs = replacement;
        importForm.reset();
        transferStatus.textContent = 'Les choix ont été remplacés.';
        void render();
      } catch {
        transferStatus.textContent =
          'Ce fichier ne contient pas une sélection Polradar valide.';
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
          notice.textContent = 'Le journal des changements est indisponible.';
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
          ? 'Suivi activé'
          : 'Suivi temporaire'
        : `Suivre ${kind === 'candidates' ? 'ce candidat' : 'ce thème'}`;
      button.setAttribute(
        'aria-label',
        `${span.textContent} · ${button.dataset.followName}`,
      );
    }
    if (!app) return;
    updateFeed?.(prefs, previousVisit);
    const result = document.querySelector<HTMLElement>('#follow-results')!,
      feeds = document.querySelector<HTMLElement>('#follow-feeds')!;
    drawMeasures = undefined;
    paginateMeasures?.(0);
    selectedFeeds = [];
    paginateFeeds?.(0);
    if (!prefs.candidates.length && !prefs.themes.length) {
      result.replaceChildren(
        el('p', 'Sélectionnez un candidat ou un thème.', 'notice'),
      );
      feeds.replaceChildren(
        el('p', 'Les flux apparaîtront selon votre sélection.'),
      );
      if (status)
        status.textContent = available
          ? '0 fiche dans votre suivi'
          : 'Le stockage local est indisponible. Votre sélection fonctionne pour cette page uniquement.';
      return;
    }
    let data;
    result.replaceChildren();
    feeds.replaceChildren();
    if (status) status.textContent = 'Chargement des fiches suivies…';
    try {
      data = await corpus();
    } catch {
      if (turn === generation && status)
        status.textContent =
          'Les fiches suivies sont indisponibles. Réessayez en rechargeant cette page.';
      return;
    }
    if (turn !== generation) return;
    const rows = data.measures.filter(
      (measure) =>
        prefs.candidates.includes(measure.candidate) ||
        prefs.themes.includes(measure.theme),
    );
    if (rows.length) {
      drawMeasures = ({ start, end }) => {
        result.replaceChildren(
          ...rows
            .slice(start, end)
            .map((measure) => measureCard(measure, data, true)),
        );
      };
      paginateMeasures?.(rows.length);
    } else
      result.append(
        el('p', 'Aucune fiche disponible pour votre sélection.', 'notice'),
      );
    for (const [kind, ids] of [
      ['candidats', prefs.candidates],
      ['themes', prefs.themes],
    ] as const) {
      for (const id of ids) {
        const name =
          kind === 'candidats'
            ? data.candidates.find((row) => row.id === id)!.name
            : data.themes.find((row) => row.id === id)!.label;
        const link = anchor(name, `/rss/${kind}/${id}.xml`);
        link.prepend(icon('rss'));
        selectedFeeds.push(link);
      }
    }
    feeds.append(...selectedFeeds);
    paginateFeeds?.(selectedFeeds.length);
    if (status)
      status.textContent = available
        ? `${rows.length} fiche${rows.length > 1 ? 's' : ''} dans votre suivi`
        : 'Le stockage local est indisponible. Votre sélection fonctionne pour cette page uniquement.';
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
      button.title = 'Suivi indisponible. Les flux RSS restent accessibles.';
    });
  const journal = document.getElementById('since-status');
  if (journal)
    journal.textContent = 'Le journal des changements est indisponible.';
  const status = document.querySelector('#follow-status');
  if (status)
    status.textContent =
      'Le suivi n’a pas pu être chargé. Les dossiers et les flux RSS restent accessibles.';
});
