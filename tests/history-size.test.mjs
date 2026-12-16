import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

test('l’historique Git de plus de 1 Mio préserve les états et les archives publiées', async (t) => {
  const cwd = await mkdtemp(join(tmpdir(), 'polradar-history-'));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  const gitDir = join(cwd, '.git');
  const env = {
    ...process.env,
    GIT_DIR: gitDir,
    GIT_WORK_TREE: cwd,
    GIT_INDEX_FILE: join(gitDir, 'index'),
  };
  const options = { cwd, env, encoding: 'utf8' };
  const directory = join(cwd, 'src', 'data');
  const file = join(directory, 'versions.json');
  await mkdir(directory, { recursive: true });
  const old = { id: 'v1', snapshot: { title: 'é'.repeat(540000) } };
  const initial = JSON.stringify([old]);
  assert.ok(Buffer.byteLength(initial) > 1024 * 1024);
  await writeFile(file, initial);
  const sourceTitles = join(directory, 'english-source-titles.json');
  const labels = JSON.stringify({ Références: 'References' });
  await writeFile(sourceTitles, labels);
  await writeFile(join(directory, 'english-source-labels.json'), '{}');
  await writeFile(join(directory, 'english-programme-editions.json'), '{}');
  const citation = join(directory, 'radar-citations-20261215.json');
  await writeFile(citation, '[{"ref":"cite-test"}]');
  await mkdir(join(directory, 'semaines-presse'));
  const weekly = join(directory, 'semaines-presse', '2026-12-15.json');
  await writeFile(weekly, '{"titre":"Hebdomadaire"}');
  const archives = join(cwd, 'public', 'graphiques', 'editions');
  await mkdir(archives, { recursive: true });
  const svg = '<svg xmlns="http://www.w3.org/2000/svg"/>';
  const sha256 = createHash('sha256').update(svg).digest('hex');
  const image = join(archives, sha256 + '.svg');
  const provenance = join(archives, sha256 + '.json');
  const manifest = JSON.stringify({
    version: 1,
    sha256,
    sourceCommit: '1'.repeat(40),
    corpusSha256: '2'.repeat(64),
    id: 'radar-paire-exemple',
  });
  await writeFile(image, svg);
  await writeFile(provenance, manifest);
  execFileSync('git', ['init', '--quiet'], options);
  execFileSync(
    'git',
    ['add', '--', 'src/data', 'public/graphiques/editions'],
    options,
  );
  const base = execFileSync('git', ['write-tree'], options).trim();
  const script = fileURLToPath(
    new URL('../scripts/check-history.mjs', import.meta.url),
  );
  const check = () =>
    spawnSync(process.execPath, [script], {
      ...options,
      env: { ...env, HISTORY_BASE: base },
    });
  await writeFile(file, JSON.stringify([old, { id: 'v2' }]));
  await writeFile(
    join(directory, 'sources.json'),
    JSON.stringify([{ id: 'source-fr', title: 'Nouvelle pièce française' }]),
  );
  const added = check();
  assert.equal(added.status, 0, added.stderr);
  await writeFile(citation, '[]');
  const replaced = check();
  assert.equal(replaced.status, 1);
  assert.match(replaced.stderr, /Citation du Radar réécrite/);
  await writeFile(citation, '[{"ref":"cite-test"}]');
  await writeFile(weekly, '{"titre":"Remplacement"}');
  const changedWeek = check();
  assert.equal(changedWeek.status, 1);
  assert.match(changedWeek.stderr, /Revue de presse réécrite/);
  await writeFile(weekly, '{"titre":"Hebdomadaire"}');
  await writeFile(sourceTitles, '{}');
  const removed = check();
  assert.equal(removed.status, 1);
  assert.match(removed.stderr, /Libellé de source perdu/);
  await writeFile(sourceTitles, labels);
  await writeFile(provenance, manifest + '\n');
  const provenanceRewritten = check();
  assert.equal(provenanceRewritten.status, 1);
  assert.match(provenanceRewritten.stderr, /Provenance figée modifiée/);
  await writeFile(provenance, manifest);
  await writeFile(image, svg + '\n');
  const imageRewritten = check();
  assert.equal(imageRewritten.status, 1);
  assert.match(imageRewritten.stderr, /Édition figée modifiée/);
  await writeFile(image, svg);
  await writeFile(
    file,
    JSON.stringify([{ id: 'v1', snapshot: { title: 'Modifié' } }]),
  );
  const rewritten = check();
  assert.equal(rewritten.status, 1);
  assert.match(rewritten.stderr, /v1: ancienne version réécrite/);
});
