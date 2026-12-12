import { createHash, randomUUID } from 'node:crypto';
import { constants } from 'node:fs';
import {
  lstat,
  mkdir,
  open,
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
  briefInk,
  isBriefId,
} from '../src/lib/brief-illustrations.mjs';
import { escapeHtml } from '../src/lib/escape-html.mjs';

const projectRoot = fileURLToPath(new URL('../', import.meta.url));
const width = 1200;
const height = 630;
const maxBytes = 1024 * 1024;
const ink = `rgb(${briefInk.r} ${briefInk.g} ${briefInk.b})`;
const origin = 'http://brief-og.test';
const hash = (bytes) => createHash('sha256').update(bytes).digest('hex');
const fingerprint = (title, body) =>
  createHash('sha256')
    .update(title, 'utf8')
    .update('\0')
    .update(body)
    .digest('hex');

const css = `
@font-face { font-family: Archivo; src: url('/archivo.woff2') format('woff2'); font-weight: 100 900; font-display: block; }
* { box-sizing: border-box; }
html, body { width: 1200px; height: 630px; margin: 0; background: #fff; color: ${ink}; font-family: Archivo, sans-serif; }
.brand { position: absolute; left: 65px; top: 62px; width: 150px; height: auto; }
.art { position: absolute; left: 579px; top: 63px; width: 600px; height: 504px; padding: 8px; object-fit: contain; }
.copy { position: absolute; left: 66px; top: 127px; width: 488px; height: 414px; display: flex; align-items: center; }
h1 { margin: 0; font-size: 58px; line-height: 1.07; letter-spacing: -.037em; font-weight: 735; text-wrap: balance; overflow-wrap: anywhere; }
.keep { white-space: nowrap; }
`;

function cardHtml(title, language = 'fr') {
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
  return `<!doctype html><html lang="${language}"><head><meta charset="utf-8"><link rel="stylesheet" href="/card.css"><title>${escapeHtml(title)}</title></head><body><img class="brand" alt="Polradar" src="/logo.svg"><img class="art" alt="" src="/art.png"><div class="copy"><h1>${heading}</h1></div></body></html>`;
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

async function optionalPng(file) {
  try {
    return await pngBytes(file);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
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
  return image
    .extract({ left, top, width: right - left + 1, height: bottom - top + 1 })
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

async function renderCards(root, pending) {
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
          ).replace('color="#193744"', 'color="' + ink + '"'),
        ],
      ],
    ]);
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
        errors.push('Ressource interdite au rendu des cartes de brèves');
        return route.abort();
      }
      const [contentType, body] = entry;
      return route.fulfill({ contentType, body, headers });
    });
    const page = await context.newPage();
    for (const { id, title, image, target, language } of pending) {
      pages.set(origin + '/card', [
        'text/html; charset=utf-8',
        cardHtml(title, language),
      ]);
      pages.set(origin + '/art.png', ['image/png', await cropArtwork(image)]);
      const response = await page.goto(origin + '/card');
      const fit = await page.evaluate(async () => {
        await document.fonts.ready;
        await Promise.all([...document.images].map((image) => image.decode()));
        const title = document.querySelector('h1');
        const box = document.querySelector('.copy');
        const overflow = () =>
          title.scrollHeight > box.clientHeight ||
          title.scrollWidth > box.clientWidth;
        let size = 58;
        while (size > 38 && overflow()) title.style.fontSize = `${--size}px`;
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
          font: document.fonts.check('735 58px Archivo'),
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
      const output = await checkedPng(png, width, height, false);
      const white = await output
        .extract({ left: 0, top: 0, width: 1, height: 1 })
        .raw()
        .toBuffer();
      if (white.length !== 3 || white.some((channel) => channel !== 255))
        throw Error(`Fond OG non blanc : ${id}`);
      await replaceCard(target, png);
    }
  } finally {
    await browser.close();
  }
}

export async function renderBriefSocialImages(root = projectRoot) {
  const readJson = async (file) =>
    JSON.parse(await readFile(path.join(root, file), 'utf8'));
  const [catalogue, pins, presentations] = await Promise.all([
    readJson('dist/api/documentation/breves.json'),
    readJson('src/data/brief-og-baseline.json'),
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
  let preserved = 0;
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
    const pin = Object.hasOwn(pins, id) ? pins[id] : undefined;
    if (pin?.inputSha256 === fingerprint(title, body)) {
      const original = await optionalPng(
        path.join(root, 'public', illustration.url),
      );
      if (original && hash(original) === pin.pngSha256) {
        await checkedPng(original, width, height, false);
        await replaceCard(target, original);
        preserved++;
        continue;
      }
    }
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
  if (pending.length) await renderCards(root, pending);
  return { preserved, rendered: pending.length };
}

if (
  process.argv[1] &&
  pathToFileURL(process.argv[1]).href === import.meta.url
) {
  const { preserved, rendered } = await renderBriefSocialImages();
  console.log(
    `Cartes de brèves : ${preserved} originales conservées, ${rendered} générées.`,
  );
}
