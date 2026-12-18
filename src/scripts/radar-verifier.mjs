import {
  relire,
  ecartsLecture,
  expliquer,
  premiereBascule,
} from '../lib/radar/citations.mjs';
import { shiftDay } from '../lib/radar/time.mjs';
import { el, anchor, publicData, svg } from './ui';
import {
  analyserPhrase,
  candidats,
  fenetres,
  periodesProgression,
  frequences,
  libelleAffirmation,
  lireSelection,
  lienAffirmation,
  verdicts,
  verifierAffirmation,
} from '../lib/radar/affirmations.mjs';
import {
  verifierLecture,
  deuxieme,
} from '../lib/radar/affirmations-lectures.mjs';
import { dossier } from '../lib/radar/dossier.mjs';
import { adresse } from '../lib/radar/dossier-data.mjs';
import { canonicalInstitute } from '../lib/radar/institute.mjs';

const $ = (id) => document.getElementById('rv-' + id);
const root = document.getElementById('rv');
const date = (day) =>
  new Date(day + 'T12:00Z').toLocaleDateString('fr-FR', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'Europe/Paris',
  });
const score = (s) =>
  s.below != null
    ? '< ' + s.below.toLocaleString('fr-FR') + ' %'
    : s.value != null
      ? s.value.toLocaleString('fr-FR') + ' %'
      : 'score inconnu';
const count = (n, label) =>
  n.toLocaleString('fr-FR') + ' ' + label + (n > 1 ? 's' : '');
const cat = { oui: 'Oui', non: 'Non', indetermine: 'Indéterminé' };
function button(label, fn) {
  const b = el('button', label);
  b.type = 'button';
  b.addEventListener('click', fn);
  return b;
}
function block(tag, style, ...nodes) {
  const node = el(tag, undefined, style);
  node.append(...nodes);
  return node;
}
function reference(label, url) {
  const href = adresse(url);
  if (!href) return el('span', label);
  const link = anchor(label, href);
  link.rel = 'noreferrer';
  return link;
}
function error(text) {
  $('saisie').removeAttribute('aria-invalid');
  $('saisie').removeAttribute('aria-describedby');
  $('error').textContent = text;
  $('error').hidden = !text;
  if (text) $('resultat').replaceChildren();
}
function proportion(resume, total) {
  const strip = svg('svg', {
    viewBox: '0 0 600 12',
    width: '600',
    preserveAspectRatio: 'none',
    'aria-hidden': 'true',
  });
  let x = 0;
  for (const [key, fill] of [
    ['oui', 'var(--carbon-silver, #165f57)'],
    ['non', 'var(--carbon-signal, #af4a27)'],
    ['indetermines', 'var(--carbon-gray, #736784)'],
  ]) {
    const width = (600 * resume[key]) / total;
    if (width)
      strip.append(
        svg('rect', { x: String(x), width: String(width), height: '12', fill }),
      );
    x += width;
  }
  return strip;
}
function resumeTexte(r, total) {
  if (!total) return 'Aucune liste ne réunit les conditions demandées.';
  if (r.frequence === 'toujours' && r.non)
    return (
      count(r.non, 'liste') +
      ' sur ' +
      total +
      (r.non === 1 ? ' fait exception.' : ' font exception.')
    );
  if (r.frequence === 'jamais' && r.oui)
    return (
      count(r.oui, 'liste') +
      ' sur ' +
      total +
      (r.oui === 1 ? ' fait exception.' : ' font exception.')
    );
  if (r.verdict === 'indetermine')
    return (
      count(r.indetermines, 'liste') +
      ' sans réponse certaine sur ' +
      total +
      '.'
    );
  if (r.verdict === 'partiel')
    return 'Le résultat dépend de la liste de candidatures testée.';
  return (
    'Critère rempli dans ' +
    r.oui +
    ' ' +
    (r.oui === 1 ? 'liste' : 'listes') +
    ' sur ' +
    total +
    '.'
  );
}
function observation(row, method, name) {
  const label = name(row.a.id) + ' · ' + score(row.a);
  const valeur = row.b
    ? label +
      ' / ' +
      name(row.b.id) +
      ' · ' +
      score(row.b) +
      (row.ecart === 0 ? ' (égalité)' : '')
    : label +
      ' · ' +
      (row.etat === 'indetermine'
        ? 'classement incertain'
        : row.a.rank == null
          ? 'hors des deux premiers'
          : row.a.rank === 1
            ? '1re place'
            : row.a.rank + 'e place');
  return {
    ...row,
    valeur,
    questionnaire: method.questionnaire,
    question: method.wording,
    base: method.base,
    population: method.population,
    recueil: method.method,
  };
}
function evidence(row, name) {
  const item = el('details', undefined, 'rv-item');
  const label = el('span', cat[row.etat] ?? row.etat, 'rv-badge');
  label.dataset.etat = row.etat;
  const brief = block(
    'summary',
    '',
    label,
    block(
      'span',
      'rv-ref',
      el('strong', row.institut),
      el('small', 'Fin du terrain le ' + date(row.fin)),
    ),
    el('span', row.valeur, 'rv-score'),
  );
  const links = block(
    'div',
    'rv-links',
    reference('Source', row.source),
    reference('Voir la liste complète', row.url),
  );
  if (row.notice && row.notice !== row.source)
    links.append(reference('Notice', row.notice));
  if (
    row.questionnaire &&
    row.questionnaire !== row.source &&
    row.questionnaire !== row.notice
  )
    links.append(reference('Questionnaire', row.questionnaire));
  const more = block(
    'div',
    'rv-more',
    el(
      'p',
      'Terrain du ' +
        date(row.debut) +
        ' au ' +
        date(row.fin) +
        ' · Publication le ' +
        date(row.publication),
    ),
    el('p', row.question),
    el('p', 'Base · ' + row.base),
    el('p', 'Population · ' + row.population + ' · ' + row.recueil),
    el('p', 'Candidatures · ' + row.liste.map(name).join(', ')),
    links,
  );
  item.append(brief, more);
  return item;
}
function addShare(head, exportData) {
  const share = button('Citer ou exporter', () => {
    exportData.open = true;
    exportData.querySelector('summary').focus();
    exportData.scrollIntoView({ block: 'center' });
  });
  share.className = 'rv-share';
  head.querySelector('.rv-outcome').append(share);
}
function readingHeader(title, start, end, verdict, explanation) {
  const state = el('strong', verdicts[verdict], 'rv-state');
  state.dataset.verdict = verdict;
  return block(
    'section',
    'rv-report',
    el('h2', title),
    el(
      'p',
      'Terrains terminés du ' + date(start) + ' au ' + date(end),
      'rv-period',
    ),
    block('div', 'rv-outcome', state, el('span', explanation)),
  );
}

