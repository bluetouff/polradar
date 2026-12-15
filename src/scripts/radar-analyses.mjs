import { el, anchor, svg, publicData, download } from './ui';
import { dossier } from '../lib/radar/dossier.mjs';
import { periodStart } from '../lib/radar/signal-model.mjs';
import { combined, scoreOf, points } from '../lib/radar/exploration.mjs';
import {
  scope,
  groups,
  unique,
  roster,
  pairStats,
  restricted,
  instituteGroups,
  seriesFor,
  parseScores,
  matchesScores,
  alertRule,
  alertStamp,
  evaluateRule,
  leadTimeline,
} from '../lib/radar/analysis.mjs';

const $ = (id) => document.getElementById('ra-' + id);
const root = document.getElementById('radar-analyses');
const en = document.documentElement.lang === 'en',
  t = (fr, english) => (en ? english : fr);
const num = (n) =>
  n == null
    ? t('non précisé', 'unspecified')
    : n.toLocaleString(t('fr-FR', 'en-GB'));
const count = (n, fr, english, pluralFr = fr + 's', pluralEn = english + 's') =>
  num(n) + ' ' + (n === 1 ? t(fr, english) : t(pluralFr, pluralEn));
const pct = (n) => (n == null ? t('n.d.', 'n/a') : num(n) + ' %');
const signed = (n) => (n > 0 ? '+' : '') + num(n) + ' pt';
const score = (s) => (s?.below != null ? '< ' + pct(s.below) : pct(s?.value));
const date = (d) =>
  new Date(d + 'T12:00Z').toLocaleDateString(t('fr-FR', 'en-GB'), {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'Europe/Paris',
  });
const interval = (d1, d2) =>
  Math.round(Math.abs(Date.parse(d1) - Date.parse(d2)) / 86400000);
const link = (vue, filters = {}) =>
  '#' + new URLSearchParams({ vue, ...filters });
