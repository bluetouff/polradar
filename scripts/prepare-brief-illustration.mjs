import { constants } from 'node:fs';
import {
  link,
  lstat,
  mkdir,
  open,
  readFile,
  realpath,
  rename,
  rm,
  unlink,
  writeFile,
} from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import {
  briefIllustrationHeight,
  briefIllustrationWidth,
  briefInk,
  isBriefId,
  isBriefIllustrationAlt,
} from '../src/lib/brief-illustrations.mjs';
import { validateBriefIllustrationPng } from './validate-brief-illustrations.mjs';

const root = resolve(fileURLToPath(new URL('../', import.meta.url)));
const illustrations = join(root, 'public/illustrations/breves');
const dataDirectory = join(root, 'src/data');
const manifestPath = join(dataDirectory, 'brief-illustrations.json');
const maxBytes = 16 * 1024 * 1024;
const maxPixels = 16_000_000;
const margin = 8;

async function readSource(filename) {
  const file = await open(
    filename,
    constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
  );
  try {
    const { size, mode } = await file.stat();
    if (
      (mode & constants.S_IFMT) !== constants.S_IFREG ||
      size < 8 ||
      size > maxBytes
    ) {
      throw Error('Prendre un fichier PNG ordinaire de 16 Mio au plus.');
    }
    const bytes = Buffer.alloc(size + 1);
    let length = 0;
    while (length < bytes.length) {
      const { bytesRead } = await file.read(
        bytes,
        length,
        bytes.length - length,
      );
      if (!bytesRead) break;
      length += bytesRead;
    }
    if (length !== size)
      throw Error('Le fichier source a changé pendant la lecture.');
    return bytes.subarray(0, length);
  } finally {
    await file.close();
  }
}

function colorize(alpha) {
  const pixels = Buffer.alloc(alpha.length * 4);
  for (let i = 0; i < alpha.length; ++i) {
    pixels[i * 4] = briefInk.r;
    pixels[i * 4 + 1] = briefInk.g;
    pixels[i * 4 + 2] = briefInk.b;
    pixels[i * 4 + 3] = alpha[i];
  }
  return pixels;
}

async function normalize(filename) {
  const input = sharp(await readSource(filename), {
    limitInputPixels: maxPixels,
    failOn: 'warning',
  });
  const metadata = await input.metadata();
  if (
    metadata.format !== 'png' ||
    !metadata.hasAlpha ||
    (metadata.pages ?? 1) !== 1
  ) {
    throw Error('Fournir un PNG fixe avec un véritable fond transparent.');
  }

  const {
    data: pixels,
    info: { width, height },
  } = await input
    .autoOrient()
    .toColourspace('srgb')
    .ensureAlpha()
    .raw()
    .toBuffer({
      resolveWithObject: true,
    });
  const alpha = Buffer.alloc(width * height);
  let left = width,
    top = height,
    right = -1,
    bottom = -1,
    visible = 0,
    ink = 0,
    paper = 0;

  for (let i = 0; i < alpha.length; ++i) {
    const offset = i * 4;
    const opacity = pixels[offset + 3];
    if (opacity < 9) continue;
    ++visible;
    const brightness =
      0.2126 * pixels[offset] +
      0.7152 * pixels[offset + 1] +
      0.0722 * pixels[offset + 2];
    if (opacity >= 32 && brightness > 190) ++paper;
    const strength = Math.min(
      255,
      Math.round((opacity * (255 - brightness)) / 208),
    );
    if (strength < 9) continue;
    alpha[i] = strength;
    ++ink;
    const x = i % width;
    const y = Math.floor(i / width);
    left = Math.min(left, x);
    top = Math.min(top, y);
    right = Math.max(right, x);
    bottom = Math.max(bottom, y);
  }

  if (visible > alpha.length * 0.85 || paper > visible * 0.15) {
    throw Error('Le dessin contient un fond opaque ou un aplat de papier.');
  }
  if (ink < alpha.length * 0.002 || right - left < 15 || bottom - top < 15) {
    throw Error(
      'Le dessin transparent ne contient pas assez de traits visibles.',
    );
  }

  const widthOut = briefIllustrationWidth;
  const heightOut = briefIllustrationHeight;
  const background = { ...briefInk, alpha: 0 };
  const resized = await sharp(colorize(alpha), {
    raw: { width, height, channels: 4 },
  })
    .extract({ left, top, width: right - left + 1, height: bottom - top + 1 })
    .resize(widthOut - 2 * margin, heightOut - 2 * margin, {
      fit: 'contain',
      background,
    })
    .extend({
      top: margin,
      bottom: margin,
      left: margin,
      right: margin,
      background,
    })
    .raw()
    .toBuffer();
  const outputAlpha = Buffer.alloc(widthOut * heightOut);
  for (let i = 0; i < outputAlpha.length; ++i) {
    outputAlpha[i] = Math.round(resized[4 * i + 3] / 17) * 17;
  }
  return sharp(colorize(outputAlpha), {
    raw: { width: widthOut, height: heightOut, channels: 4 },
  })
    .png({ palette: true, colors: 16, dither: 0, compressionLevel: 9 })
    .toBuffer();
}

