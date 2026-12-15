import { normalize } from '../lib/features.mjs';
import { el } from './ui';

function words(text: string) {
  return normalize(text).match(/[\p{L}\p{N}]+/gu) ?? [];
}

// A single insertion, deletion, substitution or adjacent transposition.
function oneTypo(query: string, name: string) {
  if (Math.abs(query.length - name.length) > 1) return false;
  let index = 0;
  while (index < query.length && query[index] === name[index]) index++;
  if (query.length < name.length)
    return query.slice(index) === name.slice(index + 1);
  if (query.length > name.length)
    return query.slice(index + 1) === name.slice(index);
  return (
    query.slice(index + 1) === name.slice(index + 1) ||
    (query[index] === name[index + 1] &&
      query[index + 1] === name[index] &&
      query.slice(index + 2) === name.slice(index + 2))
  );
}

function wordScore(query: string, name: string) {
  if (query === name) return 0;
  if (name.startsWith(query)) return 1;
  if (name.includes(query)) return 2;
  return query.length >= 4 && oneTypo(query, name) ? 3 : Infinity;
}

function nameScore(query: string[], name: string) {
  const nameWords = words(name);
  if (query.join(' ') === nameWords.join(' ')) return -1;
  return query.reduce(
    (total, word) =>
      total +
      Math.min(...nameWords.map((nameWord) => wordScore(word, nameWord))),
    0,
  );
}

function matchingQuestions(query: string[], options: HTMLOptionElement[]) {
  return options.filter((option) => {
    const theme = option.closest('optgroup')?.label;
    const text = words(
      [option.text, option.value, theme, option.dataset.search].join(' '),
    );
    return query.every((word) => text.some((term) => term.startsWith(word)));
  });
}

export function initializeComparePicker(
  question: HTMLSelectElement,
  candidates: HTMLSelectElement[],
) {
  const dialog = document.querySelector<HTMLDialogElement>('#compare-picker')!;
  if (typeof dialog.showModal !== 'function') return;
  const english = document.documentElement.lang === 'en';
  const input = dialog.querySelector<HTMLInputElement>(
    '#compare-picker-search',
  )!;
  const label = dialog.querySelector('label')!;
  const title = dialog.querySelector<HTMLElement>('#compare-picker-title')!;
  const count = dialog.querySelector<HTMLElement>('#compare-picker-count')!;
  const results = dialog.querySelector<HTMLUListElement>(
    '#compare-picker-results',
  )!;
  const questionResultsLimit = 24;
  let activeSelect: HTMLSelectElement | undefined;
  let returnFocus: HTMLElement | undefined;

  function renderResults() {
    if (!activeSelect) return;
    const select = activeSelect;
    const searchingQuestions = select === question;
    const query = words(input.value.slice(0, input.maxLength));
    const options = Array.from(select.options).filter(
      (option) => option.value && !option.disabled,
    );
    const matches = searchingQuestions
      ? matchingQuestions(query, options)
      : options
          .map((option) => ({
            option,
            score: nameScore(query, option.dataset.name ?? option.text),
          }))
          .filter(({ score }) => Number.isFinite(score))
          .sort((a, b) => a.score - b.score)
          .map(({ option }) => option);
    const visible = searchingQuestions
      ? matches.slice(0, questionResultsLimit)
      : matches;

    const rows = visible.map((option) => {
      const item = el('li');
      const choice = el('button', option.label);
      choice.type = 'button';
      // A typed name must never cause a request for the matching portrait.
      if (!searchingQuestions && option.dataset.party) {
        const words = (option.dataset.name ?? option.label).trim().split(/\s+/);
        const initials = el(
          'span',
          words[0][0] + (words.length > 1 ? words.at(-1)![0] : ''),
          'picker-initials',
        );
        initials.setAttribute('aria-hidden', 'true');
        choice.setAttribute('aria-label', option.label);
        const description = el('span', option.label);
        const party = el('small', option.dataset.party ?? '');
        description.append(party);
        choice.classList.add('picker-person');
        choice.replaceChildren(initials, description);
      }
      if (option.selected) choice.setAttribute('aria-current', 'true');
      choice.addEventListener('click', () => {
        if (option.disabled) return;
        // Restore focus during the selection, before a queued close event
        // can take focus back from the next keyboard action.
        returnFocus = undefined;
        activeSelect = undefined;
        select.value = option.value;
        dialog.close();
        select.dispatchEvent(new Event('change', { bubbles: true }));
        select.focus();
      });
      item.append(choice);
      return item;
    });
    results.replaceChildren(...rows);
    results.scrollTop = 0;
    const kind = searchingQuestions
      ? 'question'
      : english
        ? 'candidate'
        : 'candidature';
    if (!matches.length)
      count.textContent = english
        ? `No matching ${kind}s`
        : `Aucune ${kind} trouvée`;
    else if (matches.length > visible.length)
      count.textContent = english
        ? `Showing ${visible.length} of ${matches.length} questions. Narrow your search to see more.`
        : `${visible.length} questions affichées sur ${matches.length}. Affinez la recherche.`;
    else
      count.textContent = `${matches.length} ${kind}${matches.length === 1 ? '' : 's'}`;
  }

  input.addEventListener('input', renderResults);
  input.addEventListener('keydown', (event) => {
    if (event.isComposing) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      dialog.close();
      return;
    }
    if (event.key !== 'ArrowDown') return;
    const first = results.querySelector('button');
    if (!first) return;
    event.preventDefault();
    first.focus();
  });
  dialog.addEventListener('close', () => {
    // The browser can deliver this event after the picker has reopened.
    if (dialog.open) return;
    returnFocus?.focus();
    activeSelect = undefined;
    returnFocus = undefined;
  });

  function bind(
    select: HTMLSelectElement,
    trigger: HTMLButtonElement,
    heading: string,
    inputLabel: string,
  ) {
    trigger.addEventListener('click', () => {
      activeSelect = select;
      returnFocus = trigger;
      title.textContent = heading;
      label.textContent = inputLabel;
      input.value = '';
      renderResults();
      dialog.showModal();
    });
    trigger.disabled = false;
  }

  bind(
    question,
    document.querySelector<HTMLButtonElement>('#compare-question-search')!,
    english ? 'Filter questions' : 'Filtrer les questions',
    english ? 'Keyword or topic' : 'Mot-clé ou thème',
  );
  candidates.forEach((select, index) => {
    bind(
      select,
      select.parentElement!.querySelector<HTMLButtonElement>(
        '[data-candidate-search]',
      )!,
      english
        ? `Find candidate ${index + 1}`
        : `Chercher la candidature ${index + 1}`,
      english ? 'First or last name' : 'Prénom ou nom',
    );
  });
}
