import {
  communeDataPath,
  updateCommuneIndex,
  searchKey,
  searchCommunes,
  parseCommuneLink,
  communeLink,
} from '../lib/communes.mjs';
import {
  aplPage,
  aplTerritoryLabel,
  sruFacts,
  sruPage,
  type Sru,
} from '../lib/dossiers-territoriaux';
import { renderAplResult } from './apl-result';
import { renderSruResult } from './sru-result';
import { bindChartTheme, carbonImage } from './chart-theme';
import { sruPicture, sruImageUrl, sruEmbedCode } from '../lib/sru-graph';
type Commune = { code: string; name: string; key: string };
async function loadFile(url: string) {
  const response = await fetch(url, { credentials: 'omit' });
  if (!response.ok) throw Error('Édition indisponible');
  return response.json();
}
function start(root: HTMLElement) {
  const language = document.documentElement.lang === 'en' ? 'en' : 'fr';
  const t = (fr: string, en: string) => (language === 'en' ? en : fr);
  const form = root.querySelector<HTMLFormElement>('[data-form]')!,
    input = form.querySelector('input')!;
  const matches = root.querySelector<HTMLUListElement>('#territory-matches')!,
    feedback = root.querySelector<HTMLElement>('[data-feedback]')!;
  const place = root.querySelector<HTMLElement>('[data-place]')!,
    facts = root.querySelector<HTMLElement>('[data-facts]'),
    result = root.querySelector<HTMLElement>('.terrain-result')!;
  const aplCard = root.querySelector<HTMLElement>('[data-apl-result]');
  const sruCard = root.querySelector<HTMLElement>('[data-sru-result]');
  const aplTerritory = root.querySelector<HTMLElement>('[data-apl-territory]');
  const aplUnavailable = root.querySelector<HTMLElement>(
    '[data-apl-unavailable]',
  );
  const copy = root.querySelector<HTMLButtonElement>('[data-copy]');
  const share = root.querySelector<HTMLButtonElement>('[data-share-commune]');
  const shareStatus = root.querySelector<HTMLElement>('[data-share-status]');
  const shareFallback = root.querySelector<HTMLElement>(
    '[data-share-fallback]',
  );
  const shareUrl = shareFallback?.querySelector('input');
  let selectedCode = '75056';
  const figure = root.querySelector<HTMLElement>('[data-local-figure]');
  const chart = figure?.querySelector<HTMLImageElement>('[data-chart]');
  const download = figure?.querySelector<HTMLAnchorElement>('[data-download]');
  const snippet = figure?.querySelector('textarea');
  let original = download?.href;
  let embed = snippet?.defaultValue;
  let carbon = false;
  function draw(code: string) {
    if (!original || !embed || !chart || !download || !snippet) return;
    const url = carbon ? carbonImage(original) : original;
    chart.src = download.href = url;
    download.download =
      'polradar-sru-' + code + (carbon ? '-carbone.svg' : '.svg');
    snippet.value = embed.replace(original, url);
  }
  if (figure)
    bindChartTheme('commune', (dark) => {
      carbon = dark;
      draw(selectedCode);
    });
  const contextArea = root.querySelector<HTMLElement>('[data-local-context]');
  const extra =
    contextArea && root.dataset.crossApl
      ? import('./local-context').then(({ territoryContext }) =>
          territoryContext(contextArea, root.dataset.crossApl!, language),
        )
      : undefined;
  const known = () =>
    Promise.all([
      loadFile(communeDataPath + 'index.json'),
      loadFile(root.dataset.names!),
    ]).then(([baseline, changes]) =>
      updateCommuneIndex(baseline, changes).map(([code, name]) => ({
        code,
        name,
        key: searchKey(name),
      })),
    );
  let directory: ReturnType<typeof known> | undefined,
    observations: Promise<Record<string, number | Sru>> | undefined;
  function names() {
    return (directory ??= known().catch((error) => {
      directory = undefined;
      throw error;
    }));
  }
  function values() {
    return (observations ??= loadFile(root.dataset.values!).catch((error) => {
      observations = undefined;
      throw error;
    }));
  }
  let sequence = 0;
  function clear() {
    matches.replaceChildren();
    matches.hidden = true;
  }
  function statusError() {
    feedback.textContent = t(
      'Chargement impossible. Vous pouvez relancer la recherche ou consulter le fichier officiel.',
      'The data could not be loaded. Try the search again or open the official file.',
    );
  }
  async function show(code: string, reveal?: 'focus' | 'scroll') {
    const seq = ++sequence;
    clear();
    try {
      const [list, data] = await Promise.all([names(), values()]);
      if (seq !== sequence) return;
      const entry = list.find((e) => e.code === code);
      if (!entry) {
        result.hidden = true;
        feedback.textContent = t(
          'Code Insee absent de cet annuaire.',
          'This Insee code is absent from the directory.',
        );
        return;
      }
      const record = Object.hasOwn(data, code) ? data[code] : undefined;
      if (extra) {
        const update = await extra;
        await update(code, () => seq === sequence);
        if (seq !== sequence) return;
      }
      const small = document.createElement('small');
      small.textContent = code;
      place.replaceChildren(document.createTextNode(entry.name + ' '), small);
      const housing = record && typeof record === 'object' ? record : undefined;
      if (facts) {
        const fragment = document.createDocumentFragment();
        for (const [label, val] of sruFacts(housing, !sruCard, language)) {
          const div = document.createElement('div'),
            dt = document.createElement('dt'),
            dd = document.createElement('dd');
          dt.textContent = label;
          dd.textContent = val;
          div.append(dt, dd);
          fragment.append(div);
        }
        facts.replaceChildren(fragment);
      }
      if (sruCard) renderSruResult(sruCard, housing);
      if (aplCard && aplTerritory && aplUnavailable) {
        const value =
          typeof record === 'number' && Number.isFinite(record)
            ? record
            : undefined;
        renderAplResult(aplCard, value);
        aplTerritory.textContent = aplTerritoryLabel(code, language);
        aplTerritory.hidden = value === undefined;
        aplUnavailable.hidden = value !== undefined;
      }
      if (figure) {
        figure.hidden = typeof record !== 'object' || record === null;
        if (record && typeof record === 'object') {
          const { svg, alt } = sruPicture(entry.name, code, record, language);
          if (chart) chart.alt = alt;
          original = sruImageUrl(svg);
          embed = sruEmbedCode(entry.name, code, record, language);
          draw(code);
        }
      }
      selectedCode = code;
      const election = document.querySelector<HTMLAnchorElement>(
        '[data-election-link]',
      );
      if (election) election.hash = communeLink(code);
      if (shareStatus) shareStatus.textContent = '';
      if (shareFallback) shareFallback.hidden = true;
      result.hidden = false;
      input.value = entry.name;
      feedback.textContent =
        aplCard || sruCard
          ? ''
          : t('Résultats affichés pour ', 'Showing results for ') +
            entry.name +
            ' (' +
            code +
            ').';
      if (reveal && location.hash === communeLink(code)) {
        if (reveal === 'focus') place.focus({ preventScroll: true });
        result.scrollIntoView({ block: 'start' });
      }
    } catch {
      if (seq === sequence) {
        result.hidden = true;
        statusError();
      }
    }
  }
  function choose(entry: Commune) {
    const hash = communeLink(entry.code);
    if (share) {
      if (location.hash !== hash) history.pushState(null, '', hash);
      void show(entry.code, 'focus');
      return;
    }
    if (location.hash !== hash) location.hash = hash;
    else void show(entry.code);
    input.focus();
  }
  async function search(submit: boolean) {
    const seq = ++sequence,
      query = searchKey(input.value);
    clear();
    feedback.textContent = '';
    if (query.length < 2) {
      if (submit)
        feedback.textContent = t(
          'Saisissez au moins deux caractères.',
          'Enter at least two characters.',
        );
      return;
    }
    try {
      const items = searchCommunes(await names(), query);
      if (seq !== sequence) return;
      if (submit && items.length === 1) {
        choose(items[0]);
        return;
      }
      const exact = items.filter(
        (e) => e.code.toLowerCase() === query || e.key === query,
      );
      if (submit && exact.length === 1) {
        choose(exact[0]);
        return;
      }
      if (!items.length) {
        feedback.textContent = t(
          'Aucune commune trouvée pour cette recherche.',
          'No municipality matches this search.',
        );
        return;
      }
      for (const item of items) {
        const li = document.createElement('li'),
          button = document.createElement('button');
        button.type = 'button';
        button.textContent = item.name + ' · ' + item.code;
        button.addEventListener('click', () => choose(item));
        li.append(button);
        matches.append(li);
      }
      matches.hidden = false;
      feedback.textContent =
        t('Communes proposées : ', 'Matching municipalities · ') +
        items.length +
        '.';
    } catch {
      if (seq === sequence) statusError();
    }
  }
  form.hidden = false;
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    void search(true);
  });
  input.addEventListener('input', () => void search(false));
  copy?.addEventListener('click', async () => {
    const field = root.querySelector('textarea')!;
    try {
      await navigator.clipboard.writeText(field.value);
      feedback.textContent = t('Code copié.', 'Code copied.');
    } catch {
      field.select();
      feedback.textContent = t(
        'Le code est sélectionné pour la copie.',
        'The code is selected and ready to copy.',
      );
    }
  });
  if (copy) copy.hidden = false;
  if (share && shareStatus && shareFallback && shareUrl) {
    share.hidden = false;
    share.addEventListener('click', async () => {
      const code = selectedCode;
      const url = new URL(
        contextArea
          ? location.pathname
          : language === 'en'
            ? '/en' + (aplCard ? aplPage : sruPage)
            : aplCard
              ? aplPage
              : sruPage,
        location.origin,
      );
      url.hash = communeLink(code);
      shareStatus.textContent = '';
      shareFallback.hidden = true;
      try {
        await navigator.clipboard.writeText(url.href);
        if (code === selectedCode)
          shareStatus.textContent = t('Lien copié.', 'Link copied.');
      } catch {
        if (code !== selectedCode) return;
        shareUrl.value = url.href;
        shareFallback.hidden = false;
        shareUrl.focus();
        shareUrl.select();
      }
    });
  }
  window.addEventListener('hashchange', () => {
    const code = parseCommuneLink(location.hash);
    if (code) void show(code);
    else if (!location.hash) void show('75056');
  });
  const zoom = root.querySelector<HTMLButtonElement>('[data-expand-chart]');
  const dialog = root.querySelector<HTMLDialogElement>('[data-chart-dialog]');
  if (zoom && dialog) {
    zoom.hidden = false;
    zoom.addEventListener('click', () => {
      const img = root.querySelector<HTMLImageElement>('[data-chart]');
      if (!img) return;
      dialog.querySelector('div')!.replaceChildren(img.cloneNode(true));
      dialog.showModal();
    });
    dialog.addEventListener('close', () =>
      dialog.querySelector('div')!.replaceChildren(),
    );
  }
  const initial = parseCommuneLink(location.hash);
  const navigation = performance.getEntriesByType('navigation')[0] as
    PerformanceNavigationTiming | undefined;
  if (initial)
    void show(
      initial,
      share && navigation?.type !== 'back_forward' ? 'scroll' : undefined,
    );
}
document.querySelectorAll<HTMLElement>('[data-territory]').forEach(start);
