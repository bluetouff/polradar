import { bindChartTheme, parseChart, carbonImage } from './chart-theme';
import type { studioPublication } from '../lib/studio';
import { studioRadarCards } from '../lib/studio-radar-card';
import type { PollArchiveData } from '../lib/studio-poll-archive';
import { csvValue } from '../lib/features.mjs';
import { isPublicSourceUrl } from '../lib/source-url.mjs';
import { escapeHtml } from '../lib/escape-html.mjs';
type Publication = Pick<
  ReturnType<typeof studioPublication>,
  | 'id'
  | 'graphic'
  | 'rights'
  | 'edition'
  | 'pageUrl'
  | 'columns'
  | 'rows'
  | 'radarComparison'
  | 'documentaryIndicator'
> & { liveUrl?: string };
const node = <T extends HTMLElement>(id: string) =>
  document.getElementById('studio-' + id) as T;
const input = (id: string) => node<HTMLSelectElement>(id);
const family = input('family'),
  item = input('item'),
  shape = input('shape'),
  width = input('width'),
  card = input('card'),
  mode = input('mode'),
  caption = node<HTMLInputElement>('caption');
const site = new URL(document.getElementById('studio')!.dataset.site!).origin;
const investigation = document.querySelector<HTMLElement>(
  '#investigation-action',
);
const investigationButton = investigation?.querySelector<HTMLButtonElement>(
  '#investigation-open',
);
if (investigation) node('formats').parentElement?.append(investigation);
const archives = 'sondages-archives';
const institute = input('archive-institute');
const liveOption = mode.querySelector<HTMLOptionElement>(
  'option[value="actualisee"]',
)!;
const sets = [...item.querySelectorAll('optgroup')];
const choices = new Map<
  string,
  {
    subject: string;
    drawing: boolean;
    poll?: string;
    institute?: string;
    archive?: string;
    edition?: string;
  }
>();
for (const set of sets)
  for (const opt of set.querySelectorAll('option'))
    choices.set(opt.value, {
      subject: set.dataset.family!,
      drawing: opt.hasAttribute('data-drawing'),
      poll: opt.dataset.poll,
      institute: opt.dataset.institute,
      archive: opt.dataset.archive,
      edition: opt.dataset.edition,
    });
let selection: Publication | undefined;
let pollArchiveData: PollArchiveData | undefined;
let currentRequest: AbortController | undefined;
let carbon = false;
type RenderedChart = {
  carbon: boolean;
  svg: string;
  image: string;
  width: number;
  height: number;
  alt: string;
  caption: boolean;
  card: { index: number; count: number } | null;
  code: string;
};
let current: RenderedChart | undefined;
const zoom = node<HTMLDialogElement>('zoom');
const exportButtons = [
  ...node('formats').querySelectorAll<HTMLButtonElement>('[data-format]'),
];
const copyButton = node<HTMLButtonElement>('copy');
const citationButton = node<HTMLButtonElement>('copy-citation');
const citation = node<HTMLTextAreaElement>('citation');

