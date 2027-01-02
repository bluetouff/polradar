import { englishSourceList } from './english-source-list';
import { comparisonInsight, reviewedVersions } from './comparison-insight';
import { setupChartFilter } from './compare-chart-filter';
import type { ComparisonPolicy } from '../lib/english-compare';
import { bindComparisonTabs } from './comparison-tabs';
import { initializeComparePicker } from './compare-picker';
import { maxComparisonCandidates } from '../lib/compare-selection';
import {
  comparisonParameters,
  comparisonPath,
} from '../lib/selection-links.mjs';
import { saveView } from './saved-views';
import { download } from './ui';
import { englishQuestionPath } from '../lib/english-evidence-links.mjs';

type Selection = {
  candidates: string[];
  topic: string;
  question?: string;
  archives?: boolean;
  revision?: string;
};
type Records = {
  count: number;
  excerpts: ComparisonPolicy[];
  additionalCharts?: ComparisonPolicy[];
  archives?: ComparisonPolicy[];
};
type QuestionResults = {
  title: string;
  url: string;
  context?: string;
  documented: number;
  candidates: Record<string, ComparisonPolicy[]>;
};
type More = {
  path?: string;
  records?: ComparisonPolicy[];
  archives?: ComparisonPolicy[];
  rendered: number;
  loading: boolean;
};
const policyPageSize = 12;
const reviewed = new Set(reviewedVersions());

const form = document.querySelector<HTMLFormElement>('[data-en-compare]')!;
const choices = Array.from(
  form.querySelectorAll<HTMLSelectElement>('[data-compare-choice]'),
);
const candidateFields = choices.map((field) =>
  field.closest<HTMLElement>('.compare-person')!,
);
const count = form.querySelector<HTMLSelectElement>('[name="count"]')!;
const topic = form.querySelector<HTMLSelectElement>('[name="topic"]')!;
const question = form.querySelector<HTMLSelectElement>('#compare-question')!;
const archives = form.querySelector<HTMLInputElement>('#compare-archives')!;
const current = form.querySelector<HTMLAnchorElement>(
  '[data-compare-current]',
)!;
const output = document.querySelector<HTMLElement>('[data-compare-output]')!;
const message = form.querySelector<HTMLElement>('[data-compare-status]')!;
const actions = output.querySelector<HTMLElement>('[data-compare-actions]')!;
const actionMessage = output.querySelector<HTMLElement>(
  '[data-compare-action-status]',
)!;
const pin = actions.querySelector<HTMLInputElement>('[name="pin"]');
const shareFallback = output.querySelector<HTMLElement>(
  '[data-compare-share-fallback]',
)!;
const shareInput = shareFallback.querySelector('input')!;
const heading = document.querySelector<HTMLElement>('#en-compare-heading')!;
const summary = document.querySelector<HTMLElement>('[data-compare-summary]')!;
const tablist = document.querySelector<HTMLElement>('.comparison-tabs')!;
const tabs = Array.from(
  tablist.querySelectorAll<HTMLButtonElement>('[role="tab"]'),
);
const panels = Array.from(
  document.querySelectorAll<HTMLElement>('[data-compare-slot]'),
);
const mobile = window.matchMedia('(max-width: 720px)');
const candidateNames = new Map(
  Array.from(choices[0].options)
    .filter(({ value }) => value)
    .map(({ value, text }) => [value, text]),
);
const topicNames = new Map(
  Array.from(topic.options, (option) => [option.value, option.text]),
);
const topicIds = new Map(
  Array.from(topic.options, (option) => [
    option.value,
    option.dataset.theme ?? '',
  ]),
);
const questionNames = new Map(
  Array.from(question.options, (option) => [option.value, option.text]),
);
const defaults: Selection = {
  candidates: [form.dataset.left!, form.dataset.right!],
  topic: form.dataset.topic!,
};
const dataByTopic = new Map<string, Record<string, Records>>();
const byQuestion = new Map<string, QuestionResults>();
const moreByPanel = new Map<HTMLElement, More>();
let active = 0;
let visible = defaults.candidates.length;
let request: AbortController | undefined;
let renderedSelection: Selection = defaults;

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

