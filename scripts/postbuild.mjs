import { buildCatalogues } from './catalogue-packs.mjs';
import { readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import { execFileSync } from 'node:child_process';
import {
  compactSearchLimits,
  compactSearchPath,
  packSearchCatalogue,
} from '../src/lib/search-inverted.mjs';
import { sourceCommit } from './release-revision.mjs';
import path from 'node:path';
import { z } from 'astro/zod';
import { dateSchema } from '../src/lib/schema.mjs';
import { socialImageFor } from '../src/lib/social-images.mjs';

const root = path.resolve('dist');

const readerScripts = ['lecteur-v1.js', 'worker-v1.js'];
const readerCSS = await readFile('public/hors-ligne/lecteur-v1.css');
const readerTemplates = await Promise.all(
  readerScripts.map((file) => readFile(path.join('public/hors-ligne', file))),
);
for (const [directory, html, cache] of [
  ['hors-ligne', 'v1/index.html', 'polradar-lecteur-v2-'],
  ['en/offline', 'index.html', 'polradar-lecteur-en-v2-'],
]) {
  const readerDirectory = path.join(root, directory);
  const readerHash = createHash('sha256');
  for (const part of [
    await readFile(path.join(readerDirectory, html)),
    readerCSS,
    ...readerTemplates,
  ])
    readerHash.update(String(part.length) + ':').update(part);
  const readerCache = cache + readerHash.digest('hex');
  await writeFile(path.join(readerDirectory, 'lecteur-v1.css'), readerCSS);
  for (const [index, file] of readerScripts.entries()) {
    const content = readerTemplates[index].toString('utf8');
    const marker = "const cacheName = 'polradar-lecteur-v2';";
    if (!content.includes(marker))
      throw Error('Génération du lecteur hors ligne absente : ' + file);
    await writeFile(
      path.join(readerDirectory, file),
      content.replace(marker, `const cacheName = '${readerCache}';`),
    );
  }
}

async function walk(dir) {
  const entries = await readdir(dir, { withFileTypes: true });
  return (
    await Promise.all(
      entries.map((entry) =>
        entry.isDirectory()
          ? walk(path.join(dir, entry.name))
          : path.join(dir, entry.name),
      ),
    )
  ).flat();
}
let compactSearch = false;
const compactPath = path.join(root, compactSearchPath);
if (process.env.POLRADAR_RECHERCHE_COMPACTE !== '0') {
  const reference = await readFile(path.join(root, 'api/recherche.json'));
  const expanded = Buffer.from(
    JSON.stringify(packSearchCatalogue(JSON.parse(reference))),
  );
  if (expanded.length <= compactSearchLimits.expanded) {
    const bytes = gzipSync(expanded, { level: 9 });
    if (
      bytes.length <= compactSearchLimits.compressed &&
      bytes.length < reference.length
    ) {
      await writeFile(compactPath, bytes);
      compactSearch = true;
    }
  }
  if (!compactSearch)
    console.warn(
      'Index compact hors budget. Le catalogue intégral reste disponible.',
    );
}
if (!compactSearch) await rm(compactPath, { force: true });
execFileSync('python3', ['scripts/render-carbon-charts.py'], {
  stdio: 'inherit',
});
// Include the reviewed English vocabulary before computing page and release digests.
execFileSync(
  'python3',
  ['scripts/build-search-passages.py', root, '--english'],
  {
    stdio: 'inherit',
  },
);
const catalogues = await buildCatalogues(root);
const files = await walk(root);
const known = new Set(files);
known.add(path.join(root, 'build.json'));
const pages = files.filter((file) => file.endsWith('.html'));
const errors = [];
const sitemap = [];
const sitemapDate = dateSchema.or(z.iso.datetime({ offset: true }));
const articleTitles = new Map(
  [
    ...JSON.parse(
      await readFile(path.join(root, 'api/recherche.json'), 'utf8'),
    ).filter((row) => row.type === 'dossier'),
    ...JSON.parse(
      await readFile(path.join(root, 'api/presentations-en.json'), 'utf8'),
    ).explainers,
  ].map(({ url, title }) => [url, title]),
);
const verifiedImages = new Set();
const fingerprint = (bytes) => createHash('sha256').update(bytes).digest('hex');
const interactive = [
  ['recherche', 'api/recherche.json'],
  ...(compactSearch ? [['recherche', compactSearchPath]] : []),
  ['sondages', 'data/enquetes.json'],
  ['suivi', 'data/choix-suivi.json'],
];
const corpusPath = 'api/corpus.json';
const corpusRoutes = new Set([
  'comparer',
  'evolution',
  'mesures',
  'sources',
  'suivi',
]);
const englishResources = {
  '/en/search/': ['api/recherche.json', 'api/presentations-en.json'],
  '/en/polls/': ['data/enquetes.json'],
  '/en/watchlist/': [
    corpusPath,
    'api/presentations-en.json',
    'data/choix-suivi.json',
  ],
};
const publicResources = [
  corpusPath,
  ...interactive.map(([, resource]) => resource),
];
const hashes = Object.fromEntries(
  await Promise.all(
    [
      ...new Set([
        ...publicResources,
        ...Object.values(englishResources).flat(),
      ]),
    ].map(async (resource) => [
      resource,
      fingerprint(await readFile(path.join(root, resource))),
    ]),
  ),
);
for (const file of pages) {
  let html = await readFile(file, 'utf8');
  const route = `/${path
    .relative(root, file)
    .replaceAll(path.sep, '/')
    .replace(/index\.html$/, '')}`;
  const [, section, subpage, enRecord] = route.split('/');
  if (
    ((section === 'mesures' && subpage && subpage !== 'page') ||
      (section === 'en' && subpage === 'records' && enRecord)) &&
    sourceCommit
  ) {
    const stamped = html
      .replace(
        /<meta name="polradar-copy-revision" content="[a-f0-9]{40}">/g,
        '',
      )
      .replace(
        '</head>',
        `<meta name="polradar-copy-revision" content="${sourceCommit}"></head>`,
      );
    if (stamped !== html) {
      html = stamped;
      await writeFile(file, html);
    }
  }
  const filterKey = route.slice(1).replace(/\/(?:page\/\d+\/)?$/, '');
  if (Object.hasOwn(catalogues, filterKey)) {
    html = html
      .replace(/<meta name="polradar-filter" content="[a-f0-9]{64}">/g, '')
      .replace(
        '</head>',
        `<meta name="polradar-filter" content="${catalogues[filterKey]}"></head>`,
      );
    await writeFile(file, html);
  }
  const sharedResources = englishResources[route];
  if (!subpage || subpage === 'page' || sharedResources) {
    const resources = sharedResources
      ? [...sharedResources]
      : interactive
          .filter(([owner]) => section === owner)
          .map(([, resource]) => resource);
    if (corpusRoutes.has(section)) resources.push(corpusPath);
    if (resources.length) {
      const tags = resources
        .map(
          (resource) =>
            `<meta name="polradar-data" data-path="/${resource}" content="${hashes[resource]}">`,
        )
        .join('');
      html = html
        .replace(
          /<meta name="polradar-data" data-path="[^"]+" content="[a-f0-9]{64}">/g,
          '',
        )
        .replace('</head>', tags + '</head>');
      await writeFile(file, html);
    }
  }
  const social = socialImageFor(route, articleTitles.get(route) ?? null);
  const expectedImage = new URL(social.url, 'https://polradar.fr');
  const image = html.match(/<meta property="og:image" content="([^"]+)"/);
  const twitter = html.match(/<meta name="twitter:image" content="([^"]+)"/);
  if (
    image?.[1] !== expectedImage.href ||
    twitter?.[1] !== expectedImage.href ||
    !html.includes('name="twitter:card" content="summary_large_image"')
  )
    errors.push(`${route}: métadonnées OG incohérentes`);
  const imageTags =
    html.match(
      /<meta (?:property="og:image:alt"|name="twitter:image:alt") content="([^"]*)"/g,
    ) ?? [];
  const alt = social.alt
    .replaceAll('&', '&amp;')
    .replaceAll('"', '&quot;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');
  if (
    imageTags.length !== 2 ||
    imageTags.some((tag) => !tag.endsWith('content="' + alt + '"'))
  )
    errors.push(`${route}: texte alternatif des cartes sociales incohérent`);
  const imagePath = path.join(root, expectedImage.pathname);
  if (!verifiedImages.has(imagePath)) {
    const png = await readFile(imagePath);
    if (
      png.length > 1024 * 1024 ||
      png.length < 24 ||
      png.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a' ||
      png.readUInt32BE(16) !== 1200 ||
      png.readUInt32BE(20) !== 630
    )
      errors.push(`${route}: PNG OG invalide`);
    verifiedImages.add(imagePath);
  }
  if (!/http-equiv="content-security-policy"/i.test(html))
    errors.push(`${route}: CSP manquante`);
  if (
    /\s(?:on[a-z]+)\s*=|(?:href|src)\s*=\s*["']\s*(?:javascript|data:text\/html):/i.test(
      html,
    )
  )
    errors.push(`${route}: attribut actif interdit`);
  if (/unsafe-inline|unsafe-eval|<iframe\b|<object\b|<embed\b/i.test(html))
    errors.push(`${route}: contenu actif interdit`);
  for (const match of html.matchAll(/\b(href|src)="([^"]*)"/g)) {
    const [, attribute, raw] = match;
    if (attribute === 'src' && /^https?:/i.test(raw))
      errors.push(`${route}: ressource tierce ${raw}`);
    if (!raw.startsWith('/') || raw.startsWith('//')) continue;
    const local = decodeURIComponent(raw.split(/[?#]/)[0]);
    const target = path.resolve(root, `.${local}`);
    if (target !== root && !target.startsWith(`${root}${path.sep}`))
      errors.push(`${route}: chemin hors site`);
    if (!known.has(target) && !known.has(path.join(target, 'index.html')))
      errors.push(`${route}: lien cassé ${local}`);
  }
  if (!/name="robots" content="noindex/.test(html) && route !== '/404.html') {
    const htmlTag = html.match(/<html\b[^>]*>/)?.[0];
    const lastmod = htmlTag?.match(/\sdata-last-modified="([^"]*)"/)?.[1];
    if (lastmod !== undefined && !sitemapDate.safeParse(lastmod).success)
      errors.push(`${route}: date lastmod invalide`);
    const loc = `https://polradar.fr${route}`
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;');
    sitemap.push(
      `<url><loc>${loc}</loc>${lastmod ? `<lastmod>${lastmod}</lastmod>` : ''}</url>`,
    );
  }
}
if (errors.length) throw new Error(errors.join('\n'));
await writeFile(
  path.join(root, 'sitemap.xml'),
  `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${sitemap.join('')}</urlset>\n`,
);
// The optional capsule is covered by its page stamp and the release package.
const surfaces = Object.fromEntries(
  publicResources
    .filter((resource) => resource !== compactSearchPath)
    .map((resource) => [resource, hashes[resource]]),
);
for (const resource of [
  'index.html',
  'statistiques/index.html',
  'recherche/index.html',
  'comparer/index.html',
  'sondages/index.html',
  'api/exports-v1.json',
  'api/qualite-documentaire.json',
  'rss.xml',
  'breves/rss.xml',
  'sitemap.xml',
]) {
  surfaces[resource] = fingerprint(await readFile(path.join(root, resource)));
}
const radarHashes = {};
for (const resource of [
  'radar/index.html',
  'api/radar/index.json',
  'api/radar/registre.json',
  'api/radar/archives.json',
  'api/radar/v1.json',
]) {
  radarHashes[resource] = fingerprint(
    await readFile(path.join(root, resource)),
  );
}
const englishHashes = {};
for (const resource of [
  'api/presentations-en.json',
  'en/search/index.html',
  'en/compare/retirement-age/index.html',
  'en/compare/retirement-age-csv.txt',
  'en/evolution/index.html',
  'en/evolution-csv.txt',
  'en/method/index.html',
]) {
  englishHashes[resource] = fingerprint(
    await readFile(path.join(root, resource)),
  );
}
const manifest = {
  sourceCommit,
  passagesSHA256: execFileSync(
    'python3',
    ['scripts/build-search-passages.py', root],
    {
      encoding: 'utf8',
    },
  ).trim(),
  builtAt: new Date().toISOString(),
  repository: 'bluetouff/polradar',
  sha256: surfaces,
  radar: radarHashes,
  english: englishHashes,
  documentary: {
    'api/indicateurs-documentaires.json': fingerprint(
      await readFile(path.join(root, 'api/indicateurs-documentaires.json')),
    ),
  },
};
await writeFile(
  path.join(root, 'build.json'),
  JSON.stringify(manifest, null, 2) + '\n',
);
console.log(
  `${pages.length} pages vérifiées : liens internes, CSP et ressources locales.`,
);
