import { el, anchor, publicData } from './ui';
import { scoreOf, combined } from '../lib/radar/exploration.mjs';
import {
  windows,
  types as frTypes,
  periodStart,
  dateLabel,
  cellText,
  uncertainText,
  cellReading,
  selectRows,
  qualificationMap,
  pairedPositions,
  comparableWaves,
  directions,
  blindSpots,
  sign,
} from '../lib/radar/signal-model.mjs';

import {
  englishTypes,
  englishRank,
  englishChange,
} from '../lib/radar/signal-english.mjs';
const en = document.documentElement.lang === 'en';
const t = (fr, english) => (en ? english : fr);
const locale = t('fr-FR', 'en-GB');
const types = en ? englishTypes : frTypes;
const root = document.querySelector('#radar-signals');
const switches = JSON.parse(root?.dataset.switches || '[]');
const profiles = new Set(JSON.parse(root?.dataset.profiles || '[]'));
const milestones = JSON.parse(root?.dataset.milestones || '[]');
const get = (id) => document.getElementById('rs-' + id);
const output = get('content'),
  filters = get('filters'),
  message = get('alert');
const dates = new Intl.DateTimeFormat(locale, {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'Europe/Paris',
});
const day = (d) => dates.format(new Date(d + 'T12:00:00Z'));
const pct = (x) =>
  x.value != null
    ? x.value.toLocaleString(locale) + t(' %', '%')
    : x.below != null
      ? '< ' + x.below.toLocaleString(locale) + t(' %', '%')
      : t('score non publié', 'not reported');
const rank = (s) =>
  en
    ? englishRank(s)
    : s.rank === 1
      ? '1er'
      : s.rank
        ? s.rank + 'e'
        : s.topTwo === false
          ? 'hors des deux premiers'
          : 'rang indéterminé';
const plural = (n, one, many = one + 's') =>
  n + ' ' + ((en ? n !== 1 : n > 1) ? many : one);
