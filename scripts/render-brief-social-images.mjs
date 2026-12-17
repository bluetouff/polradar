import { createHash, randomUUID } from 'node:crypto';
import { constants } from 'node:fs';
import {
  lstat,
  mkdir,
  open,
  readdir,
  readFile,
  rename,
  rm,
  writeFile,
} from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import sharp from 'sharp';
import {
  briefIllustration,
  briefIllustrationHeight as inputHeight,
  briefIllustrationWidth as inputWidth,
  isBriefId,
} from '../src/lib/brief-illustrations.mjs';
import { articleIllustration } from '../src/lib/article-illustrations.mjs';
import { escapeHtml } from '../src/lib/escape-html.mjs';

const projectRoot = fileURLToPath(new URL('../', import.meta.url));
const width = 1200;
const height = 630;
const maxBytes = 1024 * 1024;
const origin = 'http://brief-og.test';

const css = `
@font-face { font-family: Archivo; src: url('/archivo.woff2') format('woff2'); font-weight: 100 900; font-display: block; }
@font-face { font-family: Newsreader; src: url('/newsreader.woff2') format('woff2'); font-weight: 200 800; font-display: block; }
* { box-sizing: border-box; }
html, body { width: 1200px; height: 630px; margin: 0; background: #000; color: #fffaf1; font-family: Archivo, sans-serif; }
.brand { position:absolute; left:64px; top:54px; width:196px; height:auto; }
.disc { position:absolute; left:686px; top:93px; width:444px; height:444px; border-radius:50%; background:#fff1d7; }
.disc::before, .disc::after { content:''; position:absolute; border-radius:50%; inset:-22px; border:1px solid #aa8568; }
.disc::after { inset:-48px; border-color:#4b3b32; }
.signal { position:absolute; top:42px; right:47px; width:18px; height:18px; background:#ff6848; border-radius:50%; box-shadow:0 0 0 6px black; }
.art { position:absolute; left:16px; top:16px; width:412px; height:412px; object-fit:contain; }
.copy { position:absolute; left:64px; top:121px; width:565px; height:426px; display:flex; flex-direction:column; justify-content:center; gap:29px; }
.label {display:flex; align-items:center; gap:16px; font-size:22px; letter-spacing:.14em; color:#ff8567; font-weight:660; text-transform:uppercase; }
.label::before { content:''; width:48px; height:3px; background:currentColor; }
h1 { margin:0; font: 560 60px/1.055 Newsreader,serif; letter-spacing:-.034em; text-wrap:balance; }
.section h1 { font-size:82px; }
.section .disc { background:#ffc69b; }
.brief .disc { background:#f6f3eb; }
.brief h1 { font: 640 54px/1.09 Archivo,sans-serif; letter-spacing:-.038em; }
.keep { white-space: nowrap; }
`;

function cardHtml(title, language = 'fr', kind = 'brief') {
  const labels =
    language === 'en'
      ? {
          section: 'French election 2027',
          explainer: 'Explainer',
          brief: 'News brief',
        }
      : {
          section: 'Présidentielle 2027',
          explainer: 'Décryptage',
          brief: 'Brève',
        };
  // Keep the canonical characters, including the spaces around French punctuation.
  const heading = title
    .split(
      /(«[ \u00a0\u202f]+\S+(?:[ \u00a0\u202f]+[»:;!?]+)*|\S+(?:[ \u00a0\u202f]+[»:;!?]+)+)/u,
    )
    .map((part, index) => {
      const text = escapeHtml(part).replaceAll('\r', '&#13;');
      return index % 2 ? '<span class="keep">' + text + '</span>' : text;
    })
    .join('');
  return `<!doctype html><html lang="${language}"><head><meta charset="utf-8"><link rel="stylesheet" href="/card.css"><title>${escapeHtml(title)}</title></head><body class="${kind}"><img class="brand" alt="Polradar" src="/logo.svg"><div class="disc"><div class="signal"></div><img class="art" alt="" src="/art.png"></div><div class="copy"><div class="label">${labels[kind]}</div><h1>${heading}</h1></div></body></html>`;
}

async function pngBytes(file) {
  const handle = await open(
    file,
    constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
  );
  try {
    const stat = await handle.stat();
    if (!stat.isFile() || stat.size < 24 || stat.size > maxBytes)
      throw Error(`PNG non ordinaire ou hors limites : ${file}`);
    const bytes = await handle.readFile();
    if (bytes.length !== stat.size) throw Error(`PNG modifié : ${file}`);
    return bytes;
  } finally {
    await handle.close();
  }
}

