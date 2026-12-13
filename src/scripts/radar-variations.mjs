import { publicData, el, anchor, svg } from './ui';
import { memoryLink, reference, statements } from '../lib/radar/memory.mjs';
import {
  selection,
  variation,
  headings,
  staircase,
  day,
  ratio,
  summary,
  plural,
  path,
} from '../lib/radar/variations.mjs';
const root = document.getElementById('ev');
const by = (id) => document.getElementById('rv-' + id);
const who = by('who'),
  from = by('from'),
  to = by('to'),
  notice = by('notice');
const area = document.getElementById('rv');
const proofList = (rows) => {
  const list = el('ul');
  for (const { proof: p, score: s } of rows) {
    const row = el('li');
    const status =
      s.qualifie == null
        ? 'Indéterminé'
        : s.qualifie
          ? 'Dans les deux premiers'
          : 'Au-delà';
    const value =
      s.score != null
        ? s.score.toLocaleString('fr-FR') + ' %'
        : s.sous != null
          ? 'moins de ' + s.sous.toLocaleString('fr-FR') + ' %'
          : 'Score indisponible';
    row.append(
      el('b', p.institut + ' · ' + day(p.publication)),
      el('span', p.titre),
      el('strong', value + ' · ' + status),
      el('small', 'Terrain du ' + day(p.debut) + ' au ' + day(p.fin)),
      anchor('Résultats', p.source),
      ' · ',
      anchor('Questionnaire', p.questionnaire),
      ' · ',
      anchor('Liste', p.url),
    );
    list.append(row);
  }
  return list;
};
function expandable(label, rows) {
  const details = el('details');
  details.append(label);
  details.addEventListener('toggle', () => {
    if (details.open && details.childElementCount === 1)
      details.append(proofList(rows));
  });
  return details;
}
function render(doc, q) {
  const v = variation(doc, q);
  who.value = v.id;
  from.value = q.depuis;
  to.value = q.date;
  for (const a of area.querySelectorAll('.rv-examples a')) {
    if (a.hash === new URL(path(q), location.href).hash)
      a.setAttribute('aria-current', 'true');
    else a.removeAttribute('aria-current');
  }
  by('kind').textContent = headings[v.cause];
  by('title').textContent = v.title;
  by('detail').textContent = v.detail;
  area.querySelectorAll('.rv-day').forEach((node, i) => {
    const s = i ? v.b : v.a;
    const time = node.querySelector('time');
    time.dateTime = s.date;
    time.textContent = day(s.date);
    node.querySelector('strong').textContent = ratio(s);
    node.querySelector('span').textContent = plural(s.surveys, 'enquête');
  });
  const proofs = by('proofs');
  proofs.replaceChildren();
  area.querySelectorAll('.rv-group').forEach((node, i) => {
    const [label, g] = v.groups[i];
    node.querySelector('b').textContent = g.total;
    const dots = node.querySelector('.rv-dots');
    dots.setAttribute('aria-label', summary(g));
    dots.replaceChildren();
    for (const key of ['yes', 'no', 'unresolved']) {
      for (let j = 0; j < g[key]; j++)
        dots.append(el('i', undefined, 'rv-' + key));
    }
    if (!g.total) dots.append(el('small', 'Aucun'));
    else
      proofs.append(
        expandable(
          el('summary', label + ' · ' + plural(g.total, 'test')),
          g.rows,
        ),
      );
  });
  for (const [label, rows] of [
    ['Entrés puis sortis entre les deux dates', v.transient],
    ['Déjà hors période à la publication', v.late],
  ]) {
    if (rows.length)
      proofs.append(
        expandable(el('summary', label + ' (' + rows.length + ')'), rows),
      );
  }
  by('cal-intro').textContent = v.calendar.length
    ? 'Dates de sortie des tests retenus le ' +
      day(q.date) +
      '. Seul l’effet du calendrier est calculé.'
    : 'Aucun test à retirer au ' + day(q.date) + '.';
  area.querySelector('.rv-cal-key').hidden = !v.calendar.length;
  const plot = by('plot'),
    chart = staircase(v.b, v.calendar);
  plot.hidden = !chart;
  if (chart) {
    plot.querySelector('.rv-fill').setAttribute('d', chart.fill);
    plot.querySelector('.rv-line').setAttribute('d', chart.line);
    const labels = plot.querySelectorAll('span');
    labels[0].textContent = plural(v.b.total, 'test');
    labels[2].textContent = day(q.date);
    labels[3].textContent = day(chart.end);
    plot
      .querySelector('g')
      .replaceChildren(
        ...chart.points.map(({ x, y }) =>
          svg('circle', { cx: x, cy: y, r: 3.5 }),
        ),
      );
  }
  const steps = by('steps');
  steps.replaceChildren();
  for (const { date, removed, after, changed } of v.calendar) {
    const line = el('summary', undefined, 'rv-step'),
      time = el('time', day(date));
    time.dateTime = date;
    line.append(time, el('span', '−' + removed.total), el('b', ratio(after)));
    const block = expandable(line, removed.rows);
    if (changed) {
      block.className = 'rv-change';
      line.append(el('small', statements[after.status]));
    }
    const dot = plot.querySelectorAll('circle')[steps.childElementCount];
    const highlight = () =>
      dot.classList.toggle('rv-hover', block.matches(':hover,:focus-within'));
    for (const event of ['pointerenter', 'pointerleave', 'focusin', 'focusout'])
      block.addEventListener(event, highlight);
    steps.append(block);
  }
  by('link').href = path(q, doc.sourceCommit);
  by('memory').href = memoryLink(q, doc.sourceCommit);
  by('result').hidden = false;
  notice.replaceChildren();
}
let doc,
  loading,
  active = 0;
