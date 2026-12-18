import test from 'node:test';
import assert from 'node:assert/strict';
import { newsSitemap } from '../src/lib/news-sitemap.mjs';
import { escapeXml } from '../src/lib/escape-html.mjs';
test('le sitemap Actualités conserve les deux jours civils, hors entrées futures ou périmées', () => {
  const days = ['2026-10-24', '2026-10-25', '2026-10-26', '2026-10-27'];
  const input = days.map((day) => ({
    day,
    path: '/breves/test-' + day + '/',
    title: 'Débat <budget> & vote',
  }));
  const xml = newsSitemap(input, '2026-10-26');
  assert.equal((xml.match(/<url>/g) ?? []).length, 2);
  assert.ok(xml.includes('2026-10-25'));
  assert.ok(xml.includes('2026-10-26'));
  assert.ok(!xml.includes('2026-10-27'));
  assert.ok(!xml.includes('2026-10-24'));
  assert.ok(xml.includes('&lt;budget&gt; &amp;'));
});

test('les flux conservent les caractères XML valides et normalisent les chaînes incompatibles', () => {
  assert.equal(
    escapeXml('Débat & vote < 500 🗳\n' + String.fromCodePoint(0x1f)),
    'Débat &amp; vote &lt; 500 🗳\n\uFFFD',
  );
});

test('une traduction intégrale conserve son URL et sa langue dans Actualités', () => {
  const xml = newsSitemap(
    [
      {
        day: '2026-12-18',
        path: '/en/briefs/report/',
        title: 'The vote & its aftermath',
        language: 'en',
      },
    ],
    '2026-12-18',
  );
  assert.match(xml, /<loc>https:\/\/polradar\.fr\/en\/briefs\/report\/<\/loc>/);
  assert.match(xml, /<news:name>Polradar<\/news:name>/);
  assert.match(xml, /<news:language>en<\/news:language>/);
  assert.match(xml, /<news:title>The vote &amp; its aftermath<\/news:title>/);
});

test('les dossiers utilisent leur jour original et le sitemap rejette les alias', () => {
  const dossier = {
    day: '2026-03-29',
    path: '/dossiers/dossier/',
    title: 'Nouvelle édition',
    language: 'fr',
  };
  assert.match(newsSitemap([dossier], '2026-03-30'), /2026-03-29/);
  assert.doesNotMatch(newsSitemap([dossier], '2026-03-31'), /2026-03-29/);
  assert.throws(
    () => newsSitemap([dossier, dossier], '2026-03-29'),
    /dupliquée/,
  );
  for (const path of ['https://t.co/alias', '/dossiers/dossier/share/']) {
    assert.throws(
      () => newsSitemap([{ ...dossier, path }], '2026-03-29'),
      /invalide/,
    );
  }
});
