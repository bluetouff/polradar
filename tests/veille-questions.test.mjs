import { test } from 'node:test';
import assert from 'node:assert/strict';
import { changeLabel, decodeState } from '../src/scripts/veille-questions.mjs';
import { reviewDigest } from '../src/lib/documentary-review.mjs';
import {
  empreinteDossier,
  aRelire,
} from '../src/lib/questions-suivies/preuves.mjs';

test('Une version, un signataire ou un vote modifié suspend la réponse, une consultation à contenu constant la préserve', () => {
  const piece = {
    version: 'mesure-v1',
    scope: 'parti',
    author: 'Groupe',
    sources: [],
    states: [{ text: 'État' }],
    interventions: [],
    votes: [
      {
        position: 'Pour le texte',
        source: {
          url: 'https://example.org/',
          locator: 'page 3',
          checkedAt: '2026-09-01',
        },
      },
    ],
  };
  const pin = empreinteDossier(piece);
  const stale = (p) => aRelire(p, pin, piece.version, null);
  assert.equal(stale(piece), false);
  assert.equal(aRelire(piece, pin, 'mesure-v2', null), true);
  assert.equal(aRelire(piece, pin, piece.version, 'a-relire'), true);
  assert.equal(stale({ ...piece, author: 'Autre' }), true);
  assert.equal(stale({ ...piece, scope: 'campagne' }), true);
  assert.equal(stale({ ...piece, states: [] }), true);
  const changed = structuredClone(piece);
  changed.votes[0].source.checkedAt = '2026-12-01';
  assert.equal(stale(changed), false);
  changed.votes[0].position = 'Contre le texte';
  assert.equal(stale(changed), true);
});

const key = (a, b, c) => [a, b, c].map(reviewDigest).join('.');
test('la veille distingue portée, réponse et justificatifs sans alerter sur une simple nouvelle édition', () => {
  const initial = key('methode', { a: 1, b: 2 }, ['piece']);
  assert.equal(
    changeLabel(initial, key('methode', { b: 2, a: 1 }, ['piece'])),
    '',
  );
  assert.equal(
    changeLabel(initial, key('autre', {}, [])),
    'Méthode ou portée à revoir',
  );
  assert.equal(
    changeLabel(initial, key('methode', {}, [])),
    'Réponse à relire',
  );
  assert.equal(
    changeLabel(initial, key('methode', { a: 1, b: 2 }, [])),
    'Pièces ou corrections mises à jour',
  );
});
test('les anciennes valeurs invalides ne peuvent pas devenir des données affichées', () => {
  const a = key(1, 2, 3);
  assert.equal(decodeState(a).length, 3);
  for (const value of [
    null,
    {},
    '',
    '<img onerror=alert(1)>',
    a + '.',
    a.toUpperCase(),
    a.replaceAll('.', 'a'),
    'x'.repeat(1e6),
  ]) {
    assert.equal(decodeState(value), null);
    assert.equal(changeLabel(value, a), 'Lecture à reprendre');
  }
});