const block = (tag, cls, ...nodes) => {
  const box = el(tag, undefined, cls);
  box.append(...nodes);
  return box;
};
const text = (s) => el('p', s);
const links = (...children) => block('div', 'rs-links', ...children);
const alert = (text) => {
  message.textContent = text;
  message.hidden = !text;
};
const url = (state) => {
  const query = new URLSearchParams();
  for (const [k, v] of Object.entries(state)) if (v) query.set(k, String(v));
  return '#' + query;
};
function appendList(parent, items, render, step = 10) {
  let i = 0;
  function add() {
    const nodes = items.slice(i, i + step).map(render);
    parent.append(...nodes);
    if (i && nodes.length) {
      nodes[0].tabIndex = -1;
      nodes[0].focus({ preventScroll: true });
    }
    i += nodes.length;
    if (i < items.length) {
      const b = el(
        'button',
        t('Voir la suite (', 'Show more (') +
          i +
          t(' sur ', ' out of ') +
          items.length +
          ')',
        'rs-load',
      );
      b.type = 'button';
      b.onclick = () => {
        b.remove();
        add();
      };
      parent.append(b);
    }
  }
  add();
}
function mount(data, feed) {
  const asOf = data.asOf;
  if (
    data.version !== 1 ||
    feed.version !== 1 ||
    feed.sourceCommit !== data.sourceCommit ||
    feed.asOf !== asOf
  )
    throw Error('Édition indisponible');
  const tabs = [...root.querySelectorAll('[data-rs-tab]')];
  const rows = new Map(data.rows.map((r) => [r.id, r]));
  const people = data.people.filter((p) => p.id !== combined);
  const names = new Map(data.people.map((p) => [p.id, p.name]));
  const name = (id) => names.get(id);
  const options = people.map((p) => [p.id, p.name]);
  const waves = comparableWaves(data);
  const entries = new Map(feed.signals.map((s) => [s.id, s]));
  const perPage = 7;
  let state;
  function parse() {
    if (location.hash.length > 1500) return null;
    const params = new URLSearchParams(location.hash.slice(1));
    const field = (k, fallback = '') => params.get(k) || fallback;
    const vue = field('vue', 'carte'),
      jours = Number(field('jours', vue === 'journal' ? '7' : '30'));
    const candidat = field('candidat'),
      signal = field('signal'),
      enquete = field('enquete');
    const base = field('base', vue === 'carte' ? 'end' : 'published');
    const type = field('type');
    const depuis = field('depuis'),
      edition = field('edition');
    if (params.has('depuis') || params.has('edition')) {
      if (en || vue !== 'journal') return null;
      const allowed = [
        'vue',
        'depuis',
        'edition',
        'candidat',
        'type',
        'signal',
        'base',
      ];
      for (const [k, v] of params)
        if (!v || params.getAll(k).length !== 1 || !allowed.includes(k))
          return null;
      if (base !== 'published' || (edition && !/^[a-f0-9]{40}$/.test(edition)))
        return null;
      if (edition && edition !== data.sourceCommit) return { obsolete: true };
      if (depuis) {
        const date = new Date(depuis + 'T00:00:00Z');
        if (
          !/^\d{4}-\d{2}-\d{2}$/.test(depuis) ||
          Number.isNaN(date.getTime()) ||
          date.toISOString().slice(0, 10) !== depuis ||
          depuis > asOf ||
          depuis < data.rows.at(-1)?.published
        )
          return null;
      }
      if (signal) {
        const event = entries.get(signal);
        if (
          !event ||
          event.date < depuis ||
          (candidat && !event.people.includes(candidat)) ||
          (type && type !== event.kind)
        )
          return null;
      }
    }
    if (
      !tabs.some((t) => t.dataset.rsTab === vue) ||
      !windows.includes(jours) ||
      (candidat && (!names.has(candidat) || candidat === combined)) ||
      (signal && (vue !== 'journal' || !entries.has(signal))) ||
      (enquete &&
        (vue !== 'carte' ||
          !candidat ||
          !data.rows.some((r) => r.survey === enquete))) ||
      (type && !Object.hasOwn(types, type)) ||
      !['end', 'published'].includes(base)
    )
      return null;
    return {
      vue,
      jours: depuis ? 0 : jours,
      depuis,
      edition: depuis ? edition : '',
      candidat,
      signal,
      enquete,
      base: vue === 'carte' ? base : 'published',
      type,
    };
  }
  function pick(key, label, items, value) {
    const node = el('select');
    node.id = 'rs-' + key;
    for (const [k, l] of items) node.add(new Option(l, String(k)));
    node.value = String(value);
    node.onchange = () => {
      history.pushState(
        null,
        '',
        url({
          ...state,
          [key]: node.value,
          enquete: '',
          signal: '',
          ...(key === 'jours' ? { depuis: '', edition: '' } : {}),
        }),
      );
      render(node.id);
    };
    filters.append(block('label', 'rs-pick', el('span', label), node));
  }
  const candidate = (all = true) =>
    pick(
      'candidat',
      t('Candidature', 'Candidate'),
      all ? [['', t('Toutes', 'All')], ...options] : options,
      state.candidat,
    );
  const periodFor = (vue) =>
    vue === 'journal' && state.depuis
      ? {
          depuis: state.depuis,
          edition: state.edition,
          candidat: state.candidat,
          type: state.type,
        }
      : { jours: state.jours || 30 };
  const view = (label, vue, opts = {}) =>
    anchor(label, url({ vue, ...periodFor(vue), ...opts }));
  function header(title, desc) {
    output.append(el('h2', title), text(desc));
    get('status').textContent = title + ' · ' + desc;
  }
  function proof(row, id) {
    const score = id && scoreOf(row, id);
    const title = row.institute + ' · ' + day(row.end);
    const li = block(
      'li',
      'rs-proof',
      el('strong', title),
      el('span', row.title),
    );
    if (score)
      li.append(
        el(
          'b',
          pct(score) + (row.round === 'premier' ? ' · ' + rank(score) : ''),
        ),
      );
    if (row.round === 'premier' && score && score.topTwo === null) {
      const reason =
        score.rank === 2
          ? t('Égalité à la deuxième place.', 'Tie for second place.')
          : score.value === null
            ? t(
                'Aucun score exact publié pour ce nom.',
                'No exact figure was published for this candidate.',
              )
            : t(
                'Un score manquant ou borné empêche de trancher.',
                'We can’t determine the rank because a figure is missing or only a limit was published.',
              );
      li.append(el('span', reason));
    }
    if (!score && row.round === 'second')
      li.append(
        el('b', row.results.map((s) => name(s.id) + ' ' + pct(s)).join(' · ')),
      );
    const base =
      row.sample == null
        ? t('base utile inconnue', 'sample size for this question unavailable')
        : plural(row.sample, t('répondant', 'respondent'));
    li.append(
      el(
        'small',
        t('Terrain du ', 'Fieldwork from ') +
          day(row.start) +
          t(' au ', ' to ') +
          day(row.end) +
          t(' · publié le ', ' · published on ') +
          day(row.published) +
          ' · ' +
          base,
      ),
      links(
        anchor(t('Tableau source', 'Original results table'), row.source),
        anchor(t('Notice', 'Official notice'), row.notice),
        anchor(t('Fiche du sondage', 'Poll details'), row.url),
      ),
    );
    return li;
  }
  const proofs = (observations, id) =>
    block('ul', 'rs-proofs', ...observations.map((r) => proof(r, id)));
  function displayMap(selected) {
    pick(
      'base',
      t('Date retenue', 'Group by'),
      [
        ['end', t('Fin de terrain', 'End of fieldwork')],
        ['published', 'Publication'],
      ],
      state.base,
    );
    candidate();
    const { surveys, lines } = qualificationMap(selected, people);
    const shown = lines.filter(
      (l) => !state.candidat || state.candidat === l.id,
    );
    header(
      t('Carte des qualifications', 'Top-two finishes by survey'),
      plural(surveys.length, t('enquête', 'survey')) +
        ' · ' +
        plural(
          surveys.reduce((s, r) => s + r.rows.length, 0),
          t('scénario', 'scenario'),
        ) +
        t(
          ' au premier tour. Combien de fois chaque candidat arrive-t-il premier ou deuxième ? Seuls les scénarios où son nom figure comptent.',
          ' in the first round. Each cell shows how often a candidate placed in the top two across the lists that included them.',
        ),
    );
    if (!shown.length) {
      output.append(
        text(
          t(
            'Aucune candidature testée pour ces critères.',
            'No candidate matches these filters.',
          ),
        ),
      );
      return;
    }
    if (state.candidat) {
      const l = shown[0];
      output.append(
        text(
          l.name +
            t(
              ' figure parmi les deux premiers sur au moins une liste dans ',
              ' placed in the top two on at least one list in ',
            ) +
            l.qualified +
            t(' des ', ' of the ') +
            plural(l.tests, t('enquête', 'survey')) +
            t(' qui testent ce nom.', ' that included this candidate.'),
        ),
      );
    }
    const inspector = block('aside', 'rs-inspector');
    inspector.tabIndex = -1;
    inspector.hidden = true;
    const box = block('div', 'rs-scroll');
    box.tabIndex = 0;
    box.setAttribute('role', 'region');
    box.setAttribute(
      'aria-label',
      t(
        'Matrice des enquêtes, défilement horizontal',
        'Survey table, scroll horizontally',
      ),
    );
    const table = el('table', undefined, 'rs-map');
    table.createCaption().className = 'rb-sr';
    table.caption.textContent = t(
      'Nombre de listes dans les deux premiers par candidature et par enquête',
      'Top-two finishes by candidate and survey',
    );
    const head = table.createTHead().insertRow();
    head.append(el('th', t('Candidature', 'Candidate')));
    for (const s of surveys) {
      const th = el('th');
      th.scope = 'col';
      th.append(
        el('span', s.institute),
        el('strong', dateLabel(s[state.base])),
      );
      th.title = day(s[state.base]);
      head.append(th);
    }
    const tbody = table.createTBody();
    let target = null;
    function inspect(s, l, c, button, focus) {
      for (const node of table.querySelectorAll('[aria-pressed=true]'))
        node.setAttribute('aria-pressed', 'false');
      button.setAttribute('aria-pressed', 'true');
      const close = el('button', t('Fermer', 'Close'));
      close.type = 'button';
      close.onclick = () => {
        inspector.hidden = true;
        button.setAttribute('aria-pressed', 'false');
        button.focus();
        history.replaceState(null, '', url({ ...state, enquete: '' }));
      };
      const detailLink = anchor(
        t('Lien de cette case', 'Link to this cell'),
        url({ ...state, enquete: s.id, candidat: l.id }),
      );
      history.replaceState(null, '', detailLink.getAttribute('href'));
      const more = links(
        detailLink,
        view(
          t('Comparer les candidatures', 'Compare candidate lists'),
          'conditions',
          { candidat: l.id },
        ),
        anchor(
          t('Son classement', 'View rankings'),
          t(
            '/radar/explorer/#vue=classement&candidat=',
            '/en/radar/explorer/#vue=classement&candidat=',
          ) + l.id,
        ),
      );
      inspector.replaceChildren(
        links(el('h3', l.name + ' · ' + s.institute), close),
        text(day(s[state.base]) + ' · ' + cellReading(c, en)),
        proofs(
          s.rows.filter((r) => scoreOf(r, l.id)),
          l.id,
        ),
        more,
      );
      if (!en) {
        const flip = switches.find(
          ([survey, a, b]) => survey === s.id && [a, b].includes(l.id),
        );
        if (flip && c.status === 'mixed')
          more.prepend(anchor('Voir la bascule de la deuxième place', flip[3]));
        more.append(
          anchor(
            'Stabilité sur 30 jours',
            '/radar/comprendre/#vue=configurations&candidat=' + l.id,
          ),
          ...(profiles.has(l.id)
            ? [
                anchor(
                  'Les cinq indicateurs',
                  '/radar/bascules/#candidat=' + l.id,
                ),
              ]
            : []),
          anchor('Rejouer les enquêtes', '/radar/memoire/#candidat=' + l.id),
        );
      }
      inspector.hidden = false;
      if (focus) {
        inspector.focus({ preventScroll: true });
        inspector.scrollIntoView({ block: 'start' });
      }
    }
    for (const l of shown) {
      const tr = tbody.insertRow(),
        th = el('th');
      th.scope = 'row';
      th.append(view(l.name, 'conditions', { candidat: l.id }));
      tr.append(th);
      for (const [i, s] of surveys.entries()) {
        const c = l.cells[i],
          td = tr.insertCell();
        if (!c.total) {
          td.append(el('span', cellText(c, en), 'rb-cell rb-absent'));
          continue;
        }
        const b = el('button', cellText(c, en), 'rb-cell rb-' + c.status);
        if (c.unresolved) b.append(el('small', uncertainText(c, en)));
        b.type = 'button';
        b.setAttribute(
          'aria-label',
          [l.name, s.institute, day(s[state.base]), cellReading(c, en)].join(
            ' · ',
          ),
        );
        b.setAttribute('aria-pressed', 'false');
        b.onclick = () => inspect(s, l, c, b, true);
        if (state.enquete === s.id && state.candidat === l.id)
          target = () => inspect(s, l, c, b, false);
        td.append(b);
      }
    }
    box.append(table);
    const interval = el('span');
    const previous = el('button', '←');
    const next = el('button', '→');
    const steps = block('div', 'rs-steps');
    previous.type = next.type = 'button';
    previous.setAttribute(
      'aria-label',
      t('Enquêtes précédentes', 'Previous surveys'),
    );
    next.setAttribute('aria-label', t('Enquêtes suivantes', 'Next surveys'));
    interval.setAttribute('aria-live', 'polite');
    function visibleColumns() {
      const start = head.cells[0].getBoundingClientRect().right;
      const end = box.getBoundingClientRect().left + box.clientWidth;
      const cells = [...head.cells].slice(1);
      const first = cells.findIndex(
        (cell) => cell.getBoundingClientRect().right > start + 1,
      );
      const last = cells.filter(
        (cell) => cell.getBoundingClientRect().left < end - 1,
      ).length;
      return { first, last, cells };
    }
    function showRange() {
      const { first, last, cells } = visibleColumns();
      steps.hidden = box.scrollWidth <= box.clientWidth + 1;
      previous.disabled = box.scrollLeft < 2;
      next.disabled = box.scrollLeft + box.clientWidth >= box.scrollWidth - 2;
      const label =
        t('Enquêtes ', 'Surveys ') +
        (first + 1) +
        '–' +
        last +
        ' / ' +
        cells.length;
      if (interval.textContent !== label) interval.textContent = label;
    }
    function shift(direction) {
      const { cells, first, last } = visibleColumns();
      const page = Math.max(1, last - first);
      const cell =
        cells[
          Math.max(0, Math.min(cells.length - 1, first + direction * page))
        ];
      if (cell)
        box.scrollBy({
          left:
            cell.getBoundingClientRect().left -
            head.cells[0].getBoundingClientRect().right,
        });
    }
    previous.onclick = () => shift(-1);
    next.onclick = () => shift(1);
    steps.append(previous, interval, next);
    steps.hidden = true;
    box.addEventListener('scroll', showRange, { passive: true });
    new ResizeObserver(showRange).observe(box);
    output.append(
      steps,
      box,
      text(
        t(
          'Ouvrez un résultat pour consulter les scores et les sources. Un classement reste incertain en cas d’égalité pour la deuxième place ou si les scores ne permettent pas de trancher.',
          'Select a result for scores and sources. Ties for second place and incomplete rankings are flagged as unclear.',
        ),
      ),
      inspector,
    );
    if (target) target();
    else if (state.enquete)
      alert(
        t(
          'Cette case ne figure pas dans la période sélectionnée.',
          'This cell falls outside the selected period.',
        ),
      );
  }
  function journal(flipOnly) {
    candidate();
    const relevant = flipOnly
      ? ['entree', 'sortie', 'ordre']
      : Object.keys(types);
    pick(
      'type',
      'Signal',
      [
        ['', t('Tous', 'All signals')],
        ...relevant.map((k) => [
          k,
          en && k === 'convergence' ? 'Pollsters agree on direction' : types[k],
        ]),
      ],
      state.type,
    );
    const dayStart = state.depuis || periodStart(asOf, state.jours);
    const events = feed.signals.filter(
      (e) =>
        relevant.includes(e.kind) &&
        e.date >= dayStart &&
        (!state.type || state.type === e.kind) &&
        (!state.candidat || e.people.includes(state.candidat)),
    );
    const target = entries.get(state.signal);
    header(
      flipOnly
        ? t('Basculements entre vagues', 'Rank changes between polls')
        : t('Journal des signaux', 'Signal log'),
      plural(events.length, 'signal', t('signaux', 'signals')) +
        t(' du ', ' from ') +
        day(dayStart) +
        t(' au ', ' to ') +
        day(asOf) +
        t(' par date de publication.', ' by publication date.') +
        (flipOnly
          ? t(
              ' Seules les vagues comparables d’un même institut sont rapprochées.',
              ' We compare only equivalent polls by the same pollster.',
            )
          : ''),
    );
    if (
      !en &&
      !flipOnly &&
      !target &&
      !state.type &&
      dayStart >= periodStart(asOf, 30)
    ) {
      const recent = milestones.filter(
        ([date, id]) =>
          date >= dayStart && (!state.candidat || id === state.candidat),
      );
      const list = links();
      for (const [type, label] of [
        ['bascule', 'Bascule entre listes'],
        ['contradiction', 'Changement entre vagues'],
        ['confirmation', 'Confirmation'],
        ['incertitude', 'Rang incertain'],
      ]) {
        const first = recent.find((entry) => entry[2] === type);
        if (!first) continue;
        const [date, id, , ref] = first;
        list.append(
          anchor(
            label + ' · ' + name(id) + ' · ' + day(date),
            '/radar/memoire/#ref=' + ref,
          ),
        );
      }
      if (list.childElementCount)
        output.append(
          block(
            'aside',
            'rs-replay',
            el('h3', 'Premier tour, dernier cas par catégorie'),
            list,
          ),
        );
    }
    function article(e) {
      const item = el('article', undefined, 'rs-entry');
      item.append(
        el('span', day(e.date) + ' · ' + types[e.kind], 'rs-tag'),
        el('h3', e.headline),
        text(e.detail),
      );
      const details = block(
        'details',
        '',
        el('summary', t('Scores et sources', 'Results and sources')),
        proofs(
          e.rows.map((id) => rows.get(id)),
          e.people.length === 1 ? e.people[0] : '',
        ),
      );
      details.open = target?.id === e.id;
      const nav = links(
        anchor(
          e.kind === 'liste'
            ? t('Comparer les listes', 'Compare candidate lists')
            : e.kind === 'duel'
              ? t('Voir le duel', 'View matchup')
              : t('Lire la série', 'View polling history'),
          e.link,
        ),
        anchor(
          t('Évolution du signal', 'Follow-up'),
          t('/radar/parcours/', '/en/radar/paths/') +
            '#vue=suivi&signal=' +
            e.id,
        ),
        view(t('Lien du signal', 'Link to this signal'), 'journal', {
          signal: e.id,
        }),
      );
      if (e.kind === 'liste')
        nav.append(
          view(
            t('Toutes ses comparaisons', 'All comparisons for this candidate'),
            'conditions',
            {
              candidat: e.people[0],
            },
          ),
        );
      item.append(details, nav);
      return item;
    }
    if (target) {
      if (target.date < dayStart)
        output.append(
          text(
            t(
              'Ce signal est antérieur à la période affichée.',
              'This signal predates the period shown.',
            ),
          ),
        );
      output.append(
        article(target),
        view(t('Retour au journal', 'Back to the signal log'), 'journal'),
      );
      return;
    }
    if (!events.length) {
      output.append(
        text(
          t(
            'Aucun signal de ce type sur la période. Les jours sans publication comparable restent vides.',
            'No signals of this kind in the selected period. Days without comparable results are left blank.',
          ),
        ),
      );
      if (dayStart > periodStart(asOf, 90))
        output.append(
          anchor(
            t('Étendre à 90 jours', 'Show the past 90 days'),
            url({ ...state, jours: 90, depuis: '', edition: '' }),
          ),
        );
    }
    appendList(output, events, article, perPage);
  }

  function conditions(selected) {
    const suggested = people.find((p) =>
      pairedPositions(data, selected, p.id).some((w) => w.switches),
    );
    state.candidat ||=
      suggested?.id ||
      qualificationMap(selected, people).lines[0]?.id ||
      people[0].id;
    const id = state.candidat;
    candidate(false);
    const pairs = pairedPositions(data, selected, id);
    const first = selected.filter(
      (r) => r.round === 'premier' && scoreOf(r, id),
    );
    const qualified = first.filter((r) => scoreOf(r, id).topTwo === true);
    const count = pairs.filter((w) => w.switches).length;
    header(
      name(id) + t(' selon les candidatures', ' across candidate lists'),
      plural(
        count,
        t('bascule', 'change in top-two status'),
        t('bascules', 'changes in top-two status'),
      ) +
        t(' sur ', ' out of ') +
        plural(
          pairs.length,
          t('comparaison documentée', 'documented comparison'),
          t('comparaisons documentées', 'documented comparisons'),
        ) +
        t(
          '. Deux listes testées dans la même enquête ne prouvent aucun transfert de voix.',
          '. Comparing lists within a single survey cannot tell us whether individual voters switched candidates.',
        ),
    );
    if (!first.length) {
      output.append(
        text(
          t(
            'Cette candidature n’a pas été testée au premier tour sur la période.',
            'This candidate did not appear in first-round polling during this period.',
          ),
        ),
      );
      return;
    }
    const status = block(
      'details',
      'rs-all',
      el(
        'summary',
        t('Dans les deux premiers sur ', 'In the top two on ') +
          qualified.length +
          t(' des ', ' of the ') +
          plural(first.length, t('liste', 'list')) +
          t(' qui testent ce nom', ' that included this candidate'),
      ),
    );
    if (qualified.length)
      appendList(status, qualified, (r) => proofs([r], id), 5);
    else
      status.append(
        text(
          t(
            'Aucune présence établie aux deux premières places. Une liste indéterminée ne compte pas comme un échec.',
            'No confirmed top-two finishes. An inconclusive result does not count as a finish outside the top two.',
          ),
        ),
      );
    output.append(status);
    if (!pairs.length)
      output.append(
        text(
          t(
            'Aucune paire de listes documentée ne permet de trancher les deux classements.',
            'No pair of lists establishes the candidate’s top-two status in both scenarios.',
          ),
        ),
      );
    appendList(
      output,
      pairs,
      ({ a, b, pair, left, right, switches }) => {
        const change =
          pair.kind === 'multiple'
            ? t('Plusieurs changements', 'Multiple changes')
            : pair.kind === 'substitution'
              ? t('Substitution', 'One candidate replaced')
              : pair.removed.length
                ? t('Retrait', 'Candidate removed')
                : t('Ajout', 'Candidate added');
        const diff = [
          pair.removed.length
            ? t('Sans ', 'Without ') + pair.removed.map(name).join(', ')
            : '',
          pair.added.length
            ? t('Avec ', 'With ') + pair.added.map(name).join(', ')
            : '',
        ]
          .filter(Boolean)
          .join(' · ');
        const title =
          t('Liste ', 'List ') +
          pair.aNumber +
          ' · ' +
          rank(left) +
          ' (' +
          pct(left) +
          t(')  /  Liste ', ')  /  List ') +
          pair.bNumber +
          ' · ' +
          rank(right) +
          ' (' +
          pct(right) +
          ')';
        return block(
          'article',
          'rs-entry',
          el(
            'span',
            a.institute +
              ' · ' +
              day(a.published) +
              ' · ' +
              (switches
                ? t('Bascule', 'Top-two status changed')
                : t('Position maintenue', 'Top-two status unchanged')),
            'rs-tag',
          ),
          el('h3', title),
          text(
            change +
              t(' entre les listes ', ' between lists ') +
              pair.aNumber +
              t(' et ', ' and ') +
              pair.bNumber +
              '. ' +
              diff +
              '.',
          ),
          block(
            'details',
            '',
            el('summary', t('Scores et sources', 'Results and sources')),
            proofs([a, b], id),
          ),
          links(
            anchor(
              t('Comparer les deux listes', 'Compare both lists'),
              pair.url,
            ),
          ),
        );
      },
      perPage,
    );
  }
  function convergence() {
    candidate();
    const all = directions(waves, asOf, state.jours).filter(
      (v) => v.id !== combined && (!state.candidat || v.id === state.candidat),
    );
    const n = all.filter((v) => v.matched).length;
    header(
      t('Convergences entre instituts', 'Where pollsters agree'),
      en
        ? 'Pollsters report matching trends for ' +
            n +
            ' out of ' +
            plural(all.length, 'candidate') +
            ' tracked by at least two pollsters. Each pollster counts once, even when it tests several lists.'
        : (n ? plural(n, 'convergence') : 'Aucune convergence') +
            ' pour ' +
            plural(all.length, 'candidature') +
            ' suivie' +
            (all.length > 1 ? 's' : '') +
            ' par au moins deux instituts. Chaque institut compte une fois, même si plusieurs listes sont testées.',
    );
    if (!all.length)
      output.append(
        text(
          t(
            'Il manque des vagues comparables pour rapprocher les évolutions sur cette période.',
            'There are too few comparable polls to assess changes over this period.',
          ),
        ),
      );
    appendList(
      output,
      all,
      (v) => {
        const title = v.matched
          ? t('Convergence', 'Matching trend')
          : v.direction
            ? t('Même direction', 'Same direction')
            : v.direction === 0
              ? t('Scores inchangés', 'No change in support')
              : t('Évolutions différentes', 'Mixed trends');
        const item = block(
          'article',
          'rs-entry',
          el(
            'span',
            title + ' · ' + plural(v.institutes, t('institut', 'pollster')),
            'rs-tag',
          ),
          el('h3', name(v.id)),
          text(
            [
              v.same
                ? t('Même liste', 'Same candidate list')
                : t('Listes différentes', 'Different candidate lists'),
              v.aligned
                ? t('dates proches', 'fieldwork dates within 14 days')
                : t('dates trop éloignées', 'fieldwork dates too far apart'),
            ].join(' · '),
          ),
        );
        for (const w of v.items) {
          const label =
            w.b.institute +
            ' · ' +
            dateLabel(w.a.end) +
            ' → ' +
            dateLabel(w.b.end) +
            ' · ' +
            (en ? englishChange(w.delta) : sign(w.delta));
          item.append(
            block(
              'details',
              '',
              el('summary', label),
              proofs([w.a, w.b], w.id),
              anchor(t('Lire la série', 'View polling history'), w.url),
            ),
          );
        }
        return item;
      },
      perPage,
    );
  }
  function coverage(selected) {
    candidate();
    const { surveyCount, coverage, never } = blindSpots(data, selected);
    const available = coverage.filter(
      (p) => !state.candidat || p.id === state.candidat,
    );
    const missing = available.filter((p) => p.count === 0),
      rare = available.filter((p) => p.count === 1);
    const duels = never.filter(
      (ids) => !state.candidat || ids.includes(state.candidat),
    );
    header(
      t('Angles morts du premier tour', 'Gaps in first-round polling'),
      plural(surveyCount, t('enquête', 'survey')) +
        t(
          ' sur la période. Chaque enquête compte une fois pour chaque personne, même si elle teste plusieurs listes.',
          ' in this period. We count each survey once per candidate, even when it tests several lists.',
        ),
    );
    if (!surveyCount) {
      output.append(
        text(
          t(
            'Aucune enquête de premier tour pour ces dates.',
            'No first-round polls for these dates.',
          ),
        ),
      );
      return;
    }
    output.append(
      el(
        'h3',
        t('Testés dans une seule enquête (', 'Tested in only one survey (') +
          rare.length +
          ')',
      ),
    );
    for (const p of rare)
      output.append(
        block(
          'details',
          '',
          el('summary', p.name + ' · ' + p.rows[0].institute),
          proofs(p.rows, p.id),
        ),
      );
    if (state.candidat && available[0]?.count > 1)
      output.append(
        text(
          available[0].name +
            t(' apparaît dans ', ' appears in ') +
            plural(available[0].count, t('enquête', 'survey')) +
            '.',
        ),
      );
    output.append(
      el(
        'h3',
        t('Absents sur la période (', 'Not tested in this period (') +
          missing.length +
          ')',
      ),
      text(
        t(
          'Noms déjà testés au premier tour dans le corpus.',
          'These candidates appear in other first-round polls in our records.',
        ),
      ),
    );
    if (missing.length)
      output.append(
        links(
          ...missing.map((p) =>
            anchor(
              p.name,
              t(
                '/radar/explorer/#vue=classement&candidat=',
                '/en/radar/explorer/#vue=classement&candidat=',
              ) + p.id,
            ),
          ),
        ),
      );
    output.append(
      el(
        'h3',
        t(
          'Duels jamais recensés (',
          'Run-off matchups missing from our records (',
        ) +
          duels.length +
          ')',
      ),
      text(
        t(
          'Parmi les noms testés au premier tour pendant la période, ces duels de second tour sont absents de l’ensemble du corpus au ',
          'These candidates appeared in first-round scenarios during this period. We have no record of these run-off pairings in any survey through ',
        ) +
          day(asOf) +
          t(
            '. Cette liste ne préjuge pas de leur plausibilité.',
            '. This list says nothing about how likely these matchups are.',
          ),
      ),
    );
    const list = block('div', 'rs-missing');
    output.append(list);
    appendList(
      list,
      duels,
      (ids) => el('p', ids.map(name).join(t(' face à ', ' vs '))),
      12,
    );
  }
  function render(focus) {
    state = parse();
    const obsolete = state?.obsolete;
    if (obsolete) state = null;
    alert(
      obsolete
        ? 'Ce lien cite une autre édition. La carte actuelle sur 30 jours est affichée.'
        : state
          ? ''
          : t(
              'Lien incomplet ou signal retiré. La carte sur 30 jours est affichée.',
              'The link is incomplete or the signal has been withdrawn. Showing the 30-day table.',
            ),
    );
    state ||= { vue: 'carte', jours: 30, candidat: '', base: 'end' };
    for (const tab of tabs) {
      tab.href = url({
        vue: tab.dataset.rsTab,
        ...periodFor(tab.dataset.rsTab),
        candidat: state.candidat,
      });
      if (tab.dataset.rsTab === state.vue)
        tab.setAttribute('aria-current', 'page');
      else tab.removeAttribute('aria-current');
    }
    filters.replaceChildren();
    filters.classList.toggle('rs-journal', !en && state.vue === 'journal');
    output.replaceChildren();
    pick(
      'jours',
      t('Période', 'Period'),
      [
        ...(state.depuis
          ? [[state.depuis, 'Depuis le ' + day(state.depuis)]]
          : []),
        ...windows.map((n) => [
          n,
          n === 1
            ? t('24 h · jour clos', 'Last full day')
            : n + t(' jours', ' days'),
        ]),
      ],
      state.depuis || state.jours,
    );
    const selected = state.depuis
      ? []
      : selectRows(data, state.jours, state.base);
    switch (state.vue) {
      case 'carte':
        displayMap(selected);
        break;
      case 'journal':
        journal(false);
        break;
      case 'basculements':
        journal(true);
        break;
      case 'conditions':
        conditions(selected);
        break;
      case 'instituts':
        convergence();
        break;
      case 'couverture':
        coverage(selected);
        break;
    }
    get('static').hidden = true;
    root.querySelector('.rs-tabs').hidden =
      filters.hidden =
      output.hidden =
        false;
    if (focus) document.getElementById(focus)?.focus({ preventScroll: true });
  }
  function revealTarget() {
    const target = state.signal
      ? output.querySelector('.rs-entry')
      : state.enquete
        ? output.querySelector('.rs-inspector:not([hidden])')
        : null;
    if (!target) return false;
    target.tabIndex = -1;
    target.focus({ preventScroll: true });
    const button = output.querySelector('[aria-pressed=true]');
    if (button) button.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    target.scrollIntoView({ block: 'start' });
    return true;
  }
  render();
  revealTarget();
  window.addEventListener('hashchange', () => {
    if (location.hash === t('#methode', '#method')) return;
    render();
    if (
      !revealTarget() &&
      !root.querySelector('.rs-tabs').contains(document.activeElement)
    ) {
      const title = output.querySelector('h2');
      title.tabIndex = -1;
      title.focus({ preventScroll: true });
      root.querySelector('.rs-tabs').scrollIntoView({ block: 'start' });
    }
  });
}
if (root)
  Promise.all([
    publicData(
      t('/api/radar/explorer.json', '/en/radar/explorer/data.json'),
      root.dataset.explorer,
    ),
    publicData(
      t('/api/radar/signaux.json', '/en/radar/signals/data.json'),
      root.dataset.journal,
    ),
  ])
    .then(([data, feed]) => mount(data, feed))
    .catch(() =>
      alert(
        t(
          'Données interactives indisponibles. La carte et le journal des 30 derniers jours restent consultables ci-dessous.',
          'Interactive data are unavailable. You can still read the table and signal log for the past 30 days below.',
        ),
      ),
    );
