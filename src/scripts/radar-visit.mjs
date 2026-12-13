import { el, anchor, publicData } from './ui';
import { combined } from '../lib/radar/exploration.mjs';
import { parseQuestion } from '../lib/radar/query.mjs';
import { analyserPhrase, lienAffirmation } from '../lib/radar/affirmations.mjs';
import { visitKey, watchKey } from '../lib/radar/watch-key.mjs';
import '../styles/radar-visit.css';

const panel = document.getElementById('bilan-radar');
const shortcut = document.getElementById('ouvrir-bilan');
const shortcutLabel = shortcut.querySelector('span');
const alertKey = 'polradar.radar.alertes.v1';
const saved = (key) => localStorage.getItem(key);

let explorer;
function load(path, stamp) {
  if (!stamp) throw Error();
  return publicData('/api/radar/' + path + '.json', stamp);
}
function directory() {
  return (explorer ??= load('explorer', panel.dataset.explorer).catch(
    (error) => {
      explorer = null;
      throw error;
    },
  ));
}
export async function searchRadar(text) {
  const { people, rows } = await directory();
  const claim = analyserPhrase(text, people);
  if (claim) return lienAffirmation(claim);
  // Don't silently reinterpret a failed fact check as a search for a list.
  if (
    /\b(?:toujours|jamais|devant|systématiquement|progresse|progression|hausse|baisse|tous les instituts|lorsque|quand)\b/i.test(
      text,
    )
  )
    return null;
  const question = parseQuestion(text, people, [
    ...new Set(rows.map((r) => r.institute)),
  ]);
  return question ? '/radar/explorer/#' + new URLSearchParams(question) : null;
}

const compose = (tag, ...parts) => {
  const node = el(tag);
  node.append(...parts);
  return node;
};
const action = (label, fn) => {
  const button = el('button', label);
  button.type = 'button';
  button.addEventListener('click', fn);
  return button;
};
const date = new Intl.DateTimeFormat('fr-FR', {
  dateStyle: 'medium',
  timeZone: 'Europe/Paris',
});
const day = (s) => date.format(new Date(s + 'T12:00Z'));
const states = new Map(
  Object.entries({
    unknown: 'indéterminée',
    verified: 'vérifiée',
    refuted: 'contredite',
    active: 'condition remplie',
    waiting: 'en attente',
    recorded: 'duel publié',
    convergence: 'avance confirmée sur au moins une liste comparable',
    contraire: 'avance inverse',
    egalite: 'égalité',
    indetermine: 'écarts indéterminés',
    mixte: 'résultats partagés',
    insuffisant: 'trop peu d’instituts',
    separes: 'périmètres distincts',
  }),
);
const alertLabel = (rule, names) => {
  const a = names.get(rule.a),
    b = names.get(rule.b);
  if (rule.kind === 'gap')
    return (
      'Écart entre les 2ᵉ et 3ᵉ sous ' +
      rule.threshold.toLocaleString('fr-FR') +
      ' pt'
    );
  if (rule.kind === 'claim')
    return (
      a +
      ' · ' +
      (rule.frequency === 'parfois' ? 'au moins une fois' : rule.frequency) +
      ' dans les deux premiers'
    );
  if (rule.kind === 'duel') return a + ' face à ' + b;
  return a + ' devant ' + b + ' · ' + rule.minimum + ' instituts';
};
function priorChoices(people) {
  const ids = new Set(people.map(({ id }) => id));
  const result = new Set();
  for (const key of ['polradar.follow.v1', watchKey]) {
    try {
      const raw = saved(key);
      if (!raw || raw.length > 1_000_000) continue;
      const prefs = JSON.parse(raw);
      const choices =
        key === watchKey
          ? prefs.slice(0, 16).map((s) => s?.rule?.id)
          : prefs.candidates;
      for (const id of choices) if (ids.has(id)) result.add(id);
    } catch {
      /* An unrelated watchlist must not prevent setup. */
    }
  }
  return [...result];
}

const count = (n, singular) => n + ' ' + singular + (n === 1 ? '' : 's');
const basis = ({ total, surveys }) =>
  count(total, 'liste') + ' · ' + count(surveys, 'enquête');
const reasons = {
  added: 'Enquête ajoutée',
  addedList: 'Liste ajoutée',
  revised: 'Données révisées',
  expired: 'Terrain hors période',
  missing: 'Liste absente de cette édition',
  other: 'Changement de périmètre',
};
function evidence(items) {
  const box = el('div', undefined, 'rv-why');
  if (!items.length)
    return el('small', 'Le repère ne permet pas d’isoler la cause.');
  const groups = new Map();
  for (const { reason, row } of items) {
    if (!groups.has(reason)) groups.set(reason, []);
    groups.get(reason).push(row);
  }
  for (const [reason, rows] of groups) {
    const line = el('div');
    const row = rows[0];
    line.append(el('strong', reasons[reason]));
    if (!row) line.append(' · Cause non documentée');
    else {
      const link = anchor(
        row.institute + ' · ' + day(row.end),
        '/sondages/#' + new URLSearchParams({ enquete: row.id }),
      );
      if (rows.length > 1) line.append(' · ' + count(rows.length, 'liste'));
      line.append(link);
    }
    box.append(line);
  }
  return box;
}

