import { el, anchor, publicData, date as longDate } from './ui';
import { shiftDay } from '../lib/radar/time.mjs';
import {
  chart,
  readMemory,
  timeline,
  statements,
  milestones,
  memoryLink,
  reference,
  forCandidate,
  snapshot,
  changesThrough,
  compareDays,
} from '../lib/radar/memory.mjs';

const find = (name) => document.getElementById('rm-' + name);
const root = document.getElementById('rm');
const dayLabel = new Intl.DateTimeFormat('fr-FR', {
  day: 'numeric',
  month: 'short',
  timeZone: 'UTC',
});
const short = (day) => dayLabel.format(new Date(day));
const count = (n, label) =>
  n.toLocaleString('fr-FR') + ' ' + label + (n > 1 ? 's' : '');
const ratio = (s) => (s.total ? s.yes + ' sur ' + s.total : 'Aucun test');
const plural = (n, one, many) => n + ' ' + (n > 1 ? many : one);
const compose = (tag, ...children) => {
  const n = el(tag);
  n.append(...children);
  return n;
};
const notice = find('notice');
function unavailable(message) {
  for (const id of ['panel', 'controls', 'default']) find(id).hidden = true;
  notice.replaceChildren(
    message + ' ',
    anchor('Éditions archivées', '/radar/editions/'),
    ' · ',
    anchor('Revenir à la dernière date', '/radar/memoire/'),
  );
}
const scoreText = (s) =>
  s.qualifie == null
    ? 'Indéterminé'
    : s.qualifie
      ? 'Dans les deux premiers'
      : 'Hors des deux premiers';