function invalidateOutput() {
  current = undefined;
  copyButton.disabled = true;
  citationButton.disabled = true;
  citation.value = '';
  for (const button of exportButtons) button.disabled = true;
  node<HTMLTextAreaElement>('code').value = '';
  node<HTMLButtonElement>('zoom-open').disabled = true;
  node('proof').setAttribute('aria-busy', 'true');
  if (zoom.open) zoom.close();
}
function feedback(text: string) {
  node('status').textContent = text;
}
function dataUri(bytes: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Fichier illisible'));
    reader.onload = () => resolve(String(reader.result));
    reader.readAsDataURL(bytes);
  });
}
function safeLinks(data: Publication) {
  if (
    !isPublicSourceUrl(data.pageUrl) ||
    new URL(data.pageUrl).origin !== site ||
    (data.liveUrl !== undefined &&
      (!isPublicSourceUrl(data.liveUrl) ||
        new URL(data.liveUrl).origin !== site)) ||
    !data.graphic.sources.every((s) => isPublicSourceUrl(s.url))
  )
    throw Error('Références invalides');
}
function element<K extends keyof HTMLElementTagNameMap>(tag: K, text: string) {
  const e = document.createElement(tag);
  e.textContent = text;
  return e;
}
const publicLinks = (data: Publication) => [
  ...new Map(data.graphic.sources.map((s) => [s.url, s])).values(),
];
function updateTable(data: Publication) {
  const details = element('details', '');
  details.append(element('summary', 'Lire les données en tableau'));
  node('table').replaceChildren(details);
  details.addEventListener('toggle', () => {
    if (details.open && !details.querySelector('table'))
      fillTable(details, data);
  });
}
function fillTable(details: HTMLDetailsElement, data: Publication) {
  const scroll = element('div', '');
  scroll.className = 'studio-scroll';
  const table = element('table', '');
  const thead = table.createTHead();
  const header = thead.insertRow();
  for (const column of data.columns) {
    const th = element('th', column);
    th.scope = 'col';
    header.append(th);
  }
  const body = table.createTBody();
  for (const row of data.rows) {
    const tr = body.insertRow();
    for (const cell of row) {
      const td = tr.insertCell();
      if (typeof cell === 'string' && isPublicSourceUrl(cell)) {
        const a = element('a', 'Document');
        a.href = cell;
        a.rel = 'noreferrer';
        td.append(a);
      } else td.textContent = cell === null ? 'Non renseigné' : String(cell);
    }
  }
  scroll.append(table);
  details.append(scroll);
}
function dimensions(data: Publication) {
  const ratio =
    (
      { carre: 1, vertical: 4 / 5, horizontal: 16 / 9 } as Record<
        string,
        number
      >
    )[shape.value] ?? data.graphic.width / data.graphic.height;
  const w = Number(width.value);
  return [w, Math.round(w / ratio)];
}
function figure(
  data: Publication,
  layout: Pick<RenderedChart, 'width' | 'height' | 'alt' | 'caption'>,
  image: string,
  live: boolean,
  standalone = false,
) {
  const { width: w, height: h } = layout;
  const alt = live
    ? 'Graphique actualisé de Polradar. La source et la méthode figurent dans le dossier.'
    : layout.alt;
  const ref = live
    ? new URL('/studio/#' + data.id, data.pageUrl).href
    : data.pageUrl;
  const sources = live
    ? []
    : publicLinks(data).map(
        (s) =>
          '<a rel="noreferrer" href="' +
          escapeHtml(s.url) +
          '">' +
          escapeHtml(s.label) +
          '</a>',
      );
  const links = [
    '<a rel="noreferrer" href="' +
      escapeHtml(ref) +
      '">Polradar · données et méthode</a>',
    ...(live ? [] : [escapeHtml(data.graphic.dateLabel)]),
    ...sources,
  ];
  const credits =
    'Graphique Polradar (bluetouff) · <a rel="noreferrer" href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a> · <a rel="noreferrer" href="https://polradar.fr/licences/">Conditions de la base et des sources</a>';
  const description =
    '<figcaption>' +
    (layout.caption ? links.join(' · ') + '<br>' : '') +
    credits +
    '</figcaption>';
  return (
    '<figure><img src="' +
    escapeHtml(image) +
    '" alt="' +
    escapeHtml(alt) +
    '" width="' +
    w +
    '" height="' +
    h +
    '"' +
    (standalone
      ? ''
      : ' style="max-width:100%;height:auto;aspect-ratio:' +
        w +
        '/' +
        h +
        ';object-fit:contain"') +
    ' referrerpolicy="no-referrer">' +
    description +
    '</figure>'
  );
}
let rendering = 0;
async function refresh() {
  const ticket = ++rendering;
  const data = selection;
  if (!data) return;
  invalidateOutput();
  const cards = data.radarComparison
    ? studioRadarCards(data.radarComparison, shape.value)
    : [];
  const count = cards.length;
  const index = Math.min(
    Math.max(0, Number(card.value)),
    Math.max(0, count - 1),
  );
  const composition = cards[index];
  const { svg: sourceSvg, ...graphic } = data.graphic;
  const w = Number(width.value);
  const h = composition
    ? Math.round((w * composition.height) / composition.width)
    : dimensions(data)[1];
  const layout = {
    width: w,
    height: h,
    alt: composition?.alt ?? graphic.alt,
    caption: caption.checked,
    card: composition ? { index: index + 1, count } : null,
  };
  const xml = parseChart(composition?.svg ?? sourceSvg, carbon);
  const root = xml.documentElement;
  root.setAttribute('width', String(w));
  root.setAttribute('height', String(h));
  root.setAttribute('preserveAspectRatio', 'xMidYMid meet');
  const metadata = xml.createElementNS(root.namespaceURI, 'metadata');
  metadata.id = 'studio-data';
  metadata.textContent = JSON.stringify({
    id: data.id,
    edition: data.edition,
    pageUrl: data.pageUrl,
    graphic: { ...graphic, width: w, height: h, alt: layout.alt },
    carte: layout.card,
    rights: data.rights,
    columns: data.columns,
    rows: data.rows,
    ...(data.documentaryIndicator
      ? { documentaryIndicator: data.documentaryIndicator }
      : {}),
  });
  root.append(metadata);
  const svg = new XMLSerializer().serializeToString(root);
  const image = await dataUri(new Blob([svg], { type: 'image/svg+xml' }));
  const bitmap = new Image();
  bitmap.src = image;
  await bitmap.decode();
  if (ticket !== rendering || selection !== data) return;
  const liveUrl =
    mode.value === 'actualisee' && !data.radarComparison
      ? data.liveUrl
      : undefined;
  const source = liveUrl && carbon ? carbonImage(liveUrl) : liveUrl;
  const code = figure(data, layout, source ?? image, liveUrl !== undefined);
  current = { ...layout, svg, image, code, carbon };
  const preview = node<HTMLImageElement>('img');
  preview.src = image;
  preview.width = w;
  preview.height = h;
  preview.alt = layout.alt;
  node<HTMLTextAreaElement>('code').value = code;
  const editionPath = choices.get(data.id)?.edition;
  citation.value = [
    `${graphic.title} · ${graphic.dateLabel}`,
    'Graphique ' + data.rights.author + ' · ' + data.rights.work,
    'Données et méthode · ' + data.pageUrl,
    ...(editionPath
      ? ['SVG de l’édition · ' + new URL(editionPath, site).href]
      : []),
    ...publicLinks(data).map(({ label, url }) => label + ' · ' + url),
  ].join('\n');
  node('mode-note').textContent = data.radarComparison
    ? 'Le code autonome conserve le format et la carte affichés. L’intégration actualisée est indisponible pour ces cartes.'
    : liveUrl
      ? 'Le code charge la série à une adresse stable. Les données et la date évoluent avec les publications. Les fichiers téléchargés correspondent à l’aperçu.'
      : 'Le code et les fichiers SVG et HTML autonomes intègrent le graphique, ses données et ses références. Le graphique reste identique et s’affiche hors connexion.';
  if (card.options.length !== count) {
    card.replaceChildren(
      ...cards.map((_, i) => {
        const option = element('option', `Carte ${i + 1} sur ${count}`);
        option.value = String(i);
        return option;
      }),
    );
  }
  card.value = String(index);
  node('card-controls').hidden = count < 2;
  const cardLabel = layout.card
    ? `la carte ${layout.card.index} sur ${count}`
    : '';
  node('download-title').textContent = cardLabel
    ? 'Télécharger ' + cardLabel
    : 'Télécharger l’édition';
  for (const button of exportButtons) {
    button.disabled = false;
    const label = button.textContent!.trim();
    if (cardLabel) {
      button.setAttribute(
        'aria-label',
        button.dataset.format === 'csv'
          ? 'CSV de la comparaison complète'
          : label + ' de ' + cardLabel,
      );
    } else button.removeAttribute('aria-label');
  }
  node('formats').hidden = false;
  node('enlarge').hidden = false;
  node<HTMLButtonElement>('zoom-open').disabled = false;
  copyButton.disabled = false;
  citationButton.disabled = false;
  node('proof').removeAttribute('aria-busy');
  feedback('');
}
function renderSelection(data: Publication) {
  node('proof').hidden = false;
  node('proof').toggleAttribute(
    'data-radar-pair',
    data.id.startsWith('radar-paire-') || data.id === 'radar-configurations',
  );
  node('prompt').hidden = true;
  node('title').textContent = data.graphic.title;
  node('date').textContent = data.graphic.dateLabel;
  const list = node('sources');
  list.replaceChildren(
    ...publicLinks(data).map((s) => {
      const a = element('a', s.label);
      a.href = s.url;
      a.rel = 'noreferrer';
      const li = element('li', '');
      li.append(a);
      return li;
    }),
  );
  node<HTMLAnchorElement>('page').href = data.pageUrl;
  const archive = choices.get(data.id)?.archive;
  const edition = choices.get(data.id)?.edition;
  const archiveLink = node<HTMLAnchorElement>('archive-link');
  if (archive || edition) {
    archiveLink.href = (archive || edition)!;
    archiveLink.textContent = archive
      ? 'Ouvrir le SVG archivé'
      : 'Ouvrir le SVG figé de cette édition';
    if (data.radarComparison)
      archiveLink.textContent += ' · comparaison complète';
  }
  archiveLink.hidden = !archive && !edition;
  node('archive-note').textContent = archive
    ? 'Polradar conserve une édition de ce graphique à son adresse par empreinte. Ouvrez le SVG pour consulter la date et les références de cette édition.'
    : edition
      ? 'Cette adresse identifie le SVG de l’édition courante par son empreinte. Téléchargez-le pour conserver cette version.'
      : 'Édition consultable dans le Studio. Pour la conserver, téléchargez le SVG ou le HTML autonome.';
  updateTable(data);
  if (investigation && investigationButton) {
    investigation.dataset.path =
      data.documentaryIndicator?.studio ??
      '/studio/#' +
        encodeURIComponent(data.id) +
        (data.radarComparison?.sourceCommit
          ? '?revision=' + data.radarComparison.sourceCommit
          : '');
    investigation.dataset.title = `${data.graphic.title} · ${data.graphic.dateLabel}`;
    investigationButton.textContent = 'Ajouter ce graphique à un dossier';
    investigationButton.disabled = false;
  }
}
async function select(id: string, revision?: string) {
  const choice = choices.get(id);
  if (!choice) return;
  const { subject, drawing, poll } = choice;
  if (poll && institute.value && institute.value !== choice.institute)
    institute.value = '';
  showItems(subject, id);
  clearSelection();
  const request = new AbortController();
  currentRequest = request;
  feedback('Chargement du graphique…');
  try {
    const get = async (path: string) => {
      const response = await fetch(path, {
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
        signal: request.signal,
      });
      if (!response.ok) throw Error('Édition indisponible');
      return response;
    };
    let data: Publication;
    if (poll) {
      const { archivePollPublication } =
        await import('../lib/studio-poll-archive');
      pollArchiveData ??= (await (
        await get('/data/enquetes.json')
      ).json()) as PollArchiveData;
      data = await archivePollPublication(id, poll, site, pollArchiveData);
    } else if (drawing) {
      const response = await get(
        '/graphiques/studio/' + encodeURIComponent(id) + '.svg',
      );
      const xml = new DOMParser().parseFromString(
        await response.text(),
        'image/svg+xml',
      );
      const metadata = xml.documentElement.querySelector(
        ':scope > metadata#studio-data',
      );
      if (!metadata?.textContent) throw Error('Données de l’édition absentes');
      data = JSON.parse(metadata.textContent);
      metadata.remove();
      data.graphic.svg = new XMLSerializer().serializeToString(
        xml.documentElement,
      );
    } else {
      data = await (
        await get('/studio/donnees/' + encodeURIComponent(id) + '.json')
      ).json();
    }
    if (data.id !== id) throw Error('Identifiant invalide');
    if (
      revision !== undefined &&
      (data.documentaryIndicator?.sourceCommit ??
        data.radarComparison?.sourceCommit) !== revision
    ) {
      if (request.signal.aborted) return;
      node('proof').removeAttribute('aria-busy');
      node('proof').hidden = true;
      node('prompt').hidden = false;
      feedback(
        'L’édition de ce résultat est indisponible. Choisissez à nouveau le graphique pour ouvrir l’édition courante.',
      );
      return;
    }
    safeLinks(data);
    if (request.signal.aborted) return;
    selection = data;
    liveOption.disabled =
      data.liveUrl === undefined ||
      Boolean(data.radarComparison) ||
      revision !== undefined;
    if (liveOption.disabled) mode.value = 'figee';
    await refresh();
    if (request.signal.aborted) return;
    renderSelection(data);
    feedback('');
  } catch (e) {
    if (!request.signal.aborted) {
      selection = undefined;
      node('proof').removeAttribute('aria-busy');
      node('proof').hidden = true;
      node('prompt').hidden = false;
      feedback(
        'Ce graphique est indisponible. Rechargez la page ou choisissez une autre série.',
      );
    }
  }
}
function navigate(id: string) {
  if (!choices.has(id)) return;
  const url = new URL(location.href);
  url.hash = id;
  history.replaceState(null, '', url);
  void select(id);
}
function hash() {
  return location.hash.slice(1);
}
function clearSelection() {
  currentRequest?.abort();
  selection = undefined;
  rendering++;
  invalidateOutput();
  card.replaceChildren();
  node('card-controls').hidden = true;
  node('enlarge').hidden = true;
  node('formats').hidden = true;
  node('archive-note').textContent = '';
  const archiveLink = node<HTMLAnchorElement>('archive-link');
  archiveLink.hidden = true;
  archiveLink.removeAttribute('href');
  if (investigation && investigationButton) {
    investigation.dataset.path = '/studio/';
    investigationButton.disabled = true;
  }
}
function showItems(subject: string, id = '') {
  family.value = subject;
  const group = sets.find((g) => g.dataset.family === subject)!;
  node('archive-filters').hidden = subject !== archives;
  let visible = group;
  if (subject === archives && institute.value) {
    visible = group.cloneNode(false) as HTMLOptGroupElement;
    visible.append(
      ...[...group.querySelectorAll('option')]
        .filter((option) => option.dataset.institute === institute.value)
        .map((option) => option.cloneNode(true)),
    );
  }
  const placeholder = element('option', 'Choisissez une série');
  placeholder.value = '';
  placeholder.disabled = true;
  item.replaceChildren(...(id ? [] : [placeholder]), visible);
  item.value = id;
}
function chooseFamily() {
  const subject = family.value;
  const group = sets.find((g) => g.dataset.family === subject)!;
  if (subject !== archives && group.children.length === 1) {
    navigate((group.firstElementChild as HTMLOptionElement).value);
    return;
  }
  clearSelection();
  showItems(subject);
  node('proof').hidden = true;
  node('prompt').hidden = false;
  const url = new URL(location.href);
  url.hash = subject === archives ? archives : '';
  history.replaceState(null, '', url);
  feedback('');
}
function openHash() {
  if (hash() === archives && sets.some((g) => g.dataset.family === archives)) {
    family.value = archives;
    chooseFamily();
  } else {
    const [id, params] = hash().split('?', 2);
    const revision = new URLSearchParams(params).get('revision');
    if (revision !== null && !choices.has(id)) {
      clearSelection();
      node('proof').hidden = true;
      node('prompt').hidden = false;
      feedback('L’édition de ce graphique est indisponible.');
      return;
    }
    void select(
      choices.has(id) ? id : 'economie-inflation',
      revision ?? undefined,
    );
  }
}
family.addEventListener('change', () => {
  institute.value = '';
  chooseFamily();
});
institute.addEventListener('change', chooseFamily);
item.addEventListener('change', () => navigate(item.value));
window.addEventListener('hashchange', openHash);
function updateChart() {
  if (!selection) return;
  feedback('Mise à jour de l’aperçu…');
  const operation = refresh();
  const ticket = rendering;
  void operation.catch(() => {
    if (ticket !== rendering) return;
    node('proof').removeAttribute('aria-busy');
    feedback('Cette édition ne peut pas être exportée.');
  });
}
for (const control of [card, shape, width, mode, caption])
  control.addEventListener('change', () => {
    if (control === shape) card.value = '0';
    updateChart();
  });
