import type { EnglishPolicy } from '../lib/english';
import { isPublicSourceUrl } from '../lib/source-url.mjs';
import { bindComparisonTabs } from './comparison-tabs';
import { maxComparisonCandidates } from '../lib/compare-selection';
import {
  comparisonParameters,
  comparisonPath,
} from '../lib/selection-links.mjs';
import { saveView } from './saved-views';

type Selection = { candidates: string[]; topic: string };
type Records = { count: number; excerpts: EnglishPolicy[] };
type More = {
  path: string;
  records?: EnglishPolicy[];
  loading: boolean;
};
const policyPageSize = 12;

const form = document.querySelector<HTMLFormElement>('[data-en-compare]')!;
const choices = Array.from(
  form.querySelectorAll<HTMLSelectElement>('[data-compare-choice]'),
);
const count = form.querySelector<HTMLSelectElement>('[name="count"]')!;
const topic = form.querySelector<HTMLSelectElement>('[name="topic"]')!;
const message = form.querySelector<HTMLElement>('[data-compare-status]')!;
const heading = document.querySelector<HTMLElement>('#en-compare-heading')!;
const tablist = document.querySelector<HTMLElement>('.comparison-tabs')!;
const tabs = Array.from(
  tablist.querySelectorAll<HTMLButtonElement>('[role="tab"]'),
);
const panels = Array.from(
  document.querySelectorAll<HTMLElement>('[data-compare-slot]'),
);
const mobile = window.matchMedia('(max-width: 720px)');
const candidateNames = new Map(
  Array.from(choices[0].options, (option) => [option.value, option.text]),
);
const topicNames = new Map(
  Array.from(topic.options, (option) => [option.value, option.text]),
);
const defaults: Selection = {
  candidates: [form.dataset.left!, form.dataset.right!],
  topic: form.dataset.topic!,
};
const dataByTopic = new Map<string, Record<string, Records>>();
const moreByPanel = new Map<HTMLElement, More>();
let active = 0;
let visible = defaults.candidates.length;
let request: AbortController | undefined;

function element<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  text = '',
  className = '',
) {
  const node = document.createElement(tag);
  node.textContent = text;
  if (className) node.className = className;
  return node;
}

function renderPolicy(item: EnglishPolicy) {
  const article = element('article', '', 'en-policy en-stack');
  const badges = element('p', '', 'en-chips');
  badges.append(element('span', item.scope, 'en-chip'));
  if (item.lang === 'fr')
    badges.append(element('span', 'French excerpt', 'en-note'));
  else if (item.machineTranslated)
    badges.append(element('span', 'Machine translation', 'en-note'));
  const title = element('h3', item.title);
  const summary = element('p', item.summary);
  title.lang = summary.lang = item.lang;
  const details = element('details');
  const sources = element('ul', '', 'en-sources');
  sources.setAttribute('role', 'list');
  for (const source of item.sources) {
    if (!isPublicSourceUrl(source.url)) continue;
    const link = element('a', source.title);
    link.href = source.url;
    link.lang = source.lang;
    const row = element('li');
    row.append(link);
    if (source.locator) {
      const locator = element('span', source.locator, 'en-source-locator');
      locator.lang = 'fr';
      row.append(locator);
    }
    sources.append(row);
  }
  details.append(element('summary', 'Original sources'), sources);

  const record = element('p', '', 'en-note');
  if (/^\/mesures\/[a-z\d-]+\/$/.test(item.href)) {
    const link = element('a', 'Full record (French)');
    link.href = item.href;
    link.hreflang = 'fr';
    record.append(link, ' · ');
  }
  record.append('Checked ' + item.checked);
  article.append(badges, title, summary, details, record);
  return article;
}

