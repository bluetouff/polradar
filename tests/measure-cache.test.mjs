import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import {
  directoryAsset,
  indirectSource,
  recordSources,
  stampRecord,
  portraitAsset,
  portraitInput,
  reusablePair,
  matchesRecord,
} from '../scripts/measure-cache.mjs';

test('La révision suit la publication sans modifier le modèle ni dupliquer la balise', () => {
  const html = '<head><title>Fiche</title></head>';
  const old = 'a'.repeat(40);
  const current = 'b'.repeat(40);
  const cached = stampRecord(html, old);
  const fresh = stampRecord(html, current);
  assert.equal(stampRecord(cached, current), fresh);
  assert.equal(stampRecord(fresh, current), fresh);
  assert.equal(stampRecord(html, null), html);
  assert.ok(
    cached.includes(old) && fresh.includes(current) && !fresh.includes(old),
  );
  assert.throws(() => stampRecord(html, current + '"'), /Révision invalide/);
});

test('La clé partagée survit à la publication bilingue, mais pas à un changement de gabarit', (t) => {
  const cwd = mkdtempSync(join(tmpdir(), 'polradar-records-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  execFileSync('git', ['init', '--quiet'], { cwd });
  mkdirSync(join(cwd, 'src/data'), { recursive: true });
  const write = (name, value) =>
    writeFileSync(join(cwd, 'src/data', name + '.json'), JSON.stringify(value));
  const key = () =>
    execFileSync(
      process.execPath,
      [resolve('scripts/build-pages.mjs'), '--cache-key'],
      { cwd, encoding: 'utf8' },
    ).trim();
  write('meta', {});
  write('candidates', []);
  const before = key();
  assert.match(before, /^[a-f0-9]{64}$/);
  write('english-campaign-events', { event: { title: 'News' } });
  write('english-source-titles', { Communiqué: 'Statement' });
  write('sources', [{ id: 'notice', title: 'Communiqué' }]);
  assert.equal(key(), before);
  writeFileSync(join(cwd, 'src/record.astro'), '<article />');
  assert.notEqual(key(), before);
});

test('Les sources directes, historiques et budgétaires restent liées aux fiches concernées', () => {
  const sources = ['today', 'archive', 'budget', 'extra', 'brief'].map(
    (id) => ({ id, title: id, checked: '2026-01-01' }),
  );
  const entry = {
    source: 'budget',
    additionalSources: ['extra'],
    review: { targets: [{ versionId: 'v1' }] },
  };
  const budgets = { profiles: [{ entries: [entry] }] };
  const record = (sourceId) => ({
    edition: 'edition',
    sourceRefs: [{ sourceId }],
  });
  const versions = [{ id: 'v1', snapshot: record('archive') }];
  const input = (titles, refs = sources) =>
    recordSources(titles, refs, budgets)(record('today'), versions);
  const original = input({});
  assert.deepEqual(input({ brief: 'News' }), original);
  for (const key of ['today', 'archive', 'budget', 'extra', 'edition']) {
    assert.notDeepEqual(input({ [key]: 'New' }), original);
    assert.notDeepEqual(input({ [key]: 'New' }), input({ [key]: 'Old' }));
  }
  for (const source of sources) {
    const changed = { ...source, updated: '2026-01-02', checked: '2026-01-03' };
    const refs = sources.map((s) => (s === source ? changed : s));
    assert.deepEqual(indirectSource(source), indirectSource(changed));
    if (source.id === 'brief') assert.deepEqual(input({}, refs), original);
    else assert.notDeepEqual(input({}, refs), original);
    assert.notDeepEqual(
      indirectSource({ ...source, url: 'https://example.org/' }),
      indirectSource(source),
    );
  }
});

test('Les scripts du répertoire restent isolés des ressources des fiches', () => {
  const wrapper = 'index.astro_astro_type_script_index_0_lang.A9.js';
  const script = Buffer.from('import"./directories.Ab-2.js";');
  const page =
    '<link rel="canonical" href="https://polradar.fr/mesures/exemple/">';
  for (const name of [
    wrapper,
    wrapper.replace('index.', 'SourceCatalogue.'),
    'directories.Ab-2.js',
    'english-source-titles.cd.js',
  ]) {
    assert.ok(directoryAsset(name, script));
    assert.equal(
      matchesRecord(
        Buffer.from(page + '<script src="/_astro/' + name + '"></script>'),
        '/mesures/exemple/',
      ),
      false,
    );
  }
  for (const name of [
    'app.js',
    'directories.Ab-2.css',
    'other/directories.Ab-2.js',
    wrapper.replace('index.', 'Base.'),
  ])
    assert.equal(directoryAsset(name, script), false);
  assert.equal(
    directoryAsset(wrapper, Buffer.from(script + 'other();')),
    false,
  );
  assert.equal(
    directoryAsset(wrapper, Buffer.from('import"./other.Ab-2.js";')),
    false,
  );
});

test('La mise à jour d’un portrait conserve les dépendances communes des fiches', () => {
  for (const input of [
    'src/assets/portraits/franck.jpg',
    'src/data/portraits-reviewed.json',
    'src/data/english-photo-credits.json',
    'src/lib/portrait-assets.ts',
  ])
    assert.equal(portraitInput(input), true);
  for (const input of [
    'src/data/candidates.json',
    'src/assets/portraits/franck.jpg.ts',
    'src/assets/portraits/../illustration.png',
    'src/components/Portrait.astro',
  ])
    assert.equal(portraitInput(input), false);
  const candidates = new Set(['franck']);
  assert.ok(portraitAsset('franck.A0b_C-d.avif', candidates));
  for (const name of [
    'franck.A0b_C-d.js',
    'franck.A0b_C-d.css',
    'franck.avif',
    'unknown.A0b_C-d.png',
    'other/franck.A0b_C-d.jpg',
  ])
    assert.equal(portraitAsset(name, candidates), false);
});

test('Chaque fiche exige les deux rendus intacts de la même version', () => {
  const fr = 'a'.repeat(64),
    en = 'b'.repeat(64);
  const entry = { input: 'original', blobs: [fr, en] };
  const intact = (digest) => digest === fr || digest === en;
  assert.ok(reusablePair(entry, 'original', intact));
  assert.equal(reusablePair(entry, 'changed', intact), false);
  assert.equal(
    reusablePair(entry, 'original', (digest) => digest === fr),
    false,
  );
  assert.equal(
    reusablePair({ ...entry, blobs: [fr] }, 'original', intact),
    false,
  );
  assert.equal(
    reusablePair({ ...entry, blobs: ['../invalid', en] }, 'original', () =>
      assert.fail(),
    ),
    false,
  );
});

test('La fiche en cache correspond à la bonne URL et ne dépend d’aucun portrait', () => {
  const page =
    '<link rel="canonical" href="https://polradar.fr/mesures/exemple/">';
  assert.ok(matchesRecord(Buffer.from(page), '/mesures/exemple/'));
  assert.equal(matchesRecord(Buffer.from(page), '/en/records/exemple/'), false);
  assert.equal(
    matchesRecord(
      Buffer.from(page + '<span class="portrait portrait-exemple">'),
      '/mesures/exemple/',
    ),
    false,
  );
});
