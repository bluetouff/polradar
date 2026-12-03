import { createHash } from 'node:crypto';
import {
  linkSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const [publicDirectory, ...ids] = process.argv.slice(2);
const site = fileURLToPath(new URL('../dist', import.meta.url));
const digest = /^[a-f0-9]{64}$/;
const identified = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const location = 'graphiques/editions';
const origin = 'https://polradar.fr';
if (publicDirectory === '--help') {
  console.log(
    'Usage : node scripts/archive-studio-graphics.mjs <répertoire public> <id de graphique> [autres identifiants]\n' +
      'Le gel utilise exclusivement le dossier dist/ généré localement avec npm run build dans cette copie de Polradar.\n' +
      'Les éditions conservées dans le répertoire public gardent leur adresse aux constructions suivantes.',
  );
  process.exit(0);
}
if (
  !publicDirectory ||
  !ids.length ||
  ids.some((id) => !identified.test(id) || id.length > 100)
)
  throw Error('Indiquez le répertoire public et les identifiants à archiver.');

function readBuildFile(relativePath) {
  const file = join(site, relativePath);
  if (realpathSync(file) !== file || !lstatSync(file).isFile())
    throw Error('Fichier du build local invalide : ' + relativePath);
  return readFileSync(file);
}

const marker = JSON.parse(readBuildFile('build.json'));
if (
  marker.repository !== 'bluetouff/polradar' ||
  typeof marker.sourceCommit !== 'string' ||
  !/^[a-f0-9]{40}$/.test(marker.sourceCommit)
)
  throw Error('Marqueur du build local de Polradar invalide.');

const catalogue = JSON.parse(
  readBuildFile('api/documentation/graphiques.json'),
);
const editions = [...new Set(ids)].map((id) => {
  const entries = catalogue.items.filter((item) => item.id === id);
  const entry = entries[0];
  const sha256 = entry?.editionFigee?.sha256;
  if (
    entries.length !== 1 ||
    (id !== 'csg' &&
      !id.startsWith('economie-') &&
      !id.startsWith('sondage-')) ||
    typeof sha256 !== 'string' ||
    !digest.test(sha256) ||
    entry.fige !== `${origin}/${location}/${sha256}.svg` ||
    entry.editionFigee.donneesDansSVG !== 'metadata#studio-data'
  )
    throw Error('Édition du Studio indisponible : ' + id);
  const svg = sha256 + '.svg';
  const bytes = readBuildFile(join(location, svg));
  if (
    createHash('sha256').update(bytes).digest('hex') !== sha256 ||
    !bytes.includes('<metadata id="studio-data">')
  )
    throw Error('Fichier d’édition incohérent : ' + id);
  return { id, svg, bytes };
});

const archive = join(publicDirectory, location);
mkdirSync(archive, { recursive: true });
const staging = mkdtempSync(join(archive, '.gel-'));
try {
  for (const { id, svg, bytes } of editions) {
    const staged = join(staging, svg);
    const target = join(archive, svg);
    writeFileSync(staged, bytes);
    try {
      linkSync(staged, target);
    } catch (error) {
      if (
        error.code !== 'EEXIST' ||
        !lstatSync(target).isFile() ||
        !readFileSync(target).equals(bytes)
      )
        throw Error('Édition existante incompatible : ' + id, { cause: error });
    }
    console.log(`${id} · /${location}/${svg}`);
  }
} finally {
  rmSync(staging, { recursive: true, force: true });
}
