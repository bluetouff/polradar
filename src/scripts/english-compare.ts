import type { EnglishPolicy } from '../lib/english';
import { isPublicSourceUrl } from '../lib/source-url.mjs';
import { bindComparisonTabs } from './comparison-tabs';

type Selection = { left: string; right: string; topic: string };
type Records = { count: number; excerpts: EnglishPolicy[] };

const form = document.querySelector<HTMLFormElement>('[data-en-compare]')!;
const left = form.querySelector<HTMLSelectElement>('[name="left"]')!;
const right = form.querySelector<HTMLSelectElement>('[name="right"]')!;
const topic = form.querySelector<HTMLSelectElement>('[name="topic"]')!;
const message = form.querySelector<HTMLElement>('[data-compare-status]')!;
const heading = document.querySelector<HTMLElement>('#en-compare-heading')!;
const tablist = document.querySelector<HTMLElement>('.comparison-tabs')!;
const tabs = Array.from(
  tablist.querySelectorAll<HTMLButtonElement>('[role="tab"]'),
);
const panels = Array.from(
  document.querySelectorAll<HTMLElement>('[data-compare-panel]'),
);
const mobile = window.matchMedia('(max-width: 720px)');
const candidateNames = new Map(
  Array.from(left.options, (option) => [option.value, option.text]),
);
const topicNames = new Map(
  Array.from(topic.options, (option) => [option.value, option.text]),
);
const defaults: Selection = {
  left: form.dataset.left!,
  right: form.dataset.right!,
  topic: form.dataset.topic!,
};
const dataByTopic = new Map<string, Record<string, Records>>();
let active = 0;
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

function renderPanel(index: number, id: string, records: Records) {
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
  tabs[index].textContent = name;
}

function syncTabs() {
  const narrow = mobile.matches;
  tablist.hidden = !narrow;
  for (const [index, panel] of panels.entries()) {
    const selected = index === active;
    tabs[index].setAttribute('aria-selected', String(selected));
    tabs[index].tabIndex = selected ? 0 : -1;
    panel.hidden = narrow && !selected;
    if (narrow) {
      panel.setAttribute('role', 'tabpanel');
      panel.setAttribute('aria-labelledby', tabs[index].id);
    } else {
      panel.removeAttribute('role');
      panel.setAttribute('aria-labelledby', 'en-candidate-name-' + index);
    }
  }
}

async function compare(selection: Selection, updateLocation: boolean) {
  request?.abort();
  if (selection.left === selection.right) {
    message.textContent = 'Choose two different candidates.';
    return;
  }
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
    if (!data[selection.left] || !data[selection.right])
      throw new Error('Candidate unavailable');
    renderPanel(0, selection.left, data[selection.left]);
    renderPanel(1, selection.right, data[selection.right]);
    heading.textContent = label;
    active = 0;
    syncTabs();
    message.textContent =
      'Showing ' +
      candidateNames.get(selection.left) +
      ' and ' +
      candidateNames.get(selection.right) +
      '.';
    if (updateLocation) {
      const query = '?' + new URLSearchParams(selection);
      if (query !== window.location.search) history.pushState(null, '', query);
    }
  } catch {
    if (!signal.aborted)
      message.textContent =
        'The comparison could not be loaded. Please try again.';
  }
}

function fromLocation() {
  const params = new URLSearchParams(window.location.search);
  const first = params.get('left') ?? '';
  const second = params.get('right') ?? '';
  const selectedTopic = params.get('topic') ?? '';
  left.value = candidateNames.has(first) ? first : defaults.left;
  right.value = candidateNames.has(second) ? second : defaults.right;
  topic.value = topicNames.has(selectedTopic) ? selectedTopic : defaults.topic;
  return { left: left.value, right: right.value, topic: topic.value };
}

form.addEventListener('submit', (event) => {
  event.preventDefault();
  void compare(
    { left: left.value, right: right.value, topic: topic.value },
    true,
  );
});
bindComparisonTabs(tablist, (tab) => {
  active = tabs.indexOf(tab);
  syncTabs();
});
mobile.addEventListener('change', syncTabs);
window.addEventListener('popstate', () => void compare(fromLocation(), false));
form.hidden = false;
syncTabs();
const initial = fromLocation();
if (
  initial.left !== defaults.left ||
  initial.right !== defaults.right ||
  initial.topic !== defaults.topic
)
  void compare(initial, false);
