import { el, anchor, svg, publicData } from './ui';
import {
  selection,
  reviewContext,
  seriesUrl,
  differences,
  percent,
  pts,
  formatDay,
  rankText,
} from '../lib/radar/series-review.mjs';

const section = (cls, ...children) => {
  const div = el('div', undefined, 'rsr-' + cls);
  div.append(...children);
  return div;
};
const caption = (text) => el('p', text, 'rsr-muted');
const linkTo = (text, fact) => {
  const link = anchor(text, seriesUrl(fact.id));
  link.dataset.key = fact.theme;
  return link;
};
const source = (url, title) => {
  const page = url?.match(/#page=(\d+)$/u)?.[1];
  if (!url) return el('span', title + ' indisponible');
  const a = anchor(title + (page ? ' p. ' + page : '') + ' ↗', url);
  a.rel = 'noreferrer';
  return a;
};
const distinct = (items, key) => [...new Set(items.map(key))];
const labelTest = (p) =>
  p.institute +
  ' · ' +
  formatDay(p.published) +
  (p.questionnaire?.includes('#page=')
    ? ' · p. ' + p.questionnaire.split('#page=')[1]
    : '') +
  ' · ' +
  p.title.replace(/^Premier tour · /u, '');

function pick(label, key, options, current, select) {
  const wrapper = el('label', label);
  const control = el('select');
  control.dataset.key = key;
  for (const [id, title] of options)
    control.append(new Option(title, id, false, id === current));
  control.onchange = () => select(control.value);
  wrapper.append(control);
  return wrapper;
}

function move(fact) {
  if (fact) location.hash = seriesUrl(fact.id).split('#')[1];
}

function timeline(ctx, trend) {
  const [a, b] = ctx.rows(trend);
  const id = trend.candidats[0];
  const options = ctx.options(trend);
  const chosen = options.find((o) => o.id === trend.id);
  const candidates = distinct(ctx.trends, (f) => f.candidats[0]).sort((a, b) =>
    ctx.label(a).localeCompare(ctx.label(b), 'fr'),
  );
  const series = ctx.trends.filter((f) => f.candidats[0] === id);
  const choosePerson = pick(
    'Candidature',
    'candidat',
    candidates.map((c) => [c, ctx.label(c)]),
    id,
    (c) => {
      const same = options.find((o) => o.left.id === c);
      move(same || ctx.trends.find((f) => f.candidats[0] === c));
    },
  );
  const chooseSurvey = pick(
    'Vagues successives',
    'paire',
    series.map((f) => {
      const [x, y] = ctx.rows(f);
      return [
        f.id,
        x.institute +
          ' · ' +
          formatDay(x.end) +
          ' → ' +
          formatDay(y.end) +
          ' · ' +
          y.title.replace(/^Premier tour · /u, ''),
      ];
    }),
    trend.id,
    (key) => move(series.find((f) => f.id === key)),
  );
  const controls = section('choices', choosePerson, chooseSurvey);
  const items = el('ol', undefined, 'rsr-chart');
  const maximum = Math.max(1, ...options.map((o) => Math.abs(o.change)));
  for (const o of options) {
    const row = el('li');
    const entry = linkTo('', o);
    entry.append(el('span', o.name, 'rsr-name'));
    entry.dataset.key = 'person-' + o.left.id;
    if (o.id === trend.id) entry.setAttribute('aria-current', 'true');
    const bar = svg('svg', {
      viewBox: '0 0 200 16',
      preserveAspectRatio: 'none',
      'aria-hidden': 'true',
    });
    const width = (Math.abs(o.change) * 100) / maximum;
    bar.append(
      svg('rect', {
        x: String(o.change < 0 ? 100 - width : 100),
        width: String(width),
        y: '3',
        height: '10',
        class: o.change < 0 ? 'rsr-down' : 'rsr-up',
      }),
      svg('line', { x1: '100', x2: '100', y1: '0', y2: '16' }),
    );
    entry.append(
      el('span', percent(o.left)),
      bar,
      el('span', percent(o.right)),
      el('strong', pts(o.change)),
    );
    row.append(entry);
    items.append(row);
  }
  const header = section(
    'labels',
    el('span', 'Candidatures'),
    el('span', a.end.slice(8) + '/' + a.end.slice(5, 7)),
    el('span', 'Écart'),
    el('span', b.end.slice(8) + '/' + b.end.slice(5, 7)),
    el('span', 'Variation'),
  );
  const block = section('plot', header, items);
  const margin = section(
    'margin',
    el('h3', trend.titre),
    section(
      'headline',
      el('span', percent(chosen.left)),
      el('span', '→'),
      el('span', percent(chosen.right)),
      el('strong', pts(chosen.change)),
    ),
    caption(
      'Du ' +
        formatDay(a.end) +
        ' au ' +
        formatDay(b.end) +
        ' · fins de terrain',
    ),
    el('p', b.title),
    caption(
      trend.limite.replace(/^Les dates sont les fins de terrain\. /u, ''),
    ),
    section(
      'links',
      source(a.source, 'Résultats du ' + formatDay(a.end)),
      source(b.source, 'Résultats du ' + formatDay(b.end)),
    ),
    linkTo('Vérifier les deux questionnaires', ctx.comparison(a.id, b.id)),
  );
  return [controls, section('layout', margin, block)];
}

function families(ctx, group) {
  const key = group.family;
  const options = distinct(ctx.groups, (g) => g.family).map((id) => [
    id,
    ctx.groups.find((f) => f.family === id).label,
  ]);
  const groups = ctx.groups.filter((f) => f.family === key);
  const controls = section(
    'choices',
    pick('Hypothèse', 'famille', options, key, (value) =>
      move(ctx.groups.find((f) => f.family === value)),
    ),
    pick(
      'Enquête à mettre en évidence',
      'enquete',
      groups.map((f) => [
        f.id,
        ctx.rows(f)[0].institute + ' · ' + formatDay(f.date),
      ]),
      group.id,
      (id) => move(groups.find((g) => g.id === id)),
    ),
  );
  const entries = ctx.family(group);
  const seconds = entries.filter((o) => o.s.rank === 2 && o.s.topTwo === true);
  const header = el('h3', group.label);
  const summary = el(
    'p',
    entries.length +
      ' tests dans ' +
      groups.length +
      (groups.length > 1 ? ' enquêtes.' : ' enquête.') +
      ' La candidature retenue arrive seule deuxième dans ' +
      seconds.length +
      (seconds.length > 1 ? ' tests.' : ' test.'),
  );
  const extra = ctx.example(group);
  const margin = section('margin', header, summary, caption(group.limite));
  if (extra) {
    const selectPair = linkTo('Comparer ces deux questionnaires', extra);
    const example = ctx
      .rows(extra)
      .map((p) => entries.find((o) => o.row === p));
    margin.append(
      section(
        'example',
        el('h4', 'Deux scénarios à comparer'),
        ...example.map((o) =>
          section(
            'mini',
            el('strong', ctx.label(o.person)),
            el('span', o.row.institute + ' · ' + formatDay(o.row.published)),
            el('b', percent(o.s) + ' · ' + rankText(o.s, o.row)),
          ),
        ),
        selectPair,
      ),
    );
  }
  const chart = section('family');
  for (const g of groups) {
    const articles = entries.filter((r) => r.group === g);
    const heading = linkTo(
      articles[0].row.institute + ' · ' + formatDay(g.date),
      g,
    );
    heading.dataset.key = 'family-' + g.id;
    if (g === group) heading.setAttribute('aria-current', 'true');
    const lane = section('lane', heading);
    const list = el('ul');
    for (const entry of articles) {
      const { row, person, s } = entry;
      const item = el('li');
      const link = source(row.source, ctx.label(person));
      link.setAttribute(
        'aria-label',
        row.title +
          ' · ' +
          row.institute +
          ' · ' +
          formatDay(row.published) +
          ' · Résultats',
      );
      const pos = el('strong', rankText(s, row));
      if (s.rank === 2 && s.topTwo === true) pos.className = 'rsr-second';
      item.append(link, el('span', percent(s)), pos);
      list.append(item);
    }
    lane.append(list);
    chart.append(lane);
  }
  return [controls, section('layout', margin, chart)];
}

let reference;
function questionnaires(ctx, pair) {
  const [a, b] = ctx.rows(pair);
  if (!pair.preuves.includes(reference)) reference = a.id;
  const other = pair.preuves.find((id) => id !== reference);
  const choices = new Map();
  for (const f of ctx.questions) {
    for (const p of ctx.rows(f)) choices.set(p.id, p);
  }
  const linked = ctx.questions.filter((f) => f.preuves.includes(reference));
  const options = [...choices.values()]
    .sort((x, y) => y.published.localeCompare(x.published))
    .map((p) => [p.id, labelTest(p)]);
  const controls = section(
    'choices',
    pick('Test de référence', 'depart', options, reference, (key) => {
      reference = key;
      const target =
        ctx.comparison(key, other) ||
        ctx.questions.find((f) => f.preuves.includes(key));
      if (target.id === pair.id) {
        const [updated] = questionnaires(ctx, pair);
        controls.replaceWith(updated);
        updated.querySelector('select').focus();
      } else move(target);
    }),
    pick(
      'Autre test lié',
      'arrivee',
      linked.map((f) => [
        f.id,
        labelTest(ctx.rows(f).find((p) => p.id !== reference)),
      ]),
      pair.id,
      (key) => move(ctx.questions.find((f) => f.id === key)),
    ),
  );
  const verdict = {
    comparable: 'Vagues comparables',
    variante: 'Deux hypothèses du même sondage',
    distinct: 'Mesures à lire séparément',
    incomplet: 'Comparaison incomplète',
  };
  const header = section(
    'verdict',
    el('h3', verdict[pair.etat]),
    el('p', pair.limite),
  );
  const tests = [a, b].map((p, i) => {
    const other = i === 0 ? b : a;
    const label = el(
      'h4',
      (i ? 'B' : 'A') + ' · ' + p.institute + ' · ' + formatDay(p.published),
    );
    const note = caption(
      'Terrain du ' + formatDay(p.start) + ' au ' + formatDay(p.end),
    );
    const list = el('ul', undefined, 'rsr-list');
    for (const r of p.results) {
      const li = el('li', ctx.label(r.id));
      if (!other.results.some((s) => s.id === r.id)) {
        li.className = 'rsr-only';
        li.append(el('span', i ? ' · B uniquement' : ' · A uniquement'));
      }
      list.append(li);
    }
    return section(
      'test',
      label,
      el('p', p.title),
      note,
      list,
      section(
        'links',
        source(p.questionnaire, 'Questionnaire'),
        source(p.source, 'Résultats'),
      ),
      caption(
        p.revue
          ? 'Question relue le ' + formatDay(p.revue)
          : 'Date de relecture inconnue',
      ),
    );
  });
  const results = section('sides', ...tests);
  const detail = section('fields');
  const changes = differences(a, b);
  for (const { key, label, status } of changes) {
    const row = el('details', undefined, 'rsr-field');
    const title = el('summary', label);
    const tag = el('span', status);
    if (status !== 'Identique') tag.className = 'rsr-tag';
    title.append(tag);
    row.open = key === 'question';
    row.append(title);
    if (status === 'Identique') row.append(el('p', a[key]));
    else
      row.append(
        section(
          'sides',
          ...[a, b].map((p, i) => {
            const part = el('p');
            part.append(
              el('strong', i ? 'B · ' : 'A · '),
              p[key] || 'Non renseigné',
            );
            return part;
          }),
        ),
      );
    detail.append(row);
  }
  const links = section('links');
  const trend = ctx.trends.find(
    (t) => t.preuves[0] === a.id && t.preuves[1] === b.id,
  );
  if (trend)
    links.append(linkTo('Lire les écarts à périmètre constant', trend));
  const group = ctx.groups.find(
    (f) => f.preuves.includes(a.id) && ctx.family(f).some((o) => o.row === b),
  );
  if (group) links.append(linkTo('Retrouver cette hypothèse', group));
  return [
    controls,
    header,
    results,
    detail,
    caption(
      'Les libellés sont comparés après normalisation des espaces. Deux textes identiques ne suffisent pas à établir une série.',
    ),
    links,
  ];
}

function display(root, ctx, hash) {
  const panel = root.querySelector('.rsr-panel');
  const status = root.querySelector('.rsr-status');
  const focus = panel.contains(document.activeElement)
    ? document.activeElement?.dataset.key
    : null;
  const f = selection(ctx.doc, hash);
  if (!f) {
    panel.replaceChildren(
      el('p', 'Cette sélection ne figure pas dans cette édition.'),
      anchor(
        'Afficher les séries disponibles',
        '/radar/evolutions/#vue=series',
      ),
    );
    return;
  }
  const tabs = el('nav', undefined, 'rsr-tabs');
  tabs.setAttribute('aria-label', 'Lire les sondages de premier tour');
  const group = ctx.groups[0];
  const tabEntries = [
    ['Tendances', ctx.trends[0]],
    ['Familles de scénarios', group],
    ['Questionnaires', (group && ctx.example(group)) || ctx.questions[0]],
  ];
  for (const [label, example] of tabEntries) {
    if (!example) continue;
    const current = f.theme === example.theme;
    const link = linkTo(label, current ? f : example);
    link.dataset.key = example.theme;
    if (current) link.setAttribute('aria-current', 'page');
    tabs.append(link);
  }
  const render = { tendance: timeline, genealogie: families, questionnaires };
  const link = anchor(
    'Lien de cette édition',
    seriesUrl(f.id, ctx.doc.sourceCommit),
  );
  const method = el('details', undefined, 'rsr-method');
  method.append(
    el('summary', 'Méthode et limites'),
    el(
      'p',
      'Les tendances relient deux enquêtes successives du même institut. Le Radar vérifie la liste, le protocole et l’absence de chevauchement des terrains. Un score manquant ou sous un seuil ne produit aucun écart.',
    ),
    el(
      'p',
      'Quatre familles reprennent les intitulés décrivant une candidature unique. La droite et le centre incluent les tests du bloc central avec LR. Le centre seul, la gauche hors LFI et la gauche hors NPA restent trois hypothèses distinctes. Les intitulés ambigus sont écartés.',
    ),
    el(
      'p',
      'Le comparateur réunit les paires du registre à 30 jours, des séries documentées et de ces familles. Les dates indiquées pour les scénarios sont celles de la publication.',
    ),
    section(
      'links',
      anchor(
        'Registre des comparaisons',
        '/radar/comprendre/#vue=comparaisons',
      ),
      anchor('Séries et questionnaires (JSON)', '/api/radar/series.json'),
    ),
  );
  const note = section(
    'foot',
    link,
    el('span', 'Séries de premier tour · version ' + ctx.doc.version),
  );
  panel.replaceChildren(tabs, ...render[f.theme](ctx, f), method, note);
  if (focus) {
    const elements = [...panel.querySelectorAll('[data-key]')];
    const next =
      elements.find((el) => el.dataset.key === focus) ||
      elements.find((el) => el.dataset.key === f.theme);
    next?.focus();
  }
  status.textContent = f.titre + '. ' + f.constat;
  status.classList.add('rsr-announcement');
}

let pending;
export async function review(root, hash) {
  const status = root.querySelector('.rsr-status');
  status.classList.remove('rsr-announcement');
  pending ??= publicData('/api/radar/series.json', root.dataset.empreinte)
    .then(reviewContext)
    .catch((err) => {
      pending = null;
      throw err;
    });
  const ctx = await pending;
  return () => display(root, ctx, hash);
}
