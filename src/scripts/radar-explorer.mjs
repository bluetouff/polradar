import { el, anchor, svg, publicData } from './ui';
import {
  findRows,
  scoreOf,
  standings,
  changesFor,
  matrix,
  archiveAt,
} from '../lib/radar/exploration.mjs';
import { parseQuestion } from '../lib/radar/query.mjs';
import {
  readWatches,
  saveWatches,
  markSeen,
  watchItems,
} from '../lib/radar/watch.mjs';
import { shiftDay } from '../lib/radar/time.mjs';

const root = document.querySelector('#radar-explorer');
const get = (selector) => root.querySelector(selector);
const form = get('form'),
  field = get('input'),
  views = get('.rx-views'),
  controls = get('#rx-controls'),
  output = get('#rx-results'),
  status = get('#rx-status'),
  warning = get('#rx-alert');
const en = document.documentElement.lang === 'en';
const t = (fr, english) => (en ? english : fr);
const locale = en ? 'en-GB' : 'fr-FR';
const dateStyle = new Intl.DateTimeFormat(locale, {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'Europe/Paris',
});
const day = (d) => dateStyle.format(new Date(d + 'T12:00:00Z'));
const number = (n) => n.toLocaleString(locale);
const sign = (n) =>
  n == null ? t('n.d.', 'N/A') : (n > 0 ? '+' : '') + number(n);
const pct = (s) =>
  s?.value != null
    ? number(s.value) + t(' %', '%')
    : s?.below != null
      ? '< ' + number(s.below) + t(' %', '%')
      : t('Non publié', 'Not reported');
const tally = (n, word, plural = word + 's') =>
  number(n) + ' ' + ((en ? n !== 1 : n > 1) ? plural : word);
