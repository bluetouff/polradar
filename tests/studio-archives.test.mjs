import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const command = fileURLToPath(
  new URL('../scripts/archive-studio-graphics.mjs', import.meta.url),
);
const archiveLibrary = fileURLToPath(
  new URL('../src/lib/studio-archive.mjs', import.meta.url),
);
const location = 'graphiques/editions';

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'polradar-gel-studio-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const site = join(root, 'dist');
  const publicDirectory = join(root, 'public');
  const localCommand = join(root, 'scripts', 'archive-studio-graphics.mjs');
  mkdirSync(join(root, 'scripts'));
  mkdirSync(join(root, 'src/lib'), { recursive: true });
  copyFileSync(command, localCommand);
  copyFileSync(archiveLibrary, join(root, 'src/lib/studio-archive.mjs'));
  mkdirSync(join(site, 'api/documentation'), { recursive: true });
  mkdirSync(join(site, location), { recursive: true });
  const revision = (sourceCommit) =>
    writeFileSync(
      join(site, 'build.json'),
      JSON.stringify({
        repository: 'bluetouff/polradar',
        sourceCommit,
        sha256: { 'api/corpus.json': sourceCommit.charAt(0).repeat(64) },
      }),
    );
  revision('a'.repeat(40));
  const archive = (...ids) =>
    execFileSync(process.execPath, [localCommand, publicDirectory, ...ids], {
      stdio: 'pipe',
    });
  const publish = (id, value) => {
    const metadata = JSON.stringify({
      columns: ['Valeur', 'Condition', 'Source'],
      rows: [[value, 'Périmètre du relevé', 'https://example.test/source']],
    });
    const bytes = Buffer.from(
      `<svg xmlns="http://www.w3.org/2000/svg"><metadata id="studio-data">${metadata}</metadata></svg>`,
    );
    const sha256 = createHash('sha256').update(bytes).digest('hex');
    const file = sha256 + '.svg';
    const input = join(site, location, file);
    writeFileSync(input, bytes);
    return {
      bytes,
      input,
      output: join(publicDirectory, location, file),
      entry: {
        id,
        fige: `https://polradar.fr/${location}/${file}`,
        editionFigee: { sha256, donneesDansSVG: 'metadata#studio-data' },
      },
    };
  };
  const catalog = (...records) => {
    writeFileSync(
      join(site, 'api/documentation/graphiques.json'),
      JSON.stringify({ items: records.map(({ entry }) => entry) }),
    );
  };
  return { archive, publish, catalog, publicDirectory, revision, root };
}

test('le gel choisi conserve les octets et les sources après remplacement d’une édition', (t) => {
  const { archive, publish, catalog, publicDirectory, revision } = fixture(t);
  const csg = publish('csg', 207);
  const economy = publish('economie-inflation', 3.2);
  const poll = publish('sondage-exemple', 14);
  catalog(csg, economy, poll);
  archive('csg', 'economie-inflation', 'sondage-exemple');
  archive('csg');
  revision('b'.repeat(40));
  const next = publish('economie-inflation', 3.3);
  rmSync(economy.input);
  catalog(csg, next, poll);
  archive('csg', 'economie-inflation');
  for (const archived of [csg, economy, poll, next])
    assert.deepEqual(readFileSync(archived.output), archived.bytes);
  const files = readdirSync(join(publicDirectory, location));
  assert.equal(files.filter((file) => file.endsWith('.svg')).length, 4);
  assert.equal(files.filter((file) => file.endsWith('.json')).length, 4);
  for (const [graphic, sourceCommit] of [
    [csg, 'a'],
    [economy, 'a'],
    [next, 'b'],
  ]) {
    const provenance = JSON.parse(
      readFileSync(graphic.output.replace(/\.svg$/, '.json'), 'utf8'),
    );
    assert.deepEqual(provenance, {
      id: graphic.entry.id,
      version: 1,
      sha256: graphic.entry.editionFigee.sha256,
      sourceCommit: sourceCommit.repeat(40),
      corpusSha256: sourceCommit.repeat(64),
    });
  }
});

test('le gel refuse un SVG altéré et un fichier d’archive différent', (t) => {
  const { archive, publish, catalog } = fixture(t);
  const csg = publish('csg', 207);
  const poll = publish('sondage-exemple', 14);
  catalog(csg, poll);
  writeFileSync(poll.input, 'octets différents');
  assert.throws(() => archive('csg', 'sondage-exemple'), /incohérent/);
  assert.throws(() => readFileSync(csg.output), { code: 'ENOENT' });
  archive('csg');
  writeFileSync(csg.output, 'autre fichier');
  assert.throws(() => archive('csg'), /Édition existante incompatible/);
  assert.equal(readFileSync(csg.output, 'utf8'), 'autre fichier');
});

test('le gel exige un fichier du build local, même si les octets du lien correspondent', (t) => {
  const { archive, publish, catalog } = fixture(t);
  const csg = publish('csg', 207);
  catalog(csg);
  const linked = csg.input + '.linked';
  writeFileSync(linked, csg.bytes);
  rmSync(csg.input);
  symlinkSync(linked, csg.input);
  assert.throws(() => archive('csg'), /Fichier du build local invalide/);
  assert.throws(() => readFileSync(csg.output), { code: 'ENOENT' });
});

test('le gel refuse de suivre un dossier de destination symbolique', (t) => {
  const { archive, publish, catalog, publicDirectory, root } = fixture(t);
  const csg = publish('csg', 207);
  catalog(csg);
  mkdirSync(publicDirectory);
  const outside = join(root, 'ailleurs');
  mkdirSync(outside);
  symlinkSync(outside, join(publicDirectory, 'graphiques'), 'dir');
  assert.throws(() => archive('csg'), /Répertoire d’archives invalide/);
  assert.deepEqual(readdirSync(outside), []);
});

test('le plafond d’éditions refuse le nouvel ajout sans remplacer une archive', (t) => {
  const { archive, publish, catalog, publicDirectory } = fixture(t);
  const csg = publish('csg', 207);
  catalog(csg);
  archive('csg');
  for (let i = 0; i < 127; i++) {
    const previous = publish('economie-inflation', i);
    writeFileSync(previous.output, previous.bytes);
  }
  const next = publish('economie-inflation', 130);
  catalog(next);
  assert.throws(() => archive('economie-inflation'), /Budget des archives/);
  assert.deepEqual(readFileSync(csg.output), csg.bytes);
  assert.throws(() => readFileSync(next.output), { code: 'ENOENT' });
  assert.equal(
    readdirSync(join(publicDirectory, location)).filter((file) =>
      file.endsWith('.svg'),
    ).length,
    128,
  );
});