const box = (cls, ...nodes) => {
  const div = el('div', undefined, cls);
  div.append(...nodes);
  return div;
};
const links = (...nodes) => box('rs-links', ...nodes);
const p = (text) => el('p', text);
const button = (text, action) => {
  const b = el('button', text);
  b.type = 'button';
  b.addEventListener('click', action);
  return b;
};
function more(title, ...nodes) {
  const detail = el('details');
  detail.append(el('summary', title), ...nodes);
  return detail;
}
function table(labels, rows) {
  const node = el('table');
  const header = node.createTHead().insertRow();
  for (const label of labels) {
    const cell = el('th');
    cell.append(label);
    cell.scope = 'col';
    header.append(cell);
  }
  const body = node.createTBody();
  for (const items of rows) {
    const tr = body.insertRow();
    items.forEach((value, i) => {
      const cell = el(i ? 'td' : 'th');
      if (!i) cell.scope = 'row';
      cell.append(value);
      tr.append(cell);
    });
  }
  return node;
}
// A common signed scale for the entire view. Stack coincident observations.
function axis(gaps, scale, join = false) {
  const x = (n) => 160 + (n * 150) / scale;
  const levels = [];
  const dots = gaps
    .filter((n) => n != null)
    .map((n, i) => {
      let level = levels.findIndex((row) =>
        row.every((v) => Math.abs(x(n) - v) > 11),
      );
      if (join) level = 0;
      if (level < 0) level = levels.length;
      (levels[level] ??= []).push(x(n));
      return svg('circle', {
        cx: x(n),
        cy: 10 + level * 11,
        r: 4.3,
        fill:
          join && !i
            ? 'var(--carbon-surface, #fff)'
            : n > 0
              ? 'var(--carbon-bright, #165f57)'
              : n < 0
                ? 'var(--carbon-signal, #994720)'
                : 'var(--carbon-gray, #193843)',
        stroke: 'var(--carbon-gray, #193843)',
      });
    });
  const h = Math.max(21, levels.length * 11 + 10);
  const chart = svg('svg', {
    viewBox: '0 0 320 ' + h,
    'aria-hidden': 'true',
    class: 'ra-axis',
  });
  chart.append(
    svg('path', {
      d: 'M5 10H315M160 0V' + h,
      stroke: 'var(--carbon-edge, #879b9c)',
    }),
  );
  if (join)
    chart.append(
      svg('path', {
        d: 'M' + x(gaps[0]) + ' 10H' + x(gaps[1]),
        stroke: 'var(--carbon-gray, #193843)',
        'stroke-width': 2,
      }),
    );
  chart.append(...dots);
  return chart;
}
async function start() {
  const [data, doc, paths] = await Promise.all([
    publicData(
      t('/api/radar/explorer.json', '/en/radar/explorer/data.json'),
      root.dataset.explorer,
    ),
    publicData(
      t('/api/radar/analyses.json', '/en/radar/analysis/data.json'),
      root.dataset.index,
    ),
    publicData('/api/radar/parcours.json', root.dataset.paths),
  ]);
  if (
    doc.version !== 1 ||
    [data, paths].some(
      (x) =>
        x.asOf !== doc.asOf ||
        x.sourceCommit !== doc.sourceCommit ||
        x.methodVersion !== doc.methodVersion,
    )
  )
    throw Error();
  const index = (items) => new Map(items.map((item) => [item.id, item]));
  const rows = index(data.rows),
    people = index(data.people),
    methods = index(doc.methods),
    path = index(paths.paths),
    pairs = index(data.pairs);
  const person = (id) => people.get(id)?.name ?? id;
  const names = (ids) => ids.map(person).join(' / ');
  const duo = (text) => names(text.split('/'));
  const idSet = new Set(people.keys());
  const byStudy = groups(scope(data.rows, data.asOf, 0), (r) => r.survey);
  const poll = (row) => row.institute + ' · ' + date(row.end);
  const details = (row) =>
    row.results.map((s) => person(s.id) + ' ' + score(s)).join(' · ');
  const page = (row) =>
    anchor(
      t('Source', 'Source') +
        (row.source.includes('#page=')
          ? ' p. ' + row.source.split('#page=')[1]
          : ''),
      row.source,
    );
  const briefing = (row) =>
    anchor(
      t('Lire l’enquête', 'Survey briefing'),
      link('lecture', { enquete: row.survey }),
    );
  const title = (row) => poll(row) + ' · ' + row.title;
  function result(row, full = false) {
    const entry = box(
      'ra-result',
      anchor(title(row), row.url),
      links(page(row), briefing(row)),
    );
    if (full) entry.append(p(details(row)));
    return entry;
  }
  const proof = (ids) =>
    more(
      t('Listes et sources', 'Lists and sources') + ' (' + ids.length + ')',
      ...ids.map((id) => result(rows.get(id), true)),
    );
  const options = data.people
    .filter((p) => p.id !== combined)
    .map((p) => [p.id, p.name]);
  const nav = [...root.querySelectorAll('[data-ra]')],
    body = $('body'),
    controls = $('controls');
  const terms = {
    lead: t('Avance dans les sondages', 'Lead on identical lists'),
    gap: t('Écart entre les 2ᵉ et 3ᵉ', 'Gap between 2nd and 3rd'),
    duel: t('Premier duel publié', 'First published run-off'),
    claim: t('Affirmation contredite', 'Claim refuted'),
  };
  const frequencies = {
    toujours: t('Toujours', 'Always'),
    parfois: t('Au moins une fois', 'At least once'),
    jamais: t('Jamais', 'Never'),
  };
  const statuses = {
    unknown: t('Indéterminé', 'Inconclusive'),
    verified: t('Vérifiée', 'Verified'),
    refuted: t('Contredite', 'Refuted'),
    active: t('Condition remplie', 'Condition met'),
    waiting: t('En attente', 'Waiting'),
    recorded: t('Duel déjà publié', 'Already published'),
  };
  const leadLabels = {
    convergence: 'Convergence en faveur de A',
    contraire: 'Tous les instituts placent B devant A',
    egalite: 'Égalité dans chaque institut',
    indetermine: 'Écarts indéterminés',
    mixte: 'Résultats partagés',
    insuffisant: 'Trop peu d’instituts',
    separes: 'Périmètres distincts',
  };
  function showLead(current, events, depuis) {
    const { a, b, arret, debut, minimum, groupes } = current;
    const convergent = groupes.filter((g) => g.etat === 'convergence');
    const enough = groupes.filter((g) => g.total >= minimum);
    const label = convergent.length
      ? person(a) +
        ' devant ' +
        person(b) +
        ' dans ' +
        convergent.length +
        ' périmètre' +
        (convergent.length > 1 ? 's' : '') +
        ' sur ' +
        groupes.length
      : enough.length
        ? 'Pas de convergence pour ' + person(a) + ' devant ' + person(b)
        : groupes.length
          ? 'Aucun périmètre ne réunit ' + minimum + ' instituts'
          : 'Aucune liste comparable sur cette période';
    const panel = box(
      'ra-lead',
      el('h3', label),
      p(
        'Dernières vagues publiées au ' +
          date(arret) +
          ' · terrains terminés du ' +
          date(debut) +
          ' au ' +
          date(arret) +
          '.',
      ),
    );
    panel.dataset.lead = current.etat;
    const counts = el('dl', undefined, 'ra-coverage');
    for (const [name, value] of [
      ['Périmètres documentés', groupes.length],
      ['Avec au moins ' + minimum + ' instituts', enough.length],
      ['Avance confirmée de ' + person(a), convergent.length],
    ]) {
      counts.append(box('', el('dt', name), el('dd', String(value))));
    }
    panel.append(counts);
    if (!enough.length)
      panel.append(
        p(
          groupes.length
            ? 'On peut lire les écarts dans chaque enquête. Trop peu d’instituts ont testé la même liste dans des conditions comparables pour confirmer une avance.'
            : 'Vérifiez les deux noms et la période. Les scénarios restent consultables enquête par enquête.',
        ),
      );
    const reading = (g) => {
      const ids = g.instituts.flatMap((i) => i.preuves.map((r) => r.id));
      const first = rows.get(ids[0]);
      const text =
        g.favorables +
        ' sur ' +
        g.total +
        ' pour A · ' +
        g.contraires +
        ' pour B · ' +
        g.egalites +
        ' à égalité · ' +
        g.indetermines +
        ' indéterminé' +
        (g.indetermines > 1 ? 's' : '');
      const details = more(
        leadLabels[g.etat] +
          ' · ' +
          first.title +
          ' · ' +
          (g.total === 1 ? poll(first) + ' · ' : '') +
          g.total +
          ' institut' +
          (g.total > 1 ? 's' : ''),
        p(text),
        p(
          'A · ' +
            person(a) +
            ' / B · ' +
            person(b) +
            ' · écart A moins B en points.',
        ),
        more('Candidatures testées', p(duo(g.liste))),
        ...g.instituts.flatMap((i) => [
          ...(i.conflit
            ? [
                el(
                  'strong',
                  i.institut + ' · résultats incompatibles le même jour',
                ),
              ]
            : []),
          ...i.preuves.map((e) =>
            box(
              'ra-item',
              el('strong', i.institut + ' · ' + labelGap(e.ecart)),
              p(
                'Fin du terrain le ' +
                  date(e.fin) +
                  ' · publication le ' +
                  date(e.publication),
              ),
              links(
                page(rows.get(e.id)),
                anchor('Voir la liste', rows.get(e.id).url),
              ),
            ),
          ),
        ]),
        more(
          'Question et base',
          ...ids.map((id) => {
            const m = methods.get(id);
            return p(
              rows.get(id).institute +
                ' · ' +
                m.wording +
                ' · ' +
                m.base +
                ' · ' +
                m.method +
                ' · ' +
                m.population,
            );
          }),
        ),
      );
      return details;
    };
    const labelGap = (n) =>
      n === null ? 'Écart indéterminé' : n === 0 ? 'Égalité · 0 pt' : signed(n);
    const ranked = groupes;
    if (ranked.length) {
      const first = reading(ranked[0]);
      first.open = true;
      panel.append(first);
      if (ranked.length > 1)
        panel.append(
          more(
            'Autres périmètres (' + (ranked.length - 1) + ')',
            ...ranked.slice(1).map(reading),
          ),
        );
    }
    if (current.horsPerimetre.length)
      panel.append(
        p('Équivalence non documentée. Ces listes sont exclues du calcul.'),
        proof(current.horsPerimetre),
      );
    panel.append(
      more(
        'Comment lire le résultat ?',
        p(
          'Une voix par institut et par périmètre. Il faut au moins ' +
            minimum +
            ' instituts, tous dans le même sens. Une égalité, un score indisponible ou des résultats incompatibles interrompent la convergence.',
        ),
        p(
          'On sépare les listes, populations, questions, bases et modes de recueil sans équivalence vérifiée. Plusieurs listes peuvent interroger les mêmes personnes. Ce décompte ne mesure ni la significativité ni les chances de gagner.',
        ),
      ),
      links(
        button('Exporter la lecture en JSON', () =>
          download(
            JSON.stringify({
              sourceCommit: doc.sourceCommit,
              actuel: current,
              ...(depuis ? { depuis } : {}),
              historique: events.map((e) => ({
                date: e.date,
                preuves: e.rows.map((id) => rows.get(id)),
              })),
              methodes: groupes.flatMap((g) =>
                g.instituts.flatMap((i) =>
                  i.preuves.map((r) => methods.get(r.id)),
                ),
              ),
            }),
            'application/json',
            'polradar-convergence-' + arret + '.json',
          ),
        ),
      ),
    );
    body.append(panel);
  }
  const key = 'polradar.radar.alertes.v1';
  function read() {
    try {
      const saved = JSON.parse(localStorage.getItem(key) ?? '[]');
      return saved.slice(0, 16).flatMap((item) => {
        const rule = alertRule(item.rule, idSet);
        if (!rule || typeof item.seen !== 'string') return [];
        const history = evaluateRule(
          data,
          rule,
          path,
          en ? undefined : methods,
        );
        return [
          {
            rule,
            seen: item.seen,
            stamp: alertStamp(history, rows),
            status: history.status,
            actuel: history.actuel?.etat,
          },
        ];
      });
    } catch {
      return [];
    }
  }
  const ruleURL = ({ days, kind, ...rest }) =>
    link('alertes', { jours: days, regle: kind, ...rest });
  function description(r) {
    const what =
      r.kind === 'lead'
        ? person(r.a) +
          ' > ' +
          person(r.b) +
          ' · ≥ ' +
          r.minimum +
          ' ' +
          t('instituts', 'pollsters')
        : r.kind === 'claim'
          ? person(r.a) +
            ' · ' +
            frequencies[r.frequency] +
            ' ' +
            t('dans les deux premiers', 'in the top two')
          : r.kind === 'duel'
            ? names([r.a, r.b])
            : '< ' + num(r.threshold) + ' pt';
    return (
      terms[r.kind] +
      ' · ' +
      what +
      (r.kind === 'duel' ? '' : ' · ' + r.days + t(' j', ' d'))
    );
  }
  const notify = (message) => {
    $('status').textContent = message;
  };
  function render(focus, edited = false) {
    const q = new URLSearchParams(location.hash.slice(1, 2048));
    const view =
      nav.find((a) => a.dataset.ra === q.get('vue'))?.dataset.ra ?? 'face';
    const state = { vue: view };
    let invalid = q.has('vue') && q.get('vue') !== view;
    const go = (params, id) => {
      const hash = '#' + new URLSearchParams({ ...state, ...params });
      history.replaceState(null, '', hash);
      render(id, true);
    };
    controls.replaceChildren();
    body.replaceChildren();
    if (
      !en &&
      q.has('edition') &&
      (q.getAll('edition').length !== 1 ||
        q.get('edition') !== data.sourceCommit)
    ) {
      q.delete('edition');
      $('error').hidden = false;
      $('error').textContent =
        'Cette référence appartient à une autre édition. Aucun résultat actuel ne lui est attribué.';
      body.append(anchor('Relancer dans la dernière édition', '#' + q));
      return;
    }
    const heading = el(
      'h2',
      nav.find((a) => a.dataset.ra === view).textContent,
    );
    controls.append(heading);
    heading.tabIndex = -1;
    function select(id, label, choices, fallback) {
      const wrapper = el('label', label, 'rs-pick'),
        node = el('select');
      node.id = 'ra-' + id;
      const value =
        choices.find(([v]) => String(v) === q.get(id))?.[0] ??
        fallback ??
        choices[0]?.[0] ??
        '';
      for (const [k, text] of choices)
        node.add(new Option(text, k, false, k === value));
      state[id] = String(value);
      // Only a local change can invalidate a previously valid dependent
      // choice. A stale incoming link must never display a substitute.
      if (q.get(id) && q.get(id) !== state[id]) {
        const dependent =
          (view === 'instituts' &&
            ['liste', 'gauche', 'droite'].includes(id)) ||
          (view === 'robustesse' &&
            ['institut', 'enquete', 'only'].includes(id));
        if (!edited || !dependent) invalid = true;
      }
      node.addEventListener('change', () =>
        go(
          {
            [id]: node.value,
            ...(id === 'a' && node.value === state.b ? { b: state.a } : {}),
            ...(en && id === 'jours'
              ? { only: '', enquete: '', institut: '' }
              : {}),
          },
          id,
        ),
      );
      wrapper.append(node);
      controls.append(wrapper);
      return value;
    }
    const works = ['face', 'ecarts', 'robustesse'];
    const period = [...works, 'instituts', 'questions', 'alertes'].includes(
      view,
    );
    const duel = view === 'alertes' && q.get('regle') === 'duel';
    const days = duel
      ? 30
      : period
        ? select(
            'jours',
            t('Fin de terrain', 'Fieldwork end'),
            [
              7,
              30,
              90,
              ...(['questions', 'alertes'].includes(view) ? [] : [0]),
            ].map((n) => [n, n ? n + t(' jours', ' days') : t('Tout', 'All')]),
            30,
          )
        : 0;
    const recent = scope(data.rows, data.asOf, days);
    const first = recent.filter((r) => r.round === 'premier');
    const ruleKind =
      view === 'alertes'
        ? select('regle', t('Déclencheur', 'Trigger'), Object.entries(terms))
        : null;
    const pair = works.includes(view) || ['lead', 'duel'].includes(ruleKind);
    const a =
      pair || ruleKind === 'claim'
        ? select('a', t('Candidature A', 'Candidate A'), options, 'melenchon')
        : null;
    const b = pair
      ? select(
          'b',
          t('Candidature B', 'Candidate B'),
          options.filter(([id]) => id !== a),
          a === 'lisnard' ? 'melenchon' : 'lisnard',
        )
      : null;
    const pairParams = pair ? { a, b, jours: days } : {};
    function joindre(
      titre,
      conclusion,
      argumentsMcp,
      references,
      analyse,
      limites,
      arret = data.asOf,
    ) {
      if (en || invalid) return;
      const signed = [...new Set(references)];
      const observations = signed.map((id) => {
        const row = rows.get(id);
        const m = methods.get(id);
        return {
          id,
          institut: row.institute,
          enquete: row.survey,
          debut: row.start,
          fin: row.end,
          publication: row.published,
          source: row.source,
          notice: row.notice,
          url: row.url,
          liste: row.results.map((r) => r.id),
          scores: row.results,
          valeur: pair
            ? row.results
                .filter((r) => r.id === a || r.id === b)
                .map((r) => person(r.id) + ' · ' + score(r))
                .join(' / ')
            : row.title,
          question: m?.wording,
          base: m?.base,
          recueil: m?.method,
          population: m?.population,
        };
      });
      body.append(
        dossier({
          titre,
          conclusion,
          edition: data.sourceCommit,
          date: arret,
          debut: days
            ? periodStart(arret, days)
            : (observations.map((r) => r.fin).sort()[0] ?? arret),
          methode: analyse.actuel?.methode ?? doc.methodVersion,
          url: '/radar/analyses/#' + new URLSearchParams(state),
          observations,
          analyse,
          limites,
          outil: { mode: 'analyses', vue: view, ...argumentsMcp },
        }),
      );
    }
    const pairLink = (id) =>
      link(
        id,
        !en && id === 'alertes' && pair && !days
          ? { ...pairParams, jours: 30 }
          : pairParams,
      );
    for (const item of nav) {
      if (item.dataset.ra === view) item.setAttribute('aria-current', 'page');
      else item.removeAttribute('aria-current');
      item.href =
        works.includes(item.dataset.ra) || item.dataset.ra === 'alertes'
          ? pairLink(item.dataset.ra)
          : link(item.dataset.ra);
    }
    function list(items, make, count = 8, target = body) {
      if (!items.length) {
        target.append(
          p(
            t(
              'Aucun résultat dans cette sélection.',
              'No results in this selection.',
            ),
          ),
        );
        return;
      }
      const nodes = box('ra-list');
      let shown = 0;
      const next = button('', () => append(true));
      function append(focus) {
        const offset = shown;
        for (const row of items.slice(shown, shown + count)) {
          nodes.append(make(row));
          shown++;
        }
        next.hidden = shown === items.length;
        next.textContent =
          t('Voir la suite', 'Show more') +
          ' (' +
          shown +
          '/' +
          items.length +
          ')';
        if (focus) {
          const node = nodes.children[offset];
          node.tabIndex = -1;
          node.focus();
        }
      }
      append(false);
      target.append(nodes, next);
    }
    const saved = read(),
      changed = saved.filter((r) => r.seen !== r.stamp);
    const banner = $('update');
    banner.hidden = !changed.length;
    banner.replaceChildren(
      ...changed.map((r) =>
        anchor(
          t('Alerte modifiée · ', 'Alert updated · ') + description(r.rule),
          ruleURL(r.rule),
        ),
      ),
    );
    function label(gap) {
      return gap == null
        ? t('Écart inconnu', 'Unknown gap')
        : !gap
          ? t('Égalité', 'Tied')
          : person(gap > 0 ? a : b) + ' +' + num(Math.abs(gap)) + ' pt';
    }
    function scale(gaps) {
      const size = Math.max(1, Math.ceil(Math.max(...gaps.map(Math.abs))));
      body.append(
        box(
          'ra-scale',
          el('span', person(b) + ' +' + size),
          el('b', '0'),
          el('span', person(a) + ' +' + size),
        ),
      );
      return size;
    }
    if (view === 'face' || view === 'robustesse') {
      const initial = pairStats(first, a, b);
      let stats = initial;
      const summaries = (d, name) => {
        const r = [d.lists, d.studies];
        return box(
          'ra-counts',
          el(
            'h3',
            name + ' · ' + d.institutes + ' ' + t('instituts', 'pollsters'),
          ),
          table(
            [
              t('En tête du duo', 'Ahead'),
              t('Listes', 'Lists'),
              t('Enquêtes', 'Polls'),
            ],
            [
              [person(a), ...r.map((v) => v.a)],
              [person(b), ...r.map((v) => v.b)],
              [t('Égalité', 'Tied'), ...r.map((v) => v.tie)],
              [t('Variable', 'Mixed'), '·', d.studies.mixed],
              [t('Inconnu', 'Unknown'), ...r.map((v) => v.unknown)],
              ['Total', d.items.length, d.surveys.length],
            ],
          ),
        );
      };
      if (view === 'robustesse') {
        // The MCP can link to a known poll outside the current window.
        // Keep its identity without adding its observations to the sample.
        const filter = (id, label, choices, known) => {
          const value = q.get(id);
          if (!en && value && !choices.some(([key]) => key === value)) {
            const name = known(value);
            if (name) choices.push([value, name + ' · hors sélection']);
          }
          return select(id, label, choices);
        };
        const institute = filter(
          'institut',
          t('Écarter un institut', 'Exclude a pollster'),
          [
            ['', t('Aucun', 'None')],
            ...unique(initial.items.map((x) => x.row.institute))
              .sort()
              .map((v) => [v, v]),
          ],
          (value) => data.rows.find((r) => r.institute === value)?.institute,
        );
        const survey = filter(
          'enquete',
          t('Écarter une enquête', 'Exclude a poll'),
          [
            ['', t('Aucune', 'None')],
            ...initial.surveys.map((s) => [s.id, poll(s.tests[0].row)]),
          ],
          (value) => (byStudy.has(value) ? poll(byStudy.get(value)[0]) : null),
        );
        const requested = rows.get(q.get('only'));
        const ref =
          requested &&
          initial.items.find((x) => roster(x.row) === roster(requested));
        if (ref && (en || initial.items.some((x) => x.row === requested)))
          q.set('only', ref.row.id);
        const only = filter(
          'only',
          t('Listes conservées', 'Lists kept'),
          [
            ['', t('Toutes', 'All')],
            [
              'repeated',
              t('Répétées dans plusieurs enquêtes', 'Repeated across polls'),
            ],
            ...[...groups(initial.items, (x) => roster(x.row)).values()].map(
              ([{ row }]) => [row.id, title(row)],
            ),
          ],
          () =>
            requested?.round === 'premier' &&
            scoreOf(requested, a) &&
            scoreOf(requested, b)
              ? title(requested)
              : null,
        );
        stats = pairStats(
          restricted(first, {
            institute,
            survey,
            repeated: only === 'repeated',
            only: only === 'repeated' ? '' : (ref?.row.id ?? only),
          }),
          a,
          b,
        );
        body.append(
          box(
            'ra-halves',
            summaries(initial, t('Avant', 'Before')),
            summaries(stats, t('Après', 'After')),
          ),
          links(anchor(t('Réinitialiser', 'Reset'), link(view, pairParams))),
        );
        if (!only && !survey && !institute) {
          const impact = [
            ...groups(initial.items, (x) => x.row.institute),
          ].sort((x, y) => y[1].length - x[1].length);
          if (impact.length)
            body.prepend(
              links(
                el('span', t('Essayer sans', 'Try excluding')),
                ...impact
                  .slice(0, 3)
                  .map(([name, items]) =>
                    anchor(
                      name + ' (' + items.length + t(' listes)', ' lists)'),
                      link(view, { ...pairParams, institut: name }),
                    ),
                  ),
              ),
            );
        }
        if (only && only !== 'repeated')
          body.append(p(names(rows.get(only).results.map((s) => s.id))));
      } else body.append(summaries(stats, t('Premier tour', 'First round')));
      body.append(
        p(
          t(
            'Chaque enquête compte une fois. « Variable » indique que le classement change selon les listes, égalités comprises. Si un écart manque, le résultat de l’enquête reste inconnu.',
            'Each poll counts once. Mixed means its lists disagree, including ties. Any missing gap makes the poll inconclusive.',
          ),
        ),
        links(
          ...['robustesse', 'ecarts', 'alertes']
            .filter((id) => id !== view)
            .map((id) =>
              anchor(
                nav.find((x) => x.dataset.ra === id).textContent,
                pairLink(id),
              ),
            ),
        ),
      );
      if (stats.items.length)
        body.append(
          p(
            t(
              'Un point par liste mesurable. Ouvrez la ligne pour voir les scores et les sources.',
              'One dot per measurable list. Expand a row for scores and sources.',
            ),
          ),
        );
      const size = stats.items.length
        ? scale(stats.items.map((x) => x.gap))
        : 1;
      if (stats.items.length) body.lastChild.classList.add('ra-pair-key');
      list(
        stats.surveys,
        (study) => {
          const gaps = study.tests.map((x) => x.gap);
          const detail = more(
            poll(study.tests[0].row) +
              ' · ' +
              gaps.length +
              ' ' +
              t('hyp.', 'lists') +
              ' · ' +
              (study.status === 'mixed'
                ? t('Variable', 'Mixed')
                : study.status === 'unknown'
                  ? t('Inconnu', 'Unknown')
                  : label(gaps[0])),
            ...study.tests.map(({ row, gap }) =>
              box(
                'ra-item',
                el(
                  'strong',
                  label(gap) +
                    ' · ' +
                    person(a) +
                    ' ' +
                    score(scoreOf(row, a)) +
                    ' / ' +
                    person(b) +
                    ' ' +
                    score(scoreOf(row, b)),
                ),
                result(row),
              ),
            ),
          );
          if (
            unique(gaps).length > 1 &&
            study.status !== 'mixed' &&
            study.status !== 'unknown'
          )
            detail.firstChild.textContent =
              poll(study.tests[0].row) +
              ' · ' +
              gaps.length +
              ' ' +
              t('hyp.', 'lists') +
              ' · ' +
              person(gaps[0] > 0 ? a : b) +
              ' +' +
              num(Math.min(...gaps.map(Math.abs))) +
              '–' +
              num(Math.max(...gaps.map(Math.abs))) +
              ' pt';
          const summary = detail.firstChild;
          summary.className = 'ra-survey';
          summary.replaceChildren(
            el('span', summary.textContent),
            axis(gaps, size),
          );
          return detail;
        },
        16,
      );
      if (!en) {
        const { only, institut, enquete } = state;
        const filters = {
          ...(institut ? { institut } : {}),
          ...(enquete ? { enquete } : {}),
          ...(only === 'repeated'
            ? { repetee: true }
            : only
              ? { ref: only }
              : {}),
        };
        joindre(
          (view === 'face' ? 'Face-à-face' : 'Robustesse') +
            ' · ' +
            person(a) +
            ' et ' +
            person(b),
          count(stats.items.length, 'liste', 'list') +
            ' dans ' +
            count(stats.surveys.length, 'enquête', 'poll') +
            '.',
          { candidat: a, adversaire: b, jours: days, ...filters },
          stats.items.map((x) => x.row.id),
          {
            listes: stats.lists,
            enquetes: stats.studies,
            filtres: filters,
            ...(view === 'robustesse'
              ? {
                  avant: initial.studies,
                  initial: initial.items.map((x) => x.row.id),
                }
              : {}),
          },
          [
            'Chaque enquête compte une fois dans le bilan par enquête. Le classement peut varier entre ses listes.',
          ],
        );
      }
    }
    if (view === 'ecarts') {
      const waves = seriesFor(
        doc.edges,
        rows,
        new Set(first.map((r) => r.id)),
        a,
        b,
      );
      const modes = {
        closing: t('Rapprochement', 'Closing'),
        reversal: t('Inversion', 'Reversal'),
        widening: t('Écart accru', 'Widening'),
        stable: t('Stable', 'Stable'),
        tie: t('Égalité', 'Tied'),
        separation: t('Fin d’égalité', 'Tie broken'),
      };
      body.append(
        p(
          t(
            'Écart A moins B, en points. Les deux candidatures doivent avoir la même vague de référence documentée, à liste identique. La période porte sur la vague d’arrivée. Cercle vide au départ, plein à l’arrivée.',
            'A minus B in points. Both candidates must share a documented comparison on the same roster. The window applies to the later wave. Hollow dot first, solid dot last.',
          ),
        ),
      );
      const last = waves.find((w) => w.status === 'reversal');
      body.append(
        el(
          'strong',
          last
            ? t('Dernière inversion il y a ', 'Last reversal ') +
                interval(last.after.end, data.asOf) +
                t(' jours', ' days ago')
            : t(
                'Aucune inversion documentée dans la sélection.',
                'No documented reversal in this selection.',
              ),
        ),
      );
      const size = scale(waves.flatMap((w) => [w.from, w.to]));
      list(waves, (w) => {
        const siblings = waves.filter((x) => x.after.survey === w.after.survey);
        const disagree =
          unique(siblings.map((x) => Math.sign(x.to))).length > 1;
        return box(
          'ra-item',
          el('strong', poll(w.after) + ' · ' + modes[w.status]),
          axis([w.from, w.to], size),
          p(signed(w.from) + ' → ' + signed(w.to) + ' · ' + label(w.to)),
          ...(disagree
            ? [
                p(
                  t(
                    'Le classement varie dans cette enquête.',
                    'Order varies within this poll.',
                  ),
                ),
              ]
            : []),
          result(w.before),
          result(w.after),
        );
      });
      body.append(
        links(
          anchor(
            t('Comparer tous les tests', 'Compare all tests'),
            link('face', pairParams),
          ),
          anchor(
            t('Tester la robustesse', 'Test robustness'),
            link('robustesse', pairParams),
          ),
        ),
      );
      if (!en)
        joindre(
          'Évolution des écarts · ' + person(a) + ' et ' + person(b),
          count(
            waves.length,
            'comparaison documentée',
            'comparison',
            'comparaisons documentées',
          ) + '.',
          { candidat: a, adversaire: b, jours: days },
          waves.flatMap((w) => [w.after.id, w.before.id]),
          {
            comparaisons: waves.map((w) => ({
              avant: w.before.id,
              apres: w.after.id,
              de: w.from,
              a: w.to,
              etat: w.status,
            })),
          },
          [
            'Un écart est calculé dans une même liste. Seules les séries documentées sont rapprochées.',
          ],
        );
    }
    if (view === 'instituts') {
      const sets = instituteGroups(first);
      if (
        !sets.length &&
        !edited &&
        ['liste', 'gauche', 'droite'].some((id) => q.get(id))
      )
        invalid = true;
      body.append(
        p(
          sets.length +
            t(
              ' listes de candidatures identiques testées par plusieurs instituts. Les dates, les bases et les formulations peuvent différer. Les écarts ne mesurent pas un biais d’institut.',
              ' identical candidate rosters tested by multiple pollsters. Dates, bases and wording may differ. Differences do not measure pollster bias.',
            ),
        ),
      );
      if (sets.length) {
        const ref = select(
          'liste',
          t('Liste de référence', 'Reference list'),
          sets.map((rs, i) => [
            rs[0].id,
            i +
              1 +
              ' · ' +
              unique(rs.map((r) => r.institute)).join(' / ') +
              ' · ' +
              rs[0].title,
          ]),
        );
        const set = sets.find((rs) => rs[0].id === ref);
        const picks = (rs) => rs.map((r) => [r.id, poll(r)]);
        const left = rows.get(
          select('gauche', t('Enquête A', 'Poll A'), picks(set)),
        );
        const right = rows.get(
          select(
            'droite',
            t('Enquête B', 'Poll B'),
            picks(set.filter((r) => r.institute !== left.institute)),
          ),
        );
        const notes = (r, letter) => {
          const m = methods.get(r.id);
          const card = box(
            'ra-item',
            el('h3', letter + ' · ' + r.institute),
            p(date(r.start) + ' → ' + date(r.end)),
            p(t('Publication le ', 'Published ') + date(r.published)),
            p(
              t('Échantillon total ', 'Total sample ') +
                num(m.sample) +
                t(' · base utile ', ' · effective base ') +
                num(r.sample),
            ),
            p(m.method),
            p(m.population),
            p(m.base),
            p(m.wording),
            result(r),
            anchor(t('Notice', 'Filing'), r.notice),
          );
          if (m.original) {
            const source = more(
              'Original (FR)',
              ...Object.values(m.original).map(p),
            );
            source.lang = 'fr';
            card.append(source);
          }
          return card;
        };
        body.append(
          el(
            'h3',
            left.institute +
              ' / ' +
              right.institute +
              ' · ' +
              interval(left.end, right.end) +
              t(' j entre les fins de terrain', ' days between fieldwork ends'),
          ),
          table(
            [t('Candidature', 'Candidate'), 'A', 'B', 'B − A'],
            left.results.map((s) => {
              const v = scoreOf(right, s.id);
              return [
                person(s.id),
                score(s),
                score(v),
                s.value == null || v.value == null
                  ? 'n.d.'
                  : signed(points(s.value, v.value)),
              ];
            }),
          ),
          box('ra-halves', notes(left, 'A'), notes(right, 'B')),
        );
        const [x, y] = left.results.filter((s) => s.id !== combined);
        const canonical = first.find((r) => roster(r) === roster(left));
        body.append(
          anchor(
            t('Tester cette liste', 'Test this roster'),
            link('robustesse', {
              a: x.id,
              b: y.id,
              jours: days,
              only: canonical.id,
            }),
          ),
        );
      }
    }
    if (view === 'origine') {
      const round = select('tour', t('Tour', 'Round'), [
        ['premier', t('Premier tour', 'First round')],
        ['second', t('Second tour', 'Run-off')],
      ]);
      const form = el('form'),
        input = el('input'),
        label = el(
          'label',
          t('Chiffres ou extrait', 'Figures or excerpt'),
          'rs-pick',
        );
      input.type = 'search';
      input.maxLength = 500;
      input.autocomplete = 'off';
      input.required = true;
      input.placeholder = 'Lisnard 23 %, Mélenchon 21 %';
      input.id = 'ra-extrait';
      const submit = el('button', t('Rechercher', 'Search'));
      submit.type = 'submit';
      const alert = el('p');
      alert.setAttribute('role', 'alert');
      label.append(input);
      form.append(label, submit);
      controls.append(form);
      const filters = (q.get('scores') ?? '').split(';').map((part) => {
        const match = /^(?:([a-z-]+)=)?(\d{1,3}(?:\.\d{1,2})?)$/.exec(part);
        return match &&
          (!match[1] || (idSet.has(match[1]) && match[1] !== combined)) &&
          +match[2] <= 100
          ? { id: match[1] ?? '', value: +match[2] }
          : null;
      });
      const serialize = (items) =>
        items.map((f) => (f.id ? f.id + '=' : '') + f.value).join(';');
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const f = parseScores(input.value, data.people);
        if (!f) {
          alert.textContent = t(
            'Indiquez de 1 à 8 scores exacts, seuls ou associés chacun à un nom reconnu. Séparez-les par des espaces ou des points-virgules.',
            'Enter 1 to 8 exact scores, alone or each with a recognised name. Separate with spaces or semicolons.',
          );
          input.focus();
          return;
        }
        go({ scores: serialize(f) }, 'extrait');
      });
      body.append(
        alert,
        p(
          t(
            'Collez une courte phrase ou des scores. L’extrait reste ici. Seuls les noms et valeurs reconnus servent de filtres et figurent dans le lien. Vérifiez-les avant de citer une source.',
            'Paste a short sentence or scores. The excerpt stays on this device. Only identified names and values are used and shared in the link. Check them before citing.',
          ),
        ),
        links(
          anchor(
            'Lisnard 23 %, Mélenchon 21 %',
            link(view, { scores: 'lisnard=23;melenchon=21' }),
          ),
          anchor('18,5 % / 19 %', link(view, { scores: '18.5;19' })),
        ),
      );
      if (filters.every(Boolean) && filters.length <= 8) {
        state.scores = serialize(filters);
        const description = filters
          .map((f) => (f.id ? person(f.id) + ' ' : '') + pct(f.value))
          .join(' / ');
        input.value = description;
        const hits = recent.filter(
          (r) => r.round === round && matchesScores(r, filters),
        );
        body.append(
          el('h3', description),
          p(
            count(
              hits.length,
              'correspondance',
              'match',
              'correspondances',
              'matches',
            ) +
              ' · ' +
              count(
                unique(hits.map((r) => r.survey)).length,
                'enquête',
                'poll',
              ) +
              t(
                '. Une concordance numérique ne prouve pas l’origine d’une citation.',
                '. Matching numbers alone cannot prove attribution.',
              ),
          ),
        );
        list(
          hits,
          (row) => {
            const others = byStudy
              .get(row.survey)
              .filter((r) => r.id !== row.id && r.round === round);
            const note = methods.get(row.id);
            return box(
              'ra-item',
              result(row, true),
              p(
                date(row.start) +
                  ' → ' +
                  date(row.end) +
                  ' · ' +
                  t('publié le ', 'published ') +
                  date(row.published) +
                  ' · ' +
                  t('base utile ', 'effective base ') +
                  num(row.sample),
              ),
              p(note.base),
              p(note.wording),
              ...(others.length
                ? [
                    more(
                      t(
                        'Autres hypothèses du même tour',
                        'Other scenarios for the same round',
                      ) +
                        ' (' +
                        others.length +
                        ')',
                      ...others.map((r) => result(r, true)),
                    ),
                  ]
                : []),
            );
          },
          5,
        );
      }
    }
    if (view === 'questions') {
      const kinds = {
        isoler: t('Retrait isolé', 'Isolated withdrawal'),
        retrait: t('Candidature retirée', 'Withdrawn candidate'),
        duel: t('Duel manquant', 'Missing run-off'),
        inversion: t('Inversion à confirmer', 'Unconfirmed reversal'),
      };
      const kind = select('type', t('Question', 'Question'), [
        ['', t('Toutes', 'All')],
        ...Object.entries(kinds),
      ]);
      const issues = doc.questions[days].filter(
        (v) => !kind || v.kind === kind,
      );
      body.append(
        p(
          t(
            'Classées par nombre d’enquêtes concernées, puis par nombre de listes. Ces questions décrivent les limites du corpus pour la période choisie.',
            'Ranked by number of polls, then by number of lists. These questions describe coverage gaps for this period.',
          ),
        ),
      );
      list(issues, (v) => {
        const who = names(v.people);
        const text = {
          isoler: t(
            'Que donnerait le seul retrait de ' +
              who +
              ' ? Plusieurs noms changent entre les listes et le duo de tête change aussi. La variante isolée manque dans ces enquêtes.',
            'What if only ' +
              who +
              ' were removed? Multiple names and the top two change together. These polls lack the isolated variant.',
          ),
          retrait: t(
            'Ces listes avec ' +
              who +
              ' précèdent le retrait. Qui les a retestées depuis sans cette candidature ?',
            'These lists including ' +
              who +
              ' predate the withdrawal. Who has tested them since without this candidate?',
          ),
          duel: t(
            'Le duo ' +
              who +
              ' arrive en tête. Aucun second tour entre ces deux personnes dans la période.',
            'The top two are ' +
              who +
              '. No run-off between them in the window.',
          ),
          inversion: t(
            'Un seul institut documente le passage de ' +
              person(v.people[0]) +
              ' devant ' +
              person(v.people[1]) +
              ' sur cette liste. Le mouvement se reproduit-il ailleurs ?',
            'Only one pollster documents ' +
              person(v.people[0]) +
              ' overtaking ' +
              person(v.people[1]) +
              ' on this list. Will another confirm it?',
          ),
        };
        return box(
          'ra-item',
          el(
            'strong',
            kinds[v.kind] + ' · ' + count(v.surveys, 'enquête', 'poll'),
          ),
          p(text[v.kind]),
          ...(v.source
            ? [
                anchor(
                  t('Retrait du ', 'Withdrawal on ') + date(v.date),
                  v.source,
                ),
              ]
            : []),
          proof(v.rows),
          ...(v.people.length === 2
            ? [
                anchor(
                  t('Surveiller ce duo', 'Monitor this pair'),
                  link('alertes', {
                    a: v.people[0],
                    b: v.people[1],
                    regle: v.kind === 'duel' ? 'duel' : 'lead',
                    jours: days,
                  }),
                ),
              ]
            : []),
        );
      });
    }
    if (view === 'lecture') {
      const id = select(
        'enquete',
        t('Enquête · fin de terrain', 'Poll · fieldwork end'),
        doc.readings.map((s) => [
          s.id,
          poll(rows.get(s.rows[0])) +
            ' · ' +
            count(s.rows.length, 'test', 'test'),
        ]),
      );
      const s = doc.readings.find((r) => r.id === id);
      const report = box('ra-reading');
      const add = (no, text, ...nodes) =>
        report.append(box('ra-item', el('h3', no + '. ' + text), ...nodes));
      const duos = (arr) => arr.map(duo).join(' · ');
      const firstRow = rows.get(s.rows[0]);
      report.append(
        el(
          'strong',
          poll(firstRow) +
            ' · ' +
            t('publié le ', 'published ') +
            date(firstRow.published),
        ),
      );
      add(
        1,
        t('Qu’apprend-on ?', 'What did the poll find?'),
        p(
          count(
            s.lists,
            'liste de premier tour',
            'first-round list',
            'listes de premier tour',
          ) +
            ' · ' +
            count(s.runoffs, 'duel testé', 'tested run-off', 'duels testés'),
        ),
        p(
          s.pairs.length
            ? t('Duos de tête identifiables · ', 'Known top two · ') +
                duos(s.pairs)
            : t('Aucun duo de tête établi.', 'No established top two.'),
        ),
        ...s.rows
          .map((id) => rows.get(id))
          .filter((r) => r.round === 'premier')
          .map((r) => {
            const top = r.results.filter((v) => v.rank != null && v.rank <= 3);
            return box(
              'ra-result',
              anchor(r.title, r.source),
              p(
                top.length
                  ? top.map((v) => person(v.id) + ' ' + score(v)).join(' · ')
                  : t('Classement incomplet', 'Incomplete ranking'),
              ),
            );
          }),
        proof(s.rows),
      );
      add(
        2,
        t('Qu’est-ce qui a changé ?', 'What changed?'),
        ...(s.comparisons.length
          ? s.comparisons.map((e) => {
              const before = rows.get(e.before),
                after = rows.get(e.after);
              return box(
                'ra-result',
                anchor(date(before.end), before.source),
                ' → ',
                anchor(after.title, after.source),
                p(
                  e.people
                    .map(
                      (id) =>
                        person(id) +
                        ' ' +
                        signed(
                          points(
                            scoreOf(before, id).value,
                            scoreOf(after, id).value,
                          ),
                        ),
                    )
                    .join(' · '),
                ),
              );
            })
          : [
              p(
                t(
                  'Aucune comparaison documentée pour au moins deux scores sur la même liste.',
                  'No documented comparison covering two or more scores on an identical roster.',
                ),
              ),
            ]),
      );
      const top = (id) => names(path.get(id).leaders);
      add(
        3,
        t('Quand le duo de tête change-t-il ?', 'When do the top two change?'),
        ...(s.pivots.length
          ? s.pivots.map((id) => {
              const v = pairs.get(id);
              return box(
                'ra-result',
                anchor(top(v.aId) + ' → ' + top(v.bId), v.url),
                p(
                  [
                    v.removed.length ? '− ' + names(v.removed) : '',
                    v.added.length ? '+ ' + names(v.added) : '',
                  ]
                    .filter(Boolean)
                    .join(' · '),
                ),
              );
            })
          : [
              p(
                t(
                  'Aucun basculement établi entre les listes comparables de cette enquête.',
                  'No established switch across comparable lists in this poll.',
                ),
              ),
            ]),
      );
      add(
        4,
        t('Qu’est-ce qui sort de l’ordinaire ?', 'What stands out?'),
        p(
          t(
            'Premiers duels publiés dans le corpus et scores des trois premiers hors de la plage de deux enquêtes antérieures au moins, à liste identique dans les 90 jours précédant le terrain.',
            'First published run-offs in this dataset and top-three scores outside the range of at least two previous polls with the same roster in the 90 days before fieldwork.',
          ),
        ),
        ...s.newPairs.map((id) => result(rows.get(id))),
        ...s.unusual.map((v) =>
          box(
            'ra-result',
            anchor(
              person(v.person) + ' ' + score(scoreOf(rows.get(v.id), v.person)),
              rows.get(v.id).source,
            ),
            p(
              t('Plage antérieure ', 'Previous range ') +
                pct(v.low) +
                ' – ' +
                pct(v.high) +
                ' · ' +
                v.surveys +
                t(' enquêtes', ' polls'),
            ),
            proof(v.prior),
          ),
        ),
        ...(!s.unusual.length && !s.newPairs.length
          ? [
              p(
                t(
                  'Aucun cas établi avec ces critères.',
                  'No result meets these criteria.',
                ),
              ),
            ]
          : []),
      );
      add(
        5,
        t('Quelles limites ?', 'What are the limits?'),
        p(
          count(s.uncertain, 'liste', 'list') +
            t(
              ' sans duo certain. Plusieurs hypothèses peuvent concerner les mêmes répondants. Une variation ne prouve ni un transfert de voix ni un effet causal.',
              ' with no clear top two. Scenarios may share respondents. A change does not establish voter transfers or causality.',
            ),
        ),
      );
      add(
        6,
        t('Que faudrait-il confirmer ?', 'What would confirm this?'),
        p(
          s.untested.length
            ? t('Tester aussi en duel · ', 'Test as a run-off · ') +
                duos(s.untested)
            : t(
                'Répéter le test à candidatures et méthode constantes.',
                'Repeat the test with unchanged names and method.',
              ),
        ),
        ...(s.toRepeat.length
          ? [
              p(
                t(
                  'Listes sans comparaison documentée pour ce suivi',
                  'Lists without a documented comparison for this tracking',
                ),
              ),
              proof(s.toRepeat),
            ]
          : []),
      );
      const evidence = unique([
        ...s.rows,
        ...s.unusual.flatMap((v) => v.prior),
        ...s.comparisons.map((e) => e.before),
      ]).map((id) => rows.get(id));
      body.append(
        report,
        links(
          button(t('Télécharger la note', 'Download briefing'), () =>
            download(
              report.innerText +
                '\n\n' +
                evidence.map((r) => title(r) + '\n' + r.source).join('\n') +
                '\n' +
                location.href,
              'text/plain;charset=utf-8',
              'polradar-' + id + '.txt',
            ),
          ),
          button(t('Exporter en JSON', 'Export JSON'), () =>
            download(
              JSON.stringify(
                {
                  sourceCommit: doc.sourceCommit,
                  asOf: doc.asOf,
                  reading: s,
                  evidence,
                  pivots: s.pivots.map((id) => pairs.get(id)),
                },
                null,
                2,
              ),
              'application/json',
              'polradar-' + id + '.json',
            ),
          ),
        ),
      );
      if (!en)
        joindre(
          'Lecture de l’enquête · ' + poll(firstRow),
          count(
            s.lists,
            'liste de premier tour',
            'list',
            'listes de premier tour',
          ) + '.',
          { enquete: id },
          evidence.map((r) => r.id),
          s,
          [
            'Les références de comparaison peuvent être antérieures à cette enquête.',
          ],
        );
    }
    if (view === 'solidite') {
      const kinds = {
        firm: t('Certitude du choix', 'Choice certainty'),
        turnout: t('Participation déclarée', 'Turnout intention'),
        abstention: t(
          'Abstention, blanc ou nul',
          'Abstention, blank or invalid',
        ),
        none: t('Sans intention exprimée', 'No expressed intention'),
        loyalty: t('Vote de 2022', '2022 vote'),
        preference: t('Deuxième choix', 'Second choice'),
      };
      const kind = select(
        'type',
        t('Mesure', 'Measure'),
        Object.entries(kinds),
      );
      const records = doc.strength[kind];
      const authors =
        kind === 'loyalty'
          ? doc.strength.loyaltyColumns.map((id, i) => {
              const header = el('span');
              header.append(
                el('span', person(id), 'ra-full'),
                el('span', ['JLM', 'EM', 'MLP'][i], 'ra-abbr'),
              );
              return header;
            })
          : [t('Choix certain', 'Certain'), t('Peut changer', 'Could change')];
      const candidate = t('Candidature', 'Candidate');
      if (kind === 'preference') {
        body.append(
          p(
            t(
              'Aucun tableau de deuxième intention de vote vérifié ici. Ipsos pose une autre question. Qui ferait le meilleur président ou la meilleure présidente ? Le cumul des deux premiers choix ne décrit aucun report de voix.',
              'No verified second voting choice table here. Ipsos asks a different question. Who would make the best president? Combined first and second mentions cannot establish transfers.',
            ),
          ),
        );
        if (records)
          body.append(
            el(
              'h3',
              'Ipsos · ' + date(records.start) + ' → ' + date(records.end),
            ),
            p(
              num(records.sample) +
                t(' adultes · aucune personnalité ', ' adults · none ') +
                pct(records.none),
            ),
            table(
              [
                candidate,
                t('En premier', 'First'),
                t('En premier ou deuxième', 'First or second'),
              ],
              Object.entries(records.values).map(([name, vs]) => [
                name,
                ...vs.map(pct),
              ]),
            ),
            anchor(
              t('Question et tableau · p. 152', 'Question and table · p. 152'),
              records.source,
            ),
          );
      } else if (kind === 'abstention') {
        body.append(
          p(
            t(
              'Réponses des inscrits à chaque hypothèse de premier tour. Cette base inclut aussi les personnes qui ne sont pas certaines de se déplacer.',
              'Registered voters’ answers for each first-round scenario, including those unsure about voting.',
            ),
          ),
        );
        list(
          records,
          (r) => {
            const row = rows.get(r.id);
            const labels = [
              t('Abstention', 'Abstention'),
              t('Blanc ou nul', 'Blank or invalid'),
              t('Ne se prononce pas', 'No response'),
            ];
            return box(
              'ra-item',
              el(
                'h3',
                poll(row) +
                  ' · ' +
                  num(r.sample) +
                  t(' inscrits', ' registered voters'),
              ),
              anchor(row.title, row.url),
              table(
                [t('Réponse', 'Response'), t('Inscrits', 'Registered voters')],
                labels.map((v, i) => [v, pct(r.values[i])]),
              ),
              links(
                anchor(t('Tableau', 'Table') + ' p. ' + r.page, r.source),
                briefing(row),
              ),
            );
          },
          3,
        );
      } else if (kind === 'none') {
        const available = first.filter(
          (r) => methods.get(r.id).noIntention != null,
        );
        body.append(
          p(
            t(
              'Absence de choix exprimé selon la définition de chaque enquête. L’abstention n’en découle pas.',
              'No expressed choice, as defined in each poll. This does not imply abstention.',
            ),
          ),
        );
        list(available, (row) => {
          const m = methods.get(row.id);
          const note = p(m.noIntentionNote ?? '');
          note.lang = 'fr';
          return box(
            'ra-item',
            el('strong', pct(m.noIntention)),
            result(row),
            p(m.base),
            note,
          );
        });
      } else {
        const turnout = kind === 'turnout',
          firm = kind === 'firm';
        body.append(
          p(
            turnout
              ? t(
                  'Probabilité déclarée d’aller voter, de 0 à 10, auprès des inscrits. La note 10 exprime une certitude de participer. Les autres réponses ne sont pas un taux d’abstention.',
                  'Self-reported likelihood of voting from 0 to 10 among registered voters. 10 means certain to vote. The remaining responses cannot be counted as abstention.',
                )
              : firm
                ? t(
                    'Parmi les personnes ayant exprimé ce choix, quelle part est certaine de le maintenir ? La base de la liste complète ne donne pas les effectifs par candidature.',
                    'Of those expressing each choice, how many are certain to stick with it? Full-list bases are not subgroup sizes.',
                  )
                : t(
                    'Chaque colonne correspond à un vote déclaré au premier tour de 2022. Les lignes présentent les choix publiés pour 2027 parmi les inscrits certains de voter qui ont exprimé une intention. Effectifs des colonnes indisponibles ici. Une case n.d. ne vaut pas zéro.',
                    'Each column is a reported first-round vote in 2022. Rows show published 2027 choices among registered voters certain to vote and expressing a choice. Column sizes unavailable here. An unavailable figure is not zero.',
                  ),
          ),
        );
        list(
          records,
          (r) => {
            const row = rows.get(r.id);
            const tab = turnout
              ? table(
                  [t('Note', 'Score'), t('Inscrits', 'Registered voters')],
                  r.values.map((n, i) => [
                    doc.strength.turnoutColumns[i],
                    pct(n),
                  ]),
                )
              : table(
                  [
                    candidate,
                    ...authors.map((h) =>
                      typeof h === 'string' ? h : h.cloneNode(true),
                    ),
                  ],
                  [
                    ...(r.total
                      ? [[t('Ensemble', 'Overall'), ...r.total.map(pct)]]
                      : []),
                    ...Object.entries(r.values).map(([id, vs]) => [
                      person(id),
                      ...vs.map(pct),
                    ]),
                  ],
                );
            return box(
              'ra-item',
              el(
                'h3',
                poll(row) +
                  ' · ' +
                  num(r.sample) +
                  (turnout
                    ? t(' inscrits', ' registered voters')
                    : t(' pour toute la liste', ' for the full list')),
              ),
              ...(!turnout ? [anchor(row.title, row.url)] : []),
              ...(kind === 'loyalty'
                ? [
                    el(
                      'p',
                      doc.strength.loyaltyColumns
                        .map(
                          (id, i) =>
                            ['JLM', 'EM', 'MLP'][i] + ' · ' + person(id),
                        )
                        .join(' / '),
                      'ra-abbr',
                    ),
                  ]
                : []),
              tab,
              links(
                anchor(t('Tableau', 'Table') + ' p. ' + r.page, r.source),
                briefing(row),
              ),
            );
          },
          3,
        );
      }
    }
    if (view === 'alertes') {
      const raw = { kind: ruleKind, days, a, b };
      if (ruleKind === 'lead')
        raw.minimum = select(
          'minimum',
          t('Instituts distincts', 'Distinct pollsters'),
          [2, 3, 4].map((n) => [n, '≥ ' + n]),
        );
      if (ruleKind === 'gap')
        raw.threshold = select(
          'threshold',
          t('Strictement inférieur à', 'Strictly below'),
          [0.5, 1, 2, 3, 5].map((n) => [n, num(n) + ' pt']),
          1,
        );
      if (ruleKind === 'claim')
        raw.frequency = select(
          'frequency',
          t('Dans les deux premiers', 'In the top two'),
          Object.entries(frequencies),
        );
      const rule = alertRule(raw, idSet);
      const lead = !en && ruleKind === 'lead';
      let arret = doc.asOf;
      if (lead) {
        const dateField = el('input');
        dateField.type = 'date';
        dateField.id = 'ra-date';
        dateField.max = arret;
        dateField.value = q.get('date') || arret;
        const wrap = el('label', 'Publications au', 'rs-pick');
        wrap.append(dateField);
        controls.append(wrap);
        dateField.addEventListener('change', () => {
          if (state.depuis > dateField.value) delete state.depuis;
          go({ date: dateField.value }, 'date');
        });
        if (!dateField.value || !dateField.validity.valid) {
          body.append(
            p(
              'Date de rejeu indisponible. Choisissez une date au plus tard le ' +
                date(arret) +
                '.',
            ),
          );
          return;
        }
        arret = dateField.value;
        if (q.has('date')) state.date = arret;
      }
      const history = evaluateRule(
        { ...data, asOf: arret },
        rule,
        path,
        lead ? methods : undefined,
      );
      const { status, actuel } = history;
      const depuis = en ? '' : q.get('depuis') || '';
      if (depuis) {
        const day = new Date(depuis + 'T00:00:00Z');
        if (
          !/^\d{4}-\d{2}-\d{2}$/.test(depuis) ||
          !Number.isFinite(day.getTime()) ||
          day.toISOString().slice(0, 10) !== depuis ||
          depuis > arret
        )
          invalid = true;
        else state.depuis = depuis;
      }
      // La borne du lien MCP filtre les événements, jamais les vagues du calcul.
      const events = (
        en ? history.events : leadTimeline(history.events, rows)
      ).filter((e) => e.date >= depuis);
      const replay = arret !== doc.asOf;
      const selected = saved.find((r) => ruleURL(r.rule) === ruleURL(rule));
      const message = el('p');
      message.setAttribute('role', 'status');
      function persist(items) {
        try {
          if (items.length > 16) {
            message.textContent = t(
              'Limite de 16 alertes atteinte.',
              'Limit of 16 alerts reached.',
            );
            return;
          }
          localStorage.setItem(
            key,
            JSON.stringify(items.map(({ rule, seen }) => ({ rule, seen }))),
          );
        } catch {
          message.textContent = t(
            'Enregistrement local indisponible.',
            'Local storage unavailable.',
          );
          return;
        }
        render('regle');
      }
      const stamp = alertStamp(history, rows);
      if (actuel) showLead(actuel, events, depuis);
      const without = saved.filter((r) => r !== selected);
      body.append(
        ...(lead
          ? []
          : [
              el('h3', description(rule)),
              p(
                statuses[status] +
                  ' · ' +
                  t('Vérification au ', 'Checked as of ') +
                  date(doc.asOf),
              ),
            ]),
        p(
          t(
            'Contrôle à l’ouverture des analyses, dans ce navigateur uniquement. Aucun envoi en arrière-plan. Les agents peuvent interroger la même règle par MCP.',
            'Checked when opening analysis in this browser only. No background notifications. Agents can query the same rule via MCP.',
          ),
        ),
        links(
          ...(replay
            ? [anchor('Revenir à la dernière édition', ruleURL(rule))]
            : !selected || selected.seen !== stamp
              ? [
                  button(
                    selected
                      ? t('Marquer comme lu', 'Mark as read')
                      : t('Suivre cette règle', 'Save this rule'),
                    () => persist([...without, { rule, seen: stamp }]),
                  ),
                ]
              : []),
          ...(selected && !replay
            ? [
                button(t('Supprimer l’alerte', 'Remove alert'), () =>
                  persist(without),
                ),
              ]
            : []),
        ),
        message,
      );
      if (saved.length)
        body.append(
          el('h3', t('Alertes enregistrées', 'Saved alerts')),
          ...saved.map((item) =>
            links(
              anchor(
                (item.seen === item.stamp
                  ? ''
                  : t('Modifiée · ', 'Updated · ')) + description(item.rule),
                ruleURL(item.rule),
              ),
              el(
                'strong',
                item.actuel ? leadLabels[item.actuel] : statuses[item.status],
              ),
            ),
          ),
        );
      body.append(
        el(
          'h3',
          t('Historique des déclenchements', 'Trigger history') +
            ' · ' +
            events.length,
        ),
        p(
          lead
            ? 'Chaque date signale que le seuil a été atteint sur une même liste. Les questions et les bases peuvent différer, et les vagues suivantes inverser l’ordre.'
            : rule.kind === 'duel'
              ? t(
                  'Première publication dans tout le corpus, quelle que soit la période.',
                  'First publication in the entire dataset, regardless of window.',
                )
              : t(
                  'Rejeu à chaque publication, sur les terrains de la période glissante connue ce jour-là.',
                  'Replayed on publication days using fieldwork in the rolling window known that day.',
                ),
        ),
      );
      if (state.depuis) {
        const full = { ...state };
        delete full.depuis;
        body.append(
          links(
            el('span', 'Depuis le ' + date(state.depuis) + ' inclus'),
            anchor('Voir tout l’historique', link('alertes', full)),
          ),
        );
      }
      list(
        events,
        (e) => box('ra-item', el('strong', date(e.date)), proof(e.rows)),
        5,
      );
      if (!en) {
        const args = {
          regle: rule.kind,
          jours: rule.days,
          ...(rule.a ? { candidat: rule.a } : {}),
          ...(rule.b ? { adversaire: rule.b } : {}),
          ...(depuis ? { depuis } : {}),
          ...(lead ? { date: arret, minimum: rule.minimum } : {}),
          ...(rule.frequency ? { frequence: rule.frequency } : {}),
          ...(rule.threshold ? { seuil: rule.threshold } : {}),
        };
        const latest =
          actuel?.groupes.flatMap((g) =>
            g.instituts.flatMap((i) => i.preuves.map((r) => r.id)),
          ) ?? [];
        const currentRows =
          ruleKind === 'claim'
            ? first.filter((r) => scoreOf(r, a)).map((r) => r.id)
            : [];
        joindre(
          description(rule),
          count(events.length, 'déclenchement', 'event') +
            (actuel
              ? ' dans le journal. Situation au ' +
                date(arret) +
                ' · ' +
                leadLabels[actuel.etat] +
                '.'
              : '.'),
          args,
          [...latest, ...currentRows, ...events.flatMap((e) => e.rows)],
          {
            regle: rule,
            historique: events,
            actuel,
            etatHistorique: status,
            depuis,
          },
          [
            'Les déclenchements sont datés de leur publication. Ils peuvent précéder la fenêtre des dernières vagues.',
            ...(depuis
              ? [
                  'Journal limité aux publications depuis le ' +
                    date(depuis) +
                    ' inclus.',
                ]
              : []),
          ],
          arret,
        );
      }
    }
    if (!en) {
      if (edited && !invalid && ['instituts', 'robustesse'].includes(view)) {
        const resolved = '#' + new URLSearchParams(state);
        if (resolved !== location.hash)
          history.replaceState(null, '', resolved);
      }
      $('error').hidden = !invalid;
      if (invalid) {
        $('error').textContent =
          'Sélection introuvable dans cette édition. Vérifiez les paramètres avant de relancer l’analyse.';
        body.replaceChildren();
      }
      const fields = [...controls.querySelectorAll('select, input[type=date]')];
      if (!invalid && fields.length >= 3 && small.matches) {
        const panel = el('details', '', 'ra-settings');
        const label = fields
          .map(
            (node) =>
              node.selectedOptions?.[0]?.textContent ?? date(node.value),
          )
          .join(' · ');
        const recap = el('summary', 'Modifier · ' + label);
        const picks = box('ra-fields', ...controls.children);
        controls.append(heading);
        panel.append(recap, picks);
        panel.open = Boolean(focus && focus !== 'heading');
        controls.append(panel);
      }
    }
    const short =
      body.querySelector('h3,strong,p:not(:empty)')?.textContent ?? '';
    notify(heading.textContent + ' · ' + short);
    if (focus)
      ($(focus) ?? heading).focus({ preventScroll: focus !== 'heading' });
  }
  const small = matchMedia('(max-width: 46rem)');
  const menu = $('menu');
  const menuLayout = () => {
    menu.open = !small.matches;
  };
  menuLayout();
  small.addEventListener('change', menuLayout);
  render();
  $('static').hidden = true;
  for (const node of [controls, body, menu]) node.hidden = false;
  window.addEventListener('hashchange', () => {
    menuLayout();
    render('heading');
    if (small.matches) menu.scrollIntoView({ block: 'start' });
  });
  window.addEventListener('storage', (e) => {
    if (e.key === key) render();
  });
}
start().catch(() => {
  $('error').hidden = false;
  $('error').textContent = t(
    'Analyses interactives indisponibles. Sélection non restaurée. Rechargez la page pour retrouver la même édition.',
    'Interactive analysis unavailable. Reload to retrieve a matching edition. The initial comparison is still available.',
  );
});