// Equal-height marks count observations. Text carries all quantities, including
// unresolved positions, so no decision relies on color or a hover interaction.
function counts(label, values, active, action) {
  const [yes, no, unknown] = values;
  const n = yes + no + unknown;
  const item = button('', action);
  item.className = 'rv-comparison';
  item.setAttribute('aria-pressed', String(active));
  const marks = el('span', undefined, 'rv-marks');
  marks.setAttribute('aria-hidden', 'true');
  for (const [number, category] of [
    [yes, 'oui'],
    [no, 'non'],
    [unknown, 'indetermine'],
  ])
    for (let i = 0; i < number; i++)
      marks.append(el('span', undefined, 'rv-mark-' + category));
  const note = unknown
    ? unknown + ' indéterminé' + (unknown > 1 ? 's' : '')
    : '';
  item.append(
    block('span', 'rv-condition', el('strong', label), el('small', note)),
    marks,
    el('strong', n ? yes + ' / ' + n : 'Aucun test', 'rv-fraction'),
  );
  return item;
}

function varyPresence(data, q, name, navigate) {
  const group = block(
    'section',
    'rv-compare',
    el('h3', 'Dans les deux premiers'),
  );
  for (const presence of ['avec', 'sans']) {
    const option = { ...q, presence };
    const { resume: r } = verifierAffirmation(data, option);
    group.append(
      counts(
        (presence === 'avec' ? 'Avec ' : 'Sans ') + name(q.pivot),
        [r.oui, r.non, r.indetermines],
        presence === q.presence,
        () => navigate(option),
      ),
    );
  }
  group.append(
    el(
      'p',
      'Un trait long pour chaque place dans les deux premiers, court pour les autres, rayé en cas de doute. D’autres candidatures changent aussi entre les listes.',
      'rv-hint',
    ),
  );
  return group;
}

