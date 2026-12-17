import { readFileSync } from 'node:fs';

// Portraits are rendered on candidate and credit pages, never in policy records.
const portraitInputs = new Set([
  'src/data/portraits.json',
  'src/data/portraits-reviewed.json',
  'src/data/english-photo-credits.json',
  'src/lib/portrait-assets.ts',
  'src/lib/portrait-links.mjs',
]);

export function portraitInput(file) {
  return (
    portraitInputs.has(file) ||
    /^src\/assets\/portraits\/[a-z0-9-]+\.(?:jpg|png)$/.test(file)
  );
}

// Keep scripts, styles, fonts and unrelated images in the shared fingerprint.
export function portraitAsset(file, candidates) {
  const match = /^([a-z0-9-]+)\.[\w-]+\.(?:avif|webp|jpg|png)$/.exec(file);
  return !!match && candidates.has(match[1]);
}

export function recordsToRender() {
  if (process.env.POLRADAR_FILTER_MEASURES !== '1') return null;
  return new Set(
    JSON.parse(readFileSync('.cache/polradar-pages/render.json', 'utf8')),
  );
}

// A record must have both renditions. Validate the keys before any disk access.
export function reusablePair(entry, input, checkBlob) {
  return (
    entry?.input === input &&
    Array.isArray(entry.blobs) &&
    entry.blobs.length === 2 &&
    entry.blobs.every(
      (digest, index) =>
        typeof digest === 'string' &&
        /^[a-f0-9]{64}$/.test(digest) &&
        checkBlob(digest, index),
    )
  );
}

// Reject swapped renditions and any future record using the portrait component.
export function matchesRecord(bytes, route) {
  return (
    bytes.includes(
      `<link rel="canonical" href="https://polradar.fr${route}"`,
    ) && !bytes.includes('class="portrait portrait-')
  );
}
