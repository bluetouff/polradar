import { el, anchor, publicData } from './ui';
import { dossier } from '../lib/radar/dossier.mjs';
import { combined } from '../lib/radar/exploration.mjs';
import {
  coverage,
  stability,
  stabilityExample,
  waveLinks,
} from '../lib/radar/coverage.mjs';
import { switchPairs } from '../lib/radar/switch.mjs';
import {
  families,
  family,
  namesOf,
  scoreText,
  deltaText,
  rowLabel,
  hash,
  readSelection,
  pivotGroups,
  countTests,
} from '../lib/radar/reading.mjs';

const $ = (id) => document.getElementById('rd-' + id);
const root = document.getElementById('rd');
const date = (day) =>
  new Date(day + 'T12:00Z').toLocaleDateString('fr-FR', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'Europe/Paris',
  });
const text = (value, cls) => el('p', value, cls);
function block(cls, ...nodes) {
  const node = el('div', undefined, cls);
  node.append(...nodes);
  return node;
}
function more(label, ...nodes) {
  const node = el('details', undefined, 'rd-detail');
  node.append(el('summary', label), ...nodes);
  return node;
}
const count = (n, label, plural = label + 's') =>
  n + ' ' + (n > 1 ? plural : label);
const repeat = (n) => count(n, 'enquête');
const level = {
  etablie: 'Comparaison établie',
  partielle: 'Comparaison partielle',
  impossible: 'Comparaison impossible à établir',
  evolution: 'Évolution',
  configuration: 'Écart entre listes',
  indetermine: 'Indéterminé',
  toujours: 'Dans les deux premiers',
  jamais: 'Hors des deux premiers',
  variable: 'Selon l’enquête',
};
const category = {
  instituts: 'Entre instituts',
  options: 'Deux listes d’une enquête',
  vagues: 'Deux vagues',
  sansSerie: 'Sans série attestée',
};
const tone = {
  etablie: 'positif',
  partielle: 'reserve',
  toujours: 'positif',
  variable: 'reserve',
  evolution: 'positif',
};
const familiesByView = {
  mouvements: 'Lecture',
  comparaisons: 'Rapprochement',
  configurations: 'Répétition',
};
const methodology = [
  ['base', 'Base de calcul'],
  ['question', 'Question posée'],
  ['population', 'Population interrogée'],
  ['recueil', 'Mode de recueil'],
  ['scenario', 'Scénario publié'],
];
const status = (n) => (n === true ? 'oui' : n === false ? 'non' : 'incertain');
const cssTag = (s) =>
  el('span', level[s], 'rd-tag rd-' + (tone[s] ?? 'neutre'));

