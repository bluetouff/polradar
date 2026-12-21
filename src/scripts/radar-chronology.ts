import {
  chronologyDateLabel,
  chronologyRelation,
  chronologyFrame,
  shortTimelineDate,
} from '../lib/radar/graphics.mjs';
import { english, t } from './browser-copy';

export function enhanceChronology(chronology: HTMLElement) {
  const selectors = [...chronology.querySelectorAll('select')];
  const panels = [
    ...chronology.querySelectorAll<HTMLElement>('[data-chron-group]'),
  ];
  const feedback = chronology.querySelector<HTMLElement>(
    '[data-chron-relation]',
  );
  const dates =
    chronology.querySelector<HTMLOListElement>('[data-chron-dates]');
  const steps = Object.fromEntries(
    [...chronology.querySelectorAll<HTMLLIElement>('[data-chron-step]')].map(
      (step) => [step.dataset.chronStep, step],
    ),
  );
  const labels = Object.fromEntries(
    [...chronology.querySelectorAll<HTMLTimeElement>('[data-chron-label]')].map(
      (label) => [label.dataset.chronLabel, label],
    ),
  );
  const interval = chronology.querySelector<HTMLElement>(
    '[data-chron-interval]',
  );
  const eventKind = chronology.querySelector<HTMLElement>(
    '[data-chron-event-kind]',
  );
  const language = english ? 'en' : 'fr';
  const shortDate = new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  });
  const short = (date: string) =>
    english ? shortDate.format(new Date(date)) : shortTimelineDate(date);
  const fullDate = new Intl.DateTimeFormat(t('fr-FR', 'en-GB'), {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
  function labelDate(id: string, date: string, abbreviated = false) {
    labels[id].dateTime = date;
    labels[id].textContent = abbreviated
      ? short(date)
      : fullDate.format(new Date(date));
  }
  const eventSelect = selectors[1];
  const scale = chronology.querySelector<HTMLElement>('[data-chron-scale]')!;
  // Without JS each source opens under its catalogue link via :target.
  // Reuse the same articles for the interactive timeline.
  const articles = chronology.querySelectorAll<HTMLElement>(
    '#chronologie-catalogue .radar-chron-row',
  );
  // The title, kind and date are already visible in each catalogue link.
  // Restore that context before the article moves away from its link.
  const header = chronology.querySelector<HTMLTemplateElement>('#chron-entete');
  if (header) {
    for (const article of articles) {
      const link = article.previousElementSibling!;
      const label = link.querySelector('span')!;
      const fragment = header.content.cloneNode(true) as DocumentFragment;
      const heading = fragment.querySelector('h3')!;
      heading.textContent = label.textContent;
      heading.lang = label.lang || 'fr';
      fragment
        .querySelector('span')!
        .append(chronologyDateLabel(article.dataset.dateKind, language));
      const time = link.querySelector('time')!;
      article.dataset.date = time.dateTime;
      article.querySelector('p')!.prepend(time.cloneNode(true), ' · ');
      article.prepend(fragment);
    }
  }
  panels[1]?.append(...articles);
  const eventRows = Array.from(
    panels[1]?.querySelectorAll<HTMLElement>('.radar-chron-row') ?? [],
    (row) => ({
      date: row.dataset.date!,
      option: new Option(
        short(row.dataset.date!) +
          ' · ' +
          chronologyDateLabel(row.dataset.dateKind, language) +
          ' · ' +
          row.querySelector('h3')!.textContent!.trim(),
        row.id,
      ),
    }),
  );
  // Keep every event selectable and keep direct links valid when the survey changes.
  eventSelect.append(...eventRows.map((row) => row.option));
  function groupByPeriod(start: string, end: string) {
    const current = eventSelect.value;
    const periods = [
      t('Pendant les entretiens', 'During fieldwork'),
      t('Avant les entretiens', 'Before fieldwork'),
      t('Après les entretiens', 'After fieldwork'),
    ].map((label) => {
      const group = document.createElement('optgroup');
      group.label = label;
      return group;
    });
    for (const { date, option } of eventRows)
      periods[date < start ? 1 : date > end ? 2 : 0].append(option);
    eventSelect.replaceChildren(
      new Option(
        t('Sans événement ni document', 'No event or document'),
        '',
        true,
      ),
      ...periods.filter((group) => group.children.length),
    );
    eventSelect.value = current;
  }
  const titlesDigest = chronology.dataset.sourceTitles;
  let loadingTitles = false;
  async function addSourceTitles(hash: string) {
    loadingTitles = true;
    try {
      const { publicData } = await import('./ui');
      const titles = await publicData<string[][]>(
        '/data/radar-sources.json',
        hash,
      );
      if (titles.length !== articles.length) return;
      articles.forEach((article, i) => {
        const links = article.querySelectorAll('.radar-actions a');
        const labels = titles[i];
        if (links.length !== labels.length) return;
        links.forEach((link, j) => {
          link.textContent = labels[j];
        });
      });
    } catch {
      // Keep the original links and short labels on a network or edition mismatch.
      loadingTitles = false;
    }
  }
  function render() {
    const chosen = panels.map((panel, index) => {
      panel.dataset.enhanced = '';
      const value = selectors[index].value;
      for (const item of panel.querySelectorAll<HTMLElement>(
        '.radar-chron-row',
      ))
        item.toggleAttribute('data-selected', item.id === value);
      panel.hidden = !value;
      return panel.querySelector<HTMLElement>('[data-selected]');
    });
    const [survey, event] = chosen;
    if (event && titlesDigest && !loadingTitles)
      void addSourceTitles(titlesDigest);
    const [start, end, published] = Array.from(
      survey?.querySelectorAll<HTMLTimeElement>(
        '[data-chron-source-date] time',
      ) ?? [],
      (time) => time.dateTime,
    );
    if (
      !start ||
      !end ||
      !published ||
      !feedback ||
      !dates ||
      !interval ||
      !eventKind
    )
      return;
    const date = event?.dataset.date;
    const kind = event?.dataset.dateKind;
    if (scale.dataset.survey !== survey?.id) {
      groupByPeriod(start, end);
      scale.dataset.survey = survey?.id;
    }
    const frame = chronologyFrame(
      { start, end, published },
      date ? { date } : undefined,
    );
    function segment(selector: string, from: number, to: number) {
      const line = scale.querySelector(selector)!;
      line.setAttribute('x1', String(from));
      line.setAttribute('x2', String(to));
    }
    segment('[data-period]', frame.begin, frame.finish);
    segment('[data-publication]', frame.publication, frame.publication);
    if (frame.event !== null) segment('[data-event]', frame.event, frame.event);
    scale
      .querySelector('[data-event]')!
      .setAttribute('visibility', date ? 'visible' : 'hidden');
    scale.querySelector('[data-from]')!.textContent = short(frame.from);
    scale.querySelector('[data-until]')!.textContent = short(frame.until);
    labelDate(
      'start',
      start,
      start !== end && start.slice(0, 4) === end.slice(0, 4),
    );
    labelDate('end', end);
    labelDate('publication', published);
    interval.hidden = start === end;
    steps.event.hidden = !date;
    feedback.hidden = !date;
    feedback.textContent = '';
    const ordered = [
      { step: steps.survey, date: start },
      { step: steps.publication, date: published },
    ];
    if (date && kind) {
      labelDate('event', date);
      eventKind.textContent = chronologyDateLabel(kind, language);
      ordered.push({ step: steps.event, date });
      const relation = chronologyRelation(
        { start, end, published },
        { date, dateKind: kind },
        language,
      );
      feedback.textContent = relation + '.';
    }
    dates.append(
      ...ordered
        .sort((a, b) => a.date.localeCompare(b.date))
        .map(({ step }) => step),
    );
  }
  function restore() {
    const ids = location.hash.slice(1).split('~', 2);
    selectors.forEach((select) => {
      const match = ids.find((id) =>
        [...select.options].some(({ value }) => value === id),
      );
      if (
        match ||
        (ids.includes('sans-evenement') && select.id === 'chron-evenement')
      ) {
        select.value = match ?? '';
      } else if (
        ids.length > 1 ||
        location.hash === '#chronologie' ||
        !location.hash
      ) {
        select.selectedIndex = Math.max(
          0,
          [...select.options].findIndex((option) => option.defaultSelected),
        );
      }
    });
    render();
  }
  selectors.forEach((select) =>
    select.addEventListener('change', () => {
      render();
      const next = new URL(location.href);
      next.hash = selectors
        .map(({ value }) => value || 'sans-evenement')
        .join('~');
      if (next.hash !== location.hash) history.pushState(null, '', next);
    }),
  );
  window.addEventListener('popstate', restore);
  window.addEventListener('hashchange', restore);
  restore();
  chronology.dataset.timelineReady = '';
  for (const select of selectors) select.disabled = false;
  if (!eventRows.length) eventSelect.disabled = true;
  if (location.hash.startsWith('#terrain-') && location.hash.includes('~'))
    document.getElementById('chronologie')?.scrollIntoView();
}
