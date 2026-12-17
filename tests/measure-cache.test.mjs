import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  portraitAsset,
  portraitInput,
  reusablePair,
  matchesRecord,
} from '../scripts/measure-cache.mjs';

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