function setMore(panel: HTMLElement, id: string, slug: string, count: number) {
  const box = panel.querySelector<HTMLElement>('[data-compare-more]')!;
  const link = box.querySelector('a')!;
  link.href = '/en/candidates/' + id + '/policies/' + slug + '/';
  box.querySelector<HTMLElement>('[role="status"]')!.textContent = '';
  box.hidden =
    count <= panel.querySelector('[data-compare-items]')!.children.length;
  moreByPanel.set(panel, {
    path: '/en/compare/' + slug + '/' + id + '.json',
    loading: false,
  });
}

async function appendPolicies(panel: HTMLElement) {
  const current = moreByPanel.get(panel)!;
  if (current.loading) return;
  const box = panel.querySelector<HTMLElement>('[data-compare-more]')!;
  const items = panel.querySelector<HTMLElement>('[data-compare-items]')!;
  const status = box.querySelector<HTMLElement>('[role="status"]')!;
  current.loading = true;
  status.textContent = 'Loading policies…';
  try {
    if (!current.records) {
      const response = await fetch(current.path);
      if (!response.ok) throw new Error('Policies unavailable');
      current.records = (await response.json()) as EnglishPolicy[];
    }
    if (moreByPanel.get(panel) !== current) return;
    const start = items.children.length;
    const cards = current.records
      .slice(start, start + policyPageSize)
      .map(renderPolicy);
    items.append(...cards);
    status.textContent = '';
    box.hidden = items.children.length >= current.records.length;
    const first = cards[0]?.querySelector('h3');
    if (first) {
      first.tabIndex = -1;
      first.focus();
    }
  } catch {
    if (moreByPanel.get(panel) === current) {
      const fallback = element(
        'a',
        'View the full list on the candidate profile',
      );
      fallback.href = box.querySelector('a')!.href;
      status.replaceChildren('Could not load policies. ', fallback);
    }
  } finally {
    current.loading = false;
  }
}

function renderPanel(
  index: number,
  id: string,
  slug: string,
  records: Records,
) {
  const panel = panels[index];
  const name = candidateNames.get(id)!;
  const profile = panel.querySelector<HTMLAnchorElement>('h3 a')!;
  profile.textContent = name;
  profile.href = '/en/candidates/' + id + '/';
  panel.querySelector<HTMLAnchorElement>('[data-compare-original]')!.href =
    '/candidats/' + id + '/#mesures-du-profil';
  panel.querySelector<HTMLElement>('[data-compare-count]')!.textContent =
    records.count
      ? records.count +
        ' current ' +
        (records.count === 1 ? 'record' : 'records') +
        ' in the corpus'
      : 'No current record for this topic.';
  panel
    .querySelector<HTMLElement>('[data-compare-items]')!
    .replaceChildren(...records.excerpts.map(renderPolicy));
  setMore(panel, id, slug, records.count);
  tabs[index].textContent = name;
}

function syncTabs() {
  const narrow = mobile.matches;
  tablist.hidden = !narrow;
  for (const [index, panel] of panels.entries()) {
    const enabled = index < visible;
    const selected = enabled && index === active;
    tabs[index].hidden = !enabled;
    panel.toggleAttribute('data-compare-panel', enabled);
    tabs[index].setAttribute('aria-selected', String(selected));
    tabs[index].tabIndex = selected ? 0 : -1;
    panel.hidden = !enabled || (narrow && !selected);
    if (narrow) {
      panel.setAttribute('role', 'tabpanel');
      panel.setAttribute('aria-labelledby', tabs[index].id);
    } else {
      panel.removeAttribute('role');
      panel.setAttribute('aria-labelledby', 'en-candidate-name-' + index);
    }
  }
}

function parameters({ candidates, topic }: Selection) {
  return new URLSearchParams({ c: candidates.join(','), theme: topic });
}

function updateChoices() {
  const capacity = Number(count.value);
  for (const [index, select] of choices.entries()) {
    select.disabled = index >= capacity;
    select.closest('label')!.hidden = select.disabled;
  }
}

function selected(): Selection | null {
  const candidates = choices
    .filter((field) => !field.disabled)
    .map((field) => field.value);
  if (
    !candidates.every((candidate) => candidateNames.has(candidate)) ||
    new Set(candidates).size !== candidates.length
  ) {
    message.textContent = 'Choose a different candidate in each slot.';
    return null;
  }
  return { candidates, topic: topic.value };
}