function problem(text) {
  by('result').hidden = true;
  notice.replaceChildren(
    text + ' ',
    anchor('Revenir aux exemples', '/radar/evolutions/'),
  );
}
function update() {
  if (!doc) return;
  const params = new URLSearchParams(location.hash.slice(1));
  if (params.get('edition') && params.get('edition') !== doc.sourceCommit)
    return;
  const q = { candidat: who.value, depuis: from.value, date: to.value };
  if (!selection(doc, path(q).split('#')[1]))
    return problem(
      'Choisissez deux dates valides, de la plus ancienne à la plus récente.',
    );
  history.replaceState(null, '', path(q));
  render(doc, q);
}
async function route() {
  const request = ++active;
  const hash = location.hash;
  const p = new URLSearchParams(hash.slice(1));
  const vue = p.has('vue') ? p.get('vue') : 'variations';
  const valid =
    hash.length <= 400 &&
    ['variations', 'series', 'duree'].includes(vue) &&
    p.getAll('vue').length <= 1 &&
    (!p.has('edition') ||
      (p.getAll('edition').length === 1 &&
        p.get('edition') === root.dataset.edition));
  for (const section of root.querySelectorAll('[data-panel]'))
    section.hidden = !valid || section.dataset.panel !== vue;
  document.getElementById('ev-invalid').hidden = valid;
  for (const a of root.querySelectorAll('.ev-tabs a')) {
    if (valid && a.dataset.view === vue) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  }
  if (!valid || vue !== 'variations' || !who) return;
  if (hash && !doc) {
    by('result').hidden = true;
    notice.textContent = 'Lecture des tests…';
  }
  try {
    loading ??= publicData('/api/radar/memoire.json', area.dataset.digest);
    doc = await loading;
    if (request !== active) return;
    const q = selection(doc, hash, JSON.parse(area.dataset.initial));
    if (!q || q.obsolete) {
      by('controls').hidden = true;
      problem('Cette sélection est indisponible.');
      return;
    }
    render(doc, q);
    by('controls').hidden = false;
  } catch {
    loading = undefined;
    if (request === active)
      problem('Impossible de vérifier les données de cette édition.');
  }
}
if (who) {
  for (const field of [who, from, to]) field.addEventListener('change', update);
  by('week').addEventListener('click', () => {
    to.value = doc.asOf;
    from.value = reference(doc, doc.asOf);
    update();
  });
}
window.addEventListener('hashchange', route);
void route();