function showWaves(heading, results, rows, candidate) {
  const items = el('ol', undefined, 'rv-waves');
  heading.append(el('h3', 'Écarts entre deux vagues'), items);
  const endpoint = (r) => {
    const link = reference('', r.source);
    link.append(
      el('small', date(r.end)),
      el('strong', score(r.results.find((s) => s.id === candidate))),
    );
    return link;
  };
  for (const { avant, apres, ecart } of results) {
    const left = rows.get(avant),
      right = rows.get(apres);
    const icon = svg('svg', { viewBox: '0 0 100 32', 'aria-hidden': 'true' });
    const start = ecart === 0 ? 16 : ecart > 0 ? 25 : 7;
    icon.append(
      svg('line', {
        x1: '5',
        y1: String(start),
        x2: '95',
        y2: String(32 - start),
        stroke: 'currentColor',
        'stroke-width': '2.5',
      }),
      svg('circle', {
        cx: '5',
        cy: String(start),
        r: '4',
        fill: 'currentColor',
      }),
      svg('circle', {
        cx: '95',
        cy: String(32 - start),
        r: '4',
        fill: 'currentColor',
      }),
    );
    const delta =
      ecart.toLocaleString('fr-FR', { signDisplay: 'exceptZero' }) +
      (Math.abs(ecart) >= 2 ? ' points' : ' point');
    const change = block('span', 'rv-change', icon, el('strong', delta));
    change.dataset.sens = String(Math.sign(ecart));
    items.append(
      block(
        'li',
        '',
        el('strong', left.institute),
        endpoint(left),
        change,
        endpoint(right),
      ),
    );
  }
  heading.append(
    el(
      'p',
      'Chaque ligne relie deux vagues d’une même série. Sélectionnez un score pour ouvrir sa source.',
      'rv-hint',
    ),
  );
}
function pieces(title, observations, name) {
  const list = block('details', 'rv-observations', title);
  list.addEventListener('toggle', () => {
    if (list.open && list.childElementCount === 1)
      list.append(...observations.map((obs) => evidence(obs, name)));
  });
  return list;
}

// Show the individual results even when matching the protocols is impossible.
// One mark means one retained list, never a vote by an institute.
function showInstitutes(target, observations, rows, name) {
  const groups = new Map();
  for (const obs of observations) {
    const institute = canonicalInstitute(obs.institut);
    if (!groups.has(institute)) groups.set(institute, []);
    groups.get(institute).push(obs);
  }
  target.append(
    el('h3', 'Qui arrive deuxième dans chaque liste ?'),
    el(
      'p',
      'Un trait par liste retenue. Les candidatures et les méthodes varient. Ouvrez un institut pour lire les résultats.',
      'rv-hint',
    ),
  );
  for (const [institute, tests] of groups) {
    const names = new Map();
    for (const obs of tests) {
      const id = deuxieme(rows.get(obs.id))?.id;
      names.set(id, (names.get(id) ?? 0) + 1);
    }
    const items = el('span', undefined, 'rv-places');
    for (const [id, n] of names) {
      const marks = el('span', undefined, 'rv-marks');
      marks.setAttribute('aria-hidden', 'true');
      for (let i = 0; i < n; i++)
        marks.append(el('span', undefined, id ? '' : 'rv-mark-indetermine'));
      items.append(
        block(
          'span',
          'rv-place',
          marks,
          el('span', id ? name(id) : 'Rang incertain'),
          el('strong', String(n)),
        ),
      );
    }
    const title = block(
      'summary',
      'rv-institute',
      el('strong', institute),
      items,
    );
    target.append(pieces(title, tests, name));
  }
}