const positions = {
  all: 'Toujours',
  mixed: 'Selon les listes',
  none: 'Jamais',
  unknown: 'Indéterminé',
  absent: 'Non testé',
};
function ranking(title, cell) {
  const result = compose('dd', el('strong', positions[cell.status]));
  if (cell.total) {
    result.append(
      el('small', cell.yes + ' sur ' + count(cell.total, 'liste')),
      el('small', count(cell.surveys, 'enquête')),
    );
    if (cell.unresolved)
      result.append(
        el(
          'small',
          count(cell.unresolved, 'rang') +
            (cell.unresolved === 1 ? ' indéterminé' : ' indéterminés'),
        ),
      );
  }
  return compose('div', el('dt', title), result);
}
function conclusions(items, names, prior, data) {
  const view = el('details', undefined, 'rv-conclusions');
  view.open = items.length <= 3;
  view.append(
    el(
      'summary',
      count(items.length, 'conclusion') +
        (items.length === 1 ? ' modifiée' : ' modifiées'),
    ),
    el('p', 'Premier tour · Parmi les deux premiers sur les 30 derniers jours'),
  );
  for (const { id, before, now, reasons } of items) {
    const link = lienAffirmation({
      candidat: id,
      frequence: 'constat',
      jours: 30,
      edition: data.sourceCommit,
    });
    const comparison = compose(
      'dl',
      ranking(prior === data.asOf ? 'Avant' : day(prior), before),
      ranking(prior === data.asOf ? 'Maintenant' : day(data.asOf), now),
    );
    view.append(
      compose(
        'section',
        el('h3', names.get(id)),
        comparison,
        evidence(reasons),
        anchor('Vérifier le classement de ' + names.get(id), link),
      ),
    );
  }
  view.append(
    el(
      'small',
      'Chaque relevé compte les listes qui testent cette candidature, selon la date de fin du terrain. Ces fréquences ne mesurent pas une probabilité de qualification.',
    ),
  );
  return view;
}

function alertDetails({ prior, now, reasons, rule }) {
  const scope = {
    claim: 'Listes testées',
    gap: 'Listes sous le seuil',
    duel: 'Première publication',
    lead: 'Dernières vagues par périmètre',
  };
  const title =
    scope[rule.kind] +
    (rule.kind === 'duel' ? '' : ' · ' + rule.days + ' jours');
  return compose(
    'div',
    el('small', title),
    ...(prior ? [el('small', 'Avant · ' + basis(prior))] : []),
    el('small', 'Maintenant · ' + basis(now)),
    evidence(reasons),
  );
}
function changesView(changes, names, prior, data) {
  const list = el('div', undefined, 'rv-lines');
  const group = (values, one, several, describe) => {
    if (!values.length) return;
    const details = el('details');
    details.open = !list.children.length && values.length <= 3;
    const entries = el('ol');
    details.append(
      el(
        'summary',
        values.length + ' ' + (values.length === 1 ? one : several),
      ),
      entries,
    );
    for (const item of values) {
      const [text, url, note, ...more] = describe(item);
      entries.append(
        compose('li', anchor(text, url), el('small', note), ...more),
      );
    }
    list.append(details);
  };
  const survey = (r) => [
    r.institute + ' · ' + day(r.published),
    '/radar/analyses/#' +
      new URLSearchParams({ vue: 'lecture', enquete: r.survey }),
    'Fin du terrain le ' + day(r.end),
  ];
  group(changes.alerts, 'alerte à relire', 'alertes à relire', (item) => [
    alertLabel(item.rule, names),
    item.url,
    item.before !== item.state
      ? (states.get(item.before) ?? 'état précédent inconnu') +
        ' → ' +
        states.get(item.state)
      : 'Pièces ou historique modifiés · ' + states.get(item.state),
    alertDetails(item),
  ]);
  if (changes.qualifications)
    list.append(conclusions(changes.qualifications, names, prior, data));
  if (changes.missingPositions)
    list.append(
      el(
        'p',
        'L’ancien repère ne permet pas de reconstituer le classement précédent.',
      ),
    );
  group(changes.signals, 'signal', 'signaux', ({ item, revised }) => [
    (revised ? 'Signal révisé · ' : '') + item.headline,
    '/radar/signaux/#vue=journal&signal=' + item.id,
    day(item.date) + ' · ' + item.detail,
  ]);
  group(changes.added, 'nouvelle enquête', 'nouvelles enquêtes', survey);
  group(
    changes.updated,
    'enquête mise à jour',
    'enquêtes mises à jour',
    survey,
  );
  group(
    changes.configurations,
    'nouvelle configuration',
    'nouvelles configurations',
    (r) => [
      r.title,
      '/sondages/#' + new URLSearchParams({ enquete: r.id }),
      r.institute + ' · ' + day(r.published),
    ],
  );
  if (changes.removed)
    list.append(
      el(
        'p',
        changes.removed +
          (changes.removed === 1 ? ' enquête absente' : ' enquêtes absentes') +
          ' de cette édition.',
      ),
    );
  if (!list.children.length)
    list.append(el('p', 'Aucun changement relevé pour votre sélection.'));
  return list;
}

