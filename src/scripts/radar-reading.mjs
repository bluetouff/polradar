import { el, anchor, publicData } from './ui';
import { dossier } from '../lib/radar/dossier.mjs';
import { combined } from '../lib/radar/exploration.mjs';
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
  const first = doc.configurations.map((c) => c.candidat);
  const frequencies = new Map(
    people.map((p) => [p.id, first.filter((id) => p.id === id).length]),
  );
  // Pick the most covered roster, breaking ties in the published name order.
  const defaultPerson = people
    .slice()
    .sort((a, b) => frequencies.get(b.id) - frequencies.get(a.id))[0]?.id;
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
    });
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
      link.href = hash(target, { candidat: chosen });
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
    body.replaceChildren();
    const n = visible.length;
    let heading;
    if (view === 'configurations') {
      heading = person.value
        ? name(person.value) + ' dans les deux premiers'
        : 'Configurations du premier tour';
      const parts = pivot.value ? pivotGroups(visible, pivot.value) : null;
      const summary = block('rd-map');
      if (parts) {
        summary.append(
          testsLine('Avec ' + name(pivot.value), parts.avec),
          testsLine('Sans ' + name(pivot.value), parts.sans),
        );
        if (parts.incertain.length)
          summary.append(testsLine('Candidature groupée', parts.incertain));
      } else summary.append(testsLine('Toutes les listes retenues', visible));
      context.append(
        summary,
        text(
          'Chaque trait représente un test de liste. Les décomptes ne mesurent pas une chance de qualification.',
          'rd-note',
        ),
      );
      if (n) {
        const groups = parts
          ? [
              ['Avec ' + name(pivot.value), parts.avec],
              ['Sans ' + name(pivot.value), parts.sans],
              ['Candidature groupée', parts.incertain],
            ]
          : [['Listes retenues', visible]];
        const breakdown = more(
          'Détail par institut et par date',
          text(
            'Présences dans les deux premiers sur les tests de liste du même institut à la même date de fin de terrain.',
            'rd-note',
          ),
        );
        for (const [caption, rows] of groups) {
          if (!rows.length) continue;
          const buckets = new Map();
          for (const line of rows)
            for (const id of line.preuves) {
              const e = proofs.get(id),
                key = label(e);
              if (!buckets.has(key))
                buckets.set(key, { date: e.fin, oui: 0, total: 0, ind: 0 });
              const bucket = buckets.get(key),
                q = score(e, line.candidat).qualifie;
              bucket.total++;
              if (q === true) bucket.oui++;
              if (q == null) bucket.ind++;
            }
          breakdown.append(el('h3', caption));
          for (const [key, bucket] of [...buckets].sort((a, b) =>
            b[1].date.localeCompare(a[1].date),
          )) {
            breakdown.append(
              block(
                'rd-bucket',
                el('span', key),
                el(
                  'b',
                  bucket.oui +
                    ' / ' +
                    bucket.total +
                    (bucket.ind
                      ? ' · ' + count(bucket.ind, 'indéterminé')
                      : ''),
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
