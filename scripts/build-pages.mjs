// Every build still produces a complete, validated static site. Only detail pages
// whose inputs can be verified against the previous successful build are reused.
import { createHash, randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import {
  lstatSync,
  readdirSync,
  readFileSync,
  mkdirSync,
  writeFileSync,
  renameSync,
  rmSync,
  unlinkSync,
} from 'node:fs';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import { radarCutoff } from '../src/lib/radar/time.mjs';
import { sourceCommit } from './release-revision.mjs';
import {
  portraitInput,
  portraitAsset,
  directoryAsset,
  recordSources,
  indirectSource,
  stampRecord,
  reusablePair,
  matchesRecord,
} from './measure-cache.mjs';
import { measureAliases } from '../src/lib/measure-aliases.mjs';

const cache = '.cache/polradar-pages',
  previousIndex = path.join(cache, 'index.json');
const validId = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const hash = (data) => createHash('sha256').update(data).digest('hex');
const json = (name) => JSON.parse(readFileSync(name, 'utf8'));
const data = (name) => json('src/data/' + name + '.json');
function regular(name, max) {
  const st = lstatSync(name);
  if (!st.isFile() || st.size > max) throw Error('Entrée du cache invalide');
  return readFileSync(name);
}
function directory(name) {
  mkdirSync(name, { recursive: true });
  if (!lstatSync(name).isDirectory()) throw Error('Répertoire attendu');
}
function atomic(name, bytes) {
  const tmp = path.join(path.dirname(name), '.pending-' + randomUUID());
  try {
    writeFileSync(tmp, bytes, { flag: 'wx' });
    renameSync(tmp, name);
  } finally {
    rmSync(tmp, { force: true });
  }
}
const sortEntries = (object) =>
  Object.fromEntries(
    Object.entries(object).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)),
  );