async function save(slug, alt, png, replace) {
  if (
    (await realpath(dataDirectory)) !== dataDirectory ||
    (await realpath(illustrations)) !== illustrations
  ) {
    throw Error(
      'Les dossiers de destination doivent être dans la copie de travail.',
    );
  }

  const lock = join(dataDirectory, '.brief-illustrations.lock');
  try {
    await mkdir(lock, { mode: 0o700 });
  } catch (error) {
    if (error.code === 'EEXIST')
      throw Error('Une préparation est déjà en cours.');
    throw error;
  }

  let keepRecoveryFiles = false;
  try {
    if (!(await lstat(manifestPath)).isFile())
      throw Error('Index des dessins invalide.');
    const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
    if (
      !manifest ||
      Array.isArray(manifest) ||
      typeof manifest !== 'object' ||
      Object.entries(manifest).some(
        ([id, text]) => !isBriefId(id) || !isBriefIllustrationAlt(text),
      )
    ) {
      throw Error('Index des dessins invalide.');
    }
    const target = join(illustrations, `${slug}.png`);
    const existing = await lstat(target).catch((error) => {
      if (error.code === 'ENOENT') return null;
      throw error;
    });
    if (
      Boolean(existing) !== Object.hasOwn(manifest, slug) ||
      (existing && !existing.isFile())
    ) {
      throw Error(
        'Le fichier du dessin et son texte alternatif doivent correspondre.',
      );
    }
    if (existing && !replace)
      throw Error(
        'Ce dessin existe déjà. Ajouter --replace pour le remplacer.',
      );

    const nextImage = join(lock, 'next.png');
    const previousImage = join(lock, 'previous.png');
    const nextManifest = join(lock, 'manifest.json');
    manifest[slug] = alt;
    const entries = Object.keys(manifest)
      .sort()
      .map((id) => [id, manifest[id]]);
    await writeFile(nextImage, png, { flag: 'wx' });
    await writeFile(
      nextManifest,
      JSON.stringify(Object.fromEntries(entries), null, 2) + '\n',
      { flag: 'wx' },
    );

    if (existing) {
      await link(target, previousImage);
      await rename(nextImage, target);
    } else {
      await link(nextImage, target);
    }
    try {
      await rename(nextManifest, manifestPath);
    } catch (error) {
      try {
        if (existing) await rename(previousImage, target);
        else await unlink(target);
      } catch (restoreError) {
        keepRecoveryFiles = true;
        throw Error(`Restauration impossible. Fichiers de reprise : ${lock}`, {
          cause: restoreError,
        });
      }
      throw error;
    }
  } finally {
    if (!keepRecoveryFiles) await rm(lock, { recursive: true, force: true });
  }
}

try {
  const [slug, filename, rawAlt, option, ...extra] = process.argv.slice(2);
  const alt = rawAlt?.trim();
  if (
    !isBriefId(slug) ||
    !filename?.toLowerCase().endsWith('.png') ||
    !isBriefIllustrationAlt(alt) ||
    extra.length ||
    (option !== undefined && option !== '--replace')
  ) {
    throw Error(
      'Usage : npm run brief:illustration -- <id> <image.png> "<texte alternatif>" [--replace]',
    );
  }
  const png = await normalize(filename);
  await validateBriefIllustrationPng(png);
  await save(slug, alt, png, option === '--replace');
  console.log(`public/illustrations/breves/${slug}.png`);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
