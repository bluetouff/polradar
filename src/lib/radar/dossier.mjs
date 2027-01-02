import { anchor, download, el, svg } from '../../scripts/ui';
import {
  constituerDossier,
  scellerDossier,
  tableauDossier,
} from './dossier-data.mjs';
import { commissionNoticeLink } from '../commission-notice-link.mjs';
import '../../styles/radar-dossier.css';

const jour = (value) => value?.split('-').reverse().join('/') ?? 'non daté';
const plage = (d) => 'Du ' + jour(d.debut) + ' au ' + jour(d.date);
function lignes(valeur, n) {
  const result = [];
  let line = '';
  for (const word of String(valeur).trim().split(/\s+/)) {
    if (line && (line + ' ' + word).length > n) {
      result.push(line);
      line = '';
    }
    line += (line ? ' ' : '') + word;
    while (line.length > n) {
      result.push(line.slice(0, n));
      line = line.slice(n);
    }
  }
  if (line) result.push(line);
  return result;
}

// Standalone, inert exports. Only text nodes carry publication content.
function planche({ donnees: d, empreinte }) {
  const ink = '#173746',
    green = '#155f57',
    muted = '#465f69';
  const root = svg('svg', { role: 'img', 'font-family': 'Arial, sans-serif' });
  const bg = svg('rect', { width: '100%', height: '100%', fill: '#fff' });
  root.append(
    svg('title', {}, d.titre),
    svg('desc', {}, d.conclusion + ' ' + plage(d)),
    bg,
  );
  let y = 52;
  const txt = (value, x, dy, size, color, weight = 400) => {
    root.append(
      svg(
        'text',
        {
          x: String(x),
          y: String(y + dy),
          'font-size': String(size),
          'font-weight': String(weight),
          fill: color,
        },
        value,
      ),
    );
  };
  const rule = () =>
    root.append(svg('path', { d: 'M40 ' + y + 'h880', stroke: '#c5d3d4' }));
  txt('polradar.', 40, 0, 31, ink, 700);
  txt(plage(d), 560, 0, 21, muted);
  y += 24;
  rule();
  y += 53;
  for (const line of lignes(d.titre, 33)) {
    txt(line, 40, 0, 35, ink, 700);
    y += 43;
  }
  y += 4;
  for (const line of lignes(d.conclusion, 48)) {
    txt(line, 40, 0, 25, green, 600);
    y += 32;
  }
  const s = d.analyse?.resume;
  if (s && d.methode === 'affirmation-v1' && d.observations.length) {
    y += 6;
    let x = 40;
    for (const [key, color] of [
      ['oui', green],
      ['non', '#aa492b'],
      ['indetermines', '#817e93'],
    ]) {
      const width = (880 * s[key]) / d.observations.length;
      root.append(
        svg('rect', {
          x: String(x),
          y: String(y),
          width: String(width),
          height: '14',
          fill: color,
        }),
      );
      x += width;
    }
    y += 49;
    txt('Oui · ' + s.oui, 40, 0, 22, green, 700);
    txt('Non · ' + s.non, 296, 0, 22, '#88351f', 700);
    txt('Indéterminé · ' + s.indetermines, 571, 0, 22, ink, 700);
    y += 21;
  }
  y += 15;
  rule();
  y += 34;
  const count = d.observations.length;
  const items = d.observations.slice(0, 5);
  txt(
    'Observations · ' + items.length + ' sur ' + count,
    40,
    0,
    22,
    muted,
    600,
  );
  for (const p of items) {
    y += 41;
    const institut = lignes(p.institut, 24);
    const detail = lignes(p.valeur || p.etat || p.id, 30);
    for (let i = 0; i < Math.max(institut.length + 1, detail.length); i++) {
      if (i) y += 26;
      if (i < institut.length) txt(institut[i], 40, 0, 21, ink, 700);
      if (i === institut.length) txt(jour(p.fin), 40, 0, 19, muted);
      if (detail[i]) txt(detail[i], 460, 0, 20, ink);
    }
  }
  y += 28;
  rule();
  y += 34;
  for (const line of lignes(
    d.limites[0] || 'Les listes dépendent des candidatures testées.',
    65,
  )) {
    txt(line, 40, 0, 19, muted);
    y += 25;
  }
  y += 12;
  txt(
    'polradar.fr/radar/   ·   ' +
      d.methode +
      '   ·   Réf. ' +
      empreinte.slice(0, 16),
    40,
    0,
    19,
    green,
    600,
  );
  y += 36;
  root.setAttribute('viewBox', '0 0 960 ' + y);
  root.setAttribute('width', '960');
  root.setAttribute('height', String(y));
  return new XMLSerializer().serializeToString(root);
}

