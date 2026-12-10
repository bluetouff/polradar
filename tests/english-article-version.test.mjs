import assert from 'node:assert/strict';
import test from 'node:test';
import { explainerVersion } from '../src/lib/english-article-version.mjs';

test('the translated dossier is tied to canonical metadata and body', () => {
  const article = {
    id: 'france',
    body: '## Heading\n\nDocumented paragraph',
    data: {
      title: 'French title',
      description: 'French description',
      category: 'Comprendre',
      published: '2026-11-25',
      updated: '2026-11-26',
      sources: ['bill', 'report'],
      themes: ['budget'],
    },
  };
  const expected = explainerVersion(article);
  assert.match(expected, /^[a-f0-9]{64}$/);
  assert.equal(
    explainerVersion({ ...article, body: '\n' + article.body + '\n' }),
    expected,
  );
  assert.notEqual(
    explainerVersion({ ...article, id: 'different-dossier' }),
    expected,
  );
  assert.notEqual(
    explainerVersion({ ...article, body: article.body + '\nChanged' }),
    expected,
  );
  for (const [key, value] of Object.entries({
    title: 'Changed title',
    description: 'Changed description',
    category: 'Méthode',
    published: '2026-11-24',
    updated: '2026-11-27',
    sources: ['report', 'bill'],
    themes: ['budget', 'health'],
  })) {
    assert.notEqual(
      explainerVersion({ ...article, data: { ...article.data, [key]: value } }),
      expected,
      key,
    );
  }
});