const fastInputs = new Set(
  [
    'measures',
    'english-policy-translations',
    'english-policy-details',
    'indexation-sources',
    'article-illustrations',
    'brief-illustrations',
    'brief-og-baseline',
    'english-briefs',
    'english-campaign-events',
    'english-source-titles',
    'sources',
    'versions',
    'meta',
    'campaign-agenda',
    'events',
    'polls',
    'economy',
    'economy-series',
    'economic-statements',
    'airtime',
    'daily-updates',
    'editorial-reviews',
    'watch',
    'prediction-markets',
    'poll-catalogue',
  ].map((n) => 'src/data/' + n + '.json'),
);
function sharedSignature() {
  const h = createHash('sha256');
  h.update(
    JSON.stringify([
      process.platform,
      process.arch,
      process.versions.node,
      process.versions.icu,
    ]),
  );
  const tracked = execFileSync('git', [
    'ls-files',
    '--cached',
    '--others',
    '--exclude-standard',
    '-z',
    '--',
    'src',
    'public',
    'scripts',
    'mcp/lexique-recherche.json',
    'mcp/retirement-query.json',
    'package.json',
    'package-lock.json',
    'astro.config.mjs',
    '.node-version',
  ])
    .toString()
    .split('\0')
    .filter(Boolean)
    .sort();
  for (const file of tracked) {
    if (
      fastInputs.has(file) ||
      portraitInput(file) ||
      file.startsWith('public/og/') ||
      file.startsWith('public/illustrations/') ||
      file.startsWith('src/data/passages-sources/') ||
      file.startsWith('src/content/articles-en/') ||
      file.startsWith('src/content/briefs-en/') ||
      file.startsWith('src/content/articles/') ||
      file.startsWith('src/content/breves/')
    )
      continue;
    h.update(file + '\0' + hash(readFileSync(file)) + '\0');
  }
  const { edition, corpusUpdated, ...metadata } = data('meta');
  h.update(JSON.stringify(metadata));
  return h.digest('hex');
}
function catalogue() {
  const measures = data('measures'),
    translations = data('english-policy-translations'),
    details = data('english-policy-details'),
    versions = data('versions'),
    sources = data('sources');
  const references = recordSources(
    data('english-source-titles'),
    sources,
    data('programme-budgets'),
  );
  const history = new Map();
  for (const v of versions) {
    if (!history.has(v.measureId)) history.set(v.measureId, []);
    history.get(v.measureId).push(v);
  }
  const statementsByMeasure = new Map();
  // A linked timeline also embeds the values, dates and source URLs.
  for (const statement of data('economic-statements')) {
    for (const measureId of statement.relatedMeasures ?? []) {
      if (!statementsByMeasure.has(measureId))
        statementsByMeasure.set(measureId, []);
      statementsByMeasure.get(measureId).push(statement);
    }
  }
  const signatures = Object.create(null);
  for (const m of measures) {
    if (
      m.id.length > 100 ||
      !validId.test(m.id) ||
      Object.hasOwn(signatures, m.id)
    )
      throw Error('Identifiant de fiche invalide');
    signatures[m.id] = hash(
      JSON.stringify([
        m,
        translations[m.id],
        details[m.id],
        references(m, history.get(m.id) ?? []),
        history.get(m.id),
        statementsByMeasure.get(m.id),
      ]),
    );
  }
  // Any rewrite to an existing source can also affect an indirect vote reference.
  const refs = Object.fromEntries(
    sources.map((s) => [s.id, hash(JSON.stringify(indirectSource(s)))]),
  );
  return { signatures, refs };
}
function stamps(html) {
  const items = [];
  for (const name of ['edition', 'corpus']) {
    const exp = new RegExp(
      '<time data-polradar-date="' + name + '"[^>]*>[\\s\\S]*?</time>',
      'g',
    );
    const m = [...html.matchAll(exp)];
    if (m.length !== 1) throw Error('Gabarit des dates inconnu');
    items.push(m[0][0]);
  }
  return items;
}
const candidates = new Set(data('candidates').map(({ id }) => id));
function assets() {
  const d = 'dist/_astro';
  function walk(relative) {
    return readdirSync(path.join(d, relative), { withFileTypes: true }).flatMap(
      (e) => {
        const name = path.join(relative, e.name);
        if (e.isDirectory()) return walk(name);
        if (!e.isFile()) throw Error('Ressource compilée non ordinaire');
        if (portraitAsset(name, candidates)) return [];
        const bytes = readFileSync(path.join(d, name));
        if (directoryAsset(name, bytes)) return [];
        return [[name, hash(bytes)]];
      },
    );
  }
  return hash(JSON.stringify(sortEntries(Object.fromEntries(walk('')))));
}
const startedAt = new Date();
const radarDay = radarCutoff(startedAt);
function bundleRadarStyles() {
  const page = 'dist/radar/index.html';
  const html = readFileSync(page, 'utf8');
  const head = html.slice(0, html.indexOf('</head>'));
  // Keep the site-wide stylesheets separate for navigation from other pages.
  // This block is emitted by Astro after the metadata, in cascade order.
  const block = head.match(
    /(?:<link rel="stylesheet" href="\/_astro\/[A-Za-z0-9._-]+\.css">\s*){2,}/,
  )?.[0];
  if (!block) return;
  const styles = Array.from(
    block.matchAll(/href="\/_astro\/([A-Za-z0-9._-]+\.css)"/g),
    ([, file]) => readFileSync(path.join('dist/_astro', file), 'utf8'),
  );
  // These rules can change meaning when a stylesheet boundary is removed.
  if (styles.some((css) => /@(charset|import|namespace)\b/i.test(css))) return;
  const bundled = styles.join('\n');
  if (
    gzipSync(bundled).byteLength >=
    styles.reduce((sum, css) => sum + gzipSync(css).byteLength, 0)
  )
    return;
  const name = `radar-styles.${hash(bundled)}.css`;
  atomic(path.join('dist/_astro', name), bundled);
  atomic(
    page,
    head.replace(block, `<link rel="stylesheet" href="/_astro/${name}">`) +
      html.slice(head.length),
  );
}
function build(subset) {
  const env = {
    ...process.env,
    POLRADAR_RADAR_CUTOFF: radarDay,
    POLRADAR_INDICATORS_CALCULATED_AT: startedAt.toISOString(),
  };
  delete env.POLRADAR_FILTER_MEASURES;
  if (subset) {
    atomic(path.join(cache, 'render.json'), JSON.stringify(subset));
    env.POLRADAR_FILTER_MEASURES = '1';
  }
  execFileSync(
    process.execPath,
    ['node_modules/astro/bin/astro.mjs', 'build'],
    { env, stdio: 'inherit' },
  );
  bundleRadarStyles();
}
const folders = ['mesures', 'en/records'];
const targetFor = (id, folder = 'mesures') =>
  path.join('dist', folder, id, 'index.html');
