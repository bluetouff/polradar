import { execFileSync } from 'node:child_process';
import { basename } from 'node:path';
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import {
  archiveGraphicPath,
  frozenGraphicPath,
  retirementEdition,
} from '../src/lib/retirement-embed.mjs';
const cwd = new URL('../', import.meta.url);
const target = new URL('src/data/retirement-graphic-editions.json', cwd);
const [ref = 'HEAD', ...extra] = process.argv.slice(2);
if (extra.length || ref.startsWith('-'))
  throw Error('Indiquez un seul commit.');
const git = (args) =>
  execFileSync('git', args, { cwd, encoding: 'utf8', maxBuffer: 128 << 20 });
const sourceCommit = git(['rev-parse', '--verify', ref + '^{commit}']).trim();
const editions = JSON.parse(readFileSync(target, 'utf8'));
const existing = editions.find((item) => item.sourceCommit === sourceCommit);
if (existing) {
  for (const { sha256 } of existing.cohorts) {
    if (!/^[a-f0-9]{64}$/.test(sha256)) throw Error('Empreinte invalide.');
    const path = archiveGraphicPath(sha256);
    const file = new URL('public' + path, cwd);
    if (frozenGraphicPath(readFileSync(file, 'utf8')) !== path)
      throw Error('Graphique archivé altéré : ' + path);
  }
  process.exit(0);
}
const read = (name) =>
  JSON.parse(git(['show', sourceCommit + ':src/data/' + name + '.json']));
const comparison = read('retirement-comparison');
const data = Object.fromEntries(
  ['candidates', 'measures', 'versions', 'sources'].map((name) => [
    name,
    read(name),
  ]),
);
const files = [];
const cohorts = [];
let common;
for (const cohort of comparison.cohorts) {
  const { metadata, svg } = retirementEdition(
    comparison,
    cohort,
    data,
    sourceCommit,
  );
  const archive = frozenGraphicPath(svg);
  files.push({ file: new URL('public' + archive, cwd), svg });
  const { editionOn, legal, programmes, page, summary, height } = metadata;
  common ??= { sourceCommit, editionOn, legal, programmes };
  cohorts.push({
    id: cohort.id,
    label: cohort.label,
    page,
    summary,
    height,
    sha256: basename(archive, '.svg'),
  });
}
const entry = { ...common, cohorts };
mkdirSync(new URL('public/graphiques/retraites/editions/', cwd), {
  recursive: true,
});
for (const { file, svg } of files) {
  try {
    writeFileSync(file, svg, { flag: 'wx' });
  } catch (error) {
    if (error.code !== 'EEXIST' || readFileSync(file, 'utf8') !== svg)
      throw error;
  }
}
const path = new URL(target.href + '.' + process.pid + '.tmp');
editions.push(entry);
editions.sort((a, b) => a.editionOn.localeCompare(b.editionOn));
writeFileSync(path, JSON.stringify(editions, null, 2) + '\n', { flag: 'wx' });
renameSync(path, target);
