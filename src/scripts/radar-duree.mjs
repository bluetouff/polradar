import { el, anchor, svg, publicData, date } from './ui';
import { shiftDay } from '../lib/radar/time.mjs';
import { types } from '../lib/radar/signal-model.mjs';
import {
  states,
  verdicts,
  causes,
  day,
  days,
  score,
  position,
  linkDuree,
  readDuree,
} from '../lib/radar/duree.mjs';

const find = (key) => document.getElementById('rd-' + key);
const root = document.getElementById('rd');
const group = (tag, cls, ...children) => {
  const node = el(tag, undefined, cls);
  node.append(...children);
  return node;
};
const controls = (select, items, selected) => {
  select.replaceChildren(
    ...items.map(([value, label]) => new Option(label, value)),
  );
  select.value = selected;
};
const daysBetween = (a, b) => (Date.parse(b) - Date.parse(a)) / 86400000;
const links = (...items) => group('div', 'rd-links', ...items);
const svgGraph = (width, height) =>
  svg('svg', {
    viewBox: '0 0 ' + width + ' ' + height,
    preserveAspectRatio: 'none',
    'aria-hidden': 'true',
  });
const shortDate = (day) =>
  day.slice(8) + '/' + day.slice(5, 7) + '/' + day.slice(2, 4);

// Categorical axis. The first subsequent wave is never replaced by a later one.
// All columns start at zero. Labels stay outside the scalable drawing.
function drawSignal(signal, byId) {
  const values = signal.vagues.slice(0, 3);
  const ceiling = Math.max(...values.map((w) => w.score), 1);
  const chart = svgGraph(300, 85);
  const labels = el('div', undefined, 'rd-columns');
  const foot = el('div', undefined, 'rd-columns rd-dates');
  const titles = ['Avant', 'Signal', 'Suite'];
  for (let i = 0; i < 3; i++) {
    const wave = values[i];
    const head = group('div', 'rd-col', el('span', titles[i]));
    labels.append(head);
    if (!wave) {
      head.append(el('strong', '?'));
      foot.append(group('div', 'rd-col', el('span', 'En attente')));
      continue;
    }
    const p = byId.get(wave.test);
    const height = (80 * wave.score) / ceiling;
    chart.append(
      svg('rect', {
        x: String(100 * i + 24),
        y: String(83 - height),
        width: '52',
        height: String(height),
        rx: '2',
        fill: [
          'var(--carbon-gray, #91b6bd)',
          'var(--carbon-bright, #83e1c4)',
          'var(--carbon-signal, #f2ca8b)',
        ][i],
      }),
    );
    head.append(el('strong', score(wave.score)));
    foot.append(
      group(
        'div',
        'rd-col',
        el('b', position(wave)),
        el('time', shortDate(p.publication)),
      ),
    );
  }
  chart.append(
    svg('line', {
      x1: '0',
      x2: '300',
      y1: '83',
      y2: '83',
      stroke: 'var(--carbon-edge, #c3ddd9)',
      'vector-effect': 'non-scaling-stroke',
    }),
  );
  return group(
    'figure',
    'rd-figure',
    labels,
    chart,
    foot,
    el(
      'figcaption',
      byId.get(values[0].test).institut + ' · Scores et dates de publication',
    ),
  );
}

// One horizontal band per civil-day run. The adjacent selector exposes all
// transition dates, including those too short to label at mobile widths.
function drawHistory(events, selected, through) {
  const start = events[0].date;
  const total = daysBetween(start, through) + 1;
  const x = (d) => (daysBetween(start, d) * 1000) / total;
  const chart = svgGraph(1000, 30);
  const legend = el('div', undefined, 'rd-legend');
  for (const [i, e] of events.entries()) {
    const end = events[i + 1] ? x(events[i + 1].date) : 1000;
    chart.append(
      svg('rect', {
        x: String(x(e.date)),
        y: '3',
        width: String(end - x(e.date)),
        height: '18',
        class: 'rd-' + e.etat,
      }),
    );
    if (selected.id === e.id) {
      chart.append(
        svg('rect', {
          x: String(x(e.date)),
          y: '25',
          height: '4',
          width: String(Math.max(1, end - x(e.date))),
          fill: 'currentColor',
        }),
      );
    }
  }
  for (const [state, title] of Object.entries(verdicts))
    if (events.some((e) => e.etat === state))
      legend.append(
        group('span', '', el('i', undefined, 'rd-' + state), title),
      );
  const axis = group(
    'div',
    'rd-axis',
    el('span', day(start)),
    el('span', day(through)),
  );
  return group('figure', 'rd-track', axis, chart, legend);
}