function renderPolicy(item: ComparisonPolicy) {
  const article = element('article', '', 'en-policy en-stack');
  const badges = element('p', '', 'en-chips');
  badges.append(element('span', item.scope, 'en-chip'));
  if (item.supplementary)
    badges.append(element('span', 'Related evidence', 'en-note'));
  if (item.author) badges.append(element('span', item.author, 'en-note'));
  if (item.lang === 'fr')
    badges.append(element('span', 'French excerpt', 'en-note'));
  else if (item.machineTranslated)
    badges.append(element('span', 'Machine translation', 'en-note'));
  const title = element('h3', item.title);
  const summary = element('p', item.summary);
  title.lang = summary.lang = item.lang;
  const details = englishSourceList(item.sources, form.dataset.references);

  const record = element('p', '', 'en-note');
  if (
    item.recordHref &&
    /^\/en\/records\/[a-z\d-]+\/(?:#[a-z\d-]+)?$/.test(item.recordHref)
  ) {
    const link = element('a', 'Open the record');
    link.href = item.recordHref;
    record.append(link, ' · ');
  }
  if (/^\/mesures\/[a-z\d-]+\/#version-\d+$/.test(item.href)) {
    const link = element('a', 'Original record (French)');
    link.href = item.href;
    link.hreflang = 'fr';
    record.append(link, ' · ');
  }
  record.append('Checked ' + item.checked);
  article.append(badges, title, summary);
  const context = comparisonInsight(item.versionId);
  if (context) article.append(context);
  article.append(details, record);
  return article;
}

function setMore(
  panel: HTMLElement,
  id: string,
  selection: Selection,
  count: number,
  records: Records,
) {
  const box = panel.querySelector<HTMLElement>('[data-compare-more]')!;
  const link = box.querySelector('a')!;
  link.href = englishQuestionPath('', {
    filters: new URLSearchParams({
      candidate: id,
      theme: topicIds.get(selection.topic) ?? '',
      type: 'mesure',
      archives: selection.archives ? '1' : '',
    }),
  });
  link.hidden = false;
  box.querySelector<HTMLElement>('[role="status"]')!.textContent = '';
  box.hidden =
    count <= panel.querySelector('[data-compare-items]')!.children.length;
  moreByPanel.set(panel, {
    path:
      !selection.question && records.count
        ? '/en/compare/' + selection.topic + '/' + id + '.json'
        : undefined,
    records: selection.question ? records.excerpts : undefined,
    archives: selection.archives ? records.archives : undefined,
    rendered: records.excerpts.length,
    loading: false,
  });
}

async function allPolicies(current: More) {
  if (!current.records) {
    const response =
      current.path &&
      (await fetch(current.path, { credentials: 'omit', redirect: 'error' }));
    if (response && !response.ok) throw new Error('Policies unavailable');
    const rows = response
      ? ((await response.json()) as ComparisonPolicy[])
      : [];
    current.records = [...rows, ...(current.archives ?? [])];
  }
  return current.records;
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
    const records = await allPolicies(current);
    if (moreByPanel.get(panel) !== current) return;
    // The filter may have been enabled while "Show more" was loading.
    if (box.hidden) {
      status.textContent = '';
      return;
    }
    const start = current.rendered;
    const cards = records
      .slice(start, start + policyPageSize)
      .map(renderPolicy);
    items.append(...cards);
    current.rendered += cards.length;
    status.textContent = '';
    box.hidden = current.rendered >= records.length;
    const first = cards[0]?.querySelector('h3');
    if (first) {
      first.tabIndex = -1;
      first.focus();
    }
  } catch {
    if (moreByPanel.get(panel) === current) {
      const fallback = element(
        'a',
        'View the matching proposals in the catalogue',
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
  selection: Selection,
  records: Records,
) {
  const panel = panels[index];
  const name = candidateNames.get(id)!;
  const profile = panel.querySelector<HTMLAnchorElement>('h3 a')!;
  profile.textContent = name;
  profile.href = '/en/candidates/' + id + '/';
  panel.querySelector<HTMLAnchorElement>('[data-compare-original]')!.href =
    '/candidats/' + id + '/#mesures-du-profil';
  const archived = selection.archives ? (records.archives ?? []) : [];
  const positives = selection.question
    ? records.excerpts.filter((item) => !item.supplementary).length
    : records.count;
  const counter = panel.querySelector<HTMLElement>('[data-compare-count]')!;
  counter.textContent = selection.question
    ? positives
      ? `${positives} ${positives === 1 ? 'documented answer' : 'documented answers'}`
      : 'No documented answer to this question.'
    : (records.count
        ? records.count +
          ' current ' +
          (records.count === 1 ? 'record' : 'records') +
          ' in the corpus'
        : 'No current record for this topic.') +
      (archived.length ? ` · ${archived.length} from the 2022 archive` : '');
  const items = panel.querySelector<HTMLElement>('[data-compare-items]')!;
  items.replaceChildren(...records.excerpts.map(renderPolicy));
  setMore(panel, id, selection, records.count + archived.length, records);
  tabs[index].textContent = name;
  const charts = [
    ...records.excerpts,
    ...(records.additionalCharts ?? []),
  ].filter((item) => reviewed.has(item.versionId));
  const more = panel.querySelector<HTMLElement>('[data-compare-more]')!;
  let original: Element[] = [];
  let moreHidden: HTMLElement['hidden'] = true;
  return {
    counter,
    tab: tabs[index],
    matches: charts.length,
    toggle(filtered: boolean) {
      if (filtered) {
        original = Array.from(items.children);
        moreHidden = more.hidden;
        items.replaceChildren(...charts.map(renderPolicy));
        more.hidden = true;
      } else {
        items.replaceChildren(...original);
        more.hidden = moreHidden;
      }
    },
  };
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

function parameters({
  candidates,
  topic,
  question,
  archives,
  revision,
}: Selection) {
  const values = new URLSearchParams({ c: candidates.join(','), theme: topic });
  if (question) values.set('question', question);
  if (archives) values.set('archives', '1');
  if (revision) values.set('revision', revision);
  return values;
}

function updateQuestion() {
  const enabled = Boolean(question.value);
  for (const field of [topic, archives]) {
    field.disabled = enabled;
    field.closest('label')!.hidden = enabled;
  }
}

function updateChoices() {
  const capacity = Number(count.value);
  for (const [index, select] of choices.entries()) {
    select.disabled = index >= capacity;
    const field = candidateFields[index];
    field.hidden = select.disabled;
    field.querySelector<HTMLElement>('.compare-order')!.hidden = capacity < 3;
    field.querySelector<HTMLButtonElement>('[data-order="earlier"]')!.disabled =
      index === 0;
    field.querySelector<HTMLButtonElement>('[data-order="later"]')!.disabled =
      index >= capacity - 1;
  }
}

function selected(): Selection | null {
  const candidates = choices
    .filter((field) => !field.disabled)
    .map((field) => field.value);
  if (!candidates.every((candidate) => candidateNames.has(candidate))) {
    message.textContent = 'Choose a candidate in each slot.';
    return null;
  }
  if (new Set(candidates).size !== candidates.length) {
    message.textContent = 'Choose a different candidate in each slot.';
    return null;
  }
  return {
    candidates,
    topic: topic.value,
    question: question.value || undefined,
    archives: !question.value && archives.checked,
    revision: pin?.checked ? form.dataset.revision : undefined,
  };
}

async function compare(selection: Selection, updateLocation: boolean) {
  request?.abort();
  request = undefined;
  const unavailable = Boolean(
    selection.revision && selection.revision !== form.dataset.revision,
  );
  current.hidden = !unavailable;
  output.hidden = unavailable;
  actions.hidden = unavailable;
  actions.inert = true;
  actionMessage.textContent = '';
  if (unavailable) {
    current.href = comparisonPath(
      parameters({ ...selection, revision: undefined }),
      '/en/compare/',
    );
    message.textContent = 'This link refers to a different edition.';
    return;
  }
  const controller = new AbortController();
  request = controller;
  const { signal } = controller;

  const label = selection.question
    ? questionNames.get(selection.question)!
    : topicNames.get(selection.topic)!;
  message.textContent = 'Loading comparison…';
  try {
    const subject = selection.question
      ? await loadQuestion(selection.question, signal)
      : undefined;
    const data = subject ? undefined : await loadTopic(selection.topic, signal);
    if (signal.aborted) return;
    const candidates = selection.candidates;
    if (data && candidates.some((id) => !data[id]))
      throw new Error('Candidate unavailable');
    const columns = candidates.map((id, index) => {
      const entries = subject?.candidates[id] ?? [];
      return renderPanel(
        index,
        id,
        selection,
        data?.[id] ?? { count: entries.length, excerpts: entries },
      );
    });
    for (const panel of panels.slice(candidates.length, visible)) {
      moreByPanel.delete(panel);
      panel.querySelector('[data-compare-items]')!.replaceChildren();
    }
    heading.textContent = label;
    summary.replaceChildren();
    summary.hidden = !subject;
    if (subject) {
      const link = element('a', 'Open the policy question and its sources');
      link.href = '/en/questions/' + selection.question + '/';
      summary.append(
        `${subject.documented} candidate dossiers with a documented answer. `,
        link,
      );
      if (subject.context) summary.append(' · ', subject.context);
    }
    renderedSelection = selection;
    shareFallback.hidden = true;
    visible = candidates.length;
    active = 0;
    syncTabs();
    setupChartFilter(
      columns,
      () => active,
      (index) => {
        active = index;
        syncTabs();
      },
    );
    const names = new Intl.ListFormat('en-GB').format(
      candidates.map((id) => candidateNames.get(id)!),
    );
    message.textContent = 'Showing ' + names + '.';
    if (updateLocation) {
      const url = comparisonPath(parameters(selection), '/en/compare/');
      if (url !== location.pathname + location.search + location.hash)
        history.pushState(null, '', url);
      heading.focus({ preventScroll: true });
      output.scrollIntoView({ block: 'start' });
    }
  } catch {
    if (!signal.aborted)
      message.textContent =
        'The comparison could not be loaded. Please try again.';
  } finally {
    if (request === controller) actions.inert = false;
  }
}

async function comparisonData<T>(path: string, signal: AbortSignal) {
  const response = await fetch(path, {
    signal,
    credentials: 'omit',
    redirect: 'error',
  });
  if (!response.ok) throw new Error('Comparison unavailable');
  return (await response.json()) as T;
}

async function loadTopic(slug: string, signal: AbortSignal) {
  const cached = dataByTopic.get(slug);
  if (cached) return cached;
  const rows = await comparisonData<Record<string, Records>>(
    '/en/compare/' + slug + '.json',
    signal,
  );
  dataByTopic.set(slug, rows);
  return rows;
}

async function loadQuestion(id: string, signal: AbortSignal) {
  const cached = byQuestion.get(id);
  if (cached) return cached;
  const rows = await comparisonData<QuestionResults>(
    '/en/compare/questions/' + id + '.json',
    signal,
  );
  byQuestion.set(id, rows);
  return rows;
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
  const subject = query.get('question') ?? '';
  const revision = query.get('revision') ?? '';
  if (pin) pin.checked = /^[a-f0-9]{40}$/.test(revision);
  question.value = questionNames.has(subject) ? subject : '';
  archives.checked = query.get('archives') === '1';
  count.value = String(candidates.length);
  for (const [index, select] of choices.entries())
    select.value = candidates[index] ?? '';
  updateChoices();
  updateQuestion();
  topic.value = topicNames.has(selectedTopic) ? selectedTopic : defaults.topic;
  return {
    candidates,
    topic: topic.value,
    question: question.value || undefined,
    archives: !question.value && archives.checked,
    revision: /^[a-f0-9]{40}$/.test(revision) ? revision : undefined,
  };
}

count.addEventListener('change', updateChoices);
question.addEventListener('change', updateQuestion);
initializeComparePicker(question, choices);
form.addEventListener('click', (event) => {
  const button = (event.target as Element).closest<HTMLButtonElement>(
    'button[data-order]',
  );
  if (!button || button.disabled) return;
  const field = button.closest<HTMLElement>('.compare-person')!;
  const index = candidateFields.indexOf(field);
  const values = choices
    .slice(0, Number(count.value))
    .map(({ value }) => value);
  const [candidate] = values.splice(index, 1);
  const order = button.dataset.order;
  const next = index + (order === 'earlier' ? -1 : 1);
  if (order !== 'remove') values.splice(next, 0, candidate);
  count.value = String(values.length);
  for (const [position, select] of choices.entries())
    select.value = values[position] ?? '';
  updateChoices();
  choices[
    order === 'remove' ? Math.min(index, values.length - 1) : next
  ].focus();
});
form.addEventListener('submit', (event) => {
  event.preventDefault();
  const choice = selected();
  if (choice) void compare(choice, true);
});
actions
  .querySelector('[data-compare-save]')!
  .addEventListener('click', async () => {
    const choice = renderedSelection;
    const names = new Intl.ListFormat('en-GB').format(
      choice.candidates.map((id) => candidateNames.get(id)!),
    );
    actionMessage.textContent = await saveView(
      'compare',
      parameters(choice),
      (choice.question
        ? questionNames.get(choice.question)
        : topicNames.get(choice.topic)) +
        ' · ' +
        names,
      'en',
    );
  });
bindComparisonTabs(tablist, (tab) => {
  active = tabs.indexOf(tab);
  syncTabs();
});
mobile.addEventListener('change', syncTabs);
window.addEventListener('popstate', () => void compare(fromLocation(), false));
window.addEventListener(
  'hashchange',
  () => void compare(fromLocation(), false),
);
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
    rendered: panel.querySelector('[data-compare-items]')!.children.length,
    loading: false,
  });
  link.addEventListener('click', (event) => {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey)
      return;
    event.preventDefault();
    void appendPolicies(panel);
  });
}
const exported =
  actions.querySelector<HTMLButtonElement>('#comparison-export')!;
