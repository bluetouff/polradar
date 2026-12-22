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

// The directory loads the translated source list on browsers without gzip
// streams. Its two page entry points must contain only that side-effect import.
export function directoryAsset(file, bytes) {
  if (/^(?:english-source-titles|directories)\.[\w-]+\.js$/.test(file))
    return true;
  return (
    /^(?:SourceCatalogue|index)\.astro_astro_type_script_index_0_lang\.[\w-]+\.js$/.test(
      file,
    ) && /^import"\.\/directories\.[\w-]+\.js";$/.test(bytes.toString('utf8'))
  );
}

// Direct, historical and costing references include the entire source, its
// dates and any translated title. Also track the fallback for edition labels.
export function recordSources(titles, sources, budgets) {
  const dictionary = new Map(Object.entries(titles));
  const documents = new Map(
    sources.map((s) => [s.id, [s, dictionary.get(s.title)]]),
  );
  const document = (id) => documents.get(id);
  const costings = new Map();
  for (const { entries } of budgets.profiles) {
    for (const { source, additionalSources, review } of entries) {
      for (const { versionId } of review?.targets ?? []) {
        const values = costings.get(versionId) ?? [];
        values.push(
          document(source),
          ...(additionalSources ?? []).map(document),
        );
        costings.set(versionId, values);
      }
    }
  }
  const copy = ({ edition, sourceRefs }) => [
    dictionary.get(edition),
    sourceRefs.map(({ sourceId }) => document(sourceId)),
  ];
  return (measure, versions) => [
    copy(measure),
    versions.map(({ id, snapshot }) => [copy(snapshot), costings.get(id)]),
  ];
}

// Indirect links do not display the source's check or update dates.
// Retain the shared safeguard for URL, attribution and other changes.
export function indirectSource({ checked, updated, ...source }) {
  return source;
}

// Stamp a restored page before writing it. The final site check applies the
// same operation to every record, including pages freshly rendered by Astro.
export function stampRecord(html, revision) {
  if (!revision) return html;
  if (!/^[a-f0-9]{40}$/.test(revision)) throw Error('Révision invalide');
  return html
    .replace(/<meta name="polradar-copy-revision" content="[a-f0-9]{40}">/g, '')
    .replace(
      '</head>',
      `<meta name="polradar-copy-revision" content="${revision}"></head>`,
    );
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

// Keep records using a portrait or a directory entry point out of the cache.
export function matchesRecord(bytes, route) {
  return (
    bytes.includes(
      `<link rel="canonical" href="https://polradar.fr${route}"`,
    ) &&
    !bytes.includes('class="portrait portrait-') &&
    !bytes.includes('/_astro/english-source-titles.') &&
    !bytes.includes('/_astro/directories.') &&
    !bytes.includes('/_astro/SourceCatalogue.astro_') &&
    !bytes.includes('/_astro/index.astro_')
  );
}