function reading(data, methods, name, q, navigate) {
  const trend = q.lecture === 'progression';
  const result = verifierLecture(data, methods, q);
  const { detail, limites, libelle, conclusion, verdict, debut } = result;
  const head = readingHeader(libelle, debut, data.asOf, verdict, conclusion);
  const byId = new Map(data.rows.map((row) => [row.id, row]));
  const observations = result.preuves.map((id) => {
    const row = byId.get(id);
    const method = methods.get(id);
    const value = trend
      ? row.results.find((s) => s.id === q.candidat)
      : deuxieme(row);
    return {
      id,
      enquete: row.survey,
      institut: row.institute,
      debut: row.start,
      fin: row.end,
      publication: row.published,
      source: row.source,
      url: row.url,
      notice: row.notice,
      liste: row.results.map((r) => r.id),
      etat: trend ? 'Mesure' : value ? '2ᵉ place' : 'Indéterminé',
      valeur: value
        ? name(value.id) + ' · ' + score(value)
        : 'Deuxième place indéterminée',
      question: method.wording,
      questionnaire: method.questionnaire,
      base: method.base,
      population: method.population,
      recueil: method.method,
    };
  });
  const rule = block(
    'section',
    'rv-compare',
    el(
      'h3',
      trend
        ? 'Paires comparables par période'
        : 'Périmètres comparés entre instituts',
    ),
  );
  if (trend) {
    const periods = periodesProgression.map((jours) => ({
      jours,
      detail:
        jours === q.jours
          ? detail
          : verifierLecture(data, methods, { ...q, jours }).detail,
    }));
    const max = Math.max(1, ...periods.map((r) => r.detail.paires.length));
    for (const { jours, detail: d } of periods) {
      const item = button(jours + ' jours', () => navigate({ ...q, jours }));
      item.className = 'rv-comparison';
      item.setAttribute('aria-pressed', String(jours === q.jours));
      const mark = svg('svg', {
        viewBox: '0 0 500 10',
        'aria-hidden': 'true',
        preserveAspectRatio: 'none',
      });
      mark.append(
        svg('rect', {
          x: '0',
          y: '0',
          width: '500',
          height: '10',
          fill: 'var(--carbon-rule, #d9e3e1)',
        }),
        svg('rect', {
          x: '0',
          y: '0',
          width: String((500 * d.paires.length) / max),
          height: '10',
          fill: 'var(--carbon-silver, #165f57)',
        }),
      );
      item.append(mark, el('strong', count(d.paires.length, 'paire')));
      rule.append(item);
    }
    rule.append(
      el(
        'p',
        'Deux terrains de la même série, tous deux dans la période. Les périodes se recouvrent.',
        'rv-hint',
      ),
    );
    if (detail.paires.length) showWaves(rule, detail.paires, byId, q.candidat);
  } else {
    const matches = detail.groupes.filter((g) => g.statut !== 'isole');
    const counts = block(
      'p',
      'rv-volume',
      el(
        'strong',
        detail.groupes.length
          ? matches.length + ' / ' + detail.groupes.length
          : 'Aucun',
      ),
      el('span', 'avec plusieurs instituts'),
    );
    rule.append(counts);
    if (detail.ecartes.length)
      rule.append(
        el(
          'p',
          count(detail.ecartes.length, 'liste') + ' sans périmètre documenté.',
          'rv-hint',
        ),
      );
    for (const g of matches) {
      const group = block(
        'section',
        'rv-agreement',
        el(
          'h3',
          {
            desaccord: 'Désaccord',
            accord: 'Accord',
            incertain: 'Classement incertain',
          }[g.statut],
        ),
      );
      for (const i of g.instituts) {
        const row = block(
          'div',
          'rv-links',
          el('b', i.institut),
          el('span', i.deuxieme ? name(i.deuxieme) : 'Indéterminé'),
        );
        for (const [n, id] of i.preuves.entries()) {
          row.append(reference('Résultats ' + (n + 1), byId.get(id).source));
        }
        group.append(row);
      }
      rule.append(group);
    }
    if (observations.length) showInstitutes(rule, observations, byId, name);
  }
  const exportData = dossier({
    titre: libelle,
    conclusion: verdicts[verdict] + '. ' + conclusion,
    methode: result.methode,
    edition: data.sourceCommit,
    date: data.asOf,
    debut,
    url: lienAffirmation(q),
    observations,
    limites,
    analyse: { ...detail, total: observations.length },
    outil: { mode: 'synthese', vue: 'affirmation', ref: result.id },
  });
  addShare(head, exportData);
  const target = $('resultat');
  target.append(
    head,
    timeline(data, methods, q),
    rule,
    ...limites.map((t) => el('p', t, 'rv-hint')),
  );
  if (trend && observations.length)
    target.append(
      pieces(
        el('summary', 'Examiner les résultats (' + observations.length + ')'),
        observations,
        name,
      ),
    );
  target.append(
    exportData,
    block(
      'nav',
      'rv-links',
      anchor(
        trend ? 'Examiner les méthodes des vagues' : 'Comparer les instituts',
        '/radar/comprendre/#' +
          new URLSearchParams(
            trend
              ? { vue: 'mouvements', candidat: q.candidat }
              : { vue: 'comparaisons', famille: 'instituts' },
          ),
      ),
    ),
  );
}
function permanent(q) {
  const { edition, ...selection } = q;
  return JSON.parse(root.dataset.citations).find(
    (c) =>
      c.verification === lienAffirmation(selection) &&
      (!edition || c.edition === edition),
  );
}
function timeline(data, methods, q) {
  const d = el('details', undefined, 'rv-time');
  d.append(el('summary', 'Comparer deux dates'));
  const saved = permanent(q);
  const form = el('form');
  const field = (title, value) => {
    const input = el('input');
    input.type = 'date';
    input.required = true;
    input.min = shiftDay(data.asOf, -90);
    input.max = data.asOf;
    input.value = value;
    const label = el('label', title);
    label.append(input);
    form.append(label);
    return input;
  };
  const start = field('Du', shiftDay(data.asOf, -15)),
    end = field('Au', data.asOf);
  const go = el('button', 'Comparer');
  go.type = 'submit';
  form.append(go);
  const output = el('div');
  output.setAttribute('aria-live', 'polite');
  const hint = el(
    'p',
    'Reconstitution avec les corrections de l’édition du ' +
      date(data.asOf) +
      '. À chaque date, la même fenêtre de ' +
      q.jours +
      ' jours est appliquée.',
    'rv-hint',
  );
  d.append(hint, form, output);
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    if (!form.reportValidity()) return;
    output.replaceChildren();
    if (start.value >= end.value) {
      output.append(
        el('p', 'Choisissez une date de début antérieure à la date de fin.'),
      );
      start.focus();
      return;
    }
    const a = relire(data, methods, q, start.value),
      b = relire(data, methods, q, end.value);
    const mark = (p) =>
      block(
        'div',
        'rv-period-result',
        el('strong', date(p.arret) + ' · ' + verdicts[p.verdict]),
        el('p', p.conclusion),
      );
    output.append(
      block('div', 'rv-two', mark(a), mark(b)),
      el('p', expliquer(ecartsLecture(a, b))),
    );
    const flip = premiereBascule(data, methods, q, start.value, end.value);
    if (!flip) {
      output.append(
        el('p', 'La conclusion est restée la même sur tout l’intervalle.'),
      );
      return;
    }
    const { delta, avant, apres } = flip;
    output.append(
      el(
        'strong',
        'Premier changement le ' +
          date(flip.date) +
          ' · ' +
          verdicts[avant.verdict] +
          ' → ' +
          verdicts[apres.verdict],
      ),
      el('p', expliquer(delta)),
    );
    for (const [ids, rows, title] of [
      [delta.entrees, apres.observations, 'Nouvelles publications'],
      [delta.sorties, avant.observations, 'Sorties de la période'],
      [
        delta.autres,
        [...avant.observations, ...apres.observations],
        'Autres changements de sélection',
      ],
    ]) {
      if (!ids.length) continue;
      const entries = block(
        'details',
        'rv-time-pieces',
        el('summary', title + ' (' + ids.length + ')'),
      );
      for (const id of ids) {
        const r = rows.find((p) => p.id === id);
        entries.append(
          block(
            'p',
            'rv-time-piece',
            reference(
              r.institut + ' · ' + r.titre + ' · ' + r.description + ' ↗',
              r.source,
            ),
          ),
        );
      }
      output.append(entries);
    }
  });
  return saved
    ? block(
        'div',
        'rv-time-links',
        anchor('Citation permanente et graphique →', saved.url),
        d,
      )
    : d;
}