const blobFor = (digest) => path.join(cache, 'html', digest + '.html');
const common = sharedSignature();
if (process.argv.includes('--cache-key')) {
  console.log(common);
  process.exit(0);
}
directory('.cache');
directory(cache);
directory(path.join(cache, 'html'));
const { signatures, refs } = catalogue();
let previous;
try {
  previous = JSON.parse(regular(previousIndex, 8_000_000));
} catch {
  previous = null;
}
const plan = new Map();
const ids = Object.keys(signatures);
const reviewedVersions = new Set(
  data('indicateurs-documentaires').repers.map(({ version }) => version),
);
const reviewedMeasures = new Set(
  data('versions')
    .filter(({ id }) => reviewedVersions.has(id))
    .map(({ measureId }) => measureId),
);
if (
  !process.argv.includes('--full') &&
  previous?.schema === 2 &&
  previous.shared === common &&
  previous.refs &&
  previous.pages &&
  Object.entries(previous.refs).every(([id, digest]) => refs[id] === digest)
) {
  for (const id of ids) {
    // These pages carry links and indicators pinned to this build's edition.
    if (reviewedMeasures.has(id)) continue;
    const entry = Object.hasOwn(previous.pages, id) && previous.pages[id];
    try {
      if (
        reusablePair(entry, signatures[id], (digest, index) => {
          const bytes = regular(blobFor(digest), 2_000_000);
          return (
            hash(bytes) === digest &&
            matchesRecord(bytes, `/${folders[index]}/${id}/`)
          );
        })
      ) {
        plan.set(id, entry.blobs);
      }
    } catch {
      /* A missing entry is rendered by Astro. */
    }
  }
}
// Keep a real translated page in the build for language-specific date stamps.
const witness = plan.keys().next().value;
if (witness) plan.delete(witness);
let restored = 0;
build(plan.size ? ids.filter((id) => !plan.has(id)) : null);
if (plan.size) {
  try {
    if (previous.assets !== assets())
      throw Error('Ressources compilées modifiées');
    for (const [index, folder] of folders.entries()) {
      const dates = stamps(readFileSync(targetFor(witness, folder), 'utf8'));
      for (const [id, digests] of plan) {
        const digest = digests[index];
        const bytes = regular(blobFor(digest), 2_000_000);
        if (hash(bytes) !== digest) throw Error('Empreinte du cache invalide');
        let html = bytes.toString('utf8');
        const old = stamps(html);
        html = html
          .replace(old[0], () => dates[0])
          .replace(old[1], () => dates[1]);
        const target = targetFor(id, folder);
        directory(path.dirname(target));
        atomic(target, stampRecord(html, sourceCommit));
      }
    }
    restored = plan.size;
  } catch {
    console.log(
      'Reconstruction complète après modification du gabarit, des ressources ou du cache.',
    );
    restored = 0;
    build(null);
  }
}
const measureRoutes = [...ids, ...measureAliases.keys()];
if (
  readdirSync('dist/mesures', { withFileTypes: true }).filter(
    (e) => e.isDirectory() && e.name !== 'page',
  ).length !== measureRoutes.length ||
  measureRoutes.some((id) => !lstatSync(targetFor(id)).isFile())
)
  throw Error('Inventaire des fiches incomplet');
execFileSync(process.execPath, ['scripts/render-brief-social-images.mjs'], {
  stdio: 'inherit',
});
execFileSync(process.execPath, ['scripts/postbuild.mjs'], { stdio: 'inherit' });
const pages = Object.create(null);
const current = new Set();
const english = new Set(readdirSync('dist/en/records'));
for (const id of ids) {
  // Untranslated records always pass through Astro, even on a warm build.
  if (!english.has(id)) continue;
  // A verified template stays reusable across editions. Dates and the Git
  // revision are refreshed on each restore, not baked back into the cache.
  const reused = restored ? plan.get(id) : null;
  const blobs =
    reused ??
    folders.map((folder) => {
      const bytes = readFileSync(targetFor(id, folder));
      const blob = hash(bytes);
      atomic(blobFor(blob), bytes);
      return blob;
    });
  for (const blob of blobs) current.add(blob + '.html');
  pages[id] = { input: signatures[id], blobs };
}
atomic(
  previousIndex,
  JSON.stringify({ schema: 2, shared: common, assets: assets(), refs, pages }),
);
for (const file of readdirSync(path.join(cache, 'html'))) {
  if (/^[a-f0-9]{64}\.html$/.test(file) && !current.has(file))
    unlinkSync(path.join(cache, 'html', file));
}
console.log(
  `Fiches de mesures : ${ids.length - restored} rendues, ${restored} reprises après vérification des entrées et des ressources.`,
);