bindChartTheme('studio', (dark) => {
  carbon = dark;
  updateChart();
});
for (const [button, field, confirmation] of [
  [copyButton, node<HTMLTextAreaElement>('code'), 'Code copié.'],
  [citationButton, citation, 'Citation copiée.'],
] as const) {
  button.addEventListener('click', async () => {
    const rendered = current;
    if (!rendered) return;
    try {
      await navigator.clipboard.writeText(field.value);
      if (current === rendered) feedback(confirmation);
    } catch {
      if (current !== rendered) return;
      field.select();
      feedback('Texte sélectionné. Utilisez la commande Copier du navigateur.');
    }
  });
}
node('zoom-open').addEventListener('click', () => {
  if (!current) return;
  const zoomImage = node<HTMLImageElement>('zoom-image');
  zoomImage.src = current.image;
  zoomImage.alt = current.alt;
  zoom.showModal();
});
function save(blob: Blob, suffix: string, id: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'polradar-' + id + '.' + suffix;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 10000);
}
function csv(data: Publication) {
  const field = (v: string | number | null) =>
    typeof v === 'number' ||
    (typeof v === 'string' && /^-\d+(?:\.\d+)?$/.test(v))
      ? String(v)
      : csvValue(v);
  return (
    '\uFEFF' +
    [
      [...data.columns, 'Préparation', 'Conditions de réutilisation'],
      ...data.rows.map((r) => [...r, 'Polradar', data.rights.policy]),
    ]
      .map((r) => r.map(field).join(';'))
      .join('\r\n') +
    '\r\n'
  );
}
async function download(format: string) {
  const data = selection;
  const rendered = current;
  if (!data || !rendered) return;
  const slug =
    data.id +
    '-' +
    data.edition.slice(0, 12) +
    (rendered.carbon && format !== 'csv' ? '-carbone' : '') +
    (rendered.card && format !== 'csv'
      ? '-' + shape.value + '-carte-' + rendered.card.index
      : '');
  const image = rendered.image;
  if (format === 'svg')
    save(new Blob([rendered.svg], { type: 'image/svg+xml' }), 'svg', slug);
  if (format === 'csv')
    save(
      new Blob([csv(data)], { type: 'text/csv;charset=utf-8' }),
      'csv',
      slug,
    );
  if (format === 'html') {
    const name = escapeHtml(data.graphic.title);
    const css =
      'body{max-width:70rem;margin:1.5rem auto;padding:0 1rem;font:1rem/1.5 system-ui;color:#153746}figure{margin:0}img{max-width:100%;height:auto}figcaption{margin-top:1rem}a{color:#155a68}' +
      (rendered.carbon
        ? 'body{background:#000;color:#fafafa}a{color:#ff666b}'
        : '');
    const digest = await crypto.subtle.digest(
      'SHA-256',
      new TextEncoder().encode(css),
    );
    const cssHash = btoa(String.fromCharCode(...new Uint8Array(digest)));
    const html =
      '<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="referrer" content="no-referrer"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; img-src data:; style-src \'sha256-' +
      cssHash +
      "'; base-uri 'none'; form-action 'none'\"><title>" +
      name +
      '</title><style>' +
      css +
      '</style></head><body>' +
      figure(data, rendered, image, false, true) +
      '</body></html>';
    if (current !== rendered) return;
    save(new Blob([html], { type: 'text/html;charset=utf-8' }), 'html', slug);
  }
  if (format === 'png') {
    feedback('Préparation du PNG…');
    const bitmap = new Image();
    bitmap.src = image;
    await bitmap.decode();
    if (current !== rendered) return;
    const canvas = document.createElement('canvas');
    canvas.width = bitmap.naturalWidth;
    canvas.height = bitmap.naturalHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw Error('Conversion PNG indisponible');
    ctx.drawImage(bitmap, 0, 0);
    // Deux exports rapides peuvent laisser l’encodage asynchrone en attente.
    // Une seule promesse arbitre entre le rappel et le secours sur le même rendu.
    const png = await new Promise<Blob | null>((resolve) => {
      const timer = window.setTimeout(() => resolve(null), 750);
      canvas.toBlob((blob) => {
        window.clearTimeout(timer);
        resolve(blob);
      }, 'image/png');
    });
    if (current !== rendered) return;
    if (png?.size) {
      save(png, 'png', slug);
    } else {
      const url = canvas.toDataURL('image/png');
      const prefix = 'data:image/png;base64,';
      if (!url.startsWith(prefix) || url.length === prefix.length)
        throw Error('PNG vide');
      const bytes = Uint8Array.from(atob(url.slice(prefix.length)), (c) =>
        c.charCodeAt(0),
      );
      save(new Blob([bytes], { type: 'image/png' }), 'png', slug);
    }
  }
  feedback('Fichier ' + format.toUpperCase() + ' prêt.');
}
const zoomScroll = zoom.querySelector<HTMLElement>('.studio-zoom-scroll')!;
zoomScroll.addEventListener('keydown', (event) => {
  if (
    event.altKey ||
    event.ctrlKey ||
    event.metaKey ||
    zoomScroll.scrollWidth <= zoomScroll.clientWidth
  )
    return;
  if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
    event.preventDefault();
    zoomScroll.scrollBy(event.key === 'ArrowLeft' ? -40 : 40, 0);
  }
});
for (const btn of exportButtons)
  btn.addEventListener(
    'click',
    () =>
      void download(btn.dataset.format!).catch(() =>
        feedback(
          'Création du fichier impossible. Réessayez ou téléchargez le SVG.',
        ),
      ),
  );
const controls = node('controls');
if (!window.matchMedia('(max-width: 760px)').matches) {
  for (const panel of controls.querySelectorAll<HTMLDetailsElement>(
    '.studio-options',
  ))
    panel.open = true;
}
controls.inert = false;
openHash();
