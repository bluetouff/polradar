import test from 'node:test';
import assert from 'node:assert/strict';
import { gzipSync, gunzipSync } from 'node:zlib';
import {
  packSearchCatalogue,
  buildCompactSearch,
  readCompactSearch,
  unpackSearchCatalogue,
} from '../src/lib/search-inverted.mjs';

function measure(slug, title) {
  return {
    id: 'mesure-' + slug,
    type: 'mesure',
    title,
    summary: 'Résumé',
    text: 'Préambule. Résumé.',
    url: '/mesures/' + slug + '/',
    candidate: 'exemple',
    author: 'Une candidature',
    theme: 'institutions',
    year: '2026',
    scope: 'campagne',
    date: '2026-12-01',
  };
}

test('Un terme répété ne change ni le poids du titre ni le nombre de résultats', () => {
  const rows = [
    { ...measure('texte', 'Au travail'), text: 'Revenu revenu revenu' },
    { ...measure('titre', 'Revenu'), text: 'Revenu revenu' },
    {
      ...measure('unicode', 'Καλημέρα'),
      text: '1 700 euros · contribution sociale généralisée',
    },
  ];
  const index = buildCompactSearch(rows);
  assert.deepEqual(index.deltas[index.words.indexOf('revenu')], [2, 3]);
  const select = readCompactSearch(index);
  assert.deepEqual(select({ q: 'revenu' }), [rows[1], rows[0]]);
  assert.deepEqual(select({ q: 'Καλημέρα 1700 € CSG' }), [rows[2]]);
});

function roundTrip(rows) {
  const bytes = gzipSync(JSON.stringify(packSearchCatalogue(rows)));
  const packed = JSON.parse(gunzipSync(bytes));
  assert.deepEqual(unpackSearchCatalogue(packed), rows);
  return packed;
}

test('V6 restitue les mots du titre, les répétitions et les fragments littéraux dans leur ordre', () => {
  const row = measure(
    'lecole-oeuvre-lecole-2027-test',
    '« L’e\u0301cole à l’œuvre »',
  );
  const packed = roundTrip([row]);
  assert.equal(packed.version, 6);
  assert.deepEqual(packed.measures.slugs, ['A-oeuvre-A-2027-test']);
  const title = Array.from({ length: 27 }, (_, i) => 'terme' + i).join(' ');
  const boundary = roundTrip([measure('terme25-terme0-terme26', title)]);
  assert.equal(boundary.measures.words[0], 'terme');
  assert.deepEqual(boundary.measures.slugs, ['ZA-\u020126']);
  const repeated = roundTrip([
    measure('lecole-a-loeuvre-1', row.title),
    measure('lecole-a-loeuvre-2', row.title),
  ]);
  assert.ok(repeated.measures.words.includes('ABC'));
});

test('V6 conserve les identifiants atypiques et les caractères réservés', () => {
  const literal = 'Ȁȁ\u0200\u0201\u1fff français 中文 Greek Ω \uE000';
  const identifiers = ['', 'A', 'a--b', 'école', 'a'.repeat(513), literal];
  const packed = roundTrip([
    ...identifiers.map((slug) => measure(slug, 'A B')),
    measure('a'.repeat(512), 'a'.repeat(512)),
    measure('francais', literal),
  ]);
  assert.equal(packed.measures.slugs.length, 2);
  assert.ok(
    packed.rows
      .slice(0, identifiers.length)
      .every((row) => !Array.isArray(row)),
  );
});

test('Les majuscules de V5 restent littérales, même dans le dictionnaire', () => {
  const row = measure('ABC-2027', 'A B C');
  const v5 = {
    version: 5,
    dictionary: [
      'Préambule. ',
      row.candidate,
      row.author,
      row.theme,
      row.year,
      row.scope,
      row.date,
    ],
    rows: [[[0, '.'], 1, 2, 3, 4, 5, 6]],
    measures: {
      words: ['ABC'],
      slugs: ['\u0201-2027'],
      titles: [row.title],
      summaries: [row.summary],
    },
  };
  assert.deepEqual(unpackSearchCatalogue(v5), [row]);
});

test('Les caractères réservés et leur échappement restent distincts en V4 et V5', () => {
  const packed = packSearchCatalogue([measure('titre', 'Titre')]);
  for (const [version, escaped, original] of [
    [4, '\uf000\ue000\ue000\uf000\uf000\uf000', '\ue000Titre\uf000\uf000'],
    [
      5,
      '\u0200\u0201\u0201\u0200\u0200\u0200\u1fff',
      '\u0201Titre\u0200\u1fff',
    ],
  ]) {
    const catalogue = {
      ...packed,
      version,
      measures: {
        ...packed.measures,
        slugs: ['titre'],
        words: ['Titre'],
        titles: [escaped],
      },
    };
    assert.deepEqual(unpackSearchCatalogue(catalogue), [
      measure('titre', original),
    ]);
  }
});

test('V6 rejette les positions absentes, les codes ambigus et les expansions excessives', () => {
  const packed = packSearchCatalogue([measure('a', 'A')]);
  for (const slug of ['', '-A', 'aA', 'A0', 'a--b', '../', '\u0200\u0201'])
    assert.throws(
      () =>
        unpackSearchCatalogue({
          ...packed,
          measures: { ...packed.measures, slugs: [slug] },
        }),
      /Identifiant de mesure invalide/,
    );
  packed.measures.slugs[0] = 'B';
  assert.throws(() => unpackSearchCatalogue(packed), /Référence au titre/);
  packed.measures.slugs[0] = 'A'.repeat(513);
  assert.throws(() => unpackSearchCatalogue(packed), /trop long/);
  packed.measures.slugs[0] = '\u0201';
  packed.measures.words = ['a'.repeat(513)];
  assert.throws(() => unpackSearchCatalogue(packed), /trop long/);
  packed.measures.slugs[0] = 'AA';
  packed.measures.titles[0] = 'a'.repeat(256);
  assert.throws(() => unpackSearchCatalogue(packed), /trop long/);
});