const line = (text, css = 'rx-note') => el('p', text, css);
const box = (css, ...children) => {
  const div = el('div', undefined, css);
  div.append(...children);
  return div;
};
const action = (text, fn, css = 'rx-button') => {
  const b = el('button', text, css);
  b.type = 'button';
  b.addEventListener('click', fn);
  return b;
};
const option = (id, label) => new Option(label, id);
const label = (title, node) => {
  const parent = el('label', undefined, 'rx-field');
  parent.append(el('span', title), node);
  return parent;
};
function select(id, options, current) {
  const node = el('select');
  node.id = 'rx-' + id;
  for (const [key, text] of options) node.add(option(key, text));
  node.value = current;
  return node;
}
function plot(value, max = 100, signed = false) {
  const chart = svg('svg', {
    viewBox: '0 0 100 12',
    preserveAspectRatio: 'none',
    'aria-hidden': 'true',
    class: 'rx-bar',
  });
  const origin = signed ? 50 : 0;
  const width = Math.min(
    100 - origin,
    (Math.abs(value ?? 0) / max) * (100 - origin),
  );
  chart.append(
    svg('rect', {
      x: '0',
      y: '3',
      width: '100',
      height: '6',
      fill: 'var(--carbon-rule, #e5eded)',
    }),
  );
  if (value != null)
    chart.append(
      svg('rect', {
        x: String(value < 0 ? origin - width : origin),
        y: '2',
        width: String(width),
        height: '8',
        fill:
          value < 0
            ? 'var(--carbon-signal, #784d82)'
            : 'var(--carbon-silver, #20756c)',
      }),
    );
  if (signed)
    chart.append(
      svg('path', {
        d: 'M50 0V12',
        stroke: 'var(--carbon-edge, #324d56)',
        'stroke-width': '1',
      }),
    );
  return chart;
}
function alertUser(text) {
  warning.hidden = !text;
  warning.textContent = text;
}
function more(parent, items, render, step = 8) {
  let count = 0;
  const next = () => {
    const slice = items.slice(count, count + step);
    const nodes = slice.map(render);
    parent.append(...nodes);
    if (count && nodes[0]) {
      nodes[0].tabIndex = -1;
      nodes[0].focus({ preventScroll: true });
    }
    count += slice.length;
    if (count < items.length) {
      const btn = action(
        t('Voir la suite (', 'Show more (') +
          count +
          t(' sur ', ' of ') +
          items.length +
          ')',
        () => {
          btn.remove();
          next();
        },
      );
      parent.append(btn);
    }
  };
  next();
}
const tourNames = {
  premier: t('Premier tour', 'First round'),
  second: t('Second tour', 'Run-off'),
};
const types = {
  retrait: t('Retrait isolé', 'One candidate removed'),
  ajout: t('Ajout isolé', 'One candidate added'),
  substitution: t('Remplacement', 'One candidate replaced'),
  multiple: t('Changements multiples', 'Multiple changes'),
};
const helpQuestion = t(
  'Question non reconnue. Essayez un nom, « Attal sans Philippe », un duel ou les exemples proposés.',
  'We couldn’t interpret that question. Try a name, “Attal without Philippe”, a head-to-head matchup or one of the sample questions.',
);
function mount(data) {
  const rows = new Map(data.rows.map((row) => [row.id, row]));
  const names = new Map(data.people.map((p) => [p.id, p.name]));
  const people = [...names];
  const name = (id) => names.get(id);
  const join = (list) => list.map(name).join(', ');
  const institutes = [...new Set(data.rows.map((r) => r.institute))].sort();
  const minDate = data.rows.at(-1).published;
  const modes = Array.from(views.querySelectorAll('a'));
  const defaults = {
    vue: 'scenarios',
    tour: 'premier',
    institut: '',
    avec: [],
    sans: [],
    candidat: '',
    type: 'retrait',
    date: '',
    depuis: '',
    retrait: '',
    mode: 'candidat',
    top: '',
    paire: '',
  };
  let state = { ...defaults };
  function hash(current) {
    const params = new URLSearchParams({ vue: current.vue });
    for (const [key, def] of Object.entries(defaults)) {
      const value = current[key];
      if (key !== 'vue' && value && value.length && value !== def)
        params.set(key, String(value));
    }
    return '#' + params;
  }
  function parse(params) {
    const s = { ...defaults };
    for (const key of Object.keys(defaults)) {
      const value = params.get(key);
      if (!value) continue;
      if (key === 'avec' || key === 'sans') {
        const ids = [...new Set(value.split(','))];
        if (ids.length > 12 || !ids.every((id) => names.has(id))) return null;
        s[key] = ids;
      } else s[key] = value;
    }
    if (
      !modes.some((a) => a.dataset.view === s.vue) ||
      !Object.hasOwn(tourNames, s.tour) ||
      !Object.hasOwn(types, s.type) ||
      !['candidat', 'liste', 'variation'].includes(s.mode) ||
      (s.institut && !institutes.includes(s.institut)) ||
      [s.candidat, s.retrait].some((id) => id && !names.has(id)) ||
      s.avec.some((id) => s.sans.includes(id)) ||
      !['', 'oui', 'non', 'incertain'].includes(s.top) ||
      (s.paire && !data.pairs.some((p) => p.id === s.paire)) ||
      (s.depuis && s.date && s.depuis > s.date)
    )
      return null;
    for (const d of [s.date, s.depuis])
      if (
        d &&
        (!/^\d{4}-\d{2}-\d{2}$/.test(d) ||
          d < minDate ||
          d > data.asOf ||
          !Number.isFinite(Date.parse(d)) ||
          shiftDay(d, 0) !== d)
      )
        return null;
    return s;
  }
  function update(changes, focus = '', replace = false) {
    const next = parse(
      new URLSearchParams(hash({ ...state, ...changes }).slice(1)),
    );
    if (!next) {
      alertUser(
        t(
          'Vérifiez les dates et les candidatures sélectionnées.',
          'Check the dates and candidates you selected.',
        ),
      );
      return;
    }
    state = next;
    history[replace ? 'replaceState' : 'pushState'](null, '', hash(state));
    render(focus);
  }
  const route = (title, opts) => anchor(title, hash({ ...defaults, ...opts }));
  const sample = (r) =>
    r.sample == null
      ? t(
          'Effectif utile non publié',
          'Sample size for this question not reported',
        )
      : tally(r.sample, t('répondant', 'respondent')) +
        t(' (base utile)', ' for this question');
  const terrain = (r) =>
    t('Terrain du ', 'Fieldwork from ') +
    day(r.start) +
    t(' au ', ' to ') +
    day(r.end);
  function meta(row) {
    return line(terrain(row) + ' · ' + sample(row), 'rx-meta');
  }
  function title(row) {
    return el('strong', row.institute + ' · ' + day(row.published));
  }
  function scores(row, interest = []) {
    const list = el('ul', undefined, 'rx-scores');
    const max = Math.max(1, ...row.results.map((r) => r.value ?? 0));
    for (const result of row.results) {
      const li = el(
        'li',
        undefined,
        interest.includes(result.id) ? 'rx-chosen' : '',
      );
      li.append(
        el('span', name(result.id)),
        plot(result.value, max),
        el('strong', pct(result)),
      );
      list.append(li);
    }
    return list;
  }
  function scenario(row, selected = [], extra) {
    const item = el('article', undefined, 'rx-item');
    const summary = el('summary');
    summary.append(title(row), el('span', row.title, 'rx-title'));
    const details = el('details');
    const read = row.results.filter((r, i) => i < 2 || selected.includes(r.id));
    summary.append(
      box(
        'rx-inline',
        ...read.map((s) =>
          el(
            'span',
            name(s.id) + ' ' + pct(s),
            selected.includes(s.id) ? 'rx-chosen' : '',
          ),
        ),
      ),
    );
    const links = box(
      'rx-actions',
      anchor(t('Tableau source', 'Original results table'), row.source),
      anchor(t('Fiche du sondage', 'Poll details'), row.url),
    );
    if (row.notice !== row.source)
      links.append(anchor(t('Notice', 'Official notice'), row.notice));
    details.append(summary, scores(row, selected), meta(row), links);
    if (extra) item.append(extra);
    item.append(details);
    return item;
  }
  function pairLabel(p) {
    return [
      p.removed.length ? '− ' + join(p.removed) : '',
      p.added.length ? '+ ' + join(p.added) : '',
    ]
      .filter(Boolean)
      .join(' · ');
  }
  function pairLink(p) {
    const a = rows.get(p.aId),
      b = rows.get(p.bId);
    const item = el('article', undefined, 'rx-item');
    item.append(
      title(a),
      el('h3', pairLabel(p)),
      line(
        terrain(a) +
          t(
            ' · Bases utiles A et B : ',
            ' · Sample sizes for scenarios A and B · ',
          ) +
          [a, b]
            .map((r) =>
              r.sample == null ? t('inconnue', 'unknown') : number(r.sample),
            )
            .join(t(' et ', ' and ')),
        'rx-meta',
      ),
      box(
        'rx-actions',
        anchor(
          t('Comparer les deux listes', 'Compare both candidate lists'),
          p.url,
        ),
        anchor('Source A', a.source),
        anchor('Source B', b.source),
      ),
    );
    return item;
  }
  function picker(
    key,
    text,
    options,
    value = state[key],
    change = (v) => update({ [key]: v }, 'rx-' + key),
  ) {
    const input = select(key, options, value);
    input.addEventListener('change', () => change(input.value));
    controls.append(label(text, input));
    return input;
  }
  function range(key, title, value, fn) {
    const node = el('input');
    node.type = 'date';
    node.id = 'rx-' + key;
    node.min = key === 'date' && state.depuis ? state.depuis : minDate;
    node.max = key === 'depuis' && state.date ? state.date : data.asOf;
    node.value = value;
    node.addEventListener('change', () => {
      if (node.reportValidity()) fn(node.value);
    });
    controls.append(label(title, node));
  }
  function common() {
    picker('institut', t('Institut', 'Pollster'), [
      ['', t('Tous les instituts', 'All pollsters')],
      ...institutes.map((i) => [i, i]),
    ]);
    const dates = el('details');
    dates.open = !!(state.depuis || state.date);
    dates.append(el('summary', t('Dates de publication', 'Publication dates')));
    for (const [key, text] of [
      ['depuis', t('À partir du', 'From')],
      ['date', t('Jusqu’au', 'To')],
    ]) {
      range(key, text, state[key], (v) => update({ [key]: v }, 'rx-' + key));
      dates.append(controls.lastElementChild);
    }
    controls.append(dates);
  }
  function heading(text, sub) {
    output.append(el('h2', text));
    if (sub) output.append(line(sub));
    status.textContent = text;
  }
  function reset() {
    controls.append(
      route(t('Réinitialiser', 'Reset filters'), { vue: state.vue }),
    );
  }

  function scenarios() {
    controls.append(el('h2', t('Composer une liste', 'Choose candidates')));
    picker('tour', t('Tour de scrutin', 'Round'), Object.entries(tourNames));
    const candidates = select(
      'person',
      [['', t('Choisir un nom', 'Select a name')], ...people],
      '',
    );
    const required = action(t('Avec', 'Include'), () => choose('avec'));
    const excluded = action(
      t('Sans', 'Exclude'),
      () => choose('sans'),
      'rx-button rx-alt',
    );
    const current = () =>
      state.avec.includes(candidates.value)
        ? 'avec'
        : state.sans.includes(candidates.value)
          ? 'sans'
          : '';
    const refresh = () => {
      required.disabled = !candidates.value || current() === 'avec';
      excluded.disabled = !candidates.value || current() === 'sans';
    };
    refresh();
    candidates.addEventListener('change', refresh);
    function choose(kind) {
      if (!candidates.value) return;
      const id = candidates.value;
      const changes = {
        avec: state.avec.filter((x) => x !== id),
        sans: state.sans.filter((x) => x !== id),
      };
      if (kind) changes[kind].push(id);
      update(changes, 'rx-person');
    }
    controls.append(
      label(t('Candidature', 'Candidate'), candidates),
      box('rx-options', required, excluded),
    );
    const choices = box('rx-choices');
    for (const kind of ['avec', 'sans'])
      for (const id of state[kind]) {
        const remove = action(
          (kind === 'avec' ? t('Avec ', 'With ') : t('Sans ', 'Without ')) +
            name(id) +
            ' ×',
          () =>
            update(
              { [kind]: state[kind].filter((x) => x !== id) },
              'rx-person',
            ),
          kind,
        );
        remove.setAttribute(
          'aria-label',
          t('Indifférent pour ', 'Remove filter for ') + name(id),
        );
        choices.append(remove);
      }
    if (choices.childElementCount) controls.append(choices);
    controls.append(
      line(
        t(
          'Les autres noms sont indifférents. Retirez un filtre avec ×.',
          'Other candidates may appear in the results. Use × to remove a filter.',
        ),
      ),
    );
    common();
    const { avec, sans, tour, institut } = state;
    controls.append(
      watchButton(
        { mode: 'scenarios', avec, sans, tour, institut },
        tour === 'second' && avec.length === 2
          ? t('Suivre ce duel', 'Follow this matchup')
          : t('Suivre cette recherche', 'Follow this search'),
      ),
    );
    if (state.depuis || state.date)
      controls.append(
        line(
          t(
            'La veille couvre aussi les prochaines publications, sans borne de date.',
            'Saved searches include future polls and ignore date filters.',
          ),
        ),
      );
    reset();
    const matches = findRows(data.rows, state);
    const closest = matches[0]?.distance > 0;
    const byInstitute = new Map();
    for (const { row } of matches) {
      if (!byInstitute.has(row.institute))
        byInstitute.set(row.institute, new Set());
      byInstitute.get(row.institute).add(row.survey);
    }
    const surveys = new Set(matches.map((r) => r.row.survey)).size;
    heading(
      closest
        ? t('Aucune liste exacte', 'No exact match')
        : tally(
            matches.length,
            tour === 'second'
              ? t('duel', 'matchup')
              : t('scénario', 'scenario'),
          ) +
            ' · ' +
            tally(surveys, t('enquête', 'survey')),
      closest
        ? t('Listes les plus proches à ', 'The closest matches differ by ') +
            tally(
              matches[0].distance,
              t('critère', 'criterion'),
              t('critères', 'criteria'),
            ) +
            t(
              ' près. Les scores restent ceux des listes publiées.',
              '. Figures are shown as published for each candidate list.',
            )
        : matches.length
          ? t(
              'Par publication décroissante. Ouvrez une liste pour voir tous les scores, les dates et les sources.',
              'Most recent polls first. Open a scenario to see all results, dates and sources.',
            )
          : t(
              'Élargissez les dates ou changez d’institut.',
              'Try a wider date range or a different pollster.',
            ),
    );
    if (byInstitute.size)
      output.append(
        box(
          'rx-inline',
          ...[...byInstitute].map(([inst, ids]) =>
            action(
              inst + ' · ' + ids.size,
              () => update({ institut: institut ? '' : inst }, 'rx-institut'),
              'rx-link',
            ),
          ),
        ),
      );
    if (avec.length === 1 && tour === 'premier')
      output.append(
        route(t('Voir les rangs de ', 'See rankings for ') + name(avec[0]), {
          ...state,
          vue: 'classement',
          candidat: avec[0],
          avec: [],
        }),
      );
    more(output, matches, ({ row, missing, extra }) =>
      scenario(
        row,
        avec,
        closest
          ? line(
              [
                missing.length
                  ? t('Manque : ', 'Missing from this list · ') + join(missing)
                  : '',
                extra.length
                  ? t('En plus : ', 'Included despite your filter · ') +
                    join(extra)
                  : '',
              ]
                .filter(Boolean)
                .join(' · '),
              'rx-miss',
            )
          : null,
      ),
    );
  }
  function sensitivity() {
    controls.append(
      el('h2', t('Comparer les listes', 'Compare candidate lists')),
    );
    const available = Object.keys(types).filter((t) =>
      data.pairs.some((p) => p.kind === t),
    );
    picker(
      'type',
      t('Changement', 'Change'),
      available.map((t) => [
        t,
        types[t] + ' (' + data.pairs.filter((p) => p.kind === t).length + ')',
      ]),
      state.type,
      (v) => update({ type: v, retrait: '', paire: '' }, 'rx-type'),
    );
    picker('candidat', t('Score observé', 'Compare support for'), [
      ['', t('Tous les noms', 'All candidates')],
      ...people,
    ]);
    if (state.type === 'retrait') {
      picker('retrait', t('Candidature retirée', 'Candidate removed'), [
        ['', t('Tous les retraits', 'Any candidate')],
        ...people.filter(([id]) =>
          data.pairs.some(
            (p) => p.kind === 'retrait' && p.removed.includes(id),
          ),
        ),
      ]);
    }
    common();
    reset();
    const included = new Set(findRows(data.rows, state).map((m) => m.row.id));
    const pairs = data.pairs.filter(
      (p) =>
        p.kind === state.type &&
        included.has(p.aId) &&
        included.has(p.bId) &&
        (!state.retrait || p.removed.includes(state.retrait)) &&
        (!state.paire || state.paire === p.id),
    );
    const values = matrix(pairs).filter(
      (c) => !state.candidat || state.candidat === c.id,
    );
    heading(
      types[state.type] +
        ' · ' +
        tally(pairs.length, t('comparaison', 'comparison')),
      t(
        'Écart en points de A vers B au sein de chaque enquête. Le maximum absolu fixe l’ordre des lignes. Un écart ne permet de déduire ni causalité ni transfert de voix.',
        'Each cell shows the change in percentage points from scenario A to B in the same survey. Candidates are ranked by the size of their largest change in either direction. These differences cannot tell us what caused the change or how individual voters switched.',
      ),
    );
    if (!pairs.length || !values.length) {
      output.append(
        line(
          t(
            'Aucun score commun chiffré pour cette sélection.',
            'No candidate has a reported result in both scenarios for this selection.',
          ),
        ),
      );
      return;
    }
    const hint = el('div', undefined, 'rx-legend');
    hint.append(
      el('span', t('Hausse', 'Increase'), 'positive'),
      el('span', t('Baisse', 'Decrease'), 'negative'),
      el(
        'span',
        t('·  Non testé ou non chiffré', '·  Not tested or no figure reported'),
      ),
    );
    output.append(hint);
    let offset = 0;
    const tableView = box('rx-matrix');
    const keys = box('rx-keys');
    const max = Math.max(1, ...values.map((v) => v.max));
    function fill() {
      const slice = pairs.slice(offset, offset + 5);
      const table = el('table');
      table.setAttribute(
        'aria-label',
        t(
          'Variation du score en points par comparaison',
          'Change in support by comparison, in percentage points',
        ),
      );
      const header = table.createTHead().insertRow();
      header.append(el('th', t('Candidature', 'Candidate')));
      keys.replaceChildren();
      const comparisons = slice.map((p, i) => {
        const code = String(offset + i + 1);
        const head = el('th', code);
        head.scope = 'col';
        header.append(head);
        const r = rows.get(p.aId);
        const label = [pairLabel(p), r.institute, day(r.end)].join(' · ');
        keys.append(anchor(code + ' · ' + label, p.url));
        return { pair: p, label };
      });
      const body = table.createTBody();
      for (const row of values) {
        const tr = body.insertRow(),
          th = el('th');
        th.scope = 'row';
        th.append(route(name(row.id), { vue: 'classement', candidat: row.id }));
        tr.append(th);
        for (const { pair: p, label } of comparisons) {
          const td = tr.insertCell(),
            delta = row.values.get(p.id);
          if (delta == null) {
            td.textContent = '·';
            continue;
          }
          const link = anchor(sign(delta), p.url);
          link.setAttribute(
            'aria-label',
            name(row.id) +
              ' · ' +
              label +
              ' · ' +
              sign(delta) +
              t(
                ' points · comparaison',
                ' percentage points · compare scenarios',
              ),
          );
          link.className = delta > 0 ? 'positive' : delta < 0 ? 'negative' : '';
          link.append(plot(delta, max, true));
          td.append(link);
        }
      }
      tableView.replaceChildren(table);
      if (pairs.length > 5) {
        const turn = (n) => {
          offset += n;
          fill();
          tableView.focus();
        };
        const before = action(
            t('Précédentes', 'Previous'),
            () => turn(-5),
            'rx-link',
          ),
          after = action(t('Suivantes', 'Next'), () => turn(5), 'rx-link');
        before.disabled = offset === 0;
        after.disabled = offset + 5 >= pairs.length;
        tableView.prepend(
          box(
            'rx-actions',
            before,
            el(
              'span',
              offset +
                1 +
                t(' à ', ' to ') +
                (offset + slice.length) +
                t(' sur ', ' of ') +
                pairs.length,
            ),
            after,
          ),
        );
      }
    }
    tableView.tabIndex = -1;
    fill();
    output.append(keys, tableView);
    output.append(el('h3', t('Lire les écarts', 'Differences by survey')));
    more(
      output,
      pairs,
      (p) => {
        const item = pairLink(p);
        const changes = p.deltas
          .filter((d) => !state.candidat || state.candidat === d.id)
          .sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta));
        const maxDelta = Math.abs(changes[0]?.delta ?? 0);
        for (const { id, delta } of changes.filter(
          (d) => Math.abs(d.delta) === maxDelta,
        )) {
          const a = scoreOf(rows.get(p.aId), id),
            b = scoreOf(rows.get(p.bId), id);
          item.append(
            line(
              name(id) +
                ' · ' +
                pct(a) +
                ' → ' +
                pct(b) +
                ' (' +
                sign(delta) +
                t(' pt)', ' pp)'),
              'rx-result',
            ),
          );
        }
        if (!changes.length)
          item.append(
            line(
              t(
                'Score non comparable pour cette candidature.',
                'This candidate’s results cannot be compared.',
              ),
            ),
          );
        return item;
      },
      5,
    );
  }
  function ranking() {
    controls.append(
      el('h2', t('Accès au second tour', 'Who makes the run-off?')),
    );
    const id = state.candidat || 'philippe';
    picker('candidat', t('Candidature', 'Candidate'), people, id, (v) =>
      update({ candidat: v, top: '', avec: [], sans: [] }, 'rx-candidat'),
    );
    if (state.avec.length || state.sans.length)
      controls.append(
        line(
          [
            state.avec.length ? t('Avec ', 'With ') + join(state.avec) : '',
            state.sans.length ? t('Sans ', 'Without ') + join(state.sans) : '',
          ]
            .filter(Boolean)
            .join(' · '),
        ),
      );
    common();
    controls.append(
      watchButton({ mode: 'candidat', id }, t('Suivre ', 'Follow ') + name(id)),
      watchButton(
        { mode: 'variation', id },
        t(
          'Surveiller les écarts > 2 pt',
          'Track changes over 2 percentage points',
        ),
      ),
    );
    reset();
    const filtered = findRows(data.rows, { ...state, tour: 'premier' })
      .filter((m) => !m.distance)
      .map((m) => m.row);
    const result = standings(filtered, id);
    const duels = findRows(data.rows, {
      ...state,
      tour: 'second',
      avec: [id],
      sans: [],
    })
      .filter((m) => !m.distance)
      .map((m) => m.row);
    heading(
      name(id),
      t(
        'Rangs observés au premier tour. Les hypothèses ne sont pas équiprobables. Ces décomptes ne prédisent pas la qualification.',
        'First-round rankings across the scenarios tested. Some scenarios are more likely than others. These counts cannot predict who will reach the run-off.',
      ),
    );
    const { tested, known, top, best, worst } = result;
    if (tested.length) {
      const metric = (n, text) =>
        box('rx-metric', el('strong', n), el('span', text));
      output.append(
        box(
          'rx-summary',
          metric(
            top + ' / ' + known,
            t(
              'dans les deux premiers, cas tranchés',
              'top-two finishes in scenarios with a clear outcome',
            ),
          ),
          metric(
            best == null ? t('n.d.', 'N/A') : best + t(' à ', ' to ') + worst,
            t('rangs observés', 'range of rankings'),
          ),
          metric(
            String(tested.length - known),
            t('cas indécis sur ', 'inconclusive out of ') + tested.length,
          ),
        ),
      );
      const switches = changesFor(data.pairs, filtered, id);
      if (switches.length) {
        const peek = el('details');
        peek.append(
          el(
            'summary',
            tally(
              switches.length,
              t('changement de liste', 'change to the candidate list'),
              t('changements de liste', 'changes to the candidate list'),
            ) +
              t(
                ' avec franchissement de la deuxième place',
                ' that moved this candidate into or out of the top two',
              ),
          ),
        );
        more(peek, switches, pairLink, 4);
        output.append(peek);
      } else
        output.append(
          line(
            t(
              'Aucun franchissement certain dans les paires documentées de cette sélection.',
              'None of the selected comparisons shows this candidate clearly moving into or out of the top two.',
            ),
          ),
        );
    } else
      output.append(
        line(
          t(
            'Aucune hypothèse de premier tour pour ces critères.',
            'No first-round scenario matches these filters.',
          ),
        ),
      );
    const opponents = new Map();
    for (const r of duels)
      for (const o of r.results)
        if (o.id !== id) opponents.set(o.id, (opponents.get(o.id) ?? 0) + 1);
    if (duels.length) {
      output.append(
        el(
          'h3',
          t(
            'Adversaires testés au second tour',
            'Opponents tested in run-off polls',
          ),
        ),
        box(
          'rx-inline',
          ...[...opponents].map(([other, count]) =>
            route(name(other) + ' · ' + count, {
              ...state,
              vue: 'scenarios',
              tour: 'second',
              avec: [id, other],
              sans: [],
              candidat: '',
              top: '',
            }),
          ),
        ),
      );
    } else
      output.append(
        line(
          t(
            'Aucun duel publié pour cette sélection.',
            'No run-off matchup matches these filters.',
          ),
        ),
      );
    if (!tested.length) return;
    const filter = select(
      'top',
      [
        ['', t('Toutes les hypothèses', 'All scenarios')],
        ['oui', t('Dans les deux premiers', 'In the top two')],
        ['non', t('Hors des deux premiers', 'Outside the top two')],
        [
          'incertain',
          t('Égalité ou donnée incomplète', 'Tie or incomplete data'),
        ],
      ],
      state.top,
    );
    filter.addEventListener('change', () =>
      update({ top: filter.value }, 'rx-top'),
    );
    output.append(
      label(t('Écart avec le deuxième score', 'Gap from second place'), filter),
      line(
        t(
          'En points. Zéro indique le deuxième score, y compris à égalité. Chaque ligne donne accès à la liste testée.',
          'Gaps are in percentage points. Zero means the candidate matched the second-highest result, including ties. Open any row to see the full list.',
        ),
      ),
    );
    const shown = tested.filter(
      (r) =>
        !state.top ||
        scoreOf(r, id).topTwo ===
          { oui: true, non: false, incertain: null }[state.top],
    );
    const scale = Math.max(
      1,
      ...tested.map((r) => Math.abs(scoreOf(r, id).gap ?? 0)),
    );
    if (!shown.length)
      output.append(
        line(
          t(
            'Aucun résultat dans cette catégorie.',
            'No results in this category.',
          ),
        ),
      );
    more(output, shown, (r) => {
      const s = scoreOf(r, id);
      const tag =
        s.topTwo == null
          ? t('Indécis', 'Inconclusive')
          : en
            ? 'Rank ' + s.rank
            : s.rank === 1
              ? '1er'
              : s.rank + 'e';
      const bar = box(
        'rx-rank',
        el('strong', tag + ' · ' + pct(s)),
        plot(s.gap, scale, true),
        el(
          'strong',
          s.gap == null ? t('n.d.', 'N/A') : sign(s.gap) + t(' pt', ' pp'),
        ),
      );
      return scenario(r, [id], bar);
    });
  }

  function replay() {
    controls.append(el('h2', t('Rejouer une journée', 'Polls by date')));
    const d = state.date || data.asOf;
    const choose = (date, focus, replace) => update({ date }, focus, replace);
    range('date', t('Situation au', 'As of'), d, (v) => choose(v, 'rx-date'));
    const slider = el('input');
    slider.type = 'range';
    slider.id = 'rx-slider';
    slider.min = '0';
    slider.max = String(
      (Date.parse(data.asOf) - Date.parse(minDate)) / 86400000,
    );
    slider.value = String((Date.parse(d) - Date.parse(minDate)) / 86400000);
    slider.setAttribute('aria-valuetext', day(d));
    const readout = el('output', day(d));
    slider.addEventListener('input', () => {
      const next = shiftDay(minDate, Number(slider.value));
      readout.textContent = day(next);
      slider.setAttribute('aria-valuetext', day(next));
      get('#rx-date').value = next;
      state = { ...state, date: next };
      history.replaceState(null, '', hash(state));
      paint(next);
    });
    const button = (delta, text) => {
      const b = action(
        text,
        () => choose(shiftDay(d, delta), 'rx-slider'),
        'rx-link',
      );
      b.disabled =
        shiftDay(d, delta) < minDate || shiftDay(d, delta) > data.asOf;
      return b;
    };
    controls.append(
      label(t('Parcourir les dates', 'Browse dates'), slider),
      readout,
      box(
        'rx-actions',
        button(-1, t('La veille', 'Previous day')),
        button(1, t('Le lendemain', 'Next day')),
      ),
      route(t('Dernière journée', 'Latest date'), { vue: 'date' }),
    );
    function paint(date) {
      output.replaceChildren();
      const eligible = data.rows.filter((r) => r.published <= date);
      const archive = archiveAt(data.archives, date);
      const events = data.events.filter(
        (e) =>
          e.date <= date && e.published <= date && e.date >= shiftDay(date, -6),
      );
      heading(
        t('Au ', 'As of ') + day(date),
        tally(eligible.length, t('scénario', 'scenario')) +
          t(' publiés dans ', ' across ') +
          tally(
            new Set(eligible.map((r) => r.survey)).size,
            t('enquête', 'survey'),
          ) +
          t(
            '. Reconstitution par date de publication à partir du corpus actuel, corrections comprises.',
            '. This view reconstructs what had been published by that date using today’s records, including subsequent corrections.',
          ),
      );
      const frozen = box('rx-frozen');
      if (archive)
        frozen.append(
          anchor(
            t('Édition figée au ', 'Archived edition as of ') +
              day(archive.asOf),
            archive.url,
          ),
          line(
            (archive.availability === 'publication'
              ? t('Publiée', 'Published')
              : t('Observée', 'Observed')) +
              t(' le ', ' on ') +
              day(archive.available) +
              t(' (heure de Paris) · ', ' (Paris time) · ') +
              tally(archive.counts.surveys, t('enquête', 'survey')) +
              '.',
          ),
        );
      else
        frozen.append(
          line(
            t(
              'Aucune édition figée vérifiée à cette date. Seule la reconstitution est disponible.',
              'There is no verified archive for this date. Only the reconstructed view is available.',
            ),
          ),
        );
      output.append(
        frozen,
        route(t('Filtrer ces scénarios', 'Filter these scenarios'), {
          vue: 'scenarios',
          date,
        }),
        el(
          'h3',
          t('La campagne sur sept jours', 'Seven days on the campaign trail'),
        ),
      );
      output.append(
        line(
          t(
            'Sources datées, dans la couverture du ',
            'Dated sources cover the period from ',
          ) +
            day(data.eventStart) +
            t(' au ', ' to ') +
            day(data.asOf) +
            t(
              '. Une proximité de dates ne prouve aucune influence.',
              '. The timing alone cannot establish that an event influenced the polls.',
            ),
        ),
      );
      if (events.length)
        more(
          output,
          events,
          (e) =>
            box(
              'rx-event',
              el(
                'span',
                day(e.date) +
                  ' · ' +
                  (e.dateKind === 'publication'
                    ? t('publication', 'published')
                    : e.dateKind === 'mise-a-jour'
                      ? t('mise à jour', 'updated')
                      : e.status === 'annonce'
                        ? t('annoncé', 'announced')
                        : t('événement', 'event')),
              ),
              anchor(e.title, e.source),
            ),
          4,
        );
      else
        output.append(
          line(
            t(
              'Aucun événement documenté dans cette fenêtre.',
              'No events were recorded in this period.',
            ),
          ),
        );
      output.append(
        el('h3', t('Derniers sondages publiés', 'Latest published polls')),
      );
      more(output, eligible, (r) => scenario(r), 5);
    }
    slider.addEventListener('change', () => render('rx-slider'));
    paint(d);
  }
  const watchLabels = {
    liste: t('Entrée ou retrait', 'Added to or removed from a candidate list'),
    variation: t(
      'Écart supérieur à 2 pt',
      'Change of more than 2 percentage points',
    ),
    candidat: t('Tous les sondages', 'All polls'),
  };
  function describe(rule) {
    if (rule.mode !== 'scenarios')
      return name(rule.id) + ' · ' + watchLabels[rule.mode];
    return [
      tourNames[rule.tour],
      rule.avec.length ? t('avec ', 'with ') + join(rule.avec) : '',
      rule.sans.length ? t('sans ', 'without ') + join(rule.sans) : '',
      rule.institut,
    ]
      .filter(Boolean)
      .join(' · ');
  }
  function watchButton(rule, text) {
    return action(
      text,
      () => {
        try {
          const all = readWatches(data);
          if (
            !all.some((w) => JSON.stringify(w.rule) === JSON.stringify(rule))
          ) {
            if (all.length >= 16) {
              alertUser(
                t(
                  'Vous suivez déjà 16 recherches. Retirez-en une dans Ma veille.',
                  'You’re already following 16 searches. Remove one from My poll watchlist first.',
                ),
              );
              return;
            }
            all.push(markSeen(data, rule));
            saveWatches(all);
          }
          location.hash = 'vue=veille';
        } catch {
          alertUser(
            t(
              'Enregistrement impossible. Vérifiez le stockage local de votre navigateur.',
              'Couldn’t save this search. Check your browser’s local storage settings.',
            ),
          );
        }
      },
      'rx-button rx-alt',
    );
  }
  function watch() {
    controls.append(el('h2', t('Nouvelle veille', 'Track a candidate')));
    const selectPerson = select('person', people, state.candidat || 'philippe');
    const mode = select('mode', Object.entries(watchLabels), state.mode);
    const slot = box('rx-options');
    const refresh = () =>
      slot.replaceChildren(
        watchButton(
          { mode: mode.value, id: selectPerson.value },
          t('Ajouter à ma veille', 'Add to my poll watchlist'),
        ),
      );
    refresh();
    selectPerson.addEventListener('change', refresh);
    mode.addEventListener('change', refresh);
    controls.append(
      label(t('Candidature', 'Candidate'), selectPerson),
      label(t('À surveiller', 'What to track'), mode),
      slot,
      route(
        t(
          'Suivre une liste ou un duel',
          'Follow a candidate list or a matchup',
        ),
        { vue: 'scenarios' },
      ),
      anchor(t('Mon suivi', 'My watchlist'), t('/suivi/', '/en/watchlist/')),
    );
    heading(
      t('Depuis votre dernière visite', 'Since your last visit'),
      t(
        'Veille sur cet appareil, sans compte ni notification externe. Les nouveautés restent visibles jusqu’à « Marquer comme lu ». Les écarts de plus de 2 points portent sur deux vagues comparables du même institut. Les entrées et retraits sont recherchés entre listes d’une même enquête.',
        'Your watchlist stays in this browser. You don’t need an account and we don’t send notifications. Updates stay here until you select “Mark as read”. We flag changes of more than 2 percentage points between comparable polls by the same pollster. We check for candidates added or removed by comparing scenarios in the same survey.',
      ),
    );
    let watches;
    try {
      watches = readWatches(data);
    } catch {
      output.append(
        line(
          t(
            'Veille locale illisible ou stockage désactivé. Les autres vues restent disponibles.',
            'We couldn’t read your watchlist. Browser storage may be disabled. You can still use the other views.',
          ),
        ),
      );
      output.append(
        action(
          t('Effacer la veille locale', 'Clear this browser’s poll watchlist'),
          () => {
            try {
              saveWatches([]);
              render();
            } catch {
              alertUser(
                t(
                  'Stockage local indisponible.',
                  'Browser storage is unavailable.',
                ),
              );
            }
          },
        ),
      );
      return;
    }
    if (state.depuis && state.candidat) {
      const preview = watchItems(data, {
        mode: state.mode,
        id: state.candidat,
      }).filter(
        (i) =>
          i.row.published >= state.depuis &&
          (!state.date || i.row.published <= state.date),
      );
      output.append(
        el(
          'h3',
          name(state.candidat) +
            ' · ' +
            watchLabels[state.mode] +
            t(' depuis le ', ' since ') +
            day(state.depuis),
        ),
      );
      if (!preview.length)
        output.append(
          line(
            t(
              'Aucun résultat sur cette période.',
              'No results for this period.',
            ),
          ),
        );
      more(
        output,
        preview,
        ({ row, pair, change }) =>
          pair
            ? pairLink(pair)
            : scenario(
                row,
                [state.candidat],
                change
                  ? anchor(sign(change.delta) + t(' pt', ' pp'), change.url)
                  : null,
              ),
        4,
      );
    }
    if (!watches.length)
      output.append(
        line(
          t(
            'Aucune veille enregistrée. Choisissez un nom ou enregistrez une recherche dans Scénarios.',
            'Your poll watchlist is empty. Choose a candidate or save a search under Scenarios.',
          ),
          'rx-frozen',
        ),
      );
    function persist(next) {
      try {
        saveWatches(next);
        render('rx-results');
      } catch {
        alertUser(
          t(
            'Modification impossible. Vérifiez votre stockage local.',
            'Couldn’t save your changes. Check your browser’s local storage settings.',
          ),
        );
      }
    }
    for (const [index, { rule, seen, at }] of watches.entries()) {
      const all = watchItems(data, rule).sort((a, b) =>
        b.row.published.localeCompare(a.row.published),
      );
      const known = new Set(seen);
      const items = all.filter((i) => !known.has(i.key));
      const item = el('article', undefined, 'rx-watch');
      item.append(
        el('h3', describe(rule)),
        line(
          tally(
            items.length,
            t('résultat nouveau ou modifié', 'new or updated result'),
            t('résultats nouveaux ou modifiés', 'new or updated results'),
          ) +
            t(' depuis le ', ' since ') +
            new Date(at).toLocaleDateString(locale) +
            ' · ' +
            tally(all.length, t('résultat', 'result')) +
            t(' au total.', ' in total.'),
        ),
      );
      const bar = box('rx-actions');
      if (items.length)
        bar.append(
          action(t('Marquer comme lu', 'Mark as read'), () =>
            persist(
              watches.map((w, i) => (i === index ? markSeen(data, rule) : w)),
            ),
          ),
        );
      if (rule.mode === 'scenarios')
        bar.append(
          route(t('Ouvrir la recherche', 'Open search'), {
            vue: 'scenarios',
            ...rule,
          }),
        );
      bar.append(
        action(
          t('Retirer de ma veille', 'Remove from watchlist'),
          () => persist(watches.filter((_, i) => i !== index)),
          'rx-link',
        ),
      );
      item.append(bar);
      const renderItem = ({ row, pair, change, previous }) =>
        pair
          ? pairLink(pair)
          : scenario(
              row,
              rule.avec ?? [rule.id],
              change
                ? box(
                    'rx-inline',
                    anchor(
                      sign(change.delta) +
                        t(' pt depuis le ', ' pp since ') +
                        day(previous.published),
                      change.url,
                    ),
                    anchor(
                      t('Source précédente', 'Previous source'),
                      previous.source,
                    ),
                  )
                : null,
            );
      if (items.length) more(item, items, renderItem, 4);
      else if (all.length) {
        const details = el('details');
        details.append(
          el(
            'summary',
            t('Résultats au dernier relevé', 'Results at the last check'),
          ),
        );
        more(details, all, renderItem, 3);
        item.append(details);
      }
      output.append(item);
    }
  }
  const mobile = matchMedia('(max-width:48rem)');
  const panel = get('.rx-panel'),
    help = get('.rx-help');
  const fit = () => {
    help.open = !mobile.matches;
    panel.open = !mobile.matches || ['date', 'veille'].includes(state.vue);
  };
  mobile.addEventListener('change', fit);
  function render(focus) {
    alertUser('');
    controls.replaceChildren();
    output.replaceChildren();
    for (const a of modes)
      if (a.dataset.view === state.vue) a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
    ({
      scenarios,
      sensibilite: sensitivity,
      classement: ranking,
      date: replay,
      veille: watch,
    })[state.vue]();

    const summary = [
      state.vue === 'scenarios' ? tourNames[state.tour] : '',
      state.avec.length ? t('avec ', 'with ') + join(state.avec) : '',
      state.sans.length ? t('sans ', 'without ') + join(state.sans) : '',
      state.institut,
      state.vue === 'sensibilite' ? name(state.candidat) : '',
      state.retrait ? t('retrait de ', 'excluding ') + name(state.retrait) : '',
      state.depuis ? t('du ', 'from ') + day(state.depuis) : '',
      state.date && state.vue !== 'date'
        ? t('au ', 'to ') + day(state.date)
        : '',
    ]
      .filter(Boolean)
      .join(' · ');
    panel.querySelector('summary').textContent =
      controls.querySelector('h2').textContent +
      (summary ? ' · ' + summary : '');
    if (!focus) fit();
    if (!['date', 'veille'].includes(state.vue)) {
      const show = action(
        t('Voir les résultats', 'Show results'),
        () => {
          panel.open = false;
          output.focus();
          output.scrollIntoView({ block: 'start' });
        },
        'rx-button rx-see',
      );
      controls.append(show);
    }
    if (focus) document.getElementById(focus)?.focus({ preventScroll: true });
  }
  function navigate() {
    const raw = new URLSearchParams(location.hash.slice(1, 1800));
    const q = raw.get('q');
    field.value = q?.slice(0, 220) ?? '';
    const asked = q ? parseQuestion(q, data.people, institutes) : null;
    const next =
      q && !asked ? null : parse(asked ? new URLSearchParams(asked) : raw);
    state = next ?? { ...defaults };
    render();
    if (!next) {
      alertUser(
        q && !asked
          ? helpQuestion
          : t(
              'Filtres non reconnus. Choisissez une date entre le ',
              'Invalid filters. Choose a date between ',
            ) +
              day(minDate) +
              t(' et le ', ' and ') +
              day(data.asOf) +
              '.',
      );
      output.replaceChildren();
      status.textContent = '';
      field.focus();
    } else if (asked) history.replaceState(null, '', hash(state));
  }
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const q = field.value.trim();
    if (!q) return;
    history.pushState(null, '', '#' + new URLSearchParams({ q }));
    navigate();
    if (warning.hidden) output.focus();
  });
  window.addEventListener('hashchange', navigate);
  window.addEventListener('pageshow', (e) => {
    if (e.persisted && state.vue === 'veille') render();
  });
  navigate();
  for (const node of [form, views, get('.rx-space'), help]) node.hidden = false;
  get('#rx-static').hidden = true;
}
publicData(
  t('/api/radar/explorer.json', '/en/radar/explorer/data.json'),
  root.dataset.digest,
)
  .then((data) => {
    if (data.version !== 1) throw Error('Version inconnue');
    mount(data);
  })
  .catch(() =>
    alertUser(
      t(
        'Exploration indisponible. Rechargez la page ou consultez les résultats publiés ci-dessous.',
        'The poll explorer is unavailable. Reload the page or use the published results below.',
      ),
    ),
  );
