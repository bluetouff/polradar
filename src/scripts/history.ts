import {
  historyFragment,
  historyKeys,
  historyParameters,
  historyPath,
} from '../lib/selection-links.mjs';
import { el, anchor, date, icon } from './ui';
import { loadMenu, loadVersions } from './history-data';
import type { HistoryVersion } from '../lib/history-packs';
import type { LocalText } from '../lib/english-policy-fields';
import { snapshotChanges, lineDiff } from '../lib/features.mjs';
import {
  historyRecordingDay,
  recordedVersionAt,
  validHistoryDate,
} from '../lib/history-dates.mjs';
import { versionKinds } from '../lib/labels';
import {
  englishVersionKinds,
  policyRevisionNote,
} from '../lib/english-policy-history';

const language = document.documentElement.lang === 'en' ? 'en' : 'fr';
const english = language === 'en';
const t = (fr: string, en: string) => (english ? en : fr);
const kinds = english ? englishVersionKinds : versionKinds;
const locale = t('fr-FR', 'en-GB');
const dayFormatter = new Intl.DateTimeFormat(locale, {
  dateStyle: 'long',
  timeZone: 'Europe/Paris',
});
const dayLabel = (value: string) =>
  english ? dayFormatter.format(new Date(value + 'T12:00:00Z')) : date(value);

function sourceText<T extends HTMLElement>(node: T, lang: 'en' | 'fr' = 'fr') {
  if (english) node.lang = lang;
  return node;
}
function originalLink(label: string, href: string) {
  const link = anchor(label, href);
  if (english) link.hreflang = 'fr';
  return link;
}
const form = document.querySelector<HTMLFormElement>('#history-form')!,
  choice = document.querySelector<HTMLSelectElement>('#history-measure')!,
  mode = document.querySelector<HTMLSelectElement>('#history-mode')!,
  dateHelp = document.querySelector<HTMLElement>('#history-date-help')!,
  first = document.querySelector<HTMLInputElement>('#history-date-before')!,
  last = document.querySelector<HTMLInputElement>('#history-date-after')!,
  before = document.querySelector<HTMLSelectElement>('#history-before')!,
  after = document.querySelector<HTMLSelectElement>('#history-after')!,
  result = document.querySelector<HTMLElement>('#history-result')!,
  status = document.querySelector<HTMLElement>('#history-status')!;
const labels: Record<string, string> = {
  title: t('Titre', 'Title'),
  description: t('Proposition', 'Proposal'),
  beneficiaries: t('Bénéficiaires', 'Who it applies to'),
  timing: t('Calendrier', 'Timing'),
  financing: t('Financement', 'Funding'),
  metrics: t('Paramètres chiffrés', 'Figures'),
  amounts: t('Montants', 'Amounts'),
  sourceRefs: t('Références', 'References'),
  scope: t('Nature du document', 'Type of document'),
  partyAuthor: t('Auteur collectif', 'Collective author'),
  edition: t('Édition', 'Edition'),
  checked: t('Date de consultation', 'Access date'),
};
function value(key: string, input: any) {
  if (input === null || input === undefined || input.length === 0)
    return t('Non renseigné', 'Unspecified');
  if (key === 'metrics')
    return input
      .map(
        (row: any) =>
          `${row.label} : ${row.value.toLocaleString(locale)} ${row.unit}`,
      )
      .join('\n');
  if (key === 'amounts')
    return input
      .map(
        (row: any) =>
          `${row.label} : ${row.value.toLocaleString(locale)} ${row.unit} / ${row.period} ${row.basis === 'non-applicable' ? '' : row.basis}`,
      )
      .join('\n');
  if (key === 'sourceRefs')
    return input.map((row: any) => row.locator).join('\n');
  if (key === 'checked') return dayLabel(input);
  return String(input);
}
const timestamp = new Intl.DateTimeFormat(locale, {
  dateStyle: 'long',
  timeStyle: 'short',
  timeZone: 'Europe/Paris',
});
const comparison = document.querySelector<HTMLElement>(
  '#comparaison-historique',
)!;
const revision = comparison.dataset.sourceCommit;
const validRevision = /^[a-f0-9]{40}$/;
type State = { version: HistoryVersion | null; day?: string };

