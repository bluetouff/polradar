import { answerChartFilter } from './search-charts';
import { municipalSearch } from './municipal-search';
import { saveView } from './saved-views';
import {
  englishQuestionPath,
  englishSearchFacets,
} from '../lib/english-evidence-links.mjs';
import { record, renderEnglishAnswer } from './english-answer-view';
import { englishAnswerExport, englishCatalogue } from './english-catalogue';
import { anchor, el } from './ui';

const form = document.querySelector<HTMLFormElement>('[data-en-search]');
const result = document.querySelector<HTMLElement>('[data-en-answer]');
const notice = document.querySelector<HTMLElement>('[data-en-search-status]');
const cancel = document.querySelector<HTMLButtonElement>('[data-en-cancel]');
const input = form?.querySelector<HTMLInputElement>('[name="question"]');
const modeField = form?.querySelector<HTMLSelectElement>('[name="mode"]');

type Selection = {
  question: string;
  search: boolean;
  filters: URLSearchParams;
  revision?: string;
};
const revisionPattern = /^[a-f0-9]{40}$/;
const cursorPattern = /^[a-zA-Z0-9_-]{48}$/;

if (form && result && notice && cancel && input && modeField) {
  form.hidden = false;
  form.inert = false;
  const ask = form.dataset.ask === 'true';
  const facets = form.querySelector<HTMLDetailsElement>('[data-en-facets]');
  const facetFields = englishSearchFacets.flatMap((name) => {
    const field = form.elements.namedItem(name);
    return field instanceof HTMLSelectElement ||
      field instanceof HTMLInputElement
      ? [field]
      : [];
  });
  function filters() {
    const values = new URLSearchParams();
    for (const field of facetFields) {
      if (field.value && (field instanceof HTMLSelectElement || field.checked))
        values.set(field.name, field.value);
    }
    return values;
  }
  let active: AbortController | undefined;

  function stop() {
    active?.abort();
    active = undefined;
    cancel!.hidden = true;
    result!.removeAttribute('aria-busy');
  }

  function showError(title: string, note: string, retry?: () => void) {
    const card = el('div', undefined, 'en-panel en-stack');
    const heading = el('h2', title);
    heading.tabIndex = -1;
    card.append(heading, el('p', note));
    if (retry) {
      const button = el('button', 'Search the current edition', 'en-action');
      button.type = 'button';
      button.addEventListener('click', retry);
      card.append(button);
    }
    result!.replaceChildren(card);
    result!.hidden = false;
    notice!.textContent = '';
    heading.focus();
  }

  async function search(selection: Selection, cursor?: string, focus = true) {
    stop();
    const current = new AbortController();
    active = current;
    result!.setAttribute('aria-busy', 'true');
    notice!.textContent = 'Searching the documentary corpus…';
    cancel!.hidden = false;
    const retry = () => {
      const currentSelection = { ...selection, revision: undefined };
      history.replaceState(
        null,
        '',
        englishQuestionPath(selection.question, { ...currentSelection, ask }),
      );
      void search(currentSelection);
    };
    if (!cursor) {
      result!.hidden = true;
      result!.replaceChildren();
    }
    try {
      if (!selection.question) {
        const view = await englishCatalogue(
          selection.filters,
          form!.dataset.revision ?? '',
        );
        if (active !== current) return;
        result!.replaceChildren(view.content);
        result!.hidden = false;
        notice!.textContent = '';
        if (focus) view.heading.focus();
        return;
      }
      const localFilters =
        !selection.filters.size ||
        (selection.filters.size === 1 &&
          selection.filters.get('type') === 'territoire');
      const places =
        !ask && !cursor && !selection.revision && localFilters
          ? await municipalSearch(selection.question, true).catch(() => [])
          : [];
      if (active !== current) return;
      const showPlaces = () => {
        const heading = el(
          'h2',
          places.length > 1 ? 'Choose the municipality' : 'Local figures',
        );
        heading.tabIndex = -1;
        const list = el('ul');
        for (const place of places) {
          const row = el('li');
          row.append(anchor(place.title + ' · ' + place.text, place.url));
          list.append(row);
        }
        result!.replaceChildren(heading, list);
        result!.hidden = false;
        notice!.textContent = '';
        if (focus) heading.focus();
      };
      if (
        places.length &&
        (selection.search || places.length > 1 || selection.filters.size)
      )
        return showPlaces();
      const { candidate, theme, type, year, archives } = Object.fromEntries(
        selection.filters,
      );
      const constraints = selection.filters.size
        ? {
            candidates: candidate ? [candidate] : undefined,
            theme,
            type,
            catalogueYear: year,
            archives: archives === '1' ? true : undefined,
          }
        : undefined;
      const response = await fetch('/api/v1/reponse', {
        method: 'POST',
        credentials: 'omit',
        redirect: 'error',
        referrerPolicy: 'no-referrer',
        cache: 'no-store',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
        },
        signal: AbortSignal.any([current.signal, AbortSignal.timeout(12000)]),
        body: JSON.stringify({
          question: selection.question,
          language: 'en',
          mode: selection.search ? 'recherche' : undefined,
          cursor: selection.search ? (cursor ?? 'debut') : undefined,
          expectedRevision: selection.revision,
          constraints,
        }),
      });
      if (active !== current) return;
      if (response.status === 409) {
        showError(
          'Edition changed',
          'This link refers to a different edition. You can run the question against the edition currently served.',
          retry,
        );
        return;
      }
      if (response.status === 429) {
        showError(
          'Too many requests',
          'Wait a moment and try again. The evidence pages are still available.',
        );
        return;
      }
      if (response.status === 400) {
        showError(
          'Search could not be run',
          'Check the question or search terms and try again.',
        );
        return;
      }
      if (!response.ok) throw new Error('Answer unavailable');
      const payload: unknown = await response.json();
      if (active !== current) return;
      // Website and answer service can run different editions during rollout.
      if (
        places.length &&
        record(record(payload).donnees).intention !== 'territoire'
      )
        return showPlaces();
      const view = renderEnglishAnswer(payload, selection.question);
      if (selection.revision && selection.revision !== view.revision) {
        showError(
          'Edition changed',
          'The service returned a different edition. You can run the question against the edition currently served.',
          retry,
        );
        return;
      }
      const actions = el('div', undefined, 'en-evidence-actions');
      const pin = el('button', 'Copy a link to this answer', 'en-action');
      pin.type = 'button';
      pin.addEventListener('click', async () => {
        const path = englishQuestionPath(selection.question, {
          ...selection,
          ask,
          revision: view.revision,
        });
        const link = new URL(path, location.origin).href;
        try {
          await navigator.clipboard.writeText(link);
          notice!.textContent =
            'Link copied. The question is stored in the link fragment.';
        } catch {
          history.replaceState(null, '', path);
          notice!.textContent =
            'The link to this edition is in the address bar.';
        }
      });
      const documents = [
        ...view.content.querySelectorAll<HTMLElement>('.en-answer-document'),
      ];
      const filter = answerChartFilter(documents, result!.id);
      if (filter) documents[0].before(filter.label);
      const exports = englishAnswerExport(
        payload,
        view.revision,
        filter?.visible,
      );
      actions.append(pin);
      if (cursorPattern.test(view.next)) {
        const more = el('button', 'Next results', 'en-action');
        more.type = 'button';
        more.addEventListener(
          'click',
          () =>
            void search({ ...selection, revision: view.revision }, view.next),
        );
        actions.append(more);
      }
      result!.replaceChildren(view.content, actions);
      if (exports) result!.append(exports);
      result!.hidden = false;
      notice!.textContent = '';
      if (focus) view.heading.focus();
    } catch {
      if (active === current) {
        showError(
          'Documentary answer unavailable',
          'Try again in a moment or browse the evidence below.',
        );
      }
    } finally {
      if (active === current) stop();
    }
  }

  function restore(focus: boolean) {
    const fragment = new URLSearchParams(location.hash.slice(1));
    const question = fragment.get('q-local')?.trim() ?? '';
    for (const field of facetFields) {
      const value = fragment.get(field.name);
      if (field instanceof HTMLSelectElement) {
        field.value = [...field.options].some(
          (option) => option.value === value,
        )
          ? value!
          : '';
      } else field.checked = value === field.value;
    }
    const selection = filters();
    if (facets && selection.size) facets.open = true;
    if ((!question && !selection.size) || question.length > input!.maxLength) {
      stop();
      result!.hidden = true;
      notice!.textContent = '';
      input!.value = '';
      modeField!.value = 'answer';
      return;
    }
    const revision = fragment.get('revision') ?? '';
    const searchMode = !ask && fragment.get('mode') === 'recherche';
    input!.value = question;
    modeField!.value = searchMode ? 'recherche' : 'answer';
    void search(
      {
        question,
        search: searchMode,
        filters: selection,
        revision: revisionPattern.test(revision) ? revision : undefined,
      },
      undefined,
      focus,
    );
  }

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const question = input.value.trim();
    const selected = filters();
    if (!question && !selected.size) {
      notice.textContent = 'Enter search terms or choose a filter.';
      input.focus();
      return;
    }
    const selection = {
      question,
      search: modeField.value === 'recherche',
      filters: selected,
    };
    const path = englishQuestionPath(question, { ...selection, ask });
    if (path !== location.pathname + location.hash)
      history.pushState(null, '', path);
    void search(selection);
  });
  form.addEventListener('reset', () => {
    history.pushState(null, '', englishQuestionPath('', { ask }));
    queueMicrotask(() => restore(false));
  });
  cancel.addEventListener('click', () => {
    stop();
    notice.textContent = 'Search cancelled.';
    input.focus();
  });
  const save = form.querySelector<HTMLButtonElement>('[data-en-save]')!;
  save.hidden = false;
  save.addEventListener('click', async () => {
    const question = input.value.trim();
    const selection = filters();
    selection.set('q', question);
    selection.set('mode', modeField.value);
    notice.textContent = await saveView(
      'search',
      selection,
      question || 'Filtered document catalogue',
      'en',
    );
  });
  window.addEventListener('hashchange', () => restore(true));
  restore(false);
}
