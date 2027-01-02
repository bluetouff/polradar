import {
  comparisonSlots,
  maxComparisonCandidates,
} from '../lib/compare-selection';
import {
  comparisonPath,
  searchSelectionPath,
} from '../lib/selection-links.mjs';
import { englishQuestionPath } from '../lib/english-evidence-links.mjs';

export const savedViewsKey = 'polradar.follow.saved.v1';
const limit = 40;
const maximumStoredLength = 128 * 1024;

type Kind = 'search' | 'compare' | 'reading';
export interface SavedView {
  kind: Kind;
  parameters: string;
  title: string;
  language?: 'en';
}

function slug(value: string) {
  return value.length <= 100 && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value);
}

function plainText(value: string, maximum: number) {
  return value
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .trim()
    .slice(0, maximum);
}

export function savedParameters(
  kind: Kind,
  input: URLSearchParams,
  language: 'fr' | 'en' = 'fr',
) {
  const parameters = new URLSearchParams();
  if (kind === 'reading') {
    const brief = input.get('brief');
    if (
      brief &&
      brief.length <= 140 &&
      /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(brief)
    )
      parameters.set('brief', brief);
    else if (!input.has('brief') && input.get('calendar') === '1')
      parameters.set('calendar', '1');
    return parameters.toString();
  }
  if (kind === 'search') {
    const query = plainText(
      input.get('q') ?? '',
      language === 'en' ? 300 : 200,
    );
    if (query) parameters.set('q', query);
    if (language === 'fr' && input.get('charts') === '1')
      parameters.set('charts', '1');
    for (const name of ['candidate', 'theme', 'type']) {
      const value = input.get(name) ?? '';
      if (slug(value)) parameters.set(name, value);
    }
    const year = input.get('year') ?? '';
    if (/^\d{4}$/.test(year)) parameters.set('year', year);
    if (
      language === 'en' &&
      (parameters.size || input.get('archives') === '1') &&
      input.get('mode') === 'recherche'
    )
      parameters.set('mode', 'recherche');
  } else {
    const candidates = (input.get('c') ?? '').split(',');
    if (
      candidates.length < 2 ||
      candidates.length > maxComparisonCandidates ||
      new Set(candidates).size !== candidates.length ||
      !candidates.every(slug)
    )
      return '';
    for (const name of ['theme', 'question']) {
      const value = input.get(name) ?? '';
      if (slug(value)) parameters.set(name, value);
    }
    parameters.set('c', candidates.join(','));
    const slots = comparisonSlots(input.get('count'), candidates.length);
    if (slots > candidates.length) parameters.set('count', String(slots));
    const revision = input.get('revision') ?? '';
    if (/^[a-f0-9]{40}$/.test(revision)) parameters.set('revision', revision);
  }
  if (input.get('archives') === '1') parameters.set('archives', '1');
  return parameters.toString();
}

function identity(view: SavedView) {
  return (view.language ?? 'fr') + ' ' + view.kind + ' ' + view.parameters;
}

export function readSavedViews(): SavedView[] {
  const raw = localStorage.getItem(savedViewsKey) ?? '';
  if (!raw || raw.length > maximumStoredLength) return [];
  let stored: unknown;
  try {
    stored = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(stored)) return [];
  const views = new Map<string, SavedView>();
  for (const item of stored.slice(0, limit)) {
    if (
      (item?.kind !== 'search' &&
        item?.kind !== 'compare' &&
        item?.kind !== 'reading') ||
      typeof item.parameters !== 'string' ||
      typeof item.title !== 'string'
    )
      continue;
    const english = item.language === 'en';
    const parameters = savedParameters(
      item.kind,
      new URLSearchParams(item.parameters),
      english ? 'en' : 'fr',
    );
    const title = plainText(item.title, 400);
    if (!parameters || !title) continue;
    const view: SavedView = { kind: item.kind, parameters, title };
    if (english) view.language = 'en';
    views.set(identity(view), view);
  }
  return [...views.values()];
}

async function updateSavedViews(change: () => void) {
  if (navigator.locks) await navigator.locks.request(savedViewsKey, change);
  else change();
}

export async function saveView(
  kind: Kind,
  input: URLSearchParams,
  title: string,
  language: 'fr' | 'en' = 'fr',
) {
  const t = (fr: string, en: string) => (language === 'en' ? en : fr);
  const parameters = savedParameters(kind, input, language);
  const view: SavedView = { kind, parameters, title: plainText(title, 400) };
  if (language === 'en') view.language = 'en';
  if (!parameters || !view.title)
    return t(
      'Sélectionnez des critères à enregistrer.',
      'Choose a search or comparison to save.',
    );
  let message =
    kind === 'reading'
      ? t('Ajouté à Mon suivi.', 'Saved to My watchlist.')
      : kind === 'search'
        ? t(
            'Recherche enregistrée dans Mon suivi.',
            'Search saved to My watchlist.',
          )
        : t(
            'Comparaison enregistrée dans Mon suivi.',
            'Comparison saved to My watchlist.',
          );
  try {
    await updateSavedViews(() => {
      const previous = readSavedViews();
      if (previous.some((item) => identity(item) === identity(view))) {
        message = t(
          'Cette sélection est déjà dans Mon suivi.',
          'This view is already in My watchlist.',
        );
      } else if (previous.length >= limit) {
        message = t(
          'Mon suivi est plein. Retirez une sélection pour en ajouter une autre.',
          'My watchlist is full. Remove a saved view to add another.',
        );
      } else {
        localStorage.setItem(
          savedViewsKey,
          JSON.stringify([view, ...previous]),
        );
      }
    });
    return message;
  } catch {
    return t(
      'Le stockage local est indisponible. La sélection n’a pas été enregistrée.',
      'Browser storage is unavailable. The view was not saved.',
    );
  }
}

export function savedViewLink(view: SavedView) {
  const selection = new URLSearchParams(view.parameters);
  if (view.kind === 'reading') {
    const safe = new URLSearchParams(savedParameters('reading', selection));
    const en = view.language === 'en';
    const id = safe.get('brief');
    if (id) return (en ? '/en/briefs/' : '/breves/') + id + '/';
    return en ? '/en/election-calendar/' : '/reperes/';
  }
  if (view.language === 'en') {
    return view.kind === 'search'
      ? englishQuestionPath(selection.get('q') ?? '', {
          search: selection.get('mode') === 'recherche',
          filters: selection,
        })
      : comparisonPath(selection, '/en/compare/');
  }
  return view.kind === 'search'
    ? searchSelectionPath(selection)
    : comparisonPath(selection);
}

export async function removeSavedView(view: SavedView) {
  await updateSavedViews(() => {
    const remaining = readSavedViews().filter(
      (item) => identity(item) !== identity(view),
    );
    if (remaining.length)
      localStorage.setItem(savedViewsKey, JSON.stringify(remaining));
    else localStorage.removeItem(savedViewsKey);
  });
}

export async function clearSavedViews() {
  await updateSavedViews(() => localStorage.removeItem(savedViewsKey));
}