function versionColumn(state: State, path: string, showValue: boolean) {
  const side = el('div');
  if (state.day) {
    const day = el('time', dayLabel(state.day));
    day.dateTime = state.day;
    const label = el('strong');
    label.append(day);
    side.append(label);
  }
  const version = state.version;
  if (!version) {
    side.append(
      el(
        'p',
        t(
          'Aucune version datée à cette date dans cette édition.',
          'This edition has no recorded version by that date.',
        ),
      ),
    );
    return side;
  }
  const recording = version.recordedAt;
  const note = policyRevisionNote(version.summary, language);
  side.append(
    el('span', `V${version.number}`, 'version-pill'),
    el('span', kinds[version.kind]),
    el(
      'p',
      `${t('Observation du', 'Observed on')} ${dayLabel(version.observedOn)}`,
    ),
    el(
      'p',
      recording
        ? `${t('Enregistrement le', 'Recorded on')} ${timestamp.format(new Date(recording))}`
        : t('Date d’enregistrement inconnue', 'Recording date unknown'),
    ),
    sourceText(el('p', note.text), note.lang),
    originalLink(
      `${t('Voir la version', 'Open the original version')} ${version.number} ↗`,
      `${path}#version-${version.number}`,
    ),
  );
  const translation = english ? version.english : undefined;
  if (translation?.href) {
    side.append(
      anchor(
        'Read version ' + version.number + ' in English',
        translation.href,
      ),
    );
  }
  if (showValue)
    side.append(
      sourceText(
        el('p', translation?.summary ?? version.snapshot.description),
        translation ? 'en' : 'fr',
      ),
    );
  return side;
}

function renderComparison(current: HistoryVersion, states: [State, State]) {
  const path = `/mesures/${current.measureId}/`;
  const headingCopy = english ? current.english : undefined;
  const heading = el('div', undefined, 'history-heading');
  heading.append(
    icon('historique'),
    sourceText(
      el('h3', headingCopy?.title ?? current.snapshot.title),
      headingCopy ? 'en' : 'fr',
    ),
    originalLink(t('Voir la fiche ↗', 'Open the original record ↗'), path),
  );
  const [a, b] = states.map((state) => state.version);
  const strip = el('div', undefined, 'version-strip');
  for (const state of states)
    strip.append(versionColumn(state, path, !a || !b || a === b));
  result.replaceChildren(heading, strip);
  if (!a || !b) return;

  const changes = snapshotChanges(a.snapshot, b.snapshot);
  const diff = el('div', undefined, 'snapshot-diff');
  if (!changes.length)
    diff.append(
      el(
        'p',
        a.number === b.number
          ? t(
              'Une seule version est sélectionnée.',
              'The same version is selected on both sides.',
            )
          : t(
              'Aucune différence de contenu dans cette sélection.',
              'These versions have identical content.',
            ),
        'notice',
      ),
    );
  for (const change of changes) {
    const row = el('section', undefined, 'diff-field');
    row.append(el('h4', labels[change.key] || change.key));
    const columns = el('div', undefined, 'diff-columns');
    const left = el('div', undefined, 'diff-before'),
      right = el('div', undefined, 'diff-after');
    function wording(version: HistoryVersion, raw: unknown): LocalText {
      const copy = english ? version.english : undefined;
      if (copy && change.key === 'title')
        return { text: copy.title, lang: 'en' };
      if (copy && change.key === 'description')
        return { text: copy.summary, lang: 'en' };
      return (
        (english ? version.fields?.[change.key] : undefined) ?? {
          text: value(change.key, raw),
          lang:
            change.key === 'checked' ||
            raw == null ||
            raw === '' ||
            (Array.isArray(raw) && !raw.length)
              ? 'en'
              : 'fr',
        }
      );
    }
    const earlier = wording(a, change.before);
    const later = wording(b, change.after);
    const lines = lineDiff(earlier.text, later.text);
    for (const line of lines) {
      if (line.kind !== 'added')
        left.append(
          el(
            'p',
            line.text,
            line.kind === 'removed' ? 'diff-removed' : 'diff-equal',
          ),
        );
      if (line.kind !== 'removed')
        right.append(
          el(
            'p',
            line.text,
            line.kind === 'added' ? 'diff-added' : 'diff-equal',
          ),
        );
    }
    if (english) {
      left.lang = earlier.lang;
      right.lang = later.lang;
    }
    columns.append(left, right);
    row.append(columns);
    diff.append(row);
  }
  result.append(diff);
  status.textContent = english
    ? `${changes.length} ${changes.length === 1 ? 'field' : 'fields'} changed · versions ${a.number} and ${b.number}`
    : `${changes.length} champ${changes.length > 1 ? 's' : ''} différent${changes.length > 1 ? 's' : ''} · versions ${a.number} et ${b.number}`;
}

