import { el, anchor, svg, publicData } from './ui';
import { scoreOf, combined } from '../lib/radar/exploration.mjs';
import { selectRows, periodStart } from '../lib/radar/signal-model.mjs';
import {
  parseClaim,
  verifyClaim,
  withdrawalMatches,
  editionState,
} from '../lib/radar/paths.mjs';

const root = document.querySelector('#radar-paths');
const en = document.documentElement.lang.startsWith('en');
const t = (fr, english) => (en ? english : fr);
const alertBox = root.querySelector('#rp-alert');
const announce = (txt) => (root.querySelector('#rp-status').textContent = txt);
const warn = (txt) => {
  alertBox.hidden = !txt;
  alertBox.textContent = txt;
};
const group = (tag, cls, ...nodes) => {
  const node = el(tag, undefined, cls);
  node.append(...nodes);
  return node;
};
const links = (...nodes) => group('div', 'rs-links', ...nodes);
const para = (txt) => el('p', txt);
const details = (label, ...nodes) =>
  group('details', '', el('summary', label), ...nodes);
const tag = (text) => el('span', text, 'rs-tag');
const url = (vue, values = {}) => '#' + new URLSearchParams({ vue, ...values });
const go = (text, vue, opts) => anchor(text, url(vue, opts));
const fmt = (n) => n.toLocaleString(t('fr-FR', 'en-GB'));
const pct = (n) => (n == null ? t('n.d.', 'n/a') : fmt(n) + t(' %', '%'));
const score = (s) => (s?.below != null ? '< ' + pct(s.below) : pct(s?.value));
const delta = (n) =>
  n == null
    ? t('Indéterminé', 'Inconclusive')
    : (n > 0 ? '+' : '') + fmt(n) + ' pt';
const day = (d) =>
  new Intl.DateTimeFormat(t('fr-FR', 'en-GB'), {
    dateStyle: 'medium',
    timeZone: 'UTC',
  }).format(new Date(d));
const rank = (n) =>
  n == null
    ? '?'
    : en
      ? n +
        ({ 1: 'st', 2: 'nd', 3: 'rd', 21: 'st', 22: 'nd', 23: 'rd' }[n] ?? 'th')
      : n + (n === 1 ? 'er' : 'e');
const join = (xs) => xs.join(' · ');
const strip = (r) =>
  r.title.replace(/^[^·]+ · /, '').replace(/^./u, (c) => c.toLocaleUpperCase());
const info = (r) => join([r.institute, day(r.end)]);
const bar = (values, scale = 100) => {
  const graphic = svg('svg', {
    viewBox: '0 0 ' + scale + ' 8',
    preserveAspectRatio: 'none',
    'aria-hidden': 'true',
    class: 'rp-bar',
  });
  let x = 0;
  values.forEach((v, i) => {
    if (v == null) return;
    graphic.append(
      svg('rect', {
        x: String(x),
        width: String(v),
        height: '8',
        class: 'rp-fill-' + i,
      }),
    );
    x += v;
  });
  return graphic;
};
const qsPath = t('/radar/signaux/', '/en/radar/signals/');
const stateLabels = {
  attente: t('En attente', 'Pending'),
  confirme: t('Confirmé', 'Confirmed'),
  'non-confirme': t('Non confirmé', 'Not confirmed'),
  inverse: t('Inversé', 'Reversed'),
  indetermine: t('Indéterminé', 'Inconclusive'),
};

