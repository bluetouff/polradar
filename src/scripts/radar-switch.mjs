import { el, anchor, publicData } from './ui';
import { readSwitch, switchPairs, switchView } from '../lib/radar/switch.mjs';
import { dossier } from '../lib/radar/dossier.mjs';

let pending;
async function load(root) {
  pending ??= publicData(
    '/api/radar/comprendre.json',
    root.dataset.empreinte,
  ).catch((error) => {
    pending = null;
    throw error;
  });
  const doc = await pending;
  return { doc, pairs: switchPairs(doc) };
}

function share(doc, pair, view) {
  const observations = [view.a, view.b].map((s, i) => ({
    ...s.proof,
    etat: i ? 'Liste B' : 'Liste A',
    valeur:
      (i ? 'B · ' : 'A · ') +
      s.scores.map((r) => r.name + ' ' + r.value).join(', '),
  }));
  return dossier({
    titre: 'Deuxième place · ' + view.terrain,
    conclusion:
      view.conclusion +
      ' Avance sur le troisième, ' +
      view.a.margin +
      ' pour A et ' +
      view.b.margin +
      ' pour B.',
    methode: doc.methodVersion,
    edition: doc.sourceCommit,
    date: doc.asOf,
    debut: doc.debut,
    url: view.url,
    observations,
    limites: [view.limit, ...pair.comparison.raisons],
    analyse: { ...pair.comparison, ordre: observations.map((s) => s.id) },
    outil: {
      mode: 'comprendre',
      vue: 'comparaisons',
      format: 'dossier',
      ref: pair.id,
    },
  });
}

function choices(doc, pairs, selected) {
  const label = el('label', 'Choisir deux listes du même sondage');
  const field = el('select');
  const groups = new Map();
  for (const pair of pairs) {
    const p = pair.a.proof;
    const v = switchView(doc, pairs, pair);
    if (!groups.has(p.enquete)) {
      const opt = el('optgroup');
      opt.label = v.terrain;
      groups.set(p.enquete, opt);
      field.append(opt);
    }
    const pages =
      v.a.page && v.b.page ? 'p. ' + v.a.page + ' et ' + v.b.page + ' · ' : '';
    groups
      .get(p.enquete)
      .append(
        new Option(
          (v.flip ? 'Inversion' : 'Même ordre') + ' · ' + pages + v.delta,
          pair.id,
          false,
          selected.id === pair.id,
        ),
      );
  }
  const summary = el('p');
  const preview = () => {
    const pair = pairs.find((r) => r.id === field.value);
    const v = switchView(doc, pairs, pair);
    summary.textContent = v.terrain + ' · ' + v.delta;
    go.href = v.url;
  };
  const go = anchor('Afficher la comparaison', selected.url);
  field.addEventListener('change', preview);
  preview();
  label.append(field);
  const box = el('div');
  box.append(label, summary, go);
  return box;
}

function render(root, view) {
  const get = (selector) => root.querySelector(selector);
  get('[data-field]').textContent = view.terrain;
  get('.rsw-comment').textContent = view.conclusion;
  get('.rsw-delta').textContent = view.delta;
  get('[data-proof]').href = view.ref;
  const tabs = get('.rsw-tabs');
  const links = [...tabs.children];
  if (
    links.length !== view.alternatives.length ||
    links.some((a, i) => a.getAttribute('href') !== view.alternatives[i].url)
  ) {
    tabs.replaceChildren(
      ...view.alternatives.map((o) => {
        const a = anchor(o.label, o.url);
        a.title = o.title;
        return a;
      }),
    );
  }
  for (const a of tabs.children) {
    if (a.getAttribute('href') === view.url)
      a.setAttribute('aria-current', 'true');
    else a.removeAttribute('aria-current');
  }
  const track = get('.rsw-track');
  track.dataset.flip = String(view.flip);
  const paths = track.querySelectorAll('path');
  paths[1].setAttribute(
    'd',
    view.flip
      ? 'M5 150C100 150 100 250 195 250'
      : 'M5 150C100 150 100 150 195 150',
  );
  for (const p of [paths[2], paths[3]])
    p.setAttribute(
      'd',
      view.flip
        ? 'M5 250C100 250 100 150 195 150'
        : 'M5 250C100 250 100 250 195 250',
    );
  [view.a, view.b].forEach((side, i) => {
    const link = get('.rsw-head').children[i];
    link.href = side.proof.source;
    link.querySelector('strong span').textContent =
      side.proof.liste.length + ' noms';
    link.lastElementChild.textContent =
      (side.page ? 'Résultats p. ' + side.page : 'Résultats') + ' ↗';
    get('.rsw-margins').children[2 * i].textContent = side.margin;
    const rows = track.querySelectorAll('ol')[i].children;
    side.scores.forEach((s, j) => {
      const name = rows[j].querySelector('b');
      name.textContent = s.short;
      name.title = s.name;
      rows[j].querySelector('strong').textContent = s.value;
      const face = Array.from(get('template').content.children).find(
        (n) => n.dataset.face === s.id,
      );
      rows[j]
        .querySelector('.rsw-face')
        .replaceChildren(
          ...(face ? [face.firstElementChild.cloneNode(true)] : []),
        );
    });
  });
  const detail = get('[data-detail]');
  if (detail) {
    detail.textContent = view.detail;
    get('.rsw-scope a').hidden = view.minimum;
  }
}

// An earlier asynchronous request must never overwrite the selected pair.
export async function openSwitch(root, hash, action) {
  const { doc, pairs } = await load(root);
  const selection = readSwitch(hash, doc.sourceCommit, pairs);
  const pair = selection === undefined ? pairs[0] : selection?.pair;
  const view = pair && switchView(doc, pairs, pair, selection?.inverse);
  return () => {
    const body = root.querySelector('.rsw-body');
    const status = root.querySelector('.rsw-status');
    if (!view || !body) {
      if (body) body.hidden = true;
      root.querySelector('[data-field]').textContent = '';
      status.append(
        selection?.obsolete
          ? 'Cette comparaison cite une autre édition. '
          : 'Cette sélection n’est pas disponible. ',
        anchor('Retrouver les éditions du Radar', '/radar/editions/'),
        ' · ',
        anchor('Revenir au Radar', '#deuxieme'),
      );
      root.focus();
      return;
    }
    body.hidden = false;
    const extra = root.querySelector('.rsw-extra');
    const toggle =
      extra.dataset.action === action && extra.childElementCount > 0;
    extra.replaceChildren();
    for (const b of root.querySelectorAll('.rsw-tools button'))
      b.setAttribute('aria-expanded', 'false');
    render(root, view);
    if (action === 'link') {
      root.focus({ preventScroll: true });
      root.scrollIntoView({ block: 'start' });
    }
    if (toggle || !['more', 'share'].includes(action)) return;
    extra.dataset.action = action;
    const more = action === 'more';
    root
      .querySelector(more ? '[data-more]' : '[data-share]')
      .setAttribute('aria-expanded', 'true');
    const panel = more ? choices(doc, pairs, pair) : share(doc, pair, view);
    extra.append(panel);
    if (!more) panel.open = true;
    panel.querySelector(more ? 'select' : 'summary').focus();
  };
}
