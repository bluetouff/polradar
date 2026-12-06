import { createHash } from 'node:crypto';
import {
  linkSync,
  lstatSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  studioArchiveDigest,
  studioArchiveDirectory,
  studioArchiveLimits,
  studioArchiveLocation,
  studioArchives,
} from '../src/lib/studio-archive.mjs';

const [publicDirectory, ...ids] = process.argv.slice(2);
const site = fileURLToPath(new URL('../dist', import.meta.url));
const identified = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const location = studioArchiveLocation;
const origin = 'https://polradar.fr';
if (publicDirectory === '--help') {
  console.log(
    'Usage : node scripts/archive-studio-graphics.mjs <répertoire public> <id de graphique> [autres identifiants]\n' +
      'Le gel utilise exclusivement le dossier dist/ généré localement avec npm run build dans cette copie de Polradar.\n' +
      'Le SVG et son fichier de provenance doivent être versionnés et publiés pour conserver leur adresse.\n' +
      'Politique : https://polradar.fr/studio/catalogue/#conservation',
  );
  process.exit(0);
}
if (
  !publicDirectory ||
  !ids.length ||
  ids.length > studioArchiveLimits.count ||
  ids.some((id) => !identified.test(id) || id.length > 100)
)
  throw Error('Indiquez le répertoire public et les identifiants à archiver.');

function readBuildFile(relativePath, maxBytes) {
  const file = join(site, relativePath);
  const stat = lstatSync(file);
  if (realpathSync(file) !== file || !stat.isFile() || stat.size > maxBytes)
    throw Error('Fichier du build local invalide : ' + relativePath);
  return readFileSync(file);
}

const marker = JSON.parse(readBuildFile('build.json', 8192));
const corpusSha256 = marker.sha256?.['api/corpus.json'];
if (
  marker.repository !== 'bluetouff/polradar' ||
  typeof marker.sourceCommit !== 'string' ||
  !/^[a-f0-9]{40}$/.test(marker.sourceCommit) ||
  typeof corpusSha256 !== 'string' ||
  !studioArchiveDigest.test(corpusSha256)
)
  throw Error('Marqueur du build local de Polradar invalide.');

const catalogue = JSON.parse(
  readBuildFile(
    'api/documentation/graphiques.json',
    studioArchiveLimits.totalBytes,
  ),
);
const editions = [...new Set(ids)].map((id) => {
  const entries = catalogue.items.filter((item) => item.id === id);
  const entry = entries[0];
  const sha256 = entry?.editionFigee?.sha256;
  if (
    entries.length !== 1 ||
    (id !== 'csg' &&
      !id.startsWith('economie-') &&
      !id.startsWith('sondage-') &&
      !id.startsWith('radar-paire-')) ||
    typeof sha256 !== 'string' ||
    !studioArchiveDigest.test(sha256) ||
    entry.fige !== `${origin}/${location}/${sha256}.svg` ||
    entry.editionFigee.donneesDansSVG !== 'metadata#studio-data'
  )
    throw Error('Édition du Studio indisponible : ' + id);
  const svg = sha256 + '.svg';
  const bytes = readBuildFile(
    join(location, svg),
    studioArchiveLimits.svgBytes,
  );
  if (
    createHash('sha256').update(bytes).digest('hex') !== sha256 ||
    !bytes.includes('<metadata id="studio-data">')
  )
    throw Error('Fichier d’édition incohérent : ' + id);
  const provenance = Buffer.from(
    JSON.stringify({
      version: 1,
      id,
      sha256,
      sourceCommit: marker.sourceCommit,
      corpusSha256,
    }) + '\n',
  );
  return { id, svg, bytes, sha256, provenance };
});
if (new Set(editions.map(({ sha256 }) => sha256)).size !== editions.length)
  throw Error('Empreintes identiques pour plusieurs identifiants du Studio.');

const archive = studioArchiveDirectory(publicDirectory, true);
const kept = studioArchives(archive);
let count = kept.editions.size;
let total = kept.total;
for (const { id, bytes, sha256, provenance } of editions) {
  const old = kept.editions.get(sha256);
  if (old && !old.equals(bytes))
    throw Error('Édition existante incompatible : ' + id);
  if (!old) {
    count++;
    total += bytes.length;
    kept.editions.set(sha256, bytes);
  }
  const previous = kept.provenance.get(sha256);
  if (previous && previous.id !== id)
    throw Error('Provenance existante incompatible : ' + id);
  if (!previous) total += provenance.length;
}
if (count > studioArchiveLimits.count || total > studioArchiveLimits.totalBytes)
  throw Error('Budget des archives du Studio dépassé.');

const staging = mkdtempSync(join(archive, '.gel-'));
function store(name, bytes) {
  const staged = join(staging, name);
  const target = join(archive, name);
  writeFileSync(staged, bytes, { flag: 'wx' });
  try {
    linkSync(staged, target);
  } catch (error) {
    if (
      error.code !== 'EEXIST' ||
      !lstatSync(target).isFile() ||
      !readFileSync(target).equals(bytes)
    )
      throw Error('Édition existante incompatible : ' + name, { cause: error });
  }
}
try {
  for (const { id, svg, bytes, sha256, provenance } of editions) {
    store(svg, bytes);
    if (!kept.provenance.has(sha256)) store(sha256 + '.json', provenance);
    console.log(`${id} · /${location}/${svg}`);
  }
} finally {
  rmSync(staging, { recursive: true, force: true });
}