function formFor(people, selection, save, first = false) {
  const form = el('form');
  const fieldset = compose('fieldset', el('legend', 'Candidatures à suivre'));
  fieldset.append(
    el(
      'p',
      'Sans sélection, toutes les enquêtes sont incluses. Vos alertes sont toujours vérifiées.',
    ),
  );
  const boxes = el('div', undefined, 'rv-boxes');
  const chosen = new Set(selection);
  const recent = new Set(people.filter((p) => chosen.has(p.id)));
  for (const { id, name } of new Set([...recent, ...people])) {
    const input = el('input');
    input.type = 'checkbox';
    input.value = id;
    input.checked = chosen.has(id);
    boxes.append(compose('label', input, el('span', name)));
  }
  const search = el('input');
  search.type = 'search';
  search.autocomplete = 'off';
  search.id = 'rv-search';
  search.maxLength = 80;
  search.placeholder = 'Chercher un nom';
  search.setAttribute('aria-label', 'Rechercher une candidature');
  const none = el('p', 'Aucun nom trouvé.');
  none.hidden = true;
  const fold = (text) =>
    text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
  search.addEventListener('input', () => {
    for (const label of boxes.children)
      label.hidden = !fold(label.textContent).includes(fold(search.value));
    none.hidden = !!boxes.querySelector('label:not([hidden])');
    boxes.scrollTop = 0;
  });
  search.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      boxes.querySelector('label:not([hidden]) input')?.focus();
    }
  });
  const selected = el('p');
  selected.setAttribute('role', 'status');
  const show = () => {
    const checked = [...boxes.querySelectorAll('input:checked')].map(
      (x) => x.parentElement.textContent,
    );
    selected.textContent = checked.length
      ? checked.join(' · ')
      : 'Toutes les candidatures';
  };
  boxes.addEventListener('change', show);
  show();
  fieldset.append(search, none, boxes, selected);
  const submit = el('button', first ? 'Activer le suivi' : 'Enregistrer');
  submit.type = 'submit';
  form.append(
    fieldset,
    el(
      'p',
      'Sur cet appareil uniquement. Chaque ouverture du bilan actualise le repère. Aucun envoi en arrière-plan.',
    ),
    submit,
  );
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    save([...boxes.querySelectorAll('input:checked')].map((x) => x.value));
  });
  return form;
}