function message(label, vue) {
  const node = $('message');
  node.replaceChildren(
    text(label),
    anchor('Afficher l’édition en cours', hash(vue)),
  );
  node.hidden = false;
  $('live').hidden = true;
}
function load(doc) {
  const person = $('person'),
    filter = $('family'),
    pivot = $('pivot'),
    body = $('results'),
    context = $('context'),
    nav = $('nav');
  const people = doc.candidats.filter(
    (p) =>
      p.id !== combined &&
      doc.preuves.some((e) => e.dansFenetre && e.liste.includes(p.id)),
  );
  const names = namesOf(doc);
  const name = (id) => names.get(id);
  const join = (ids) => ids.map(name).join(', ');
  const proofs = new Map(doc.preuves.map((e) => [e.id, e]));
  const comparisons = new Map(doc.comparaisons.map((c) => [c.id, c]));
  const switches = new Map(switchPairs(doc).map((p) => [p.id, p.url]));
  const defaultPerson = stabilityExample(doc)?.id;
  const current = new Set(
    doc.preuves.filter((e) => e.dansFenetre).map((e) => e.id),
  );
  const label = (e) => e.institut + ' · ' + date(e.fin);
  const score = (e, c) => e.resultats.find((s) => s.id === c);
  const proofLine = (e) =>
    block(
      'rd-cite',
      el('b', e.institut),
      text(
        'Terrain du ' +
          date(e.debut) +
          ' au ' +
          date(e.fin) +
          '. Publication du ' +
          date(e.publication) +
          '.',
      ),
      text(
        e.effectifUtile == null
          ? 'Effectif de cette base non précisé.'
          : 'Effectif de cette base · ' +
              e.effectifUtile.toLocaleString('fr-FR'),
      ),
      block(
        'rd-links',
        anchor('Résultats', e.source),
        anchor('Question', e.questionnaire),
        anchor('Notice', e.notice),
        anchor('Fiche', e.url),
      ),
    );
  const pairProofs = (a, b) =>
    more(
      'Dates, effectifs et sources',
      block('rd-columns', proofLine(a), proofLine(b)),
    );
  function pairedList(c, a, b) {
    const parts = [];
    if (c.identique)
      parts.push(
        text('Même liste de ' + count(a.liste.length, 'candidature') + '.'),
      );
    if (c.retires.length)
      parts.push(text('Liste A uniquement · ' + join(c.retires)));
    if (c.ajoutes.length)
      parts.push(text('Liste B uniquement · ' + join(c.ajoutes)));
    parts.push(
      more(
        'Toutes les candidatures',
        text('Liste A · ' + join(a.liste)),
        ...(c.identique ? [] : [text('Liste B · ' + join(b.liste))]),
      ),
    );
    return parts;
  }
  function methodTable(row, a, b) {
    const facts = block('rd-methods');
    for (const [k, name] of methodology) {
      const missing = row.manquants.includes(k);
      const diff = row.differences.includes(k);
      const line = block(
        'rd-mark',
        el('b', name),
        el(
          'span',
          missing
            ? 'Non documenté'
            : diff
              ? 'Libellés distincts'
              : 'Même libellé',
        ),
      );
      facts.append(line);
      if (!missing && !diff) facts.append(text(a[k]));
      else
        facts.append(
          block(
            'rd-columns',
            ...[a, b].map((e, i) =>
              block(
                'rd-field',
                el('b', (i ? 'B' : 'A') + ' · ' + label(e)),
                text(e[k] || 'Non documenté'),
              ),
            ),
          ),
        );
    }
    facts.append(
      text(
        'Questions relues le ' +
          date(a.revue) +
          (a.revue === b.revue ? '' : ' et le ' + date(b.revue)) +
          '.',
        'rd-muted',
      ),
    );
    return facts;
  }
  function movementPlot(m, a, b) {
    const labels =
      m.etat === 'configuration' ? ['Liste A', 'Liste B'] : ['A', 'B'];
    const plot = block('rd-plot');
    const top = Math.max(m.avant ?? 0, m.apres ?? 0);
    const ceiling = [5, 10, 20, 30, 40, 50, 100].find((n) => n >= top);
    if (top > 0)
      plot.append(
        text('Échelle commune de 0 à ' + ceiling + ' %.', 'rd-muted'),
      );
    [a, b].forEach((e, i) => {
      const s = score(e, m.candidat);
      const left = block(
        'rd-value',
        el('span', labels[i] + ' · ' + label(e)),
        el('b', scoreText(s)),
      );
      const meter = el('meter');
      meter.min = 0;
      meter.max = ceiling;
      meter.value = s.score ?? 0;
      meter.setAttribute('aria-hidden', 'true');
      plot.append(left);
      if (s.score != null) plot.append(meter);
      if (!e.dansFenetre)
        plot.append(
          text('Vague antérieure à la fenêtre de 30 jours.', 'rd-muted'),
        );
    });
    return plot;
  }
  function testsLine(label, rows) {
    const t = countTests(rows);
    const item = block('rd-test', el('strong', label));
    if (!t.total) {
      item.append(text('Aucun test dans ce périmètre.', 'rd-muted'));
      return item;
    }
    const strip = block('rd-strip');
    // One mark per published list test. Keep every unknown visible.
    strip.setAttribute('aria-hidden', 'true');
    for (const k of ['oui', 'non', 'incertain']) {
      for (let i = 0; i < t[k]; i++)
        strip.append(el('span', undefined, 'rd-' + k));
    }
    item.append(
      el('b', t.oui + ' / ' + t.total),
      strip,
      text(
        count(rows.length, 'liste') +
          ' · ' +
          count(t.non, 'hors des deux premiers', 'hors des deux premiers') +
          ' · ' +
          count(t.incertain, 'indéterminé'),
        'rd-muted',
      ),
    );
    return item;
  }
  function groupedResults(rows, label) {
    const data = stability(doc, person.value, rows);
    const units = [
      ['enquetes', 'enquête'],
      ['listes', 'liste distincte', 'listes distinctes'],
    ];
    const states = [
      ['toujours', 'À chaque test'],
      ['variable', 'Selon le test'],
      ['jamais', 'Jamais'],
      ['indetermine', 'Indéterminé'],
    ];
    const table = el('table', undefined, 'rd-stability');
    table.setAttribute('aria-label', name(person.value) + ' · ' + label);
    const header = table.createTHead();
    const top = header.insertRow();
    const marks = header.insertRow();
    marks.setAttribute('aria-hidden', 'true');
    marks.insertCell();
    const heading = (label, scope) => {
      const th = el('th', label);
      th.scope = scope;
      return th;
    };
    top.append(heading('Dans les deux premiers', 'col'));
    for (const [k, singular, plural] of units) {
      const th = heading(count(data[k].total, singular, plural), 'col');
      const dots = block('rd-dots');
      for (const [state] of states)
        for (let i = 0; i < data[k][state]; i++)
          dots.append(el('span', undefined, 'rd-dot-' + state));
      marks.insertCell().append(dots);
      top.append(th);
    }
    const body = table.createTBody();
    for (const [state, label] of states) {
      const tr = body.insertRow(),
        th = heading(label, 'row');
      const mark = el('span', undefined, 'rd-dot-' + state);
      mark.setAttribute('aria-hidden', 'true');
      th.prepend(mark);
      tr.append(th);
      for (const [k] of units) tr.insertCell().textContent = data[k][state];
    }
    return table;
  }
  function outcome(c, obs) {
    const result = block('rd-evidence');
    for (const e of obs) {
      const s = score(e, c.candidat);
      result.append(
        block(
          'rd-position',
          el('b', label(e)),
          el('span', scoreText(s)),
          el('span', rowLabel(s), 'rd-state rd-' + status(s.qualifie)),
          anchor('Source', e.source),
        ),
      );
    }
    return result;
  }
  function row(vue, r, expanded) {
    const node = el('article', undefined, 'rd-line');
    const obs = r.preuves.map((p) => proofs.get(p));
    const [a, b] = obs;
    const panel = el('details', undefined, 'rd-opening');
    const summary = el('summary');
    const title =
      vue === 'comparaisons'
        ? a.institut === b.institut
          ? a.institut
          : a.institut + ' et ' + b.institut
        : name(r.candidat);
    const scale =
      vue === 'mouvements'
        ? r.ecart == null
          ? 'Non comparable'
          : deltaText(r.ecart)
        : vue === 'comparaisons'
          ? category[r.mode]
          : count(r.avec.length + 1, 'candidature');
    const line = block('rd-head', el('b', title), el('strong', scale));
    const detail =
      vue === 'configurations'
        ? repeat(r.enquetes) + ' · ' + count(obs.length, 'test')
        : a.institut === b.institut
          ? label(a) + (a.fin === b.fin ? '' : ' et ' + date(b.fin))
          : label(a) + ' / ' + label(b);
    summary.append(line, block('rd-sub', cssTag(r.etat), el('span', detail)));
    if (vue === 'configurations')
      summary.append(text('Avec ' + join(r.avec), 'rd-roster'));
    else if (vue === 'mouvements' && r.etat === 'evolution')
      summary.append(text(b.scenario, 'rd-roster'));
    else if (vue === 'mouvements' && r.etat === 'configuration') {
      const c = comparisons.get(r.comparaison);
      summary.append(
        text(
          [
            c.retires.length ? 'A seule · ' + join(c.retires) : '',
            c.ajoutes.length ? 'B seule · ' + join(c.ajoutes) : '',
          ]
            .filter(Boolean)
            .join(' / '),
          'rd-roster',
        ),
      );
    }
    panel.append(summary);
    const build = () => {
      if (panel.children.length > 1) return;
      const c = vue === 'comparaisons' ? r : comparisons.get(r.comparaison);
      let conclusion;
      const content = block('rd-content');
      if (vue === 'mouvements') {
        conclusion =
          title +
          ' · ' +
          scoreText(score(a, r.candidat)) +
          ' et ' +
          scoreText(score(b, r.candidat)) +
          ' · ' +
          level[r.etat] +
          (r.ecart != null ? ' · ' + scale : '') +
          '. ' +
          r.raisons.join(' ');
        content.append(movementPlot(r, a, b));
      } else if (vue === 'configurations') {
        conclusion =
          'Sur ' +
          count(obs.length, 'test') +
          ' de cette liste, ' +
          title +
          ' figure ' +
          r.oui +
          ' fois dans les deux premiers. ' +
          count(
            r.indetermines,
            'résultat indéterminé',
            'résultats indéterminés',
          ) +
          '.';
        content.append(
          testsLine('Dans les deux premiers', [r]),
          outcome(r, obs),
        );
      } else {
        conclusion = title + ' · ' + level[r.etat] + '. ' + r.raisons.join(' ');
      }
      content.append(text(r.raisons.join(' '), 'rd-reason'));
      if (c) {
        content.append(...pairedList(c, a, b));
        if (vue === 'comparaisons') {
          if (switches.has(c.id))
            content.append(
              anchor('Voir les rangs sur le Radar', switches.get(c.id)),
            );
          content.append(methodTable(c, a, b));
          const m = doc.mouvements.find(
            (m) =>
              m.comparaison === r.id &&
              (!person.value || m.candidat === person.value),
          );
          if (m)
            content.append(
              anchor('Lire les scores de ' + name(m.candidat), m.url),
            );
        } else content.append(anchor('Examiner la comparaison', c.url));
        content.append(pairProofs(a, b));
      } else
        content.append(
          more('Dates, effectifs et sources', ...obs.map(proofLine)),
        );
      const observations = obs.map((e) => ({
        ...e,
        etat: r.etat,
        valeur: r.candidat
          ? scoreText(score(e, r.candidat)) +
            ' · ' +
            rowLabel(score(e, r.candidat))
          : e.base,
      }));
      content.append(
        dossier({
          titre: title + ' · ' + scale,
          conclusion,
          methode: doc.methodVersion,
          edition: doc.sourceCommit,
          date: doc.asOf,
          debut: doc.debut,
          url: r.url,
          observations,
          limites: r.raisons,
          analyse: r,
          outil: {
            mode: 'comprendre',
            format: 'dossier',
            vue,
            ref: r.id,
            expectedRevision: doc.sourceCommit,
          },
        }),
      );
      panel.append(content);
    };
    panel.addEventListener('toggle', () => {
      if (panel.open) build();
    });
    if (expanded) {
      build();
      panel.open = true;
    }
    node.append(panel);
    return node;
  }
  const opt = (key, label) => new Option(label, key);
  let view = '',
    visible = [],
    page = 0;
  const sourceRows = () =>
    doc[view].filter(
      (r) => !person.value || r.candidats.includes(person.value),
    );
  const selectedHash = () =>
    hash(view, {
      candidat: person.value,
      famille: filter.value,
      pivot: pivot.value,
      edition: doc.sourceCommit,
    });
  const linkTo = (vue, values) =>
    hash(vue, {
      candidat: person.value,
      ...values,
      edition: doc.sourceCommit,
    });
  function lineage() {
    const groups = new Map();
    for (const link of waveLinks(doc, person.value)) {
      if (view === 'comparaisons' && link.comparison.mode !== filter.value)
        continue;
      const { a, b, comparable } = link;
      const key = JSON.stringify([
        a.enquete,
        a.fin,
        b.enquete,
        b.fin,
        comparable,
      ]);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(link);
    }
    if (!groups.size) return;
    const figure = el('figure', undefined, 'rd-lineage');
    figure.append(
      el('figcaption', 'Peut-on suivre les mêmes listes dans le temps ?'),
      text(
        'Même institut et mêmes candidatures. Les dates indiquent la fin de chaque terrain.',
        'rd-note',
      ),
    );
    const columns = block('rd-columns');
    for (const linked of [true, false]) {
      const paths = [...groups.values()].filter(
        ([l]) => l.comparable === linked,
      );
      if (!paths.length) continue;
      const column = block('rd-chain' + (linked ? '' : ' rd-break'));
      column.append(
        el(
          'h3',
          linked
            ? person.value
              ? 'Évolution mesurable'
              : 'Série comparable'
            : 'Évolution indéterminée',
        ),
      );
      for (const links of paths) {
        const { a, b } = links[0];
        const line = more();
        const summary = line.querySelector('summary');
        const route = el('span', undefined, 'rd-route');
        const thread = el('span', undefined, 'rd-thread');
        thread.setAttribute('aria-hidden', 'true');
        route.append(el('span', date(a.fin)), thread, el('span', date(b.fin)));
        const label = el('span', undefined, 'rd-head');
        label.append(
          el('b', b.institut),
          el('span', count(links.length, 'paire')),
        );
        summary.append(label, route);
        if (!a.dansFenetre)
          line.append(
            text('La référence est antérieure aux 30 jours.', 'rd-muted'),
          );
        for (const { b, comparison: c, movement } of links) {
          const reasons =
            c.etat === 'etablie' && movement ? movement.raisons : c.raisons;
          const item = block('rd-part', el('b', b.scenario));
          if (!linked && reasons.length)
            item.append(text(reasons.join(' '), 'rd-muted'));
          const hint = methodology
            .filter(
              ([k]) => c.manquants.includes(k) || c.differences.includes(k),
            )
            .map(([, title]) => title.toLocaleLowerCase('fr-FR'));
          if (!linked && hint.length)
            item.append(
              text('Champs à relire · ' + hint.join(', ') + '.', 'rd-muted'),
            );
          const actions = block(
            'rd-links',
            anchor(
              'Comparer les méthodes',
              linkTo('comparaisons', { ref: c.id }),
            ),
          );
          if (movement)
            actions.append(
              anchor(
                linked ? deltaText(movement.ecart) : 'Lire les scores',
                linkTo('mouvements', { ref: movement.id }),
              ),
            );
          item.append(actions);
          line.append(item);
        }
        column.append(line);
      }
      columns.append(column);
    }
    figure.append(columns);
    return figure;
  }
  function gaps() {
    const stats = coverage(doc, person.value);
    if (!stats.unInstitut && !stats.sansSerie && !stats.partielles) return;
    const scope = person.value ? ' avec ' + name(person.value) : '';
    const group = more(
      'Les listes et les méthodes à vérifier' + scope,
      text(
        'Sur les 30 jours, toutes listes confondues' +
          scope +
          '. Une liste peut relever de plusieurs limites.',
        'rd-note',
      ),
    );
    group.classList.add('rd-gaps');
    const gap = (n, total, title, action, vue, famille) => {
      if (!n) return;
      const row = block(
        'rd-gap',
        el('b', n + ' sur ' + total),
        el('span', title),
      );
      if (view === vue && filter.value === famille && !pivot.value)
        row.append(el('span', 'Sélection actuelle', 'rd-muted'));
      else row.append(anchor(action, linkTo(vue, { famille })));
      group.append(row);
    };
    if (person.value)
      gap(
        stats.uniques,
        stats.listes,
        'Listes testées dans une seule enquête',
        'Voir ces listes',
        'configurations',
        'unique',
      );
    else if (stats.uniques) {
      const lists = more(
        'Listes testées dans une seule enquête · ' +
          stats.uniques +
          ' sur ' +
          stats.listes,
      );
      const seen = new Set();
      for (const r of doc.configurations) {
        const p = proofs.get(r.preuves[0]);
        if (r.enquetes !== 1 || seen.has(p.id)) continue;
        seen.add(p.id);
        lists.append(
          block('rd-bucket', el('b', label(p)), anchor(p.scenario, p.url)),
        );
      }
      group.append(lists);
    }
    gap(
      stats.sansSerie,
      stats.pairesInternes,
      'Paires de relevés du même institut sans série attestée',
      'Examiner les terrains',
      'comparaisons',
      'sansSerie',
    );
    gap(
      stats.partielles,
      stats.rapprochements,
      'Comparaisons entre instituts encore partielles',
      'Comparer les questionnaires',
      'comparaisons',
      'instituts',
    );
    if (stats.unInstitut)
      group.append(
        text(
          'Listes testées par un seul institut · ' +
            stats.unInstitut +
            ' sur ' +
            stats.listes +
            '.',
          'rd-note',
        ),
      );
    return group;
  }
  function fill(selection) {
    const { vue, candidat, famille, pivot: other } = selection;
    view = vue;
    const map = view === 'configurations';
    const chosen = candidat || (map ? defaultPerson : '');
    const candidates = people.map((p) => opt(p.id, p.nom));
    if (!map) candidates.unshift(opt('', 'Toutes les candidatures'));
    person.replaceChildren(...candidates);
    person.value = chosen;
    $('family-label').querySelector('span').textContent = familiesByView[view];
    const rows = sourceRows();
    const options = families[view].map(([key, title]) => {
      const n = rows.filter(
        (r) => key === 'toutes' || family(view, r) === key,
      ).length;
      return { key, n, node: opt(key, title + ' (' + n + ')') };
    });
    filter.replaceChildren(...options.map((o) => o.node));
    filter.value = famille || options.find((o) => o.n)?.key || options[0].key;
    $('pivot-label').hidden = !map;
    const pivots = people.filter((p) => p.id !== chosen);
    pivot.replaceChildren(
      opt('', 'Sans distinction'),
      ...pivots.map((p) => opt(p.id, p.nom)),
    );
    pivot.value = map && other !== chosen ? other : '';
    for (const link of nav.querySelectorAll('a')) {
      const target = link.dataset.vue;
      link.href = hash(target, { candidat: chosen, edition: doc.sourceCommit });
      if (target === vue) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    }
  }
  function moreLines(focus) {
    const chunk = visible.slice(page, page + 8);
    const items = chunk.map((r, i) =>
      row(
        view,
        r,
        (!page && !i && view !== 'configurations') || visible.length === 1,
      ),
    );
    body.append(...items);
    page += chunk.length;
    $('next').hidden = page >= visible.length;
    if (focus) items[0]?.querySelector('summary').focus();
  }
  function draw(ref = '') {
    page = 0;
    visible = sourceRows().filter((r) =>
      ref
        ? r.id === ref
        : filter.value === 'toutes' || filter.value === family(view, r),
    );
    context.replaceChildren();
    $('coverage').replaceChildren();
    body.replaceChildren();
    const n = visible.length;
    let heading;
    if (view === 'configurations') {
      heading = person.value
        ? name(person.value) + ' parmi les deux premiers ?'
        : 'Configurations du premier tour';
      const parts = pivot.value ? pivotGroups(visible, pivot.value) : null;
      const summary = block('rd-map');
      const groups = parts
        ? [
            ['Avec ' + name(pivot.value), parts.avec],
            ['Sans ' + name(pivot.value), parts.sans],
            ...(parts.incertain.length
              ? [['Candidature groupée', parts.incertain]]
              : []),
          ]
        : [['Tous les tests retenus', visible]];
      for (const [label, rows] of groups) {
        const group = block('rd-group');
        if (rows.length) group.append(groupedResults(rows, label));
        group.prepend(testsLine(label, rows));
        summary.append(group);
      }
      context.append(
        summary,
        text(
          'Chaque trait représente un test. Les points regroupent les tests par enquête ou par liste. Ces décomptes ne mesurent pas une chance de qualification.' +
            (parts ? ' Une enquête peut figurer dans plusieurs groupes.' : ''),
          'rd-note',
        ),
      );
      if (n) {
        const breakdown = more(
          'Détail par enquête et sources',
          text(
            'Présences dans les deux premiers sur les tests de chaque enquête, par date de fin de terrain.',
            'rd-note',
          ),
        );
        for (const [caption, rows] of groups) {
          if (!rows.length) continue;
          const buckets = new Map();
          for (const line of rows)
            for (const id of line.preuves) {
              const e = proofs.get(id);
              if (!buckets.has(e.enquete))
                buckets.set(e.enquete, {
                  e,
                  oui: 0,
                  total: 0,
                  ind: 0,
                  sources: [],
                });
              const bucket = buckets.get(e.enquete),
                q = score(e, line.candidat).qualifie;
              bucket.total++;
              bucket.sources.push(e);
              if (q === true) bucket.oui++;
              if (q == null) bucket.ind++;
            }
          breakdown.append(el('h3', caption));
          for (const bucket of [...buckets.values()].sort((a, b) =>
            b.e.fin.localeCompare(a.e.fin),
          )) {
            breakdown.append(
              block(
                'rd-bucket',
                el('span', label(bucket.e)),
                el(
                  'b',
                  bucket.oui +
                    ' / ' +
                    bucket.total +
                    (bucket.ind
                      ? ' · ' + count(bucket.ind, 'indéterminé')
                      : ''),
                ),
                block(
                  'rd-survey-links',
                  ...bucket.sources.map((e, i) => {
                    const link = anchor('Test ' + (i + 1), e.source);
                    link.setAttribute(
                      'aria-label',
                      'Test ' + (i + 1) + ' · ' + label(e) + ' · ' + e.scenario,
                    );
                    return link;
                  }),
                ),
              ),
            );
          }
        }
        context.append(breakdown);
      }
    } else if (view === 'comparaisons') {
      heading =
        count(n, 'rapprochement') +
        (filter.value === 'instituts' ? ' à liste identique' : '');
      if (n)
        context.append(
          text(
            count(
              visible.filter((r) => r.etat === 'etablie').length,
              'comparaison établie',
              'comparaisons établies',
            ) +
              ' · ' +
              count(
                visible.filter((r) => r.etat === 'partielle').length,
                'partielle',
              ) +
              ' · ' +
              count(
                visible.filter((r) => r.etat === 'impossible').length,
                'impossible',
              ) +
              '. Les libellés des sources sont reproduits côte à côte.',
            'rd-note',
          ),
        );
    } else {
      heading =
        count(n, filter.value === 'indetermine' ? 'rapprochement' : 'écart') +
        (person.value ? ' pour ' + name(person.value) : '');
      if (n && filter.value === 'evolution') {
        const totals = [
          visible.filter((r) => r.ecart > 0).length,
          visible.filter((r) => r.ecart < 0).length,
          visible.filter((r) => r.ecart === 0).length,
        ];
        const institutes = new Set(
          visible.map((r) => proofs.get(r.b).institut),
        );
        context.append(
          text(
            count(totals[0], 'hausse') +
              ' · ' +
              count(totals[1], 'baisse') +
              ' · ' +
              count(totals[2], 'score stable', 'scores stables') +
              ' · ' +
              count(institutes.size, 'institut') +
              '. Chaque candidature et chaque liste comptent séparément.',
            'rd-note',
          ),
        );
        if (!ref) {
          const polls = new Set(
            doc.preuves
              .filter(
                (e) =>
                  e.dansFenetre &&
                  (!person.value || e.liste.includes(person.value)),
              )
              .map((e) => e.enquete),
          );
          const linked = new Set(visible.map((r) => proofs.get(r.b).enquete));
          context.append(
            text(
              'Enquêtes reliées à une vague comparable dans cette sélection · ' +
                linked.size +
                ' sur ' +
                polls.size +
                '.',
              'rd-muted',
            ),
          );
        }
        if (visible.some((r) => !current.has(r.a)))
          context.append(
            text(
              'La fenêtre s’applique à la seconde vague. Certaines références sont plus anciennes.',
              'rd-muted',
            ),
          );
      } else if (n)
        context.append(
          text(
            filter.value === 'configuration'
              ? 'La liste B diffère de la liste A dans la même enquête. L’écart se lit de A vers B.'
              : 'Les dates ou les méthodes ne permettent pas d’établir une évolution pour ces scores.',
            'rd-note',
          ),
        );
    }
    if (!ref) {
      if (
        (view === 'mouvements' && filter.value !== 'configuration') ||
        (view === 'comparaisons' &&
          ['vagues', 'sansSerie'].includes(filter.value))
      ) {
        const figure = lineage();
        if (figure) context.append(figure);
      }
      const limits = gaps();
      if (limits) $('coverage').append(limits);
    }
    $('status').textContent = heading;
    if (ref)
      context.append(
        anchor(
          'Retrouver toutes les lignes de cette sélection',
          selectedHash(),
        ),
      );
    if (!n)
      body.append(
        text(
          'Aucun résultat dans cette sélection. Essayez un autre filtre.',
          'rd-reason',
        ),
      );
    moreLines(false);
    $('live').hidden = false;
  }
  function read(event) {
    $('message').hidden = true;
    $('fallback').hidden = true;
    const selection = readSelection(doc, location.hash);
    if (!selection)
      return message(
        'Ce lien ne correspond à aucune lecture de cette édition.',
        'mouvements',
      );
    if (selection.obsolete)
      return message(
        'Le lien cite une autre édition. Les résultats actuels peuvent avoir changé.',
        selection.vue,
      );
    fill(selection);
    draw(selection.ref);
    if (event && !nav.contains(document.activeElement)) $('status').focus();
  }
  person.addEventListener('change', () => {
    fill({ vue: view, candidat: person.value, pivot: pivot.value });
    history.replaceState(null, '', selectedHash());
    draw();
  });
  for (const control of [filter, pivot])
    control.addEventListener('change', () => {
      history.replaceState(null, '', selectedHash());
      draw();
    });
  $('next').addEventListener('click', () => moreLines(true));
  window.addEventListener('hashchange', read);
  read();
}
publicData('/api/radar/comprendre.json', root.dataset.empreinte)
  .then(load)
  .catch(() => {
    $('live').hidden = true;
    $('fallback').hidden = false;
    $('message').hidden = false;
    $('message').textContent =
      'Les données de la sélection sont indisponibles ou ont changé. Rechargez la page pour réessayer.';
  });
