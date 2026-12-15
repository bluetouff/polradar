import palette from '../lib/chart-palette.json';

const ink = new Map(
  Object.entries(palette).flatMap(([target, sources]) =>
    sources.map((source) => [source, target] as const),
  ),
);
const dataPrefix = 'data:image/svg+xml;base64,';
const themeKey = 'polradar.chart-theme.v1';

export function parseChart(source: string, carbon: boolean) {
  const xml = new DOMParser().parseFromString(source, 'image/svg+xml');
  const root = xml.documentElement;
  if (root.localName !== 'svg' || xml.doctype)
    throw Error('Graphique invalide');
  // Serialize passive SVG primitives from the site's renderer.
  const primitives = new Set([
    'svg',
    'title',
    'desc',
    'metadata',
    'g',
    'rect',
    'path',
    'text',
    'tspan',
    'defs',
    'pattern',
    'line',
    'circle',
    'polyline',
    'polygon',
    'linearGradient',
    'stop',
  ]);
  for (const n of [root, ...root.querySelectorAll('*')]) {
    if (
      n.namespaceURI !== 'http://www.w3.org/2000/svg' ||
      !primitives.has(n.localName)
    )
      throw Error('Image non prise en charge');
    for (const a of n.attributes) {
      if (
        /^on/i.test(a.name) ||
        ['href', 'src', 'style'].includes(a.localName) ||
        (/url\s*\(/i.test(a.value) && !/^url\(#[a-zA-Z0-9_-]+\)$/.test(a.value))
      )
        throw Error('Référence SVG non autorisée');
    }
  }
  if (carbon) carbonPaint(root);
  return xml;
}

// Never change labels, source data, references, patterns or the original archive.
function carbonPaint(root: Element) {
  for (const shape of [
    root,
    ...root.querySelectorAll('[fill],[stroke],[stop-color],[color]'),
  ]) {
    for (const attr of ['fill', 'stroke', 'stop-color', 'color']) {
      const current = shape.getAttribute(attr);
      const color = current && ink.get(current.toLowerCase());
      if (color) shape.setAttribute(attr, color);
    }
  }
  // SVG defaults to black for labels without an explicit or inherited fill.
  if (!root.hasAttribute('fill')) root.setAttribute('fill', '#fafafa');
}

export function carbonImage(source: string) {
  if (source.startsWith(dataPrefix)) {
    const bytes = Uint8Array.from(atob(source.slice(dataPrefix.length)), (c) =>
      c.charCodeAt(0),
    );
    const root = parseChart(
      new TextDecoder().decode(bytes),
      true,
    ).documentElement;
    const svg = new XMLSerializer().serializeToString(root);
    return (
      dataPrefix +
      btoa(
        Array.from(new TextEncoder().encode(svg), (b) =>
          String.fromCharCode(b),
        ).join(''),
      )
    );
  }
  const url = new URL(source, location.origin);
  if (
    (url.origin !== 'https://polradar.fr' && url.origin !== location.origin) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  )
    throw Error('Origine de graphique invalide');
  if (
    !/^\/(graphiques|comparer\/retraites|radar\/parcours|en\/(studio|polls\/charts|radar\/paths))\/[a-z0-9_/-]+\.svg$/i.test(
      url.pathname,
    )
  )
    throw Error('Adresse de graphique invalide');
  url.pathname = '/carbone' + url.pathname;
  return source.startsWith('/') ? url.pathname : url.href;
}

// Snippets are generated as text by Polradar. Only replace their first image
// address, leaving the publisher's references and the accessible caption alone.
function carbonSnippet(code: string) {
  const marker = '<img src="';
  const start = code.indexOf(marker);
  const from = start + marker.length;
  const to = code.indexOf('"', from);
  if (start < 0 || to < 0) throw Error('Code de graphique invalide');
  return (
    code.slice(0, from) + carbonImage(code.slice(from, to)) + code.slice(to)
  );
}

export function bindChartTheme(name: string, render: (dark: boolean) => void) {
  const pickers = [
    ...document.querySelectorAll<HTMLElement>(
      '[data-chart-theme="' + name + '"]',
    ),
  ];
  if (!pickers.length) return;
  const buttons = pickers.flatMap((p) => [
    ...p.querySelectorAll<HTMLButtonElement>('button[data-ink]'),
  ]);
  const root = document.documentElement;
  let active: boolean | undefined;
  let preference: 'auto' | 'light' | 'carbon' = 'auto';
  function update() {
    const dark =
      preference === 'auto'
        ? root.dataset.appearance === 'dark'
        : preference === 'carbon';
    // The choice can change without changing the displayed palette.
    if (dark !== active) {
      render(dark);
      active = dark;
    }
    for (const button of buttons)
      button.setAttribute(
        'aria-pressed',
        String(button.dataset.ink === preference),
      );
  }
  function restore() {
    try {
      const saved = localStorage.getItem(themeKey);
      preference = saved === 'light' || saved === 'carbon' ? saved : 'auto';
    } catch {
      // Keep the current selection when storage is unavailable.
    }
    update();
  }
  const observer = new MutationObserver(update);
  observer.observe(root, {
    attributes: true,
    attributeFilter: ['data-appearance'],
  });
  window.addEventListener('storage', (event) => {
    if (event.key === themeKey || event.key === null) restore();
  });
  window.addEventListener('pageshow', (event) => {
    if (event.persisted) restore();
  });
  for (const button of buttons)
    button.addEventListener('click', () => {
      const choice = button.dataset.ink;
      if (choice !== 'auto' && choice !== 'light' && choice !== 'carbon')
        return;
      preference = choice;
      update();
      try {
        if (preference === 'auto') localStorage.removeItem(themeKey);
        else localStorage.setItem(themeKey, preference);
      } catch {
        // Downloads and embeds still work on this page.
      }
    });
  restore();
  for (const picker of pickers) picker.hidden = false;
}

export function bindPublishedCharts() {
  const images = [
    ...document.querySelectorAll<HTMLImageElement>('img[data-chart-asset]'),
  ].map((img) => ({ img, src: img.getAttribute('src')! }));
  const links = [
    ...document.querySelectorAll<HTMLAnchorElement>('a[data-chart-asset]'),
  ].map((link) => ({
    link,
    href: link.getAttribute('href')!,
    filename: link.download,
  }));
  const fields = document.querySelectorAll<HTMLTextAreaElement>(
    'textarea[data-chart-snippet]',
  );
  bindChartTheme('published', (dark) => {
    const codes = [...fields].map((field) =>
      dark ? carbonSnippet(field.defaultValue) : field.defaultValue,
    );
    const sources = images.map(({ src }) => (dark ? carbonImage(src) : src));
    const urls = links.map(({ href }) => (dark ? carbonImage(href) : href));
    fields.forEach((field, i) => {
      field.value = codes[i];
    });
    images.forEach(({ img }, i) => {
      if (img.getAttribute('src') !== sources[i]) img.src = sources[i];
    });
    links.forEach(({ link, filename }, i) => {
      link.href = urls[i];
      if (filename)
        link.download = dark
          ? filename.replace(/\.svg$/, '-carbone.svg')
          : filename;
    });
    for (const feedback of document.querySelectorAll<HTMLElement>(
      '.embed-feedback, [data-studio-copy-status], [data-studio-status], [data-studio-downloads] [role=status]',
    ))
      feedback.textContent = '';
    for (const copy of document.querySelectorAll<HTMLButtonElement>('.rp-copy'))
      copy.textContent =
        document.documentElement.lang === 'en' ? 'Copy code' : 'Copier le code';
  });
}
