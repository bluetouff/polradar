import {
  publicData,
  el,
  svg,
  number as frenchNumber,
  date as frenchDate,
  download,
} from './ui';
import { english, t } from './browser-copy';
import {
  englishPollCopy,
  englishPollChoice,
  englishPollScenario,
} from '../lib/english-poll-labels';
import {
  pollSeries,
  pollColor,
  chartGeometry,
  csvValue,
} from '../lib/features.mjs';
import type { DocumentedPoll } from '../lib/data';
import { pollDisplay, pollTiming } from '../lib/poll-display';
import { renderPollMethod } from './poll-method';
const round = document.querySelector<HTMLSelectElement>('#poll-round')!,
  institute = document.querySelector<HTMLSelectElement>('#poll-institute')!,
  scenario = document.querySelector<HTMLSelectElement>('#poll-scenario')!,
  trend = document.querySelector<HTMLElement>('#poll-trend')!,
  workspace = document.querySelector<HTMLElement>('.poll-workspace')!,
  plot = document.querySelector<HTMLElement>('#poll-plot')!,
  legend = document.querySelector<HTMLElement>('#poll-legend')!,
  range = document.querySelector<HTMLInputElement>('#poll-wave')!,
  bars = document.querySelector<HTMLElement>('#poll-bars')!,
  method = document.querySelector<HTMLElement>('#poll-method')!,
  embedLink = document.querySelector<HTMLAnchorElement>('#poll-embed-link')!,
  status = document.querySelector<HTMLElement>('#poll-status')!;
const locale = t('fr-FR', 'en-GB');
const number = english
  ? (value: number) => value.toLocaleString(locale)
  : frenchNumber;
const dateFormatter = new Intl.DateTimeFormat(locale, {
  dateStyle: 'long',
  timeZone: 'Europe/Paris',
});
const date = english
  ? (value: string) => dateFormatter.format(new Date(value + 'T12:00:00Z'))
  : frenchDate;
const label = (poll: DocumentedPoll) =>
  english ? englishPollScenario(poll) : poll.scenario;
const shortDate = (value: string) =>
  new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'Europe/Paris',
  }).format(new Date(value + 'T12:00:00Z'));
function splitBar(share: number) {
  const box = el('div', undefined, 'poll-split');
  box.setAttribute('aria-hidden', 'true');
  const chart = svg('svg', {
    viewBox: '0 0 100 8',
    preserveAspectRatio: 'none',
  });
  chart.append(svg('rect', { width: String(share), height: '8' }));
  box.append(chart);
  return box;
}

function renderResults(view: ReturnType<typeof pollDisplay>) {
  bars.dataset.duel = String(view.boundary !== null);
  if (view.boundary === null) {
    const scale = el('div', undefined, 'poll-scale');
    scale.setAttribute('aria-hidden', 'true');
    scale.append(...view.ticks.map((value) => el('span', value)));
    bars.append(scale);
  }
  for (const item of view.rows) {
    const row = el('div', undefined, 'poll-bar-row');
    const face = el('div', undefined, 'poll-face');
    face.setAttribute('aria-hidden', 'true');
    const portrait = document.getElementById('poll-face-' + item.id);
    face.append(
      portrait instanceof HTMLTemplateElement
        ? portrait.content.cloneNode(true)
        : item.initials,
    );
    row.append(face, el('span', item.name), el('strong', item.score));
    if (item.width !== null && view.boundary === null) {
      const bar = svg('svg', {
        viewBox: '0 0 100 8',
        preserveAspectRatio: 'none',
        'aria-hidden': 'true',
      });
      bar.append(
        svg('rect', { class: 'poll-bar-track', width: '100', height: '8' }),
        svg('rect', {
          class: 'poll-bar-fill ' + item.series,
          width: String(item.width),
          height: '8',
        }),
      );
      row.append(bar);
    }
    bars.append(row);
  }
  if (view.boundary !== null) bars.append(splitBar(view.boundary));
  document.getElementById('poll-sample')!.textContent = view.base;
  const related = document.getElementById('poll-related')!;
  related.hidden = !view.first.length && !view.second.length;
  document.getElementById('poll-jump')!.hidden = related.hidden;
  for (const [selector, items] of [
    ['.poll-duels', view.second],
    ['.poll-lists', view.first],
  ] as const) {
    const section = related.querySelector<HTMLElement>(selector)!;
    section.hidden = !items.length;
    const container = section.querySelector('div')!;
    container.replaceChildren();
    for (const item of items) {
      const link = el('a');
      link.href = '#enquete=' + encodeURIComponent(item.id);
      if (item.share === null) link.textContent = item.title;
      else {
        for (const person of item.pair) {
          const side = el('span', person.name + ' ', 'duel-side');
          const portrait = document.getElementById('poll-face-' + person.id);
          if (!english && portrait instanceof HTMLTemplateElement) {
            const face = el('span', undefined, 'duel-face');
            face.setAttribute('aria-hidden', 'true');
            face.append(portrait.content.cloneNode(true));
            side.prepend(face);
          }
          side.append(el('strong', person.score));
          link.append(side);
        }
        link.append(splitBar(item.share));
      }
      container.append(link);
    }
  }
}