exported.addEventListener('click', async () => {
  const selected = renderedSelection;
  exported.disabled = true;
  try {
    const candidates = await Promise.all(
      selected.candidates.map(async (id, index) => ({
        id,
        name: candidateNames.get(id),
        records: await allPolicies(moreByPanel.get(panels[index])!),
      })),
    );
    if (actions.hidden || selected !== renderedSelection) return;
    download(
      JSON.stringify(
        {
          sourceCommit: form.dataset.revision ?? null,
          language: 'en',
          title: heading.textContent,
          topic: selected.topic,
          question: selected.question ?? null,
          includesArchives: Boolean(selected.archives),
          candidates,
        },
        null,
        2,
      ) + '\n',
      'application/json;charset=utf-8',
      'polradar-comparison.json',
    );
  } catch {
    if (selected === renderedSelection)
      actionMessage.textContent = 'The comparison export could not be loaded.';
  } finally {
    exported.disabled = false;
  }
});
pin?.addEventListener('change', () => {
  renderedSelection = {
    ...renderedSelection,
    revision: pin.checked ? form.dataset.revision : undefined,
  };
  shareFallback.hidden = true;
  actionMessage.textContent = '';
});
function sharedUrl() {
  return new URL(
    comparisonPath(parameters(renderedSelection), '/en/compare/'),
    location.origin,
  ).href;
}
actions
  .querySelector('[data-compare-copy]')!
  .addEventListener('click', async () => {
    const url = sharedUrl();
    try {
      await navigator.clipboard.writeText(url);
      if (url === sharedUrl())
        actionMessage.textContent = 'Comparison link copied.';
    } catch {
      if (url !== sharedUrl()) return;
      shareFallback.hidden = false;
      shareInput.value = url;
      shareInput.focus();
      shareInput.select();
    }
  });
const share = actions.querySelector<HTMLButtonElement>('[data-compare-share]')!;
share.hidden = !navigator.share;
share.addEventListener('click', async () => {
  try {
    await navigator.share({
      title: heading.textContent ?? 'Polradar',
      url: sharedUrl(),
    });
  } catch (error) {
    if (!(error instanceof DOMException && error.name === 'AbortError'))
      actionMessage.textContent =
        'Sharing is unavailable. You can copy the comparison link.';
  }
});
actions
  .querySelector('[data-compare-print]')!
  .addEventListener('click', () => window.print());
form.hidden = false;
actions.hidden = false;
const edit = output.querySelector<HTMLButtonElement>('[data-compare-edit]')!;
edit.hidden = false;
edit.addEventListener('click', () => {
  form.focus({ preventScroll: true });
  form.scrollIntoView({ block: 'start' });
});
syncTabs();
const initial = fromLocation();
if (
  initial.candidates.join(',') !== defaults.candidates.join(',') ||
  initial.topic !== defaults.topic ||
  initial.question ||
  initial.archives ||
  initial.revision
)
  void compare(initial, false);