function archiveLink(sha: string) {
  return anchor(
    `${t('Archive de l’édition', 'Edition archive')} ${sha.slice(0, 12)} ↗`,
    `https://github.com/bluetouff/polradar/releases/download/site-${sha}/corpus-v1.tar.gz`,
  );
}

async function start() {
  status.textContent = t(
    'Chargement de la liste des fiches…',
    'Loading the list of records…',
  );
  const menu = await loadMenu(comparison);
  const records = new Map<string, string>();
  const entries = document.createDocumentFragment();
  for (const { manifest, choices } of menu) {
    for (const { id, label, lang } of choices) {
      records.set(id, manifest);
      const option = new Option(label, id);
      option.lang = lang;
      entries.append(option);
    }
  }
  choice.append(entries);
  const submit = form.querySelector('button')!;
  let active: AbortController | undefined;
  let rows: HistoryVersion[] = [];
  let requestedRevision: string | null = null;

  function options(requestedBefore?: number, requestedAfter?: number) {
    for (const select of [before, after])
      select.replaceChildren(
        ...rows.map((version) => {
          const option = el(
            'option',
            `Version ${version.number} · ${dayLabel(version.observedOn)}`,
          );
          option.value = String(version.number);
          return option;
        }),
      );
    before.value = String(
      rows.some((row) => row.number === requestedBefore)
        ? requestedBefore
        : ((rows.at(-2) ?? rows.at(-1))?.number ?? ''),
    );
    after.value = String(
      rows.some((row) => row.number === requestedAfter)
        ? requestedAfter
        : (rows.at(-1)?.number ?? ''),
    );
    const days = rows
      .map((version) => historyRecordingDay(version.recordedAt))
      .filter(Boolean)
      .sort();
    first.value = days.at(0) ?? '';
    last.value = days.at(-1) ?? '';
  }

  function render() {
    const dated = mode.value === 'dates';
    dateHelp.hidden = !dated;
    for (const field of [first, last, before, after]) {
      const show = dated === field instanceof HTMLInputElement;
      field.closest('label')!.hidden = !show;
      field.disabled = !show || !rows.length;
      field.required = show;
      field.removeAttribute('aria-invalid');
    }
    result.replaceChildren();
    if (dated && requestedRevision !== null && requestedRevision !== revision) {
      status.textContent = t(
        'L’édition demandée diffère de celle servie actuellement.',
        'This link refers to a different edition.',
      );
      if (validRevision.test(requestedRevision)) {
        result.append(archiveLink(requestedRevision));
        updateLinks({
          mesure: choice.value,
          mode: 'dates',
          dateAvant: first.value,
          dateApres: last.value,
          revision: requestedRevision,
        });
      }
      if (choice.value)
        result.append(
          el(
            'p',
            t(
              'Le bouton Comparer utilise l’édition actuelle.',
              'The Compare button uses the current edition.',
            ),
          ),
        );
      return;
    }
    if (!choice.value) {
      updateLinks();
      status.textContent = t(
        'Choisissez une fiche pour comparer ses versions.',
        'Choose a record to compare its versions.',
      );
      return;
    }
    const current = rows.at(-1)!;
    const selection: Record<string, string | number> = {
      mesure: current.measureId,
    };
    if (dated) {
      if (!validHistoryDate(first.value) || !validHistoryDate(last.value)) {
        status.textContent = t(
          'Renseignez les deux dates.',
          'Enter both dates.',
        );
        return;
      }
      if (first.value > last.value) {
        status.textContent = t(
          'La première date doit précéder la deuxième.',
          'Enter the earlier date first.',
        );
        first.setAttribute('aria-invalid', 'true');
        last.setAttribute('aria-invalid', 'true');
        return;
      }
      const a = recordedVersionAt(rows, first.value);
      const b = recordedVersionAt(rows, last.value);
      renderComparison(current, [
        { version: a, day: first.value },
        { version: b, day: last.value },
      ]);
      if (!a || !b)
        status.textContent = t(
          'La comparaison reste incomplète faute de version datée.',
          'The comparison is incomplete because a recorded version is missing.',
        );
      const undated = rows.filter((version) => !version.recordedAt).length;
      const edition = el(
        'p',
        `${t('Édition du', 'Edition of')} ${dayLabel(comparison.dataset.edition!)}`,
        'results-meta',
      );
      if (revision)
        edition.append(document.createTextNode(' · '), archiveLink(revision));
      result.prepend(edition);
      if (undated)
        result.append(
          el(
            'p',
            english
              ? `${undated} ${undated === 1 ? 'version has no recording date and can' : 'versions have no recording dates and can'} be opened by version number.`
              : `Date d’enregistrement inconnue pour ${undated} version${undated > 1 ? 's' : ''}. Ces versions restent consultables par numéro.`,
            'notice',
          ),
        );
      selection.mode = 'dates';
      selection.dateAvant = first.value;
      selection.dateApres = last.value;
      if (revision) selection.revision = revision;
    } else {
      const low = Math.min(Number(before.value), Number(after.value));
      const high = Math.max(Number(before.value), Number(after.value));
      const a = rows.find((version) => version.number === low);
      const b = rows.find((version) => version.number === high);
      if (!a || !b) {
        status.textContent = t(
          'Versions de cette fiche indisponibles.',
          'Versions of this record are unavailable.',
        );
        return;
      }
      before.value = String(low);
      after.value = String(high);
      renderComparison(current, [{ version: a }, { version: b }]);
      selection.avant = low;
      selection.apres = high;
    }
    updateLinks(selection);
  }

  function updateLinks(selection?: Record<string, string | number>) {
    const url = new URL(location.href);
    for (const key of historyKeys) url.searchParams.delete(key);
    if (selection) url.hash = historyPath(selection, '');
    else if (url.hash.startsWith(historyFragment)) url.hash = '';
    history.replaceState(null, '', url);
    for (const link of document.querySelectorAll<HTMLAnchorElement>(
      '.language-switch, .english-edition-link',
    ))
      link.hash = selection ? url.hash : '';
  }

  async function selectRecord(params = new URLSearchParams()) {
    active?.abort();
    const id = choice.value;
    const manifest = records.get(id);
    requestedRevision = params.get('revision');
    if (rows.at(-1)?.measureId !== id) rows = [];
    result.replaceChildren();
    if (manifest && !rows.length) {
      const controller = new AbortController();
      active = controller;
      options();
      mode.disabled = submit.disabled = true;
      for (const field of [before, after, first, last]) field.disabled = true;
      status.textContent = t(
        'Chargement des versions…',
        'Loading record versions…',
      );
      try {
        const versions = await loadVersions(
          manifest,
          id,
          controller.signal,
          english,
        );
        if (controller.signal.aborted) return;
        rows = versions;
      } catch {
        if (controller.signal.aborted) return;
        status.textContent = t(
          'La comparaison des versions n’a pas pu être chargée. Réessayez avec le bouton Comparer.',
          'Could not load these versions. Select Compare to try again.',
        );
        mode.disabled = submit.disabled = false;
        return;
      }
    }
    mode.disabled = submit.disabled = false;
    options(Number(params.get('avant')), Number(params.get('apres')));
    if (params.has('dateAvant')) first.value = params.get('dateAvant')!;
    if (params.has('dateApres')) last.value = params.get('dateApres')!;
    render();
  }

  choice.addEventListener('change', () => {
    updateLinks(
      choice.value ? { mesure: choice.value, mode: mode.value } : undefined,
    );
    void selectRecord();
  });
  mode.addEventListener('change', () => {
    requestedRevision = null;
    if (choice.value && !rows.length) return;
    render();
  });
  for (const field of [before, after]) field.addEventListener('change', render);
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    if (choice.value && !rows.length) {
      void selectRecord(historyParameters(location));
      return;
    }
    requestedRevision = null;
    render();
  });
  function restore() {
    const params = historyParameters(location);
    const measure = params.get('mesure');
    choice.value = measure && records.has(measure) ? measure : '';
    mode.value = params.get('mode') === 'dates' ? 'dates' : 'versions';
    void selectRecord(params);
    if (location.hash.startsWith(historyFragment)) comparison.scrollIntoView();
  }
  form.hidden = false;
  restore();
  window.addEventListener('hashchange', restore);
}
start().catch(() => {
  status.textContent = t(
    'La liste des fiches n’a pas pu être chargée. Le journal ci-dessous reste consultable.',
    'Could not load the list of records. The change log is still available below.',
  );
});
