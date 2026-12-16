import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { immutableHistoryErrors } from '../src/lib/history.mjs';
import { studioArchiveLimits } from '../src/lib/studio-archive.mjs';

const base = process.env.HISTORY_BASE || 'HEAD';
if (base !== 'HEAD' && !/^[a-f0-9]{40}$/.test(base))
  throw Error('Révision de référence invalide');
if (/^0{40}$/.test(base)) {
  console.log('Premier commit : aucune version antérieure.');
  process.exit(0);
}
// Missing Git objects are errors. Only the initial absence of this file is allowed.
for (const [file, key] of [
  ['src/data/versions.json', null],
  ['src/data/proposal-evolution.json', 'states'],
  ['src/data/legislative-votes.json', 'ballots'],
]) {
  const blobSize = execFileSync(
    'git',
    ['ls-tree', '-r', '--format=%(objectsize)', base, '--', file],
    { encoding: 'utf8' },
  ).trim();
  if (!blobSize) {
    console.log('Première intégration de l’historique.');
    continue;
  }
  const bytes = Number(blobSize);
  if (!Number.isSafeInteger(bytes) || bytes <= 0)
    throw Error(`Objet d’historique Git invalide : ${file}`);
  const previous = JSON.parse(
    execFileSync('git', ['cat-file', 'blob', `${base}:${file}`], {
      encoding: 'utf8',
      maxBuffer: bytes,
    }),
  );
  const current = JSON.parse(readFileSync(file, 'utf8'));
  const before = key ? previous[key] : previous;
  const after = key ? current[key] : current;
  const errors = immutableHistoryErrors(before, after);
  if (errors.length) throw Error(errors.join('\n'));
  console.log(`${file} : ${before.length} états antérieurs conservés.`);
}

// A new French reference needs no translation. Previously available
// readings must remain available, even when moved between dictionaries.
const dictionaries = [
  'source-labels',
  'programme-editions',
  'source-titles',
].map((name) => 'src/data/english-' + name + '.json');
const previousLabels = new Set();
const currentLabels = new Map();
for (const file of dictionaries) {
  const exists = execFileSync(
    'git',
    ['ls-tree', '--name-only', base, '--', file],
    { encoding: 'utf8' },
  ).trim();
  if (exists) {
    const previous = JSON.parse(
      execFileSync('git', ['cat-file', 'blob', base + ':' + file], {
        encoding: 'utf8',
        maxBuffer: 8 * 1024 * 1024,
      }),
    );
    for (const key of Object.keys(previous)) previousLabels.add(key);
  }
  for (const [key, value] of Object.entries(
    JSON.parse(readFileSync(file, 'utf8')),
  )) {
    if (typeof value !== 'string' || !value.trim())
      throw Error('Libellé de source vide : ' + key);
    currentLabels.set(key, value);
  }
}
for (const key of previousLabels)
  if (!currentLabels.has(key)) throw Error('Libellé de source perdu : ' + key);
console.log(previousLabels.size + ' libellés de sources conservés.');

// Keep the bytes of every published citation and weekly edition.
// A correction goes in a later edition, alongside the retained original.
const changedCitations = execFileSync(
  'git',
  [
    'diff',
    '--name-only',
    '--no-renames',
    '--diff-filter=MDT',
    base,
    '--',
    'src/data/radar-citations-*.json',
    'src/data/semaines-presse/*.json',
  ],
  { encoding: 'utf8' },
).trim();
if (changedCitations)
  throw Error(
    (changedCitations.includes('src/data/semaines-presse/')
      ? 'Revue de presse'
      : 'Citation du Radar') +
      ' réécrite ou supprimée : ' +
      changedCitations,
  );

// Published images and their provenance remain immutable after a redesign.
const archivePaths = execFileSync(
  'git',
  [
    'ls-tree',
    '-r',
    '--name-only',
    base,
    '--',
    'public/graphiques/retraites/editions',
    'public/graphiques/editions',
  ],
  { encoding: 'utf8' },
).trim();
for (const filename of archivePaths.split('\n').filter(Boolean)) {
  if (/^public\/graphiques\/editions\/[a-f0-9]{64}\.json$/.test(filename)) {
    const previous = execFileSync(
      'git',
      ['cat-file', 'blob', `${base}:${filename}`],
      {
        maxBuffer: studioArchiveLimits.provenanceBytes,
      },
    );
    if (!readFileSync(filename).equals(previous))
      throw Error('Provenance figée modifiée : ' + filename);
    continue;
  }
  const hash = /\/([a-f0-9]{64})\.svg$/.exec(filename)?.[1];
  if (
    !hash ||
    createHash('sha256').update(readFileSync(filename)).digest('hex') !== hash
  )
    throw Error('Édition figée modifiée : ' + filename);
}