function start(data, doc) {
  if (
    data.sourceCommit !== root.dataset.edition ||
    data.sourceCommit !== doc.sourceCommit ||
    data.asOf !== doc.asOf
  )
    throw Error('Édition différente');
  const people = candidats(data.people).sort((a, b) =>
    a.name.localeCompare(b.name, 'fr'),
  );
  const pages = new Map(JSON.parse(root.dataset.pages));
  const methods = new Map(
    doc.methods.map((m) => [
      m.id,
      { ...m, questionnaire: adresse(pages.get(m.id)) },
    ]),
  );
  const names = new Map(data.people.map((p) => [p.id, p.name]));
  const name = (id) => names.get(id);
  const dest = $('resultat');
  const initial = {
    candidat: 'melenchon',
    adversaire: 'lisnard',
    frequence: 'toujours',
    jours: 30,
  };
  for (const p of people) {
    $('a').add(new Option(p.name, p.id));
    $('b').add(new Option(p.name, p.id));
    $('pivot').add(new Option(p.name, p.id));
  }
  for (const [key, label] of Object.entries(frequences))
    $('freq').add(new Option(label, key));
  for (const days of periodesProgression)
    $('jours').add(new Option(days + ' jours', String(days)));
  const fields = () => {
    const type = $('type').value;
    $('duo').hidden = type !== 'duo';
    $('personne').hidden = type === 'deuxieme';
    $('frequence').hidden = type !== 'rang' && type !== 'duo';
    $('condition').hidden = type !== 'rang';
    $('personne-pivot').hidden = type !== 'rang' || !$('presence').value;
    $('avec').textContent =
      $('presence').value === 'sans' ? 'Sans qui ?' : 'Avec qui ?';
    for (const field of [$('b'), $('pivot')]) {
      for (const opt of field.options)
        opt.disabled = opt.value === $('a').value;
      if (field.value === $('a').value)
        field.value = people.find((p) => p.id !== $('a').value).id;
    }
    for (const option of $('jours').options) {
      option.hidden = option.disabled =
        type !== 'progression' && !fenetres.includes(Number(option.value));
    }
    if (type !== 'progression' && $('jours').value === '21')
      $('jours').value = '30';
  };
  const preset = (q) => {
    if (q.candidat) $('a').value = q.candidat;
    $('type').value = q.lecture ?? (q.adversaire ? 'duo' : 'rang');
    if (q.adversaire) $('b').value = q.adversaire;
    $('freq').value = q.frequence ?? 'constat';
    $('presence').value = q.presence ?? '';
    if (q.pivot) $('pivot').value = q.pivot;
    $('jours').value = String(q.jours);
    fields();
  };
  for (const field of [$('a'), $('type'), $('presence')])
    field.addEventListener('change', fields);
  function show(q, focus) {
    error('');
    dest.replaceChildren();
    preset(q);
    const titre = libelleAffirmation(q, people);
    if (q.edition && q.edition !== data.sourceCommit) {
      const { edition, ...same } = q;
      error(
        'Ce lien cite une autre édition. Aucun résultat actuel ne lui est attribué.',
      );
      dest.append(
        el('h2', titre),
        el('p', 'Édition demandée · ' + edition),
        ...(permanent(q)
          ? [anchor('Retrouver la citation conservée', permanent(q).url)]
          : []),
        anchor(
          'Relancer sur les données du ' + date(data.asOf),
          lienAffirmation(same),
        ),
      );
      return;
    }
    if (q.lecture) {
      reading(data, methods, name, q, navigate);
      if (focus) dest.focus();
      return;
    }
    const result = verifierAffirmation(data, q);
    const { resume: r, total, excluded, methode } = result;
    const observations = result.resultats.map((row) =>
      observation(row, methods.get(row.id), name),
    );
    const libelle = verdicts[r.verdict];
    const explanation = resumeTexte(r, total);
    const head = readingHeader(
      titre,
      r.debut,
      data.asOf,
      r.verdict,
      explanation,
    );
    if (q.pivot) head.append(varyPresence(data, q, name, navigate));
    else if (total) head.append(proportion(r, total));
    if (r.ecarts?.connus) {
      const { minimum, maximum, egalites } = r.ecarts;
      const gap = (p) => {
        const label =
          p.points.toLocaleString('fr-FR', { signDisplay: 'exceptZero' }) +
          (Math.abs(p.points) >= 2 ? ' points' : ' point');
        const href = adresse(p.url);
        if (!href) return el('span', label);
        const link = anchor(label, href);
        link.setAttribute(
          'aria-label',
          label + ' · ' + p.institut + ' · ' + date(p.fin),
        );
        return link;
      };
      const bounds = el(
        'p',
        'Écart de ' +
          name(q.candidat) +
          ' par rapport à ' +
          name(q.adversaire) +
          ' · ',
        'rv-period',
      );
      bounds.append(gap(minimum));
      if (minimum.points !== maximum.points) bounds.append(' à ', gap(maximum));
      if (egalites) bounds.append(' · ' + count(egalites, 'égalité'));
      head.append(bounds);
    }
    const limits = [
      'Une enquête peut tester plusieurs listes auprès des mêmes personnes. La fréquence observée ne mesure pas une probabilité de qualification.',
      q.adversaire
        ? 'Un score doit être strictement supérieur pour conclure à une avance. Une égalité ne suffit pas.'
        : 'Une égalité qui empêche de départager les deux premières places reste indéterminée.',
      count(excluded.length, 'liste') +
        (excluded.length > 1 ? ' exclues' : ' exclue') +
        (q.pivot
          ? ' hors sélection ou présence indéterminée.'
          : ' pour absence de candidature.'),
      ...(q.pivot
        ? [
            'La présence ou l’absence de la candidature ne suffit pas à expliquer les écarts entre les listes.',
          ]
        : []),
    ];
    const tool = q.pivot
      ? {
          mode: 'synthese',
          vue: 'affirmation',
          candidat: q.candidat,
          frequence: q.frequence,
          jours: q.jours,
          pivot: q.pivot,
          famille: q.presence,
        }
      : { mode: 'affirmation', ...q, format: 'dossier' };
    delete tool.edition;
    const exportData = dossier({
      titre,
      conclusion: libelle + '. ' + explanation,
      methode,
      edition: data.sourceCommit,
      date: data.asOf,
      debut: r.debut,
      url: lienAffirmation(q),
      observations,
      limites: limits,
      analyse: { resume: r, total, exclusions: excluded },
      outil: tool,
    });
    const links = block('nav', 'rv-links');
    if (q.adversaire) {
      links.append(
        anchor(
          'Comparer les dernières vagues',
          '/radar/analyses/#' +
            new URLSearchParams({
              vue: 'alertes',
              regle: 'lead',
              a: q.candidat,
              b: q.adversaire,
              jours: q.jours,
              minimum: 2,
            }),
        ),
      );
    } else if (!q.pivot && q.frequence !== 'constat') {
      links.append(
        anchor(
          'Suivre cette affirmation',
          '/radar/analyses/#' +
            new URLSearchParams({
              vue: 'alertes',
              regle: 'claim',
              a: q.candidat,
              frequency: q.frequence,
              jours: q.jours,
            }),
        ),
      );
    }
    links.append(
      anchor(
        q.pivot
          ? 'Comparer les deux groupes sur 30 jours'
          : 'Voir les configurations sur 30 jours',
        '/radar/comprendre/#' +
          new URLSearchParams({
            vue: 'configurations',
            candidat: q.candidat,
            ...(q.pivot ? { pivot: q.pivot } : {}),
          }),
      ),
    );
    if (!total) {
      dest.append(
        head,
        timeline(data, methods, q),
        el(
          'p',
          'Essayez une autre période ou vérifiez si ces candidatures ont été testées ensemble.',
        ),
        links,
        exportData,
      );
    } else {
      const tabs = el('div', undefined, 'rv-filters');
      tabs.setAttribute('role', 'group');
      tabs.setAttribute('aria-label', 'Filtrer les listes');
      const heading = el('h3');
      const list = el('div');
      const more = button('Voir les listes suivantes', () => append(true));
      let visible = [],
        index = 0;
      function append(focusFirst = false) {
        const first = index;
        const next = visible.slice(index, index + 6);
        for (const obs of next) list.append(evidence(obs, name));
        index += next.length;
        more.hidden = index >= visible.length;
        more.textContent = 'Voir la suite (' + (visible.length - index) + ')';
        if (focusFirst) list.children[first]?.querySelector('summary').focus();
      }
      function choose(kind) {
        visible = observations.filter((o) => !kind || o.etat === kind);
        index = 0;
        list.replaceChildren();
        heading.textContent = kind
          ? cat[kind] + ' · ' + count(visible.length, 'liste')
          : 'Toutes les listes (' + total + ')';
        for (const b of tabs.children)
          b.setAttribute('aria-pressed', String(b.dataset.etat === kind));
        append();
      }
      for (const [key, label, n] of [
        ['oui', 'Oui', r.oui],
        ['non', 'Non', r.non],
        ['indetermine', 'Indéterminé', r.indetermines],
        ['', 'Tout', total],
      ]) {
        const b = button(label + ' · ' + n, () => choose(key));
        b.disabled = n === 0;
        b.dataset.etat = key;
        tabs.append(b);
      }
      choose(
        r.verdict === 'contredit'
          ? q.frequence === 'jamais'
            ? 'oui'
            : 'non'
          : r.verdict === 'indetermine'
            ? 'indetermine'
            : '',
      );
      if (q.frequence === 'jamais')
        head.append(
          el(
            'p',
            '« Oui » désigne les listes où ' +
              name(q.candidat) +
              (q.adversaire
                ? ' devance ' + name(q.adversaire)
                : ' figure dans les deux premiers') +
              '.',
            'rv-period',
          ),
        );
      head.append(
        el(
          'p',
          count(total, 'liste') +
            ' dans ' +
            count(r.enquetes, 'enquête') +
            '. ' +
            limits[2],
          'rv-period',
        ),
      );
      addShare(head, exportData);
      dest.append(
        head,
        timeline(data, methods, q),
        tabs,
        block('section', 'rv-observations', heading, list, more),
        exportData,
        el('p', limits[0], 'rv-hint'),
        links,
      );
    }
    if (focus) dest.focus();
  }
  function navigate(q) {
    $('saisie').value = '';
    $('aide').open = false;
    const url = lienAffirmation(q);
    if (location.pathname + location.hash !== url)
      history.pushState(null, '', url);
    show(q, true);
  }
  function route() {
    if (!location.hash || location.hash === '#methode') {
      show(initial, false);
      if (location.hash === '#methode')
        document.getElementById('methode').open = true;
    } else {
      const s = lireSelection(location.hash, people);
      if (!s) {
        dest.replaceChildren();
        error(
          'Sélection introuvable. Choisissez les candidatures et la période.',
        );
        $('aide').open = true;
        return;
      }
      show(s, false);
    }
  }
  $('saisie').addEventListener('input', () => {
    if ($('saisie').hasAttribute('aria-invalid')) error('');
  });
  $('texte').addEventListener('submit', (e) => {
    e.preventDefault();
    const q = analyserPhrase($('saisie').value, people);
    if (!q) {
      if (
        /(?:progresse|dynamique|hausse|evolution|baisse|évolution|plusieurs instituts)/i.test(
          $('saisie').value,
        )
      ) {
        error(
          'Cette évolution ne peut pas être vérifiée telle quelle. Essayez « Lisnard progresse depuis trois semaines » ou choisissez une candidature et une période.',
        );
        dest.append(
          anchor(
            'Comparer les vagues et les instituts',
            '/radar/comprendre/#vue=mouvements',
          ),
        );
      } else
        error(
          'Phrase non reconnue. Choisissez un critère et une période avec le formulaire. Aucun terme n’a été ignoré.',
        );
      $('saisie').setAttribute('aria-invalid', 'true');
      $('saisie').setAttribute('aria-describedby', 'rv-error');
      $('aide').open = true;
      return;
    }
    navigate(q);
  });
  $('guide').addEventListener('submit', (e) => {
    e.preventDefault();
    const type = $('type').value;
    if (type === 'progression' || type === 'deuxieme') {
      navigate({
        lecture: type,
        ...(type === 'progression' ? { candidat: $('a').value } : {}),
        jours: Number($('jours').value),
      });
      return;
    }
    navigate({
      candidat: $('a').value,
      ...($('duo').hidden ? {} : { adversaire: $('b').value }),
      ...($('personne-pivot').hidden
        ? {}
        : { pivot: $('pivot').value, presence: $('presence').value }),
      frequence: $('freq').value,
      jours: Number($('jours').value),
    });
  });
  for (const [title, query] of [
    ['Mélenchon toujours devant Lisnard ?', initial],
    [
      'Mélenchon toujours qualifié sans Philippe ?',
      {
        candidat: 'melenchon',
        pivot: 'philippe',
        presence: 'sans',
        frequence: 'toujours',
        jours: 30,
      },
    ],
    [
      'Lisnard en hausse sur trois semaines ?',
      { lecture: 'progression', candidat: 'lisnard', jours: 21 },
    ],
    [
      'Même deuxième pour tous les instituts ?',
      { lecture: 'deuxieme', jours: 30 },
    ],
  ]) {
    $('exemples').append(button(title, () => navigate(query)));
  }
  preset(initial);
  window.addEventListener('hashchange', route);
  $('attente').hidden = true;
  $('apercu').hidden = true;
  $('form').hidden = false;
  route();
}
if (root) {
  $('statique').hidden = true;
  $('attente').hidden = false;
  Promise.all([
    publicData('/api/radar/explorer.json', root.dataset.explorer),
    publicData('/api/radar/analyses.json', root.dataset.methodes),
  ])
    .then(([data, doc]) => start(data, doc))
    .catch(() => {
      $('attente').hidden = true;
      $('form').hidden = true;
      $('resultat').replaceChildren();
      $('apercu').open = false;
      $('apercu').hidden = false;
      error(
        'Vérification indisponible. Rechargez la page pour retrouver les données de la même édition.',
      );
      $('error').append(
        ' ',
        anchor('Consulter les enquêtes du Radar', '/radar/enquetes/'),
        '.',
      );
    });
}