async function compare(selection: Selection, updateLocation: boolean) {
  request?.abort();
  const controller = new AbortController();
  request = controller;
  const { signal } = controller;

  const label = topicNames.get(selection.topic)!;
  message.textContent = 'Loading comparison…';
  try {
    let data = dataByTopic.get(selection.topic);
    if (!data) {
      const response = await fetch('/en/compare/' + selection.topic + '.json', {
        signal,
      });
      if (!response.ok) throw new Error('Comparison unavailable');
      data = (await response.json()) as Record<string, Records>;
      dataByTopic.set(selection.topic, data);
    }
    if (signal.aborted) return;
    const candidates = selection.candidates;
    if (candidates.some((id) => !data[id]))
      throw new Error('Candidate unavailable');
    for (const [index, id] of candidates.entries())
      renderPanel(index, id, selection.topic, data[id]);
    heading.textContent = label;
    visible = candidates.length;
    active = 0;
    syncTabs();
    const names = new Intl.ListFormat('en-GB').format(
      candidates.map((id) => candidateNames.get(id)!),
    );
    message.textContent = 'Showing ' + names + '.';
    if (updateLocation) {
      const url = comparisonPath(parameters(selection), '/en/compare/');
      if (url !== location.pathname + location.search + location.hash)
        history.pushState(null, '', url);
    }
  } catch {
    if (!signal.aborted)
      message.textContent =
        'The comparison could not be loaded. Please try again.';
  }
}

function fromLocation() {
  const { query } = comparisonParameters(new URL(location.href));
  const supplied = query.get('c')?.split(',') ?? [
    query.get('left') ?? '',
    query.get('right') ?? '',
  ];
  const candidates =
    supplied.length >= 2 &&
    supplied.length <= maxComparisonCandidates &&
    supplied.every((id) => candidateNames.has(id)) &&
    new Set(supplied).size === supplied.length
      ? supplied
      : defaults.candidates;
  const selectedTopic = query.get('theme') ?? query.get('topic') ?? '';
  count.value = String(candidates.length);
  for (const [index, select] of choices.entries())
    select.value = candidates[index] ?? '';
  updateChoices();
  topic.value = topicNames.has(selectedTopic) ? selectedTopic : defaults.topic;
  return { candidates, topic: topic.value };
}

count.addEventListener('change', updateChoices);
form.addEventListener('submit', (event) => {
  event.preventDefault();
  const choice = selected();
  if (choice) void compare(choice, true);
});
form
  .querySelector('[data-compare-save]')!
  .addEventListener('click', async () => {
    const choice = selected();
    if (!choice) return;
    const names = new Intl.ListFormat('en-GB').format(
      choice.candidates.map((id) => candidateNames.get(id)!),
    );
    message.textContent = await saveView(
      'compare',
      parameters(choice),
      topicNames.get(choice.topic) + ' · ' + names,
      'en',
    );
  });
bindComparisonTabs(tablist, (tab) => {
  active = tabs.indexOf(tab);
  syncTabs();
});
mobile.addEventListener('change', syncTabs);
window.addEventListener('popstate', () => void compare(fromLocation(), false));
for (const [index, panel] of panels.entries()) {
  const box = panel.querySelector<HTMLElement>('[data-compare-more]')!;
  const link = box.querySelector('a')!;
  moreByPanel.set(panel, {
    path:
      '/en/compare/' +
      defaults.topic +
      '/' +
      (defaults.candidates[index] ?? '') +
      '.json',
    loading: false,
  });
  link.addEventListener('click', (event) => {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey)
      return;
    event.preventDefault();
    void appendPolicies(panel);
  });
}
form.hidden = false;
syncTabs();
const initial = fromLocation();
if (
  initial.candidates.join(',') !== defaults.candidates.join(',') ||
  initial.topic !== defaults.topic
)
  void compare(initial, false);