const feuille = `
body{margin:2rem auto;padding:0 1rem;max-width:48rem;color:#173746;background:white;font:1rem/1.5 system-ui,sans-serif;overflow-wrap:anywhere}
h1,h2,h3{line-height:1.25}h1{font-size:1.6rem}h2{font-size:1.35rem;margin-top:2rem}h3{font-size:1.1rem}
strong{display:block;color:#155f57;font-size:1.15rem}a{color:#155f57;text-underline-offset:.2em}
section{padding:1rem 0;border-top:1px solid #b2c7ca;break-inside:avoid}
section p,h3{margin:.4rem 0}section a{display:inline-block;margin:.35rem 1rem .35rem 0}
@media print{body{font-size:10pt;padding:0;margin:0}section a{display:block}section a::after{content:" · " attr(href)}}
`;
function pageAutonome({ donnees: d, empreinte }, hash) {
  const doc = document.implementation.createHTMLDocument(d.titre);
  doc.documentElement.lang = 'fr';
  const meta = (attrs) => {
    const m = doc.createElement('meta');
    for (const [k, v] of Object.entries(attrs)) m.setAttribute(k, v);
    doc.head.prepend(m);
  };
  meta({ name: 'viewport', content: 'width=device-width, initial-scale=1' });
  meta({
    'http-equiv': 'Content-Security-Policy',
    content:
      "default-src 'none'; style-src 'sha256-" +
      hash +
      "'; base-uri 'none'; form-action 'none'",
  });
  meta({ charset: 'utf-8' });
  const add = (parent, tag, text) => {
    const node = doc.createElement(tag);
    node.textContent = text;
    parent.append(node);
    return node;
  };
  const lien = (parent, label, href) => {
    if (!href) return;
    const a = add(parent, 'a', label);
    a.href = href;
    a.rel = 'noreferrer';
    parent.append(' ');
  };
  const b = doc.body;
  add(doc.head, 'style', feuille);
  add(b, 'p', 'Polradar · Radar · ' + plage(d));
  add(b, 'h1', d.titre);
  add(b, 'strong', d.conclusion);
  for (const l of d.limites) add(b, 'p', l);
  add(b, 'h2', 'Observations (' + d.observations.length + ')');
  for (const p of d.observations) {
    const section = add(b, 'section', '');
    add(section, 'h3', p.institut + ' · ' + (p.valeur || p.etat || p.id));
    add(
      section,
      'p',
      'Terrain du ' +
        jour(p.debut) +
        ' au ' +
        jour(p.fin) +
        ' · Publication le ' +
        jour(p.publication),
    );
    for (const [key, label] of [
      ['question', 'Question'],
      ['base', 'Base'],
      ['population', 'Population'],
      ['recueil', 'Recueil'],
    ])
      if (p[key]) add(section, 'p', label + ' · ' + p[key]);
    if (p.liste?.length) add(section, 'p', 'Liste · ' + p.liste.join(', '));
    lien(section, 'Source', commissionNoticeLink(p.source));
    lien(section, 'Notice', commissionNoticeLink(p.notice));
    lien(section, 'Fiche ' + p.id, p.url);
  }
  add(b, 'h2', 'Référence');
  add(b, 'p', d.citation);
  lien(b, 'Consulter sur Polradar', d.url);
  add(b, 'p', 'Édition ' + d.edition);
  add(b, 'p', 'Empreinte SHA-256 des données du dossier · ' + empreinte);
  return '<!doctype html>\n' + doc.documentElement.outerHTML;
}