async function checkedPng(bytes, expectedWidth, expectedHeight, alpha) {
  if (
    bytes.length < 24 ||
    bytes.length > maxBytes ||
    bytes.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a' ||
    bytes.readUInt32BE(16) !== expectedWidth ||
    bytes.readUInt32BE(20) !== expectedHeight
  )
    throw Error('Format ou dimensions PNG invalides');
  const image = sharp(bytes, {
    limitInputPixels: expectedWidth * expectedHeight,
  });
  const metadata = await image.metadata();
  if (metadata.format !== 'png' || metadata.hasAlpha !== alpha)
    throw Error('Canal alpha PNG invalide');
  return image;
}

async function cropArtwork(image) {
  const data = await image.clone().ensureAlpha().raw().toBuffer();
  let left = inputWidth;
  let top = inputHeight;
  let right = -1;
  let bottom = -1;
  for (let y = 0; y < inputHeight; y++) {
    for (let x = 0; x < inputWidth; x++) {
      if (data[(y * inputWidth + x) * 4 + 3] === 0) continue;
      left = Math.min(left, x);
      top = Math.min(top, y);
      right = Math.max(right, x);
      bottom = Math.max(bottom, y);
    }
  }
  if (right < left || bottom < top) throw Error('Illustration vide');
  // Fit the furthest ink mark inside the circle, even on wide drawings.
  const cx = (left + right) / 2;
  const cy = (top + bottom) / 2;
  let radiusSquared = 0;
  for (let y = top; y <= bottom; y++) {
    for (let x = left; x <= right; x++) {
      if (data[(y * inputWidth + x) * 4 + 3])
        radiusSquared = Math.max(radiusSquared, (x - cx) ** 2 + (y - cy) ** 2);
    }
  }
  const radius = Math.ceil(Math.sqrt(radiusSquared));
  return image
    .extract({ left, top, width: right - left + 1, height: bottom - top + 1 })
    .extend({
      left: radius - Math.floor(cx - left),
      right: radius - Math.floor(right - cx),
      top: radius - Math.floor(cy - top),
      bottom: radius - Math.floor(bottom - cy),
      background: '#0000',
    })
    .png()
    .toBuffer();
}

async function directoryChain(root, components) {
  let directory = root;
  for (const component of components) {
    directory = path.join(directory, component);
    try {
      await mkdir(directory);
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
    }
    if (!(await lstat(directory)).isDirectory())
      throw Error(`Répertoire de cartes non sûr : ${directory}`);
  }
  return directory;
}

