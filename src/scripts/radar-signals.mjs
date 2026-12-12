import { el, anchor, publicData } from './ui';
import { scoreOf, combined } from '../lib/radar/exploration.mjs';
import {
  windows,
  types,
  symbols,
  periodStart,
  dateLabel,
  cellText,
  selectRows,
  qualificationMap,
  pairedPositions,
  comparableWaves,
  directions,
  blindSpots,
  sign,
} from '../lib/radar/signal-model.mjs';

const root = document.querySelector('#radar-signals');
const get = (id) => document.getElementById('rs-' + id);
const output = get('content'),
  filters = get('filters'),
  message = get('alert');
const dates = new Intl.DateTimeFormat('fr-FR', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'Europe/Paris',
});
const day = (d) => dates.format(new Date(d + 'T12:00:00Z'));
const pct = (x) =>
  x.value != null
    ? x.value.toLocaleString('fr-FR') + ' %'
    : x.below != null
      ? '< ' + x.below + ' %'
      : 'score non publié';
const rank = (s) =>
  s.rank === 1
    ? '1er'
    : s.rank
      ? s.rank + 'e'
      : s.topTwo === false
        ? 'hors des deux premiers'
        : 'rang indéterminé';
const plural = (n, one, many = one + 's') => n + ' ' + (n > 1 ? many : one);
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
        'Voir la suite (' + i + ' sur ' + items.length + ')',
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
    const params = new URLSearchParams(location.hash.slice(1, 1500));
    const field = (k, fallback = '') => params.get(k) || fallback;
    const vue = field('vue', 'carte'),
      jours = Number(field('jours', vue === 'journal' ? '7' : '30'));
    const candidat = field('candidat'),
      signal = field('signal'),
      enquete = field('enquete');
    const base = field('base', vue === 'carte' ? 'end' : 'published');
    const type = field('type');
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
      jours,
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
        url({ ...state, [key]: node.value, enquete: '', signal: '' }),
      );
      render(node.id);
    };
    filters.append(block('label', 'rs-pick', el('span', label), node));
  }
  const candidate = (all = true) =>
    pick(
      'candidat',
      'Candidature',
      all ? [['', 'Toutes'], ...options] : options,
      state.candidat,
    );
  const view = (label, vue, opts = {}) =>
    anchor(label, url({ vue, jours: state.jours, ...opts }));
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
          ? 'Égalité à la deuxième place.'
          : score.value === null
            ? 'Aucun score exact publié pour ce nom.'
            : 'Un score manquant ou borné empêche de trancher.';
      li.append(el('span', reason));
    }
    if (!score && row.round === 'second')
      li.append(
        el('b', row.results.map((s) => name(s.id) + ' ' + pct(s)).join(' · ')),
      );
    const base =
      row.sample == null
        ? 'base utile inconnue'
        : plural(row.sample, 'répondant');
    li.append(
      el(
        'small',
        'Terrain du ' +
          day(row.start) +
          ' au ' +
          day(row.end) +
          ' · publié le ' +
          day(row.published) +
          ' · ' +
          base,
      ),
      links(
        anchor('Tableau source', row.source),
        anchor('Notice', row.notice),
        anchor('Fiche du sondage', row.url),
      ),
    );
    return li;
  }
  const proofs = (observations, id) =>
    block('ul', 'rs-proofs', ...observations.map((r) => proof(r, id)));
  function displayMap(selected) {
    pick(
      'base',
      'Date retenue',
      [
        ['end', 'Fin de terrain'],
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
      'Carte des qualifications',
      plural(surveys.length, 'enquête') +
        ' · ' +
        plural(
          surveys.reduce((s, r) => s + r.rows.length, 0),
          'liste',
        ) +
        ' au premier tour. Chaque case compte les présences dans les deux premiers sur les listes qui testent le nom.',
    );
    if (!shown.length) {
      output.append(text('Aucune candidature testée pour ces critères.'));
      return;
    }
    if (state.candidat) {
      const l = shown[0];
      output.append(
        text(
          l.name +
            ' figure parmi les deux premiers sur au moins une liste dans ' +
            l.qualified +
            ' des ' +
            plural(l.tests, 'enquête') +
            ' qui testent ce nom.',
        ),
      );
    }
    const key = block('div', 'rb-key');
    for (const [k, v] of Object.entries(symbols))
      key.append(block('span', '', el('i', undefined, 'rb-' + k), v));
    output.append(key);
    const inspector = block('aside', 'rs-inspector');
    inspector.tabIndex = -1;
    inspector.hidden = true;
    const box = block('div', 'rs-scroll');
    box.tabIndex = 0;
    box.setAttribute('role', 'region');
    box.setAttribute(
      'aria-label',
      'Matrice des enquêtes, défilement horizontal',
    );
    const table = el('table', undefined, 'rs-map');
    table.createCaption().className = 'rb-sr';
    table.caption.textContent =
      'Nombre de listes dans les deux premiers par candidature et par enquête';
    const head = table.createTHead().insertRow();
    head.append(el('th', 'Candidature'));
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
      const close = el('button', 'Fermer');
      close.type = 'button';
      close.onclick = () => {
        inspector.hidden = true;
        button.setAttribute('aria-pressed', 'false');
        button.focus();
        history.replaceState(null, '', url({ ...state, enquete: '' }));
      };
      const detailLink = anchor(
        'Lien de cette case',
        url({ ...state, enquete: s.id, candidat: l.id }),
      );
      history.replaceState(null, '', detailLink.getAttribute('href'));
      inspector.replaceChildren(
        links(el('h3', l.name + ' · ' + s.institute), close),
        text(
          c.yes +
            ' dans les deux premiers, ' +
            c.no +
            ' hors des deux premiers, ' +
            c.unresolved +
            (c.unresolved > 1
              ? ' classements indéterminés.'
              : ' classement indéterminé.'),
        ),
        proofs(
          s.rows.filter((r) => scoreOf(r, l.id)),
          l.id,
        ),
        links(
          detailLink,
          view('Comparer les candidatures', 'conditions', { candidat: l.id }),
          anchor(
            'Son classement',
            '/radar/explorer/#vue=classement&candidat=' + l.id,
          ),
        ),
      );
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
          td.append(el('span', '·', 'rb-cell rb-absent'));
          td.setAttribute('aria-label', 'Non testé');
          continue;
        }
        const b = el('button', cellText(c), 'rb-cell rb-' + c.status);
        b.type = 'button';
        b.setAttribute(
          'aria-label',
          [
            l.name,
            s.institute,
            day(s[state.base]),
            symbols[c.status],
            c.yes + ' sur ' + c.total,
            c.unresolved + ' indécis',
          ].join(' · '),
        );
        b.setAttribute('aria-pressed', 'false');
        b.onclick = () => inspect(s, l, c, b, true);
        if (state.enquete === s.id && state.candidat === l.id)
          target = () => inspect(s, l, c, b, false);
        td.append(b);
      }
    }
    box.append(table);
    output.append(
      box,
      text(
        'Ouvrez une case pour les scores et les sources. Un astérisque indique au moins une liste indécise parmi des résultats déjà contrastés.',
      ),
      inspector,
    );
    if (target) target();
    else if (state.enquete)
      alert('Cette case ne figure pas dans la période sélectionnée.');
  }
  function journal(flipOnly) {
    candidate();
    const relevant = flipOnly
      ? ['entree', 'sortie', 'ordre']
      : Object.keys(types);
    pick(
      'type',
      'Signal',
      [['', 'Tous'], ...relevant.map((k) => [k, types[k]])],
      state.type,
    );
    const dayStart = periodStart(asOf, state.jours);
    const events = feed.signals.filter(
      (e) =>
        relevant.includes(e.kind) &&
        e.date >= dayStart &&
        (!state.type || state.type === e.kind) &&
        (!state.candidat || e.people.includes(state.candidat)),
    );
    const target = entries.get(state.signal);
    header(
      flipOnly ? 'Basculements entre vagues' : 'Journal des signaux',
      plural(events.length, 'signal', 'signaux') +
        ' du ' +
        day(dayStart) +
        ' au ' +
        day(asOf) +
        ' par date de publication.' +
        (flipOnly
          ? ' Seules les vagues comparables d’un même institut sont rapprochées.'
          : ''),
    );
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
        el('summary', 'Scores et sources'),
        proofs(
          e.rows.map((id) => rows.get(id)),
          e.people.length === 1 ? e.people[0] : '',
        ),
      );
      details.open = target?.id === e.id;
      const nav = links(
        anchor(
          e.kind === 'liste'
            ? 'Comparer les listes'
            : e.kind === 'duel'
              ? 'Voir le duel'
              : 'Lire la série',
          e.link,
        ),
        view('Lien du signal', 'journal', { signal: e.id }),
      );
      if (e.kind === 'liste')
        nav.append(
          view('Toutes ses comparaisons', 'conditions', {
            candidat: e.people[0],
          }),
        );
      item.append(details, nav);
      return item;
    }
    if (target) {
      if (target.date < dayStart)
        output.append(text('Ce signal est antérieur à la période affichée.'));
      output.append(article(target), view('Retour au journal', 'journal'));
      return;
    }
    if (!events.length) {
      output.append(
        text(
          'Aucun signal de ce type sur la période. Les jours sans publication comparable restent vides.',
        ),
      );
      if (state.jours < 90)
        output.append(
          anchor('Étendre à 90 jours', url({ ...state, jours: 90 })),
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
      name(id) + ' selon les candidatures',
      plural(count, 'bascule') +
        ' sur ' +
        plural(
          pairs.length,
          'comparaison documentée',
          'comparaisons documentées',
        ) +
        '. Deux listes testées dans la même enquête ne prouvent aucun transfert de voix.',
    );
    if (!first.length) {
      output.append(
        text(
          'Cette candidature n’a pas été testée au premier tour sur la période.',
        ),
      );
      return;
    }
    const status = block(
      'details',
      'rs-all',
      el(
        'summary',
        'Dans les deux premiers sur ' +
          qualified.length +
          ' des ' +
          plural(first.length, 'liste') +
          ' qui testent ce nom',
      ),
    );
    if (qualified.length)
      appendList(status, qualified, (r) => proofs([r], id), 5);
    else
      status.append(
        text(
          'Aucune présence établie aux deux premières places. Une liste indéterminée ne compte pas comme un échec.',
        ),
      );
    output.append(status);
    if (!pairs.length)
      output.append(
        text(
          'Aucune paire de listes documentée ne permet de trancher les deux classements.',
        ),
      );
    appendList(
      output,
      pairs,
      ({ a, b, pair, left, right, switches }) => {
        const change =
          pair.kind === 'multiple'
            ? 'Plusieurs changements'
            : pair.kind === 'substitution'
              ? 'Substitution'
              : pair.removed.length
                ? 'Retrait'
                : 'Ajout';
        const diff = [
          pair.removed.length
            ? 'Sans ' + pair.removed.map(name).join(', ')
            : '',
          pair.added.length ? 'Avec ' + pair.added.map(name).join(', ') : '',
        ]
          .filter(Boolean)
          .join(' · ');
        const title =
          'Liste ' +
          pair.aNumber +
          ' · ' +
          rank(left) +
          ' (' +
          pct(left) +
          ')  /  Liste ' +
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
              (switches ? 'Bascule' : 'Position maintenue'),
            'rs-tag',
          ),
          el('h3', title),
          text(
            change +
              ' entre les listes ' +
              pair.aNumber +
              ' et ' +
              pair.bNumber +
              '. ' +
              diff +
              '.',
          ),
          block(
            'details',
            '',
            el('summary', 'Scores et sources'),
            proofs([a, b], id),
          ),
          links(anchor('Comparer les deux listes', pair.url)),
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
      'Convergences entre instituts',
      (n ? plural(n, 'convergence') : 'Aucune convergence') +
        ' pour ' +
        plural(all.length, 'candidature') +
        ' suivie' +
        (all.length > 1 ? 's' : '') +
        ' par au moins deux instituts. Chaque institut compte une fois, même si plusieurs listes sont testées.',
    );
    if (!all.length)
      output.append(
        text(
          'Il manque des vagues comparables pour rapprocher les évolutions sur cette période.',
        ),
      );
    appendList(
      output,
      all,
      (v) => {
        const title = v.matched
          ? 'Convergence'
          : v.direction
            ? 'Même direction'
            : v.direction === 0
              ? 'Scores inchangés'
              : 'Évolutions différentes';
        const item = block(
          'article',
          'rs-entry',
          el(
            'span',
            title + ' · ' + plural(v.institutes, 'institut'),
            'rs-tag',
          ),
          el('h3', name(v.id)),
          text(
            [
              v.same ? 'Même liste' : 'Listes différentes',
              v.aligned ? 'dates proches' : 'dates trop éloignées',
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
            sign(w.delta);
          item.append(
            block(
              'details',
              '',
              el('summary', label),
              proofs([w.a, w.b], w.id),
              anchor('Lire la série', w.url),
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
      'Angles morts du premier tour',
      plural(surveyCount, 'enquête') +
        ' sur la période. Chaque enquête compte une fois pour chaque personne, même si elle teste plusieurs listes.',
    );
    if (!surveyCount) {
      output.append(text('Aucune enquête de premier tour pour ces dates.'));
      return;
    }
    output.append(
      el('h3', 'Testés dans une seule enquête (' + rare.length + ')'),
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
            ' apparaît dans ' +
            plural(available[0].count, 'enquête') +
            '.',
        ),
      );
    output.append(
      el('h3', 'Absents sur la période (' + missing.length + ')'),
      text('Noms déjà testés au premier tour dans le corpus.'),
    );
    if (missing.length)
      output.append(
        links(
          ...missing.map((p) =>
            anchor(p.name, '/radar/explorer/#vue=classement&candidat=' + p.id),
          ),
        ),
      );
    output.append(
      el('h3', 'Duels jamais recensés (' + duels.length + ')'),
      text(
        'Parmi les noms testés au premier tour pendant la période, ces duels de second tour sont absents de l’ensemble du corpus au ' +
          day(asOf) +
          '. Cette liste ne préjuge pas de leur plausibilité.',
      ),
    );
    const list = block('div', 'rs-missing');
    output.append(list);
    appendList(
      list,
      duels,
      (ids) => el('p', ids.map(name).join(' face à ')),
      12,
    );
  }
  function render(focus) {
    state = parse();
    alert(
      state
        ? ''
        : 'Lien incomplet ou signal retiré. La carte sur 30 jours est affichée.',
    );
    state ||= { vue: 'carte', jours: 30, candidat: '', base: 'end' };
    for (const tab of tabs) {
      tab.href = url({
        vue: tab.dataset.rsTab,
        jours: state.jours,
        candidat: state.candidat,
      });
      if (tab.dataset.rsTab === state.vue)
        tab.setAttribute('aria-current', 'page');
      else tab.removeAttribute('aria-current');
    }
    filters.replaceChildren();
    output.replaceChildren();
    pick(
      'jours',
      'Période',
      windows.map((n) => [n, n === 1 ? '24 h · jour clos' : n + ' jours']),
      state.jours,
    );
    const selected = selectRows(data, state.jours, state.base);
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
    if (location.hash === '#methode') return;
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
    publicData('/api/radar/explorer.json', root.dataset.explorer),
    publicData('/api/radar/signaux.json', root.dataset.journal),
  ])
    .then(([data, feed]) => mount(data, feed))
    .catch(() =>
      alert(
        'Données interactives indisponibles. La carte et le journal des 30 derniers jours restent consultables ci-dessous.',
      ),
    );