function show(doc, state, chosenFreq) {
  const person = find('person'),
    picker = find('signal'),
    freq = find('freq'),
    event = find('event');
  const byId = new Map(doc.preuves.map((p) => [p.id, p]));
  person.value = state.person;
  const name = doc.candidats.find((p) => p.id === state.person).nom;
  find('name').textContent = name;
  const series = doc.signaux.filter((s) => s.candidat === state.person);
  const signal =
    state.signal ||
    series.find((s) => s.id === doc.selection) ||
    series.find((s) => s.etat !== 'isole') ||
    series[0];
  const events = doc.historique.filter(
    (h) =>
      h.candidat === state.person &&
      h.frequence === (state.event?.frequence || chosenFreq || 'parfois'),
  );
  const selected = state.event || events.at(-1);
  const follow = (id) => linkDuree(id, doc.sourceCommit);
  const proof = (id, change) => {
    const p = byId.get(id);
    const expired = change && shiftDay(p.fin, 30) === change.date;
    return group(
      'li',
      '',
      el(
        'strong',
        (expired ? 'Sortie de période · ' : '') + p.institut + ' · ' + p.titre,
      ),
      el(
        'span',
        'Terrain du ' +
          day(p.debut) +
          ' au ' +
          day(p.fin) +
          ' · Publication le ' +
          day(p.publication),
      ),
      links(anchor('Résultats', p.source), anchor('Liste complète', p.url)),
    );
  };
  find('picker').hidden = !signal;
  find('graph').replaceChildren();
  find('evidence').replaceChildren();
  const verdict = find('verdict'),
    explain = find('explain');
  if (signal) {
    const first = signal.vagues[2];
    const labels = series.map((s) => {
      const institute = byId
        .get(s.vagues[1].test)
        .institut.replace('Toluna Harris Interactive', 'Harris');
      return (
        shortDate(s.date) + ' · ' + institute + ' · ' + score(s.vagues[1].score)
      );
    });
    controls(
      picker,
      series.map((s, i) => {
        const label = labels[i];
        const total = labels.filter((l) => l === label).length;
        const index = labels.slice(0, i + 1).filter((l) => l === label).length;
        return [s.id, label + (total > 1 ? ' · ' + index + '/' + total : '')];
      }),
      signal.id,
    );
    verdict.textContent =
      states[signal.etat] +
      (first
        ? ' après ' + days(first.delai)
        : signal.age
          ? ' après ' + days(signal.age)
          : '');
    explain.textContent = first
      ? 'Le ' +
        date(byId.get(first.test).publication) +
        ', ' +
        byId.get(first.test).institut +
        ' place ' +
        name +
        ' ' +
        (first.rang == null && first.parmiDeux == null
          ? 'à un rang incertain'
          : position(first).toLocaleLowerCase('fr')) +
        ' avec ' +
        score(first.score) +
        '.'
      : 'Depuis le ' +
        date(signal.date) +
        ', le Radar ne recense aucune nouvelle mesure comparable pour cette liste.';
    const list = el('ol');
    signal.vagues.forEach((w, i) => {
      const item = proof(w.test);
      item.prepend(
        el(
          'b',
          (i < 2
            ? i
              ? 'Signal'
              : 'Avant le signal'
            : states[w.etat] + ' après ' + days(w.delai)) +
            ' · ' +
            position(w) +
            ' · ' +
            score(w.score),
        ),
      );
      list.append(item);
    });
    const details = group(
      'details',
      '',
      el('summary', 'Les ' + signal.vagues.length + ' vagues et leurs sources'),
      list,
    );
    const latest = signal.vagues.at(-1);
    find('graph').append(
      el(
        'p',
        types[signal.type] +
          ' · ' +
          byId.get(signal.vagues[1].test).titre.replace(/^Premier tour · /, ''),
        'rd-kind',
      ),
      drawSignal(signal, byId),
    );
    if (signal.vagues.length > 3)
      find('graph').append(
        el(
          'p',
          'Dernière vague, ' +
            days(latest.delai) +
            ' après le signal · ' +
            states[latest.etat].toLocaleLowerCase('fr') +
            '.',
        ),
      );
    find('evidence').append(
      details,
      links(
        anchor(
          'Signal initial',
          '/radar/signaux/#vue=journal&signal=' + signal.signal,
        ),
        anchor('Lien du suivi', follow(signal.id)),
      ),
    );
  } else {
    verdict.textContent = 'Aucun signal de ce type';
    explain.textContent =
      'Le Radar ne recense aucun changement de rang ou de score signalé entre deux vagues comparables pour ' +
      name +
      '.';
  }

  const track = find('history');
  track.replaceChildren();
  find('track').querySelector('.rd-controls').hidden = !selected;
  if (selected) {
    freq.value = selected.frequence;
    controls(
      event,
      events
        .toReversed()
        .map((e) => [e.id, day(e.date) + ' · ' + verdicts[e.etat]]),
      selected.id,
    );
    const next = events[events.indexOf(selected) + 1];
    const until = next ? shiftDay(next.date, -1) : doc.asOf;
    const period =
      until === selected.date
        ? 'Le ' + date(selected.date)
        : 'Du ' + day(selected.date) + ' au ' + day(until);
    const tested = selected.oui + selected.non + selected.indetermines;
    const detail = tested
      ? 'Le ' +
        date(selected.date) +
        ', ' +
        (selected.non === tested
          ? (tested === 1
              ? 'le seul test place '
              : 'les ' + tested + ' tests placent ') +
            name +
            ' hors des deux premiers.'
          : name +
            ' figure parmi les deux premiers dans ' +
            selected.oui +
            (selected.oui > 1 ? ' tests' : ' test') +
            ' sur ' +
            tested +
            '.') +
        (selected.indetermines
          ? ' Résultats indéterminés · ' + selected.indetermines + '.'
          : '')
      : 'Les derniers tests sortent des 30 jours observés. Le Radar ne peut plus trancher.';
    const cause =
      selected.cause === 'expiration' && tested
        ? ' Le verdict change sans nouveau test, uniquement parce que la période avance.'
        : tested
          ? ' ' + causes[selected.cause] + '.'
          : '';
    const current =
      '/radar/verifier/#' +
      new URLSearchParams({
        candidat: state.person,
        frequence: selected.frequence,
        jours: '30',
      });
    const then =
      '/radar/memoire/#' +
      new URLSearchParams({ candidat: state.person, date: selected.date });
    track.append(
      group(
        'p',
        'rd-result',
        el('strong', verdicts[selected.etat]),
        ' · ' + period,
      ),
      drawHistory(events, selected, doc.asOf),
      el('p', detail + cause),
      group(
        'details',
        '',
        el('summary', 'Exemples et sources'),
        group('ul', '', ...selected.preuves.map((id) => proof(id, selected))),
      ),
      links(
        anchor('Tests du ' + day(selected.date), then),
        anchor('Vérifier au ' + day(doc.asOf), current),
        anchor('Lien du verdict', follow(selected.id)),
      ),
    );
  } else
    track.append(
      el('p', 'Aucun test disponible dans ces périodes de 30 jours.'),
    );

  const update = (s, id, f) => {
    if (id) history.replaceState(history.state, '', linkDuree(id));
    else
      history.replaceState(
        history.state,
        '',
        '#vue=duree&candidat=' + encodeURIComponent(s.person),
      );
    show(doc, s, f);
  };
  person.onchange = () => update({ person: person.value }, null);
  picker.onchange = () =>
    update(
      {
        person: state.person,
        signal: series.find((s) => s.id === picker.value),
        event: selected,
      },
      picker.value,
    );
  event.onchange = () =>
    update(
      {
        person: state.person,
        signal,
        event: events.find((e) => e.id === event.value),
      },
      event.value,
    );
  freq.onchange = () => {
    const choice = doc.historique.findLast(
      (h) => h.candidat === state.person && h.frequence === freq.value,
    );
    update(
      { person: state.person, signal, event: choice },
      choice?.id,
      freq.value,
    );
  };
  find('notice').textContent = '';
  find('live').hidden = false;
  find('static').hidden = true;
  find('sr').textContent =
    name +
    ' · ' +
    verdict.textContent +
    (selected
      ? ' · ' + verdicts[selected.etat] + ' le ' + date(selected.date)
      : '');
}

let pending;
async function load() {
  const hash = location.hash;
  if (new URLSearchParams(hash.slice(1)).get('vue') !== 'duree') return;
  find('live').hidden = true;
  find('static').hidden = true;
  const notice = find('notice');
  notice.textContent = 'Chargement du suivi…';
  try {
    pending ??= publicData('/api/radar/duree.json', root.dataset.empreinte);
    const doc = await pending;
    if (hash !== location.hash) return;
    const state = readDuree(doc, hash);
    if (!state) {
      notice.replaceChildren(
        'Référence ou édition indisponible. ',
        anchor('Revenir au suivi', '#vue=duree'),
      );
      return;
    }
    show(doc, state);
    if (state.event) find('track').scrollIntoView({ block: 'start' });
  } catch {
    pending = undefined;
    if (hash === location.hash)
      notice.replaceChildren(
        'Suivi indisponible. ',
        anchor('Consulter les éditions archivées', '/radar/editions/'),
      );
  }
}
if (root) {
  window.addEventListener('hashchange', load);
  load();
}