let epoch = 0;
window.addEventListener('storage', (e) => {
  if (e.key === null || e.key === visitKey || e.key === alertKey) {
    if (!panel.hidden) close();
    void visit(false);
  }
});
function close() {
  epoch++;
  panel.hidden = true;
  panel.replaceChildren();
  shortcut.setAttribute('aria-expanded', 'false');
  shortcut.focus();
}
const initialLabel = 'Suivre mes candidats';
export async function visit(open) {
  // A delayed resume must not invalidate an explicit visit still loading.
  if (!open && !panel.hidden) return;
  if (open && !panel.hidden) {
    close();
    return;
  }
  const task = ++epoch;
  if (open) {
    panel.hidden = false;
    shortcut.setAttribute('aria-expanded', 'true');
    panel.replaceChildren(el('p', 'Lecture de l’édition…'));
    panel.focus();
    panel.scrollIntoView({ block: 'start' });
  }
  let raw, rulesRaw;
  const note = el('p');
  note.setAttribute('role', 'status');
  const header = (title) =>
    compose('header', el('h2', title), action('Fermer', close));
  const erase = () => {
    try {
      if (saved(visitKey) !== raw) throw Error();
      localStorage.removeItem(visitKey);
      shortcutLabel.textContent = initialLabel;
      panel.replaceChildren(
        header('Suivi du Radar désactivé'),
        el(
          'p',
          'Le repère et la sélection du Radar ont été effacés. Vos autres suivis restent inchangés.',
        ),
      );
      panel.focus();
      panel.scrollIntoView({ block: 'start' });
    } catch {
      note.textContent =
        'Effacement impossible. Rechargez la page ou vérifiez les réglages de votre navigateur.';
    }
  };
  try {
    raw = saved(visitKey);
    const {
      alertReadings,
      readReference,
      readRules,
      visitChanges,
      visitSnapshot,
    } = await import('../lib/radar/visit.mjs');
    if (task !== epoch) return;
    const previous = readReference(raw);
    if (!previous && !open) {
      shortcutLabel.textContent = initialLabel;
      return;
    }
    rulesRaw = saved(alertKey);
    const data = await directory();
    const people = data.people.filter((p) => p.id !== combined);
    const names = new Map(people.map((p) => [p.id, p.name]));
    const rules = readRules(rulesRaw, people);
    const [feed, doc, paths] = await Promise.all([
      load('signaux', panel.dataset.signals),
      ...(rules.length
        ? [
            load('analyses', panel.dataset.methods),
            load('parcours', panel.dataset.paths),
          ]
        : []),
    ]);
    if (
      [data, feed, doc, paths]
        .filter(Boolean)
        .some(
          (d) =>
            d.version !== 1 ||
            d.sourceCommit !== data.sourceCommit ||
            d.asOf !== data.asOf,
        )
    )
      throw Error();
    const readings = await alertReadings(data, rules, doc, paths);
    if (task !== epoch) return;
    const save = (selection) => {
      try {
        if (saved(visitKey) !== raw || saved(alertKey) !== rulesRaw)
          throw Error();
        const json = JSON.stringify(
          visitSnapshot(data, feed, readings, selection, Date.now()),
        );
        readReference(json);
        localStorage.setItem(visitKey, json);
        raw = json;
        return true;
      } catch {
        note.textContent =
          'Repère non enregistré. Rechargez la page ou vérifiez votre stockage local.';
        return false;
      }
    };
    const activate = (selection) => {
      if (!save(selection)) return;
      panel.replaceChildren(
        header('Votre suivi du Radar'),
        el(
          'p',
          'Repère enregistré pour l’édition du ' +
            day(data.asOf) +
            '. Au prochain passage, ouvrez ce bilan pour voir les changements.',
        ),
        anchor('Gérer les alertes', '/radar/analyses/#vue=alertes'),
        note,
      );
      shortcutLabel.textContent = 'Mon bilan';
      panel.focus();
      panel.scrollIntoView({ block: 'start' });
    };
    if (!previous) {
      const form = formFor(people, priorChoices(people), activate, true);
      panel.replaceChildren(
        header('Depuis votre dernière visite'),
        el(
          'p',
          'Suivez les changements parmi les deux premiers sur 30 jours et retrouvez les enquêtes, listes et signaux ajoutés ou révisés.',
        ),
        form,
        note,
      );
      return;
    }
    const changes = visitChanges(previous, data, feed, readings);
    const any = Object.values(changes).some((v) =>
      Array.isArray(v) ? v.length : v,
    );
    shortcutLabel.textContent = any ? 'Voir les changements' : 'Mon bilan';
    if (!open) return;
    const chosen = previous.selection.map(
      (id) => names.get(id) ?? 'Candidature non retrouvée',
    );
    const settings = compose(
      'details',
      el('summary', 'Modifier mon suivi'),
      formFor(people, previous.selection, activate),
      action('Effacer mon suivi du Radar', erase),
    );
    const links = compose(
      'footer',
      anchor(
        'Mes alertes' + (rules.length ? ' (' + rules.length + ')' : ''),
        '/radar/analyses/#vue=alertes',
      ),
      anchor('Ma veille', '/radar/explorer/#vue=veille'),
      anchor('Mon suivi', '/suivi/'),
    );
    panel.replaceChildren(
      header('Depuis votre dernière visite'),
      el(
        'p',
        'Bilan précédent du ' +
          date.format(previous.at) +
          ' · Édition du ' +
          day(data.asOf) +
          '.',
      ),
      ...(chosen.length === 1 && changes.qualifications
        ? []
        : [
            el(
              'strong',
              chosen.length ? chosen.join(' · ') : 'Toutes les candidatures',
            ),
          ]),
      changesView(changes, names, previous.day, data),
      el(
        'p',
        'Une enquête peut contenir plusieurs listes et signaux. Les ajouts incluent les publications anciennes intégrées depuis votre visite.',
      ),
      links,
      settings,
      note,
    );
    if (save(previous.selection)) shortcutLabel.textContent = 'Mon bilan';
  } catch {
    if (task !== epoch) return;
    shortcutLabel.textContent = 'Ouvrir mon suivi';
    if (open)
      panel.replaceChildren(
        header('Bilan indisponible'),
        el(
          'p',
          'Les données ou le stockage local sont indisponibles. Le repère reste inchangé.',
        ),
        anchor('Ouvrir Mon suivi', '/suivi/'),
        ...(raw ? [action('Effacer mon suivi du Radar', erase)] : []),
        note,
      );
  }
}