function proofRow({ proof: p, score: s }) {
  const value =
    s.score != null
      ? s.score.toLocaleString('fr-FR') + ' %'
      : s.sous != null
        ? 'moins de ' + s.sous.toLocaleString('fr-FR') + ' %'
        : 'Score indisponible';
  const position =
    s.rang != null ? ' · ' + s.rang + (s.rang === 1 ? 'ᵉʳ' : 'ᵉ') : '';
  const row = el('li');
  row.append(
    compose(
      'div',
      el('b', p.institut + ' · ' + longDate(p.publication)),
      el('strong', value + position + ' · ' + scoreText(s)),
    ),
    el('span', p.titre),
    el(
      'small',
      'Terrain du ' +
        short(p.debut) +
        ' au ' +
        longDate(p.fin) +
        ' · Publication le ' +
        longDate(p.publication),
    ),
    compose(
      'div',
      anchor('Résultats', p.source),
      anchor('Questionnaire', p.questionnaire),
      anchor('Liste complète', p.url),
    ),
  );
  return row;
}
function proofList(rows) {
  const list = el('ul', undefined, 'rm-proofs');
  list.append(...rows.map(proofRow));
  return list;
}
function folded(label, items) {
  const block = compose('details', el('summary', label));
  block.addEventListener('toggle', () => {
    if (block.open && block.childElementCount === 1) block.append(items());
  });
  return block;
}
function setup(doc) {
  const person = find('person'),
    to = find('to'),
    from = find('from'),
    range = find('range');
  const filter = find('filter'),
    play = find('play'),
    context = find('context');
  const names = new Map(doc.candidats.map((c) => [c.id, c.nom]));
  const panel = find('panel');
  let selection,
    days,
    rows,
    points,
    events,
    transitions,
    graph,
    through,
    limit,
    timer,
    selected;
  const stop = () => {
    clearInterval(timer);
    timer = null;
    play.textContent = 'Rejouer';
    find('count').setAttribute('aria-live', 'polite');
  };
  function initialize(state) {
    selection = state;
    person.value = state.candidat;
    const face = Array.from(find('faces').content.children).find(
      (n) => n.dataset.person === person.value,
    );
    const portrait = find('portrait');
    portrait.replaceChildren(
      ...(face ? [face.firstElementChild.cloneNode(true)] : []),
    );
    portrait.hidden = !face;
    rows = forCandidate(doc, state.candidat);
    transitions = changesThrough(rows, state.candidat, doc.asOf);
    days = timeline(doc, state.candidat, state.date);
    graph = chart(days);
    range.max = days.length - 1;
    range.disabled = days.length < 2;
    play.disabled = days.length < 2;
    find('start').textContent = short(days[0].date);
    find('end').textContent = short(days.at(-1).date);
    find('max').textContent = 'Maximum · ' + count(graph.maximum, 'test');
    find('journal-title').textContent =
      'Journal des classements · ' + names.get(state.candidat);
    Array.from(find('areas').children).forEach((path, i) =>
      path.setAttribute('d', graph.paths[i]),
    );
    points = doc.journal.filter((event) => event.candidat === state.candidat);
    events = doc.contexte.filter(
      (e) => !e.candidats.length || e.candidats.includes(state.candidat),
    );
    filter.value = '';
    from.value = state.depuis;
    draw();
  }
  function mark() {
    const at = days.indexOf(selected);
    const x = graph.x(at);
    const y = graph.y(selected.yes);
    find('future').setAttribute(
      'd',
      'M' + (x + graph.unit / 2) + ' 0H900V180H' + (x + graph.unit / 2) + 'Z',
    );
    const ref = days.findIndex((d) => d.date === selection.depuis);
    find('reference').setAttribute(
      'd',
      ref >= 0 && ref !== at ? 'M' + graph.x(ref) + ' 5V175' : '',
    );
    const lines = find('cursor').children;
    find('cursor').setAttribute('transform', 'translate(' + x + ' 0)');
    for (const key of ['yes', 'no', 'unresolved'])
      find(key).textContent = selected[key];
    find('total').textContent =
      count(selected.total, 'test') + ' au ' + short(selected.date);
    for (const line of [lines[2], lines[3]]) {
      line.setAttribute('y1', y);
      line.setAttribute('y2', y + 0.01);
    }
    const marks = (dates, y, height) =>
      days
        .slice(0, at + 1)
        .map((day, i) =>
          dates.has(day.date) ? 'M' + graph.x(i) + ' ' + y + 'v' + height : '',
        )
        .join('');
    find('polls').setAttribute(
      'd',
      marks(new Set(rows.map((r) => r.proof.publication)), 182, 9),
    );
    find('events').setAttribute(
      'd',
      context.checked
        ? marks(new Set(through.map((e) => e.date)), 202, 0.01)
        : '',
    );
    find('day').textContent = longDate(selected.date);
    find('prev').disabled = selected.date === doc.debut;
    find('next').disabled = selected.date === doc.asOf;
    range.value = at;
    range.setAttribute(
      'aria-valuetext',
      longDate(selected.date) +
        ' · ' +
        ratio(selected) +
        ' parmi les deux premiers',
    );
  }
  function dayControls() {
    const a = snapshot(rows, person.value, selection.depuis);
    const b = selected;
    const { added, removed } = compareDays(a, b);
    const title = names.get(person.value);
    find('heading').textContent = title;
    find('count').replaceChildren(
      el('strong', ratio(b)),
      el(
        'span',
        b.total
          ? ' parmi les deux premiers · ' + short(b.date)
          : ' · ' + short(b.date),
      ),
    );
    const table = panel.querySelector('table');
    [a, b].forEach((s, i) => {
      const head = table.tHead.rows[0].cells[i + 1];
      head.textContent =
        short(s.date) +
        (a.date.slice(0, 4) !== b.date.slice(0, 4)
          ? ' ' + s.date.slice(0, 4)
          : '');
      for (const [index, key] of [
        'yes',
        'no',
        'unresolved',
        'total',
        'surveys',
      ].entries()) {
        table.tBodies[0].rows[index].cells[i + 1].textContent = s[key];
      }
    });
    find('delta').textContent = steps(added, removed);
    find('explain').href =
      '/radar/evolutions/#' +
      new URLSearchParams({
        vue: 'variations',
        candidat: selection.candidat,
        depuis: a.date,
        date: b.date,
        edition: doc.sourceCommit,
      });
    find('permalink').href = memoryLink(selection, doc.sourceCommit);
    const changes = transitions.filter((c) => c.date <= b.date);
    const current = changes[0];
    const verdict = el('p', undefined, 'rm-verdict');
    verdict.append(
      el('strong', statements[b.status]),
      current ? ' depuis le ' + longDate(current.date) + '.' : '.',
    );
    const details = find('dates');
    details.replaceChildren(verdict);
    const sections = [];
    const append = (label, list) => {
      if (list.length)
        sections.push(
          folded(label + ' (' + list.length + ')', () => proofList(list)),
        );
    };
    append('Tests retenus au ' + longDate(b.date), b.rows);
    append('Tests entrés dans la période', added);
    append('Tests sortis de la période', removed);
    if (changes.length) {
      sections.push(
        folded('Historique de la conclusion', () => {
          const history = el('ol');
          for (const [i, c] of changes.entries()) {
            const label =
              longDate(c.date) +
              (i === changes.length - 1 ? ' · Première observation' : '');
            history.append(
              compose(
                'li',
                anchor(
                  label,
                  memoryLink({
                    candidat: person.value,
                    date: c.date,
                    depuis:
                      c.date === doc.debut ? c.date : shiftDay(c.date, -1),
                  }),
                ),
                el('span', statements[c.status]),
                el('small', steps(c.added, c.removed)),
              ),
            );
          }
          return history;
        }),
      );
    }
    details.append(compose('div', ...sections));
    const archives = doc.archives.filter((ar) => ar.asOf === b.date);
    const edition = el('p', undefined, 'rm-hint');
    edition.append(
      'Reconstitution du ' + longDate(b.date) + ' avec les données actuelles. ',
    );
    if (!archives.length)
      edition.append('Aucune édition conservée pour cette date.');
    else {
      const first = archives.toSorted((x, y) =>
        x.available.localeCompare(y.available),
      )[0];
      edition.append(
        anchor('Édition arrêtée à cette date', first.url),
        (first.availability === 'publication'
          ? ' publiée le '
          : ' observée le ') +
          longDate(first.available) +
          '.',
      );
    }
    details.append(edition);
  }
  function steps(added, removed) {
    if (!added.length && !removed.length)
      return 'Les deux périodes retiennent les mêmes tests.';
    return (
      plural(added.length, 'test ajouté', 'tests ajoutés') +
      ' · ' +
      plural(removed.length, 'sortie de période', 'sorties de période')
    );
  }
  function journal() {
    const items = points.filter(
      (j) =>
        j.date <= selected.date && (!filter.value || j.type === filter.value),
    );
    const featured = items.find((j) => j.id === selection.ref);
    const ordered = featured
      ? [featured, ...items.filter((j) => j !== featured)]
      : items;
    const target = find('journal');
    target.replaceChildren();
    if (!items.length)
      target.append(el('p', 'Aucun constat de ce type avant ou à cette date.'));
    else {
      const summary = el('p', count(items.length, 'constat'), 'rm-hint');
      const earliest = items.at(-1),
        latest = items[0];
      if (earliest.date === latest.date)
        summary.append(' · ' + longDate(latest.date));
      else
        summary.append(
          ' · ',
          anchor('Premier constat le ' + longDate(earliest.date), earliest.url),
          ' · ',
          anchor('Dernier le ' + longDate(latest.date), latest.url),
        );
      target.append(summary);
      for (const [i, j] of ordered.slice(0, limit).entries()) {
        const test = j.preuves.map((id) => rows.find((r) => r.proof.id === id));
        const tag = el('strong', milestones[j.type]);
        tag.dataset.type = j.type;
        const pages = test.map(
          ({ proof }) => /#page=(\d+)$/.exec(proof.source)?.[1],
        );
        const source =
          test[0].proof.institut +
          ' · ' +
          longDate(j.date) +
          (pages.every(Boolean) ? ' · p. ' + pages.join(' et ') : '');
        const line = compose(
          'summary',
          tag,
          el('span', j.motif),
          el('small', source),
        );
        const entry = compose(
          'details',
          line,
          proofList(test),
          anchor('Lien vers ce constat', j.url),
        );
        entry.open = i === 0;
        entry.id = j.id;
        target.append(entry);
      }
    }
    find('more').hidden = ordered.length <= limit;
  }
  function news() {
    const target = find('news');
    find('facts').hidden = !context.checked;
    find('caption').querySelector('span').hidden = !context.checked;
    target.replaceChildren();
    if (!context.checked) return;
    const labels = {
      evenement: 'Événement',
      publication: 'Publication',
      'mise-a-jour': 'Mise à jour',
      declaration: 'Déclaration',
      depot: 'Dépôt',
    };
    const row = (e) => {
      const label =
        e.statut === 'annonce'
          ? 'Date annoncée'
          : (labels[e.nature] ?? 'Repère');
      const item = compose(
        'li',
        el('b', longDate(e.date) + ' · ' + label),
        anchor(e.titre, e.source),
      );
      if (e.publication !== e.date)
        item.append(
          el('small', 'Source publiée le ' + longDate(e.publication)),
        );
      if (e.url) item.append(anchor('Dossier', e.url));
      return item;
    };
    if (through.length) {
      target.append(compose('ul', ...through.slice(0, 4).map(row)));
      if (through.length > 4)
        target.append(
          folded(
            'Autres dates de la frise (' + (through.length - 4) + ')',
            () => compose('ul', ...through.slice(4).map(row)),
          ),
        );
    } else target.append(el('p', 'Aucun fait documenté pour cette sélection.'));
    if (!through.some((e) => e.type === 'medias'))
      target.append(
        compose(
          'p',
          'Aucun relevé électoral daté pour cette sélection. ',
          anchor('Temps de parole', '/radar/#medias-et-sondages'),
        ),
      );
  }
  function draw() {
    const { date, depuis } = selection;
    selected = days.find((day) => day.date === date);
    through = events.filter(
      (e) => e.date >= days[0].date && e.date <= date && e.publication <= date,
    );
    to.value = date;
    from.value = depuis;
    find('from-label').textContent = longDate(depuis);
    find('to-label').textContent = longDate(date);
    from.max = date;
    find('last').disabled = date === doc.asOf;
    mark();
    limit = 4;
    dayControls();
    news();
    journal();
  }
  // Les glissements rapides peuvent dépasser le débit autorisé de
  // l’historique du navigateur. Les chiffres restent synchrones.
  let deferred;
  function update(next, reset = false, dragging = false) {
    notice.replaceChildren();
    if (reset) initialize(next);
    else {
      selection = next;
      draw();
    }
    clearTimeout(deferred);
    const save = () => history.replaceState(null, '', memoryLink(next));
    if (dragging) deferred = setTimeout(save, 300);
    else save();
  }
  function seek(day, dragging = false) {
    const base =
      selection.depuis === reference(doc, selection.date) ||
      selection.depuis > day
        ? reference(doc, day)
        : selection.depuis;
    update(
      { candidat: selection.candidat, date: day, depuis: base },
      !days.some((d) => d.date === day),
      dragging,
    );
  }
  range.oninput = () => {
    stop();
    seek(days[Number(range.value)].date, true);
  };
  find('prev').onclick = () => seek(shiftDay(selected.date, -1));
  find('next').onclick = () => seek(shiftDay(selected.date, 1));
  play.onclick = () => {
    if (timer) {
      stop();
      return;
    }
    if (selected === days.at(-1)) seek(days[0].date);
    play.textContent = 'Pause';
    find('count').setAttribute('aria-live', 'off');
    timer = setInterval(() => {
      seek(days[days.indexOf(selected) + 1].date);
      if (selected === days.at(-1)) stop();
    }, 550);
  };
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) stop();
  });
  window.addEventListener('pagehide', stop);
  root.addEventListener('pointerdown', (e) => {
    if (e.target !== play) stop();
  });
  root.addEventListener('focusin', (e) => {
    if (e.target !== play) stop();
  });
  find('last').onclick = () => {
    stop();
    seek(doc.asOf);
  };
  context.onchange = () => {
    mark();
    news();
  };
  person.onchange = () =>
    update({ ...selection, candidat: person.value, ref: '' }, true);
  from.onchange = () => {
    if (!from.value || !from.checkValidity()) {
      notice.textContent =
        'Choisissez une date antérieure ou égale au jour consulté.';
      from.value = selection.depuis;
      return;
    }
    update({ ...selection, depuis: from.value });
  };
  to.onchange = () => {
    if (!to.value || !to.checkValidity()) {
      notice.textContent =
        'Choisissez une date du ' +
        longDate(doc.debut) +
        ' au ' +
        longDate(doc.asOf) +
        '.';
      to.value = selection.date;
      return;
    }
    seek(to.value);
  };
  filter.onchange = () => {
    limit = 4;
    journal();
  };
  find('more').onclick = () => {
    const index = limit;
    limit += 8;
    journal();
    find('journal').querySelectorAll('summary')[index]?.focus();
  };
  function restore() {
    clearTimeout(deferred);
    stop();
    const state = readMemory(doc, location.hash);
    if (!state || state.obsolete) {
      unavailable(
        state?.obsolete
          ? 'Ce lien cite une autre édition.'
          : 'Cette sélection n’est pas disponible dans cette édition.',
      );
      return;
    }
    notice.replaceChildren();
    find('default').hidden = true;
    panel.hidden = false;
    find('controls').hidden = false;
    initialize(state);
    if (state.ref)
      document.getElementById(state.ref)?.querySelector('summary')?.focus();
  }
  restore();
  window.addEventListener('hashchange', restore);
}
if (root) {
  if (location.hash) find('default').hidden = true;
  notice.textContent = 'Lecture des classements…';
  publicData('/api/radar/memoire.json', root.dataset.empreinte)
    .then((doc) => {
      if (!doc.candidats.length && !location.hash) {
        notice.replaceChildren();
        return;
      }
      setup(doc);
    })
    .catch(() =>
      unavailable('Les classements sont indisponibles pour cette édition.'),
    );
}