async function replaceCard(target, bytes) {
  try {
    const current = await lstat(target);
    if (!current.isFile()) throw Error(`Destination PNG non sûre : ${target}`);
    if (current.size === bytes.length && (await pngBytes(target)).equals(bytes))
      return;
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  const temporary = path.join(
    path.dirname(target),
    '.brief-og-' + randomUUID(),
  );
  try {
    await writeFile(temporary, bytes, { flag: 'wx', mode: 0o644 });
    await rename(temporary, target);
  } finally {
    await rm(temporary, { force: true });
  }
}

const digest = (bytes) => createHash('sha256').update(bytes).digest('hex');

async function checkCard(png, id) {
  const output = await checkedPng(png, width, height, false);
  const corner = await output
    .extract({ left: 0, top: 0, width: 1, height: 1 })
    .raw()
    .toBuffer();
  if (corner.length !== 3 || corner.some((channel) => channel > 4))
    throw Error(`Fond OG non noir : ${id}`);
}

async function renderCards(root, pending, group) {
  const cache = await directoryChain(root, ['.cache', 'polradar-og', group]);
  const available = (await readdir(cache)).filter((name) =>
    /^[a-f0-9]{64}-[a-f0-9]{64}\.png$/.test(name),
  );
  const prior = new Map(available.map((name) => [name.slice(0, 64), name]));
  const used = new Set();
  let restored = 0;
  const { chromium } = await import('@playwright/test');
  const browser = await chromium.launch({ headless: true });
  try {
    const context = await browser.newContext({
      viewport: { width, height },
      deviceScaleFactor: 1,
      javaScriptEnabled: false,
      serviceWorkers: 'block',
      locale: 'fr-FR',
    });
    const pages = new Map([
      [
        origin + '/newsreader.woff2',
        [
          'font/woff2',
          await readFile(
            path.join(root, 'src/assets/fonts/newsreader-latin.woff2'),
          ),
        ],
      ],
      [origin + '/card.css', ['text/css; charset=utf-8', css]],
      [
        origin + '/archivo.woff2',
        [
          'font/woff2',
          await readFile(
            path.join(root, 'src/assets/fonts/archivo-latin.woff2'),
          ),
        ],
      ],
      [
        origin + '/logo.svg',
        [
          'image/svg+xml',
          (
            await readFile(
              path.join(root, 'public/marque/polradar.svg'),
              'utf8',
            )
          )
            .replace('color="#193744"', 'color="#fffaf1"')
            .replaceAll('#10b6df', '#ff7654')
            .replaceAll('#8d3934', '#ff7654'),
        ],
      ],
    ]);
    const renderer = digest(
      JSON.stringify([
        process.platform,
        process.arch,
        process.versions.node,
        browser.version(),
        digest(await readFile(new URL(import.meta.url))),
        digest(await readFile(path.join(root, 'package-lock.json'))),
        ...[...pages].map(([url, [type, bytes]]) => [url, type, digest(bytes)]),
      ]),
    );
    const headers = {
      'Content-Security-Policy':
        "default-src 'none'; script-src 'none'; style-src 'self'; font-src 'self'; img-src 'self'; connect-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    };
    const errors = [];
    await context.route('**/*', (route) => {
      const request = route.request();
      const entry = pages.get(request.url());
      if (request.method() !== 'GET' || !entry) {
        errors.push('Ressource interdite au rendu des cartes');
        return route.abort();
      }
      const [contentType, body] = entry;
      return route.fulfill({ contentType, body, headers });
    });
    const page = await context.newPage();
    for (const { id, title, image, target, language, kind } of pending) {
      const html = cardHtml(title, language, kind);
      const art = await cropArtwork(image);
      const key = digest(renderer + digest(html) + digest(art));
      const hit = prior.get(key);
      if (hit) {
        const bytes = await pngBytes(path.join(cache, hit)).catch(() => null);
        if (bytes && hit === key + '-' + digest(bytes) + '.png') {
          await checkCard(bytes, id);
          await replaceCard(target, bytes);
          used.add(hit);
          restored++;
          continue;
        }
      }
      pages.set(origin + '/card', ['text/html; charset=utf-8', html]);
      pages.set(origin + '/art.png', ['image/png', art]);
      const response = await page.goto(origin + '/card');
      const fit = await page.evaluate(async () => {
        await document.fonts.ready;
        await Promise.all([...document.images].map((image) => image.decode()));
        const title = document.querySelector('h1');
        const box = document.querySelector('.copy');
        const label = box.querySelector('.label');
        const availableHeight =
          box.clientHeight -
          label.offsetHeight -
          parseFloat(getComputedStyle(box).rowGap);
        const overflow = () =>
          title.offsetHeight > availableHeight ||
          title.scrollWidth > box.clientWidth;
        let size = parseInt(getComputedStyle(title).fontSize, 10);
        while (size > 32 && overflow()) title.style.fontSize = `${--size}px`;
        const gap =
          document.querySelector('.art').getBoundingClientRect().left -
          title.getBoundingClientRect().right;
        return {
          heading: title.textContent,
          fits:
            !overflow() &&
            gap >= 24 &&
            document.documentElement.scrollWidth <= 1200 &&
            document.documentElement.scrollHeight <= 630,
          font:
            document.fonts.check('660 22px Archivo') &&
            document.fonts.check(
              '560 60px ' + getComputedStyle(title).fontFamily,
            ),
        };
      });
      if (
        response?.status() !== 200 ||
        errors.length ||
        !fit.fits ||
        !fit.font ||
        fit.heading !== title
      )
        throw Error(
          `Composition OG invalide pour ${id} : ${errors.join(', ')}`,
        );
      const bitmap = await page.screenshot({
        type: 'png',
        animations: 'disabled',
      });
      const png = await sharp(bitmap)
        .removeAlpha()
        .png({
          palette: true,
          colours: 64,
          dither: 0,
          compressionLevel: 9,
        })
        .toBuffer();
      await checkCard(png, id);
      const name = key + '-' + digest(png) + '.png';
      await replaceCard(path.join(cache, name), png);
      used.add(name);
      await replaceCard(target, png);
    }
    for (const name of available) {
      if (!used.has(name)) await rm(path.join(cache, name));
    }
    console.log(
      `${restored} cartes illustrées reprises après vérification sur ${pending.length}.`,
    );
  } finally {
    await browser.close();
  }
}

export async function renderBriefSocialImages(root = projectRoot) {
  const readJson = async (file) =>
    JSON.parse(await readFile(path.join(root, file), 'utf8'));
  const [catalogue, index, presentations] = await Promise.all([
    readJson('dist/api/documentation/breves.json'),
    readJson('dist/api/recherche.json'),
    readJson('dist/api/presentations-en.json'),
  ]);
  if (
    catalogue.version !== 1 ||
    catalogue.collection !== 'breves' ||
    !Array.isArray(catalogue.items)
  )
    throw Error('Catalogue des brèves invalide');
  const pending = [];
  const seen = new Set();
  let directory;

  for (const { id, title, page } of catalogue.items) {
    if (
      !isBriefId(id) ||
      seen.has(id) ||
      typeof title !== 'string' ||
      !title.trim() ||
      title.includes(String.fromCharCode(0)) ||
      page !== 'https://polradar.fr/breves/' + id + '/'
    )
      throw Error('Entrée invalide dans le catalogue des brèves');
    seen.add(id);
    const illustration = briefIllustration(id);
    if (!illustration) throw Error(`Illustration approuvée absente : ${id}`);
    directory ??= await directoryChain(root, ['dist', 'partage', 'breves']);
    const target = path.join(directory, id + '.png');
    const body = await pngBytes(path.join(root, 'dist', illustration.src));
    const image = await checkedPng(body, inputWidth, inputHeight, true);
    pending.push({ id, title, image, target });
  }
  if (!Array.isArray(presentations.briefs))
    throw Error('Catalogue anglais des brèves invalide');
  const englishDirectory = await directoryChain(root, [
    'dist',
    'partage',
    'briefs',
  ]);
  for (const { id, title, url } of presentations.briefs) {
    if (
      !isBriefId(id) ||
      !seen.delete(id) ||
      typeof title !== 'string' ||
      !title.trim() ||
      title.includes(String.fromCharCode(0)) ||
      url !== '/en/briefs/' + id + '/'
    )
      throw Error('Brève anglaise invalide');
    const illustration = briefIllustration(id);
    const body = await pngBytes(path.join(root, 'dist', illustration.src));
    const image = await checkedPng(body, inputWidth, inputHeight, true);
    pending.push({
      id,
      title,
      image,
      target: path.join(englishDirectory, id + '.png'),
      language: 'en',
    });
  }

  const originals = new Set();
  for (const [language, rows, folder] of [
    ['fr', index.filter((row) => row.type === 'dossier'), 'dossiers'],
    ['en', presentations.explainers, 'explainers'],
  ]) {
    const targetDir = await directoryChain(root, ['dist', 'partage', folder]);
    for (const row of rows) {
      const id = language === 'fr' ? row.id.slice('dossier-'.length) : row.id;
      const prefix = language === 'fr' ? '/dossiers/' : '/en/explainers/';
      const src = articleIllustration(id);
      if (
        !src ||
        row.url !== prefix + id + '/' ||
        typeof row.title !== 'string' ||
        !row.title.trim() ||
        (language === 'fr' ? originals.has(id) : !originals.delete(id))
      )
        throw Error('Décryptage ou illustration invalide : ' + id);
      if (language === 'fr') originals.add(id);
      const body = await pngBytes(path.join(root, 'dist', src));
      const image = await checkedPng(body, inputWidth, inputHeight, true);
      pending.push({
        id,
        title: row.title,
        language,
        kind: 'explainer',
        image,
        target: path.join(targetDir, id + '.png'),
      });
    }
  }
  if (pending.length) await renderCards(root, pending, 'editorial');
  return pending.length;
}

export async function renderIllustratedSections(cards) {
  const directory = await directoryChain(projectRoot, ['public', 'og']);
  const pending = [];
  for (const { id, path: route, title, src } of cards) {
    if (!isBriefId(id)) throw Error('Identifiant de rubrique invalide');
    const body = await pngBytes(path.join(projectRoot, 'public', src));
    const image = await checkedPng(body, inputWidth, inputHeight, true);
    pending.push({
      id,
      title,
      image,
      target: path.join(directory, id + '.png'),
      language: route.startsWith('/en/') ? 'en' : 'fr',
      kind: 'section',
    });
  }
  await renderCards(projectRoot, pending, 'sections');
  console.log(cards.length + ' cartes de rubrique générées.');
}

if (
  process.argv[1] &&
  pathToFileURL(process.argv[1]).href === import.meta.url
) {
  const rendered = await renderBriefSocialImages();
  console.log(rendered + ' cartes de brèves et décryptages générées.');
}