async function start() {
  const [data, doc, feed] = await Promise.all([
    publicData(
      t('/api/radar/explorer.json', '/en/radar/explorer/data.json'),
      root.dataset.explorer,
    ),
    publicData('/api/radar/parcours.json', root.dataset.paths),
    publicData(
      t('/api/radar/signaux.json', '/en/radar/signals/data.json'),
      root.dataset.signals,
    ),
  ]);
  if (
    [doc, feed].some(
      (d) =>
        d.version !== 1 ||
        d.sourceCommit !== data.sourceCommit ||
        d.asOf !== data.asOf,
    )
  )
    throw Error('Edition');
  const rows = new Map(data.rows.map((r) => [r.id, r]));
  const people = new Map(data.people.map((p) => [p.id, p.name]));
  const paths = new Map(doc.paths.map((p) => [p.id, p]));
  const tests = doc.paths.map((p) => rows.get(p.id));
  const signals = new Map(feed.signals.map((s) => [s.id, s]));
  const surveys = [...new Set(tests.map((r) => r.survey))];
  const name = (id) => people.get(id);
  const names = (ids) => ids.map(name).join(' / ');
  const label = (r) => info(r) + ' · ' + strip(r);
  const output = root.querySelector('#rp-result');
  const filters = root.querySelector('#rs-filters');
  const charts = root.querySelector('#rp-charts');
  const nav = root.querySelector('.rs-tabs');
  const tabs = [...nav.querySelectorAll('a')];
  const buttons = new Map(tabs.map((a) => [a.dataset.view, a]));
  const proof = (r) => {
    const page = new URL(r.source).hash.match(/^#page=(\d+)$/)?.[1];
    return links(
      anchor(t('Fiche', 'Record'), r.url),
      anchor(page ? 'PDF p. ' + page : t('Source', 'Source'), r.source),
      anchor(t('Notice', 'Filing'), r.notice),
      tag(
        r.sample
          ? t('Base utile du sondage ', 'Survey base ') + fmt(r.sample)
          : t('Base non précisée', 'Base unavailable'),
      ),
    );
  };
  const roster = (r) =>
    group(
      'div',
      'rp-roster',
      ...r.results.map((s) =>
        group('span', '', name(s.id) + ' ', el('strong', score(s))),
      ),
    );
  const origin = (r) =>
    details(
      t('Liste complète et sources', 'Full list and sources'),
      roster(r),
      proof(r),
    );
  const pathLink = (r) =>
    go(t('Voir les deux tours', 'View both rounds'), 'chemins', { ref: r.id });
  const storageKey = 'polradar.radar.parcours.v1';
  let state, view, query;
  function select(key, label, options, initial, reset = []) {
    const node = el('select');
    node.id = 'rp-' + key;
    for (const [id, title] of options) node.add(new Option(title, id));
    const requested = query.get(key);
    const selected = options.some(([value]) => value === requested)
      ? requested
      : initial;
    if (requested !== null && selected !== requested)
      warn(
        t(
          'Ce filtre est indisponible. Vérifiez la sélection affichée.',
          'This filter is unavailable. Check the selection below.',
        ),
      );
    node.value = selected;
    node.addEventListener('change', () => {
      const changed = { ...state, [key]: node.value };
      for (const k of reset) delete changed[k];
      setState(changed, node.id);
    });
    filters.append(group('label', 'rs-pick', label, node));
    state[key] = selected;
    return selected;
  }
  function period() {
    const days = Number(
      select(
        'jours',
        t('Période', 'Window'),
        ['7', '30', '90', '0'].map((n) => [
          n,
          n === '0'
            ? t('Tout le corpus', 'All records')
            : n + t(' jours', ' days'),
        ]),
        '30',
      ),
    );
    const basis = select(
      'date',
      t('Date retenue', 'Date field'),
      [
        ['end', t('Fin de terrain', 'Fieldwork end')],
        ['published', t('Publication', 'Publication')],
      ],
      'end',
    );
    const pollster = select(
      'institut',
      t('Institut', 'Pollster'),
      [
        ['', t('Tous', 'All')],
        ...[...new Set(tests.map((r) => r.institute))]
          .sort()
          .map((v) => [v, v]),
      ],
      '',
    );
    const scope = (days ? selectRows(data, days, basis) : tests).filter(
      (r) => r.round === 'premier' && (!pollster || r.institute === pollster),
    );
    return {
      scope,
      dates: days
        ? day(periodStart(doc.asOf, days)) + ' → ' + day(doc.asOf)
        : t('Toutes les dates', 'All dates'),
    };
  }
  function header(title, txt) {
    output.append(el('h2', title), para(txt));
  }
  function more(parent, items, make) {
    if (!items.length) {
      parent.append(
        para(
          t(
            'Aucun résultat pour cette sélection.',
            'No results for this selection.',
          ),
        ),
      );
      return;
    }
    let start = 0;
    const control = el('button');
    control.type = 'button';
    parent.append(control);
    function append(focus) {
      const next = items.slice(start, start + 8).map(make);
      control.before(...next);
      start += next.length;
      control.textContent =
        t('Voir la suite', 'Show more') + ' (' + (items.length - start) + ')';
      control.hidden = start === items.length;
      if (focus && next[0]) {
        next[0].tabIndex = -1;
        next[0].focus();
      }
    }
    control.onclick = () => append(true);
    append(false);
  }
  function splitScore(s, cls = '') {
    return group(
      'div',
      'rp-score ' + cls,
      group('span', '', name(s.id), el('strong', score(s))),
      bar([s.value]),
    );
  }
  function runOff(r) {
    const result = group(
      'div',
      'rp-duel',
      ...r.results.map((s, i) => splitScore(s, i ? 'rp-warm' : '')),
      proof(r),
    );
    if (doc.transfers.some((m) => m.id === r.id))
      result.append(
        go(t('Reports publiés', 'Vote transfers'), 'reports', { ref: r.id }),
      );
    return result;
  }
  function routes() {
    const selected = rows.get(query.get('ref'));
    const firstChoice =
      doc.graphics.find((g) => g.key === 'chemins')?.id ?? tests[0]?.id;
    const initial =
      selected?.round === 'premier' ? selected : rows.get(firstChoice);
    if (!initial) {
      output.append(para(t('Aucune liste disponible.', 'No lists available.')));
      return;
    }
    const survey = select(
      'enquete',
      t('Enquête · fin de terrain', 'Survey · fieldwork end'),
      surveys.map((id) => {
        const lists = tests.filter((r) => r.survey === id);
        return [id, info(lists[0]) + ' (' + lists.length + ')'];
      }),
      initial.survey,
      ['ref'],
    );
    const lists = tests
      .filter((r) => r.survey === survey)
      .sort((a, b) => a.id.localeCompare(b.id));
    const chosen = select(
      'ref',
      t('Hypothèse de premier tour', 'First-round scenario'),
      lists.map((r) => [r.id, strip(r)]),
      lists.includes(initial) ? initial.id : lists[0].id,
    );
    const r = rows.get(chosen),
      path = paths.get(chosen);
    const duels = data.rows.filter(
      (d) => d.survey === survey && d.round === 'second',
    );
    const linked = new Set(lists.flatMap((l) => paths.get(l.id).duels));
    const absent = duels.filter((d) => !linked.has(d.id));
    header(
      strip(r),
      info(r) +
        ' · ' +
        t(
          'Scores par question. Les traits relient les mêmes candidatures, sans estimer les reports.',
          'Each question has its own results. Lines connect the same candidate across rounds without estimating transfers.',
        ),
    );
    if (path.duels.length)
      for (const id of path.duels) {
        const d = rows.get(id);
        const chart = group(
          'div',
          'rp-route',
          group(
            'div',
            'rp-columns',
            el('strong', t('Premier tour', 'First round')),
            el('strong', t('Second tour', 'Run-off')),
          ),
        );
        for (const [i, p] of path.leaders.entries()) {
          const left = scoreOf(r, p),
            right = scoreOf(d, p);
          chart.append(
            group(
              'div',
              i ? 'rp-track rp-warm' : 'rp-track',
              el('b', name(p)),
              group(
                'div',
                'rp-track-row',
                el('strong', score(left)),
                el('span', '→'),
                el('strong', score(right)),
              ),
              group('div', 'rp-columns', bar([left.value]), bar([right.value])),
            ),
          );
        }
        chart.append(group('div', 'rp-columns', proof(r), proof(d)));
        output.append(chart);
        if (doc.transfers.some((m) => m.id === id))
          output.append(
            go(t('Voir les reports publiés', 'View transfers'), 'reports', {
              ref: id,
            }),
          );
      }
    else {
      const reason = {
        egalite: t(
          'Égalité à la limite du second tour. Aucun départage.',
          'Tie at the cut-off. No tiebreak.',
        ),
        groupe: t(
          'Option groupée. Les deux personnes ne peuvent pas être identifiées.',
          'Combined polling option. The pair cannot be identified.',
        ),
        incertain: t(
          'Les scores ne permettent pas de déterminer les deux premiers.',
          'Published scores do not establish the top two.',
        ),
        connu: t(
          'Ce duel ne figure pas dans cette enquête.',
          'This survey does not include that match-up.',
        ),
      };
      output.append(
        el('p', reason[path.status], 'rp-callout'),
        ...r.results
          .filter((s) => s.rank != null && s.rank <= 3)
          .map((s) => splitScore(s)),
        proof(r),
      );
    }
    output.append(
      origin(r),
      links(
        go(t('Tester des retraits', 'Explore withdrawals'), 'retrait', {
          ref: r.id,
        }),
        go(
          t('Écart pour la deuxième place', 'Gap for second place'),
          'ecarts',
          { ref: r.id },
        ),
        go(t('Contrôler cette édition', 'Check this edition'), 'integrer', {
          ref: r.id,
          empreinte: path.stamp,
        }),
      ),
    );
    const list = group('div', 'rp-lines');
    for (const l of lists) {
      const p = paths.get(l.id);
      const a = go(strip(l), 'chemins', { ref: l.id });
      if (l.id === chosen) a.setAttribute('aria-current', 'true');
      list.append(
        group(
          'div',
          'rp-choice',
          a,
          el(
            'span',
            p.status === 'connu'
              ? names(p.leaders)
              : p.status === 'egalite'
                ? t('Égalité', 'Tie')
                : t('Indéterminé', 'Inconclusive'),
          ),
          tag(
            p.duels.length
              ? t('Duel testé', 'Matchup tested')
              : p.status === 'connu'
                ? t('Duel absent', 'Untested')
                : '',
          ),
        ),
      );
    }
    output.append(
      el(
        'h3',
        t('Les listes de cette enquête', 'Lists in this survey') +
          ' · ' +
          lists.length,
      ),
      list,
    );
    if (absent.length)
      output.append(
        details(
          t('Autres duels testés', 'Other tested matchups') +
            ' (' +
            absent.length +
            ')',
          para(
            t(
              'Ces duels ne correspondent à aucun duo établi avec certitude dans les listes ci-dessus.',
              'These matchups have no unambiguous match in the lists above.',
            ),
          ),
          ...absent.map(runOff),
        ),
      );
    if (!duels.length)
      output.append(
        para(
          t(
            'Aucun second tour recensé pour cette enquête.',
            'No run-off was recorded for this survey.',
          ),
        ),
      );
  }

  function gaps() {
    const target = paths.has(query.get('ref'))
      ? rows.get(query.get('ref'))
      : null;
    const { scope, dates } = target
      ? { scope: [target], dates: info(target) }
      : period();
    const category = (p) =>
      p.gap == null
        ? 'unknown'
        : p.gap === 0
          ? 'tie'
          : p.gap <= 1
            ? 'close'
            : 'far';
    const buckets = [
      ['tie', t('Égalité', 'Tied')],
      ['close', t('Plus de 0 à 1 pt', 'Above 0 to 1 pt')],
      ['far', t('Plus de 1 pt', 'Over 1 pt')],
      ['unknown', t('Indéterminé', 'Inconclusive')],
    ];
    const count = (k) =>
      scope.filter((r) => category(paths.get(r.id)) === k).length;
    const filter = target
      ? ''
      : select(
          'ecart',
          t('Écart', 'Gap'),
          [['', t('Tous', 'All')], ...buckets],
          '',
        );
    const shown = scope.filter(
      (r) => !filter || category(paths.get(r.id)) === filter,
    );
    header(
      t('La bataille pour la deuxième place', 'The race for second place'),
      dates +
        ' · ' +
        scope.length +
        t(
          ' listes. Écart en points entre les deuxième et troisième scores. Le seuil de 1 point sert à la lecture et ne mesure pas la significativité statistique.',
          ' lists. Difference in percentage points between the second and third scores. The one-point threshold is a reading aid, not a significance test.',
        ),
    );
    if (target)
      output.append(go(t('Toutes les listes', 'All lists'), 'ecarts'));
    else if (scope.length)
      output.append(
        group(
          'div',
          'rp-counts',
          ...buckets.map(([k, label]) => {
            const node = go(label, 'ecarts', {
              ...state,
              ecart: filter === k ? '' : k,
            });
            node.prepend(el('strong', String(count(k))));
            if (filter === k) node.setAttribute('aria-current', 'true');
            return node;
          }),
        ),
      );
    more(output, shown, (r) => {
      const p = paths.get(r.id);
      const item = group(
        'article',
        'rs-entry',
        tag(info(r)),
        el('h3', strip(r)),
      );
      const ids = [...new Set([...p.second, ...p.third])];
      if (p.gap == null)
        item.append(
          para(
            t(
              'Le classement ou le troisième score reste indéterminé.',
              'Rank or the third score is unknown.',
            ),
          ),
        );
      else {
        const lines = group('div', 'rp-gap');
        for (const id of ids) {
          const s = scoreOf(r, id);
          lines.append(
            group(
              'div',
              p.third.includes(id) && p.gap ? 'rp-warm' : '',
              tag(rank(s.rank)),
              splitScore(s),
            ),
          );
        }
        item.append(
          group(
            'div',
            'rp-race',
            lines,
            el(
              'strong',
              p.gap === 0 ? t('Égalité', 'Tied') : fmt(p.gap) + ' pt',
              'rp-margin',
            ),
          ),
        );
      }
      item.append(
        links(pathLink(r), anchor(t('Source', 'Source'), r.source)),
        origin(r),
      );
      return item;
    });
  }
  function check() {
    const { scope, dates } = period();
    const choices = data.people.filter(
      (p) => p.id !== combined && tests.some((r) => scoreOf(r, p.id)),
    );
    const id = select(
      'candidat',
      t('Candidature', 'Candidate'),
      choices.map((p) => [p.id, p.name]),
      choices.find((p) => p.id === 'lisnard')?.id ?? choices[0].id,
    );
    const forms = [
      ['toujours', t('Toujours', 'Always')],
      ['jamais', t('Jamais', 'Never')],
      ['parfois', t('Au moins une fois', 'At least once')],
    ];
    const claim = select(
      'frequence',
      t('Dans les deux premiers', 'In the top two'),
      forms,
      'toujours',
    );
    const form = group('form', 'rp-claim');
    const input = el('input');
    input.type = 'text';
    input.id = 'rp-sentence';
    input.maxLength = 200;
    input.required = true;
    input.autocomplete = 'off';
    input.spellcheck = false;
    input.placeholder = t(
      'Lisnard est systématiquement qualifié au second tour',
      'Lisnard always reaches the run-off',
    );
    const submit = el('button', t('Vérifier', 'Check'));
    submit.type = 'submit';
    form.append(
      group(
        'label',
        'rs-pick',
        t('Ou saisir une déclaration', 'Or enter a statement'),
        input,
      ),
      submit,
    );
    form.onsubmit = (e) => {
      e.preventDefault();
      const parsed = parseClaim(input.value, choices);
      if (!parsed) {
        warn(
          t(
            'Phrase non reconnue. Utilisez les sélecteurs ou reprenez un exemple sans ajouter de condition.',
            'Unsupported claim. Use the controls or follow an example without adding any conditions.',
          ),
        );
        input.setAttribute('aria-invalid', 'true');
        input.focus();
        output.hidden = true;
        return;
      }
      setState(
        { ...state, candidat: parsed.id, frequence: parsed.claim },
        'rp-verdict',
      );
    };
    filters.append(
      form,
      details(
        t(
          'Formulations acceptées, traitement local',
          'Examples and local processing',
        ),
        para(
          t(
            '« Lisnard est toujours qualifié au second tour », « Lisnard ne figure jamais dans les deux premiers », « Lisnard figure au moins une fois dans les deux premiers ». La période et l’institut se règlent ci-dessus. La phrase reste sur cet appareil.',
            '“Lisnard always reaches the run-off”, “Lisnard never finishes in the top two”, “Lisnard finishes in the top two at least once”. Set date and pollster above. Text stays on your device.',
          ),
        ),
      ),
    );
    const result = verifyClaim(scope, id, claim);
    const verdict = el(
      'h2',
      {
        verified: t('Vérifié dans ce périmètre', 'Supported in this selection'),
        refuted: t(
          'Contredit par les résultats',
          'Contradicted by the results',
        ),
        unknown: t('Impossible de conclure', 'Inconclusive'),
      }[result.verdict],
    );
    verdict.tabIndex = -1;
    verdict.id = 'rp-verdict';
    const n = result.yes.length + result.no.length + result.unknown.length;
    output.append(
      tag(
        join([
          name(id),
          forms.find((f) => f[0] === claim)[1] +
            t(' dans les deux premiers', ' in the top two'),
          dates,
        ]),
      ),
      verdict,
      para(
        result.yes.length +
          ' / ' +
          n +
          t(
            ' listes testant cette candidature la placent dans les deux premiers. ',
            ' lists testing this candidate place them in the top two. ',
          ) +
          t(
            'Une égalité au seuil reste indéterminée. Chaque liste compte séparément, y compris au sein d’une même enquête.',
            'A tie at the cut-off is inconclusive. Lists from the same poll count separately.',
          ),
      ),
    );
    const labels = {
      yes: t('Dans les deux premiers', 'In the top two'),
      no: t('Hors des deux premiers', 'Outside the top two'),
      unknown: t('Indéterminé', 'Inconclusive'),
      absent: t('Candidature non testée séparément', 'Not tested individually'),
    };
    const counter = claim === 'toujours' ? 'no' : 'yes';
    for (const k of [
      counter,
      counter === 'no' ? 'yes' : 'no',
      'unknown',
      'absent',
    ]) {
      const groupRows = result[k].map((x) => rows.get(x));
      const block = details(labels[k] + ' · ' + groupRows.length);
      block.open = k === counter && !!groupRows.length;
      if (groupRows.length)
        more(block, groupRows, (r) => {
          const s = scoreOf(r, id);
          const line = group(
            'article',
            'rs-entry',
            tag(info(r)),
            el('h3', strip(r)),
          );
          if (s)
            line.append(
              el(
                'strong',
                score(s) + ' · ' + t('rang ', 'rank ') + rank(s.rank),
              ),
            );
          line.append(
            links(pathLink(r), anchor(t('Source', 'Source'), r.source)),
            origin(r),
          );
          return line;
        });
      output.append(block);
    }
  }
  function follow() {
    const target = doc.followups.find((f) => f.id === query.get('signal'));
    if (query.has('signal') && !target) {
      output.append(
        para(
          t(
            'Signal retiré ou référence inconnue.',
            'Signal removed or reference unknown.',
          ),
        ),
        go(t('Tous les signaux', 'All signals'), 'suivi'),
      );
      return;
    }
    const status = target
      ? ''
      : select(
          'etat',
          t('Dernier constat', 'Latest status'),
          [['', t('Tous', 'All')], ...Object.entries(stateLabels)],
          '',
        );
    const person = target
      ? ''
      : select(
          'candidat',
          t('Candidature', 'Candidate'),
          [
            ['', t('Toutes', 'All')],
            ...data.people
              .filter((p) => feed.signals.some((s) => s.people.includes(p.id)))
              .map((p) => [p.id, p.name]),
          ],
          '',
        );
    const filtered = target
      ? [target]
      : doc.followups.filter(
          (f) =>
            (!status || f.status === status) &&
            (!person || signals.get(f.id).people.includes(person)),
        );
    header(
      t('Durée de vie des signaux', 'What happened after each signal?'),
      t(
        'Le dernier constat porte sur la dernière vague comparable disponible. Les jours sont comptés entre publications, sans déduire une évolution entre deux observations.',
        'Status reflects the last comparable wave. Days run from publication to publication. We infer no continuous trend between observations.',
      ),
    );
    output.append(
      details(
        t('Règles de suivi', 'Tracking rules'),
        para(
          t(
            'Rang ou score, on compare chaque nouvelle vague à celle qui précède le signal. Même sens, retour au niveau initial ou sens opposé donnent respectivement confirmé, non confirmé ou inversé. Pour une entrée ou une sortie, seule la place parmi les deux premiers compte. Une égalité au seuil peut empêcher de conclure.',
            'We compare rank or support with the pre-signal baseline. The same direction confirms the change. Returning to baseline leaves it unconfirmed. Moving in the opposite direction reverses it. Entry and exit depend only on a top-two finish. A tie may prevent a conclusion.',
          ),
        ),
        para(
          t(
            'Les séries conservent le même institut, la liste et la méthode documentée, sans chevauchement de terrain. Une bascule entre listes exige de retrouver les mêmes listes ensemble. Une convergence exige les mêmes instituts. Pour un premier duel, confirmé signifie seulement que la même paire a été retestée sur un terrain ultérieur, tous instituts confondus.',
            'Comparable series require the same pollster, list and documented method with non-overlapping fieldwork. List effects require the same lists in one later survey. Agreement requires the same pollsters. For a first run-off pairing, confirmation means only that a later survey by any pollster tested the pair again.',
          ),
        ),
      ),
    );
    if (target)
      output.append(go(t('Tous les signaux', 'All signals'), 'suivi'));
    else
      output.append(
        para(
          join(
            Object.entries(stateLabels).map(
              ([v, label]) =>
                label + ' ' + filtered.filter((f) => f.status === v).length,
            ),
          ),
        ),
      );
    more(output, filtered, (f) => {
      const s = signals.get(f.id);
      const item = group(
        'article',
        'rs-entry',
        tag(day(s.date) + ' · ' + feed.kinds[s.kind]),
        el('h3', s.headline),
        para(s.detail),
      );
      const last = f.steps.at(-1);
      item.append(
        el(
          'strong',
          stateLabels[f.status] +
            ' · ' +
            (last
              ? t('à J+', 'day +') + last.days + ' · ' + day(last.date)
              : f.age +
                t(' j sans nouvelle mesure', ' days without follow-up')),
          'rp-status rp-' + f.status,
        ),
      );
      const evidence = (ids) =>
        ids.map((ref) => {
          const r = rows.get(ref);
          const scores = s.people.map((p) => {
            const a = scoreOf(r, p);
            return (
              name(p) +
              ' ' +
              score(a) +
              (a?.rank ? ' (' + rank(a.rank) + ')' : '')
            );
          });
          return group(
            'div',
            'rp-step',
            anchor(label(r), r.url),
            el('span', join(scores)),
            anchor(t('Source', 'Source'), r.source),
          );
        });
      const timeline = details(
        t('Chronologie et sources', 'Timeline and sources') +
          ' · ' +
          f.steps.length +
          t(' suites', ' follow-ups'),
        ...evidence(s.rows),
      );
      timeline.open = !!target;
      for (const step of f.steps)
        timeline.append(
          el(
            'strong',
            join([
              day(step.date),
              t('J+', 'Day +') + step.days,
              stateLabels[step.status],
            ]),
          ),
          ...evidence(step.rows),
        );
      item.append(
        timeline,
        links(
          go(t('Lien du suivi', 'Tracking link'), 'suivi', { signal: s.id }),
          anchor(
            t('Signal initial', 'Original signal'),
            qsPath + url('journal', { signal: s.id }),
          ),
        ),
      );
      return item;
    });
  }

  function transfers() {
    if (!doc.transfers.length) {
      output.append(
        para(t('Aucun report documenté.', 'No transfer tables available.')),
      );
      return;
    }
    const id = select(
      'ref',
      t('Enquête et duel', 'Survey and matchup'),
      doc.transfers.map((m) => [
        m.id,
        info(rows.get(m.id)) + ' · ' + names(m.finalists),
      ]),
      doc.transfers[0].id,
    );
    const item = doc.transfers.find((m) => m.id === id);
    const duel = rows.get(id);
    header(
      names(item.finalists),
      info(duel) +
        ' · ' +
        t(
          'Pour chaque choix de premier tour, comment se répartissent les intentions au second tour ?',
          'How do first-round voters say they would vote in this run-off?',
        ),
    );
    const labels = [
      ...item.finalists.map(name),
      t(
        'Blanc, nul, abstention ou sans réponse',
        'Blank, invalid, abstain or no answer',
      ),
    ];
    const legend = group(
      'div',
      'rp-legend',
      ...labels.map((v, i) => el('span', v, 'rp-key-' + i)),
    );
    const table = group('div', 'rp-matrix', legend);
    for (const g of item.groups) {
      const n =
        g.sample == null
          ? t('Effectif non publié', 'Group size unavailable')
          : 'n = ' + fmt(g.sample);
      const line = group(
        'div',
        'rp-transfer',
        group('div', '', el('strong', names(g.first)), tag(n)),
      );
      const total = g.values.reduce((sum, v) => sum + (v ?? 0), 0);
      const values = group(
        'div',
        'rp-values',
        ...g.values.map((v, i) =>
          group(
            'div',
            'rp-key-' + i,
            el('span', labels[i], 'rb-sr'),
            el(
              'span',
              i === 2
                ? t('Autres réponses', 'Other responses')
                : labels[i].split(' ').slice(1).join(' '),
              'rp-transfer-key',
            ),
            el('strong', pct(v)),
          ),
        ),
      );
      line.append(
        group('div', '', values, bar(g.values, Math.max(total, 100))),
      );
      table.append(line);
    }
    output.append(
      table,
      para(
        t(
          'Les groupes et la dernière colonne restent ceux du rapport. Les valeurs sont arrondies et peuvent totaliser 101 %. Une valeur non publiée reste inconnue. Les petits groupes appellent à la prudence.',
          'Groups and the final column follow the report. Values are rounded and can sum to 101%. Unpublished figures remain unknown. Small groups warrant caution.',
        ),
      ),
      links(
        anchor(
          t('Tableau Odoxa · p. ', 'Odoxa table · p. ') + item.page,
          item.source,
        ),
        anchor(t('Notice', 'Filing'), duel.notice),
        anchor(t('Fiche du duel', 'Run-off record'), duel.url),
      ),
      para(
        t(
          'Base du duel, tous électorats confondus, ',
          'Run-off base across all groups, ',
        ) +
          (duel.sample ? fmt(duel.sample) : t('inconnue', 'unknown')) +
          t(
            '. Les effectifs de chaque groupe ne se déduisent pas de cette base.',
            '. This does not give the size of each group.',
          ),
      ),
    );
    const direct = doc.paths.filter((p) => p.duels.includes(id));
    if (direct.length)
      output.append(
        details(
          t('Listes avec ce duo en tête', 'Lists led by this pair'),
          ...direct.map((p) =>
            go(strip(rows.get(p.id)), 'chemins', { ref: p.id }),
          ),
        ),
      );
  }
  function remove() {
    const options = doc.withdrawals;
    const suggested = options.find((w) => w.without.length <= 2) ?? options[0];
    const ref = select(
      'ref',
      t('Liste de départ', 'Starting list'),
      tests.map((r) => [r.id, label(r)]),
      suggested?.before ?? tests[0].id,
      ['sans'],
    );
    const r = rows.get(ref);
    const choices = options.filter((w) => w.before === ref);
    const valid = r.results.map((s) => s.id).filter((id) => id !== combined);
    const requested = query.has('sans')
      ? query.get('sans').split(',').filter(Boolean)
      : ref === suggested?.before
        ? suggested.without
        : [];
    const invalid =
      requested.some((id) => !valid.includes(id)) ||
      new Set(requested).size !== requested.length;
    const without = invalid ? [] : requested;
    if (invalid)
      warn(
        t(
          'Sélection de retraits invalide. Choisissez les noms dans cette liste.',
          'Invalid withdrawals. Select candidates from this list.',
        ),
      );
    state.sans = without.join(',');
    header(
      strip(r),
      info(r) +
        ' · ' +
        t(
          'Retirez une ou plusieurs candidatures. Seule une liste identique après ces retraits, testée dans la même enquête, donne des résultats.',
          'Remove one or more names. Results require exactly the remaining list to have been tested in the same survey.',
        ),
    );
    if (choices.length) {
      const presets = links(
        ...choices.map((w) =>
          go(t('Sans ', 'Without ') + names(w.without), 'retrait', {
            ref,
            sans: w.without.join(','),
          }),
        ),
      );
      output.append(
        details(
          t(
            'Retraits documentés pour cette liste',
            'Documented withdrawals from this list',
          ) +
            ' · ' +
            choices.length,
          presets,
        ),
      );
    }
    const field = group(
      'fieldset',
      'rp-remove',
      el('legend', t('Candidatures à retirer', 'Candidates to remove')),
    );
    for (const id of valid) {
      const input = el('input');
      input.type = 'checkbox';
      input.id = 'rp-out-' + id;
      input.checked = without.includes(id);
      input.onchange = () =>
        setState(
          {
            ref,
            sans: (input.checked
              ? [...without, id]
              : without.filter((p) => p !== id)
            ).join(','),
          },
          input.id,
        );
      field.append(group('label', '', input, name(id)));
    }
    output.append(
      field,
      links(
        go(t('Tout rétablir', 'Restore all'), 'retrait', { ref, sans: '' }),
        pathLink(r),
      ),
    );
    if (!without.length) {
      output.append(origin(r));
      return;
    }
    const matches = withdrawalMatches(options, ref, without);
    if (!matches.length) {
      output.append(
        el(
          'p',
          t(
            'Cette liste précise n’a pas été retrouvée dans la même enquête. Aucun score n’est recalculé.',
            'No exact match appears in this survey. No scores are estimated.',
          ),
          'rp-callout',
        ),
        para(
          t('Liste recherchée · ', 'Remaining list · ') +
            names(
              r.results.map((s) => s.id).filter((id) => !without.includes(id)),
            ),
        ),
        origin(r),
      );
      return;
    }
    for (const w of matches) {
      const after = rows.get(w.after);
      const pair = data.pairs.find((p) => p.id === w.id);
      output.append(
        el('h3', t('Liste testée · ', 'Tested list · ') + strip(after)),
        para(
          t(
            'Différences de scores en points entre deux questions. Elles ne mesurent ni un transfert de voix ni l’effet causal du retrait.',
            'Differences in percentage points across two questions. They measure neither transfers nor the causal effect of a withdrawal.',
          ),
        ),
      );
      const table = el('table', undefined, 'rp-comparison');
      table.append(
        group(
          'thead',
          '',
          group(
            'tr',
            '',
            ...[
              t('Candidature', 'Candidate'),
              t('Départ', 'Initial'),
              t('Sans', 'After'),
              t('Écart', 'Gap'),
            ].map((v) => el('th', v)),
          ),
        ),
      );
      const body = el('tbody');
      for (const change of w.changes) {
        const { id, delta: d } = change;
        body.append(
          group(
            'tr',
            '',
            el('th', name(id)),
            el('td', score(scoreOf(r, id))),
            el('td', score(scoreOf(after, id))),
            el(
              'td',
              delta(d),
              d > 0 ? 'rp-confirme' : d < 0 ? 'rp-inverse' : '',
            ),
          ),
        );
      }
      table.append(body);
      output.append(
        table,
        el('h3', t('Liste initiale', 'Starting list')),
        proof(r),
        el('h3', t('Après retrait', 'After withdrawal')),
        proof(after),
        links(
          anchor(t('Comparaison complète', 'Full comparison'), pair.url),
          pathLink(after),
        ),
      );
    }
  }
  const messages = {
    identique: t('Données d’origine inchangées', 'Original data unchanged'),
    modifie: t(
      'Données d’origine modifiées. Revérifiez les chiffres et les sources.',
      'Original data changed. Check the figures and sources again.',
    ),
    retire: t(
      'Référence retirée ou inconnue. Vérification impossible.',
      'Unknown or withdrawn record. Unable to verify.',
    ),
  };
  function watches() {
    const list = JSON.parse(localStorage.getItem(storageKey) ?? '[]');
    if (!Array.isArray(list)) return [];
    return list
      .filter(
        (w) =>
          typeof w?.ref === 'string' &&
          /^[a-z0-9-]{1,160}$/.test(w.ref) &&
          typeof w.stamp === 'string' &&
          /^[a-f0-9]{24}$/.test(w.stamp),
      )
      .slice(0, 20);
  }
  function alerts() {
    try {
      const changes = watches().filter(
        (w) => editionState(w.ref, w.stamp, doc.paths) !== 'identique',
      );
      if (changes.length) {
        warn(
          t(
            'Éditions à revérifier sur cet appareil · ',
            'Saved editions needing review · ',
          ) +
            changes.length +
            ' ',
        );
        alertBox.append(go(t('Consulter', 'Review'), 'integrer'));
      }
    } catch {
      /* storage can be disabled */
    }
  }
  function embed() {
    const ref = query.get('ref'),
      stamp = query.get('empreinte');
    if (ref || stamp) {
      const status = editionState(ref, stamp, doc.paths);
      if (!ref || !/^[a-f0-9]{24}$/.test(stamp ?? ''))
        warn(
          t(
            'Référence de contrôle incomplète.',
            'Incomplete verification link.',
          ),
        );
      else {
        state.ref = ref;
        state.empreinte = stamp;
        output.append(el('p', messages[status], 'rp-callout'));
        if (paths.has(ref))
          output.append(go(label(rows.get(ref)), 'chemins', { ref }));
      }
    }
    try {
      const saved = watches();
      if (saved.length)
        output.append(
          el(
            'h3',
            t(
              'Contrôle à chaque visite de cette page',
              'Checked each time you visit this page',
            ),
          ),
        );
      for (const w of saved) {
        const remove = el('button', t('Ne plus suivre', 'Stop tracking'));
        remove.type = 'button';
        remove.onclick = () => {
          try {
            localStorage.setItem(
              storageKey,
              JSON.stringify(saved.filter((item) => item.ref !== w.ref)),
            );
            setState({}, 'rp-charts');
          } catch {
            warn(t('Stockage indisponible.', 'Storage unavailable.'));
          }
        };
        output.append(
          links(
            rows.has(w.ref) ? pathLink(rows.get(w.ref)) : tag(w.ref),
            el(
              'span',
              (rows.has(w.ref) ? label(rows.get(w.ref)) + ' · ' : '') +
                messages[editionState(w.ref, w.stamp, doc.paths)],
            ),
            remove,
          ),
        );
      }
    } catch {
      warn(
        t(
          'Suivi local indisponible. Conservez le lien de contrôle.',
          'Local tracking unavailable. Keep the verification link.',
        ),
      );
    }
  }
  for (const button of charts.querySelectorAll('.rp-watch')) {
    button.hidden = false;
    button.onclick = () => {
      try {
        const { ref, stamp } = button.dataset;
        const saved = watches().filter((w) => w.ref !== ref);
        if (saved.length >= 20) {
          warn(
            t(
              'Vingt éditions sont déjà suivies.',
              'Already tracking twenty editions.',
            ),
          );
          return;
        }
        localStorage.setItem(
          storageKey,
          JSON.stringify([...saved, { ref, stamp }]),
        );
        render();
        announce(
          t(
            'Édition suivie sur cet appareil.',
            'Tracking this edition on this device.',
          ),
        );
      } catch {
        warn(
          t(
            'Suivi local indisponible. Conservez le lien de contrôle.',
            'Local tracking unavailable. Keep the verification link.',
          ),
        );
      }
    };
  }
  for (const button of charts.querySelectorAll('.rp-copy')) {
    button.hidden = false;
    button.onclick = async () => {
      const box = button.closest('details').querySelector('textarea');
      try {
        await navigator.clipboard.writeText(box.value);
        button.textContent = t('Code copié', 'Code copied');
        announce(button.textContent);
      } catch {
        box.select();
        button.textContent = t(
          'Code sélectionné, copiez-le',
          'Code selected, copy it',
        );
      }
    };
  }
  const renderers = {
    chemins: routes,
    ecarts: gaps,
    verifier: check,
    suivi: follow,
    reports: transfers,
    retrait: remove,
    integrer: embed,
  };
  function render() {
    warn('');
    alerts();
    query = new URLSearchParams(location.hash.slice(1));
    view = buttons.has(query.get('vue')) ? query.get('vue') : 'chemins';
    state = {};
    for (const [key, a] of buttons)
      if (key === view) a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
    filters.replaceChildren();
    output.replaceChildren();
    renderers[view]();
    root.querySelector('#rp-coverage').hidden = view !== 'chemins';
    charts.hidden = view !== 'integrer';
    charts.tabIndex = -1;
    filters.hidden = !filters.childElementCount;
    nav.hidden = false;
    output.hidden = false;
    announce(
      buttons.get(view).textContent +
        ' · ' +
        (output.querySelector('h2')?.textContent ??
          output.firstElementChild?.textContent ??
          ''),
    );
  }
  function setState(next, focus) {
    history.replaceState(null, '', url(view, next));
    render();
    document
      .getElementById(focus)
      ?.focus({ preventScroll: focus !== 'rp-verdict' });
  }
  render();
  window.addEventListener('hashchange', () => {
    const focusInTabs = nav.contains(document.activeElement);
    render();
    if (!focusInTabs) buttons.get(view).focus({ preventScroll: true });
    nav.scrollIntoView({ block: 'nearest' });
  });
}
start().catch(() => {
  warn(
    t(
      'Les données de cette édition sont indisponibles. Rechargez la page pour réessayer.',
      'This edition is unavailable. Reload the page to try again.',
    ),
  );
});