export function dossier(options) {
  const box = el('details', undefined, 'rp-dossier');
  const summary = el('summary', 'Citer, partager et télécharger');
  box.append(summary);
  let ready = false;
  box.addEventListener('toggle', async () => {
    if (!box.open || ready) return;
    ready = true;
    const status = el('p', 'Préparation du dossier…');
    status.setAttribute('role', 'status');
    box.append(status);
    try {
      const doc = await scellerDossier(constituerDossier(options));
      const digest = await crypto.subtle.digest(
        'SHA-256',
        new TextEncoder().encode(feuille),
      );
      const hash = btoa(String.fromCharCode(...new Uint8Array(digest)));
      const d = doc.donnees;
      const controls = el('div', undefined, 'rp-actions');
      const button = (label, action) => {
        const b = el('button', label);
        b.type = 'button';
        b.addEventListener('click', action);
        controls.append(b);
      };
      const field = el('textarea');
      field.readOnly = true;
      field.rows = 3;
      field.value = d.citation;
      field.setAttribute('aria-label', 'Citation ou référence à copier');
      const copy = (value, title) => async () => {
        field.value = value;
        try {
          await navigator.clipboard.writeText(value);
          status.textContent = title + ' copié.';
        } catch {
          field.focus();
          field.select();
          status.textContent =
            'Texte sélectionné. Copiez-le avec votre clavier.';
        }
      };
      button('Copier la citation', copy(d.citation, 'Texte'));
      button('Copier le lien', copy(d.url, 'Lien'));
      button(
        'Copier la requête MCP',
        copy(JSON.stringify(d.mcp, null, 2), 'Appel MCP'),
      );
      const files = el('div', undefined, 'rp-actions');
      for (const [label, ext, mime, create] of [
        ['Page hors ligne', 'html', 'text/html', (x) => pageAutonome(x, hash)],
        ['Graphique SVG', 'svg', 'image/svg+xml', planche],
        ['Tableau CSV', 'csv', 'text/csv', tableauDossier],
        [
          'Dossier JSON',
          'json',
          'application/json',
          (x) => JSON.stringify(x, null, 2),
        ],
      ]) {
        const b = el('button', label);
        b.type = 'button';
        b.addEventListener('click', () =>
          download(
            create(doc),
            mime + ';charset=utf-8',
            'polradar-' + d.date + '-' + doc.empreinte.slice(0, 12) + '.' + ext,
          ),
        );
        files.append(b);
      }
      const aide = anchor(
        'Voir la méthode et les formats',
        '/radar/verifier/#methode',
      );
      if (location.pathname === aide.pathname)
        aide.addEventListener('click', (event) => {
          const cible = document.getElementById('methode');
          if (
            !cible ||
            event.ctrlKey ||
            event.metaKey ||
            event.shiftKey ||
            event.altKey
          )
            return;
          event.preventDefault();
          cible.open = true;
          cible.querySelector('summary')?.focus();
          cible.scrollIntoView({ block: 'start' });
        });
      box.append(
        field,
        controls,
        files,
        el(
          'p',
          'Le lien signale un changement d’édition. Conservez la page hors ligne ou le JSON pour garder les observations et leurs sources.',
        ),
        el(
          'small',
          'Méthode ' + d.methode + ' · SHA-256 du dossier ' + doc.empreinte,
        ),
        aide,
      );
      status.textContent =
        'Dossier du ' +
        jour(d.date) +
        ' · ' +
        d.observations.length +
        ' observation' +
        (d.observations.length === 1 ? '' : 's');
    } catch {
      status.textContent =
        'Dossier indisponible. Rechargez la page pour vérifier son édition.';
    }
  });
  return box;
}