async function start() {
  const data = await publicData<{
      polls: DocumentedPoll[];
      sources: { id: string; url: string }[];
    }>('/data/enquetes.json'),
    groups = pollSeries(data.polls) as DocumentedPoll[][];
  const recent = workspace.querySelectorAll<HTMLAnchorElement>(
    '[data-poll-observation]',
  );
  const lineups = workspace.querySelector<HTMLElement>('.poll-lineups');
  const lineupLinks =
    workspace.querySelectorAll<HTMLAnchorElement>('[data-poll-lineup]');
  const initialGroup = scenario.value;
  const primaryDate =
    document.querySelector<HTMLTimeElement>('#poll-date-value')!;
  const fieldwork = document.getElementById('poll-fieldwork')!;
  let rows = groups[0],
    active: string[] = [],
    index = rows.length - 1;
  function selectGroups(requested?: string, wave?: string) {
    const available = groups.filter(
      (group) =>
        group[0].round === round.value &&
        (!institute.value || group[0].institute === institute.value),
    );
    scenario.disabled = false;
    scenario.replaceChildren(
      ...available.map((group) => {
        const option = el(
          'option',
          `${group[0].institute} · ${label(group[0])}` +
            (english ? ' · ' + shortDate(group[0].fieldworkEnd) : ''),
        );
        option.value = group[0].id;
        return option;
      }),
    );
    const preferred = requested ?? initialGroup;
    if (available.some((group) => group[0].id === preferred))
      scenario.value = preferred;
    rows =
      available.find((group) => group[0].id === scenario.value) ||
      available[0] ||
      [];
    index = wave
      ? rows.findIndex((row) => row.id === wave)
      : Math.max(0, rows.length - 1);
    active = [];
    range.max = String(Math.max(0, rows.length - 1));
    range.value = String(index);
    range.disabled = rows.length < 2;
    renderLegend();
    render();
  }
  function renderLegend() {
    legend.replaceChildren();
    if (rows.length < 2) return;
    for (const result of rows[0].results) {
      const label = el('label'),
        input = el('input');
      input.type = 'checkbox';
      input.value = result.id;
      input.checked = active.includes(result.id);
      label.append(
        input,
        el('span', undefined, `legend-color series-${pollColor(result.id)}`),
        el('span', english ? englishPollChoice(result.name) : result.name),
      );
      input.addEventListener('change', () => {
        active = input.checked
          ? [...active, result.id]
          : active.filter((id) => id !== result.id);
        renderPlot();
      });
      legend.append(label);
    }
  }
  function renderPlot() {
    plot.replaceChildren();
    if (rows.length < 2) return;
    const geometry = chartGeometry(
        rows,
        active.length ? active : rows[0].results.map((item) => item.id),
        Math.max(240, plot.clientWidth),
      ),
      chart = svg('svg', {
        class: 'poll-chart',
        viewBox: `0 0 ${geometry.width} 320`,
        role: 'group',
        'aria-label': t(
          'Intentions de vote dans le scénario sélectionné, par date de fin de terrain',
          'Voting intentions in the selected scenario by fieldwork end date',
        ),
      });
    chart.append(
      svg(
        'text',
        { x: String(geometry.left), y: '24', class: 'chart-unit' },
        t('% des intentions exprimées', '% of expressed voting intentions'),
      ),
    );
    for (const tick of geometry.ticks) {
      chart.append(
        svg('line', {
          class: 'chart-grid',
          x1: String(geometry.left),
          x2: String(geometry.right),
          y1: String(tick.y),
          y2: String(tick.y),
        }),
        svg(
          'text',
          {
            class: 'chart-tick',
            x: String(geometry.left - 12),
            y: String(tick.y + 4),
            'text-anchor': 'end',
          },
          number(tick.value),
        ),
      );
    }
    for (const tick of geometry.dates) {
      chart.append(
        svg('line', {
          class: 'chart-guide',
          x1: String(tick.x),
          x2: String(tick.x),
          y1: '48',
          y2: '258',
        }),
        svg(
          'text',
          {
            class: 'chart-tick chart-date',
            x: String(tick.x),
            y: '292',
            'text-anchor':
              tick.index === 0
                ? 'start'
                : tick.index === rows.length - 1
                  ? 'end'
                  : 'middle',
          },
          shortDate(tick.date),
        ),
      );
    }
    for (const line of geometry.lines) {
      const group = svg('g', { class: `plot-series series-${line.color}` });
      group.append(svg('path', { class: 'plot-line', d: line.path }));
      chart.append(group);
    }
    for (const wave of geometry.waves) {
      const label = t(
        `Afficher les résultats du ${date(wave.date)}`,
        `Show results for ${date(wave.date)}`,
      );
      const marker = svg('g', {
        class: `plot-wave${wave.index === index ? ' selected' : ''}`,
        'data-index': String(wave.index),
        tabindex: '0',
        role: 'button',
        'aria-label': label,
        'aria-pressed': String(wave.index === index),
      });
      const line = {
        x1: String(wave.x),
        x2: String(wave.x),
        y1: '48',
        y2: '258',
      };
      marker.append(
        svg('title', {}, label),
        svg('line', { ...line, class: 'plot-wave-target' }),
        svg('line', { ...line, class: 'plot-wave-guide' }),
      );
      const activate = () => {
        index = wave.index;
        range.value = String(index);
        const focused = document.activeElement === marker;
        render();
        if (focused)
          plot
            .querySelector<SVGElement>(`.plot-wave[data-index="${index}"]`)
            ?.focus();
      };
      marker.addEventListener('click', activate);
      marker.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          activate();
        }
      });
      chart.append(marker);
    }
    plot.append(chart);
  }
  function render() {
    const hasHistory = rows.length > 1;
    trend.hidden = !hasHistory;
    workspace.dataset.mode = hasHistory ? 'history' : 'snapshot';
    workspace.hidden = !rows.length;
    bars.replaceChildren();
    method.hidden = !rows.length;
    embedLink.hidden = !rows.length;
    const quickSource =
      document.querySelector<HTMLAnchorElement>('#poll-quick-source')!;
    quickSource.hidden = !rows.length;
    if (!rows.length) {
      for (const id of [
        'poll-selected-date',
        'poll-first-date',
        'poll-last-date',
        'poll-wave-total',
        'poll-no-intention',
      ])
        document.getElementById(id)!.textContent = '';
      status.textContent = t(
        'Aucun scénario correspondant.',
        'No scenarios match this selection.',
      );
      return;
    }
    const poll = rows[index];
    const view = pollDisplay(poll, data.polls, english);
    if (lineups) {
      let hasCurrentLineup = false;
      for (const link of lineupLinks) {
        if (link.dataset.pollLineup === poll.id) {
          hasCurrentLineup = true;
          link.setAttribute('aria-current', 'true');
        } else link.removeAttribute('aria-current');
      }
      lineups.hidden = !hasCurrentLineup;
    }
    renderResults(view);
    renderPlot();
    embedLink.hidden = Boolean(poll.historicalImport);
    if (poll.historicalImport) embedLink.removeAttribute('href');
    else
      embedLink.href =
        t('/sondages/integrer/', '/en/polls/embed/') + poll.id + '/';
    document.querySelector('#poll-wave-total')!.textContent =
      `${rows.length} observation${rows.length > 1 ? 's' : ''}`;
    document.querySelector('#poll-selected-date')!.textContent = date(
      poll.fieldworkEnd,
    );
    const timing = pollTiming(poll, english);
    document.getElementById('poll-date-label')!.textContent = timing.label;
    primaryDate.dateTime = timing.day;
    primaryDate.textContent = timing.date;
    document.getElementById('poll-name')!.textContent = poll.institute;
    document.getElementById('poll-current-scenario')!.textContent =
      view.scenario;
    fieldwork.textContent = timing.fieldwork;
    fieldwork.hidden = !timing.fieldwork;
    for (const link of recent) {
      if (link.dataset.pollSurvey === (poll.surveyId ?? poll.id))
        link.setAttribute('aria-current', 'true');
      else link.removeAttribute('aria-current');
    }
    document.getElementById('poll-duel-survey')!.textContent =
      poll.institute + ' · ' + date(poll.fieldworkEnd);
    document.querySelector('#poll-first-date')!.textContent = date(
      rows[0].fieldworkEnd,
    );
    document.querySelector('#poll-last-date')!.textContent = date(
      rows.at(-1)!.fieldworkEnd,
    );
    range.setAttribute('aria-valuetext', date(poll.fieldworkEnd));
    document.querySelector('#poll-no-intention')!.textContent =
      poll.noIntention === null
        ? t(
            'Part sans intention exprimée : non renseignée.',
            'Share without an expressed voting intention: not reported.',
          )
        : t(
            `Sans intention exprimée : ${number(poll.noIntention)} % ${poll.noIntentionNote || '(donnée distincte des pourcentages de candidats).'}`,
            `Without an expressed voting intention: ${number(poll.noIntention)}%. See the survey source for the respondent base.`,
          );
    quickSource.href = renderPollMethod(method, poll, data.sources);
    quickSource.textContent = view.source;
    status.classList.add('poll-announcement');
    status.textContent = `${poll.institute} · ${label(poll)} · ${date(poll.fieldworkEnd)}`;
    history.replaceState(
      null,
      '',
      t('/sondages/', '/en/polls/') + '#enquete=' + poll.id,
    );
  }
  document
    .querySelector('#poll-filters')!
    .addEventListener('submit', (event) => event.preventDefault());
  round.addEventListener('change', () => selectGroups());
  institute.addEventListener('change', () => selectGroups());
  scenario.addEventListener('change', () => selectGroups(scenario.value));
  range.addEventListener('input', () => {
    index = Number(range.value);
    render();
  });
  document.querySelector('#poll-export')!.addEventListener('click', () => {
    if (!rows.length) return;
    const poll = rows[index];
    const question = poll.question;
    const publication = poll.firstPublication ?? {
      status: 'inconnue' as const,
    };
    const csv = [
      english
        ? [
            'Pollster',
            'Round',
            'Scenario',
            'Fieldwork start',
            'Fieldwork end',
            'Publication date',
            'Candidate',
            'Expressed voting intention (%)',
            'Results source',
            'Exclusive upper bound (%)',
            'Survey',
            'Original question',
            'Respondent base',
            'Question source',
            'Question checked',
            'Documentary status',
            'First publication verified',
            'First outlet',
            'First publication date',
            'Local time stated',
            'First publication source',
            'Documented publications (type, publisher, date, Paris time, URL)',
          ]
        : [
            'Institut',
            'Tour',
            'Scénario',
            'Terrain début',
            'Terrain fin',
            'Publication',
            'Candidat',
            'Pourcentage exprimé',
            'Source des résultats',
            'Borne supérieure exclusive (%)',
            'Enquête',
            'Question originale',
            'Base',
            'Source de la question',
            'Vérification du libellé',
            'Statut documentaire',
            'Première diffusion vérifiée',
            'Média de première diffusion',
            'Date de première diffusion',
            'Heure locale indiquée',
            'Source de la première diffusion',
            'Documents retrouvés (type, éditeur, date, heure de Paris, URL)',
          ],
      ...poll.results.map((result) => [
        poll.institute,
        english
          ? poll.round === 'premier'
            ? 'First round'
            : 'Run-off'
          : poll.round,
        label(poll),
        poll.fieldworkStart,
        poll.fieldworkEnd,
        poll.published ?? '',
        english ? englishPollChoice(result.name) : result.name,
        result.percentage === null ? '' : String(result.percentage),
        data.sources.find(
          (source) => source.id === (poll.resultSource ?? poll.noticeSource),
        )!.url +
          '#page=' +
          (poll.resultPage ?? poll.noticePage),
        result.below === undefined ? '' : String(result.below),
        poll.surveyId ?? '',
        ...(question?.status === 'verifiee'
          ? [
              question.wording,
              english
                ? englishPollCopy(question.base, 'bases').text
                : question.base,
              data.sources.find((s) => s.id === question.sourceId)!.url +
                '#page=' +
                question.page,
              question.checked,
              t('vérifiée', 'Verified'),
            ]
          : ['', '', '', '', t('à relire', 'Unverified')]),
        ...(publication.status === 'verifiee'
          ? [
              t('Oui', 'Yes'),
              publication.media,
              publication.date,
              publication.localTime ?? '',
              publication.sourceUrl,
            ]
          : [t('Non établie', 'Unverified'), '', '', '', '']),
        (poll.publicationDocuments ?? [])
          .map((doc) =>
            [
              english
                ? englishPollCopy(doc.label, 'publications').text
                : doc.label,
              doc.publisher,
              doc.date,
              doc.localTime,
              doc.url,
            ]
              .filter(Boolean)
              .join(' · '),
          )
          .join(' | '),
      ]),
    ]
      .map((row) => row.map(csvValue).join(t(';', ',')))
      .join('\r\n');
    download(
      '\uFEFF' + csv,
      'text/csv;charset=utf-8',
      `polradar-${poll.id}.csv`,
    );
  });
  document.getElementById('poll-export-json')!.addEventListener('click', () => {
    const poll = rows[index];
    if (!poll) return;
    const ids = [
      poll.noticeSource,
      poll.resultSource,
      poll.question?.status === 'verifiee' ? poll.question.sourceId : undefined,
    ];
    const sources = data.sources.filter((s) => ids.includes(s.id));
    download(
      JSON.stringify({ scenario: poll, sources }, null, 2),
      'application/json',
      `polradar-${poll.id}.json`,
    );
  });
  function openObservation(poll: DocumentedPoll) {
    round.value = poll.round;
    if (institute.value && institute.value !== poll.institute)
      institute.value = poll.institute;
    const group = groups.find((group) =>
      group.some((row) => row.id === poll.id),
    )!;
    selectGroups(group[0].id, poll.id);
  }
  for (const link of lineupLinks) {
    const poll = data.polls.find((row) => row.id === link.dataset.pollLineup);
    if (!poll) continue;
    link.addEventListener('click', (event) => {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
        return;
      event.preventDefault();
      openObservation(poll);
    });
  }
  function openFragment() {
    const fragment = location.hash.slice(1);
    const requested =
        new URLSearchParams(fragment).get('enquete') ??
        document.getElementById(fragment)?.dataset.vague,
      poll = data.polls.find((poll) => poll.id === requested);
    if (poll) {
      institute.value = poll.institute;
      openObservation(poll);
    }
    return Boolean(poll);
  }
  if (!openFragment()) selectGroups();
  // Keep the selected scenario's shareable fragment when jumping within the page.
  for (const link of workspace.querySelectorAll<HTMLAnchorElement>(
    '#poll-jump, .poll-scope a',
  )) {
    link.addEventListener('click', (event) => {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
        return;
      const section = document.getElementById(link.hash.slice(1));
      if (!section) return;
      event.preventDefault();
      section.tabIndex = -1;
      section.focus({ preventScroll: true });
      section.scrollIntoView();
    });
  }
  function focusResults() {
    const heading = document.getElementById('poll-results-heading')!;
    heading.focus({ preventScroll: true });
    heading.scrollIntoView({ block: 'start' });
  }
  for (const link of recent) {
    link.addEventListener('click', (event) => {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
        return;
      event.preventDefault();
      const fragment =
        '#enquete=' + encodeURIComponent(link.dataset.pollObservation!);
      if (location.hash === fragment) focusResults();
      else location.hash = fragment;
    });
  }
  window.addEventListener('hashchange', () => {
    if (openFragment()) focusResults();
  });
  let lastWidth = plot.clientWidth;
  new ResizeObserver(() => {
    if (Math.abs(plot.clientWidth - lastWidth) > 1) {
      lastWidth = plot.clientWidth;
      renderPlot();
    }
  }).observe(plot);
}
start().catch(() => {
  status.classList.remove('poll-announcement');
  status.textContent = t(
    'Les contrôles interactifs n’ont pas pu être chargés. Le graphique initial et les notices restent consultables.',
    'The interactive controls could not be loaded. The initial chart and official records are still available.',
  );
});
