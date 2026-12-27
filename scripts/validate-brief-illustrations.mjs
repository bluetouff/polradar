import { lstat, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import illustrations from '../src/data/brief-illustrations.json' with { type: 'json' };
import {
  briefIllustration,
  briefIllustrationHeight,
  briefIllustrationWidth,
  briefInk,
} from '../src/lib/brief-illustrations.mjs';

const root = new URL('../public/', import.meta.url);
const pixels = briefIllustrationWidth * briefIllustrationHeight;
const maxBytes = 2 * 1024 * 1024;

export async function validateIllustrationThumbnail(image) {
  const { data, info } = await image
    .clone()
    .resize({ width: 280 })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  let ink = 0;
  for (
    let offset = info.channels - 1;
    offset < data.length;
    offset += info.channels
  ) {
    if (data[offset] >= 128) ink++;
  }
  if (ink < info.width * info.height * 0.01)
    throw new Error('Dessin trop pâle à taille de vignette');
}

export async function validateBriefIllustrationPng(bytes) {
  if (bytes.length > maxBytes) throw new Error('PNG de 2 Mio maximum');
  const image = sharp(bytes, { limitInputPixels: pixels });
  const meta = await image.metadata();
  if (
    meta.format !== 'png' ||
    meta.width !== briefIllustrationWidth ||
    meta.height !== briefIllustrationHeight ||
    !meta.hasAlpha
  )
    throw new Error('PNG transparent de 840 × 460 attendu');
  const rgba = await image.toColourspace('srgb').ensureAlpha().raw().toBuffer();
  let clear = 0;
  let ink = 0;
  for (let i = 0; i < rgba.length; i += 4) {
    const opacity = rgba[i + 3];
    if (opacity === 0) {
      clear++;
      continue;
    }
    if (
      rgba[i] !== briefInk.r ||
      rgba[i + 1] !== briefInk.g ||
      rgba[i + 2] !== briefInk.b
    )
      throw new Error('le dessin doit utiliser la seule encre #173746');
    if (opacity >= 64) ink++;
  }
  if (clear < pixels / 100 || ink < pixels / 100)
    throw new Error(
      'le dessin doit contenir de l’encre et un fond transparent',
    );
  await validateIllustrationThumbnail(image);
}

export async function validateBriefIllustrations() {
  for (const id of Object.keys(illustrations)) {
    const illustration = briefIllustration(id);
    if (!illustration)
      throw new Error(
        `Brève ${id} : identifiant ou texte alternatif invalide.`,
      );
    const path = fileURLToPath(new URL(illustration.src.slice(1), root));
    try {
      const file = await lstat(path);
      if (!file.isFile() || file.size > maxBytes)
        throw new Error('fichier PNG attendu (2 Mio maximum)');
      await validateBriefIllustrationPng(await readFile(path));
    } catch (error) {
      throw new Error(`Illustration de la brève ${id} : ${error.message}`, {
        cause: error,
      });
    }
  }
}
