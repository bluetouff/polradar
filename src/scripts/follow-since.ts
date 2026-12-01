import { measureChanges } from '../lib/follow-measures.mjs';
import { detailDate, type Change, type ChangeState } from '../lib/follow-view';
import {
  followWindow,
  withinWindow,
  sharedChange,
} from '../lib/follow-window.mjs';
import { el, anchor, corpus } from './ui';

type Prefs = { candidates: string[]; themes: string[] };
type Period = '24' | '168' | 'visit';
function statePanel(side: 'before' | 'after', state: ChangeState | null) {
  const panel = el('section', undefined, 'change-side change-' + side);
  panel.append(el('h4', side === 'before' ? 'Avant' : 'Après'));
  if (!state) {
    panel.append(
      el(
        'p',
        side === 'before'
          ? 'Première inscription dans Polradar.'
          : 'Fiche retirée du corpus.',
      ),
    );
    return panel;
  }
  const info = el('dl');
  for (const field of state.fields)
    info.append(el('dt', field.label), el('dd', field.text));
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
      item.append(anchor(ref.label, ref.url));
      if (ref.locator) item.append(el('small', ref.locator));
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
    time = el('time', detailDate(row), 'since-time');
  time.dateTime = row.at || row.day;
  meta.append(el('span', row.label, 'since-kind'), time);
  const person = names.get(row.candidate) ?? row.candidate;
  const author = row.author ? row.author + ' · dossier ' + person : person;
  card.append(
    meta,
    el('p', author, 'change-author'),
    el('h3', row.title),
    el('p', row.context, 'change-context'),
  );
  const states = el('div', undefined, 'change-states');
  states.append(
    statePanel('before', row.before),
    statePanel('after', row.after),
  );
  const links = el('div', undefined, 'change-links');
  const permalink = anchor(
    'Lien permanent',
    '/suivi/#changement=' + row.day + ':' + row.id,
  );
  permalink.setAttribute('aria-label', 'Lien permanent · ' + row.title);
  links.append(
    anchor(
      row.kind === 'agenda'
        ? 'Ouvrir le rendez-vous'
        : row.kind === 'vote'
          ? 'Consulter le scrutin'
          : row.kind === 'evolution'
            ? 'Comparer les documents'
            : 'Consulter la fiche',
      row.href,
    ),
    permalink,
  );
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
    more = document.querySelector<HTMLButtonElement>('#since-more')!,
    back = document.getElementById('since-return')!,
    visitOption = document.getElementById('since-visit-period')!,
    inputs = root.querySelectorAll<HTMLInputElement>('input[name=since-hours]');
  const cache = new Map<string, Promise<Change[]>>();
  let prefs: Prefs | undefined,
    previousVisit: number | null = null,
    period: Period = '24',
    limit = 6,
    generation = 0,
    everyone = false;
  let shown: Change[] = [];
  const loadDay = (day: string) => {
    let data = cache.get(day);
    if (!data) {
      data = fetch('/api/suivi/' + day + '.json', {
        credentials: 'omit',
        redirect: 'error',
      })
        .then((r) => {
          if (!r.ok) throw Error('Journal indisponible');
          return r.json() as Promise<(Change | string)[]>;
        })
        .then((entries) => expand(entries, day))
        .catch((err) => {
          cache.delete(day);
          throw err;
        });
      cache.set(day, data);
    }
    return data;
  };
  function appendCards(start: number) {
    cards.append(
      ...shown.slice(start, limit).map((row) => changeCard(row, names)),
    );
    more.hidden = shown.length <= limit;
  }
  async function render() {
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
    cards.replaceChildren();
    shown = [];
    more.hidden = true;
    back.hidden = !shared;
    all.hidden = Boolean(shared);
    all.setAttribute('aria-pressed', String(everyone));
    all.textContent = everyone ? 'Afficher mon suivi' : 'Toute la campagne';
    visitOption.hidden = !canUseVisit;
    for (const input of inputs) {
      input.disabled =
        Boolean(shared) || (input.value === 'visit' && !canUseVisit);
      input.checked = input.value === activePeriod;
    }
    if (shared && !shared.day) {
      status.textContent = 'Ce lien ne correspond à aucun changement publié.';
      return;
    }
    if (!shared && !selection && !everyone) {
      status.textContent =
        'Choisissez un candidat ou un thème, ou consultez toute la campagne.';
      return;
    }
    status.textContent = 'Chargement des changements…';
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
            ? ' depuis votre dernière visite.'
            : ' sur les 7 derniers jours. Votre dernière visite est plus ancienne.'
          : activePeriod === '24'
            ? ' sur les dernières 24 heures.'
            : ' sur les 7 derniers jours.';
      status.textContent = shared
        ? count
          ? 'Changement partagé.'
          : 'Ce changement est introuvable.'
        : (count
            ? count + ' changement' + (count > 1 ? 's' : '')
            : 'Aucun changement') +
          (everyone ? ' pour toute la campagne' : ' dans votre sélection') +
          periodLabel +
          (includesUndatedHours
            ? ' Les éléments du jour de votre visite dont l’heure est inconnue sont inclus.'
            : '');
      appendCards(0);
      if (
        !shared &&
        !everyone &&
        root.dataset.complete === 'true' &&
        (previousVisit === null || range.start <= visitRange.start)
      )
        recordVisit();
    } catch {
      if (turn === generation)
        status.textContent =
          'Le journal de cette période est indisponible. Rechargez la page pour réessayer.';
    }
  }
  all.addEventListener('click', () => {
    everyone = !everyone;
    limit = 6;
    void render();
  });
  more.addEventListener('click', () => {
    const previous = limit;
    limit += 6;
    appendCards(previous);
  });
  for (const input of inputs)
    input.addEventListener('change', () => {
      period =
        input.value === '168' || input.value === 'visit' ? input.value : '24';
      limit = 6;
      void render();
    });
  const onHash = () => {
    limit = 6;
    void render();
    if (location.hash.startsWith('#changement='))
      root.scrollIntoView({ block: 'start' });
  };
  window.addEventListener('hashchange', onHash);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) void render();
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
    limit = 6;
    void render();
  };
}
