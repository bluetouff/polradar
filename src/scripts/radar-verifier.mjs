import { el, anchor, publicData, svg } from './ui';
import {
  analyserPhrase,
  candidats,
  fenetres,
  frequences,
  libelleAffirmation,
  lireSelection,
  lienAffirmation,
  verdicts,
  verifierAffirmation,
} from '../lib/radar/affirmations.mjs';
import { dossier } from '../lib/radar/dossier.mjs';
import { adresse } from '../lib/radar/dossier-data.mjs';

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
  n.toLocaleString('fr-FR') + ' ' + label + (n === 1 ? '' : 's');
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
function error(text) {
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
    ['oui', '#165f57'],
    ['non', '#af4a27'],
    ['indetermines', '#736784'],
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
    question: method.wording,
    base: method.base,
    population: method.population,
    recueil: method.method,
  };
}
function evidence(row, name) {
  const item = el('details', undefined, 'rv-item');
  const label = el('span', cat[row.etat], 'rv-badge');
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
    anchor('Source', row.source),
    anchor('Voir la liste complète', row.url),
  );
  if (row.notice && row.notice !== row.source)
    links.append(anchor('Notice', row.notice));
  for (const a of links.children) a.rel = 'noreferrer';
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
  const methods = new Map(doc.methods.map((m) => [m.id, m]));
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
  }
  for (const [key, label] of Object.entries(frequences))
    $('freq').add(new Option(label, key));
  for (const days of fenetres)
    $('jours').add(new Option(days + ' jours', String(days)));
  const duo = () => {
    $('duo').hidden = $('type').value !== 'duo';
    for (const opt of $('b').options) opt.disabled = opt.value === $('a').value;
    if ($('b').value === $('a').value)
      $('b').value = people.find((p) => p.id !== $('a').value).id;
  };
  const preset = (q) => {
    $('a').value = q.candidat;
    $('type').value = q.adversaire ? 'duo' : 'rang';
    if (q.adversaire) $('b').value = q.adversaire;
    $('freq').value = q.frequence;
    $('jours').value = String(q.jours);
    duo();
  };
  $('a').addEventListener('change', duo);
  $('type').addEventListener('change', duo);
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
        anchor(
          'Relancer sur les données du ' + date(data.asOf),
          lienAffirmation(same),
        ),
      );
      return;
    }
    const result = verifierAffirmation(data, q);
    const { resume: r, total, excluded, methode } = result;
    const observations = result.resultats.map((row) =>
      observation(row, methods.get(row.id), name),
    );
    const libelle = verdicts[r.verdict];
    const explanation = resumeTexte(r, total);
    const head = block(
      'section',
      'rv-report',
      el('h2', titre),
      el(
        'p',
        'Terrains terminés du ' + date(r.debut) + ' au ' + date(data.asOf),
        'rv-period',
      ),
    );
    const state = el('strong', libelle, 'rv-state');
    state.dataset.verdict = r.verdict;
    head.append(block('div', 'rv-outcome', state, el('span', explanation)));
    if (total) head.append(proportion(r, total));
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
        (excluded.length === 1 ? ' exclue' : ' exclues') +
        ' pour absence de candidature.',
    ];
    const tool = { mode: 'affirmation', ...q, format: 'dossier' };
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
    } else if (q.frequence !== 'constat') {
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
        'Voir les configurations sur 30 jours',
        '/radar/comprendre/#' +
          new URLSearchParams({ vue: 'configurations', candidat: q.candidat }),
      ),
    );
    if (!total) {
      dest.append(
        head,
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
      const share = button('Citer ou exporter', () => {
        exportData.open = true;
        exportData.querySelector('summary').focus();
        exportData.scrollIntoView({ block: 'center' });
      });
      share.className = 'rv-share';
      head.querySelector('.rv-outcome').append(share);
      dest.append(
        head,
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
          'Pour une évolution, il faut rapprocher deux vagues. Vérifiez la candidature et la méthode dans le détail des mouvements.',
        );
        dest.append(
          anchor(
            'Comparer les vagues et les instituts',
            '/radar/comprendre/#vue=mouvements',
          ),
        );
        return;
      }
      error(
        'Phrase non reconnue. Précisez une place ou une avance avec le formulaire. Aucun terme n’a été ignoré.',
      );
      $('aide').open = true;
      return;
    }
    navigate(q);
  });
  $('guide').addEventListener('submit', (e) => {
    e.preventDefault();
    navigate({
      candidat: $('a').value,
      ...($('duo').hidden ? {} : { adversaire: $('b').value }),
      frequence: $('freq').value,
      jours: Number($('jours').value),
    });
  });
  for (const [title, query] of [
    ['Mélenchon toujours devant Lisnard ?', initial],
    [
      'Le Pen dans les deux premiers ?',
      { candidat: 'lepen', frequence: 'constat', jours: 30 },
    ],
  ]) {
    $('exemples').append(button(title, () => navigate(query)));
  }
  preset(initial);
  window.addEventListener('hashchange', route);
  $('apercu').hidden = true;
  $('form').hidden = false;
  route();
}
if (root)
  Promise.all([
    publicData('/api/radar/explorer.json', root.dataset.explorer),
    publicData('/api/radar/analyses.json', root.dataset.methodes),
  ])
    .then(([data, doc]) => start(data, doc))
    .catch(() => {
      $('form').hidden = true;
      $('apercu').hidden = !!location.hash;
      error(
        'Vérification indisponible. Rechargez la page pour retrouver les données de la même édition.',
      );
    });
