import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  changeDetails,
  changeLabel,
  decodeState,
} from '../src/scripts/veille-questions.mjs';
import {
  empreinteLecture,
  paireDeTextes,
  qualificationPolitique,
  surligner,
} from '../src/lib/questions-suivies/rapprochement.mjs';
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

test('La veille enrichie conserve les lectures antérieures et distingue les trois priorités', () => {
  const repere = Array.from({ length: 9 }, (_, i) => reviewDigest(i));
  const courant = repere.join('.');
  const avant = (...indices) =>
    repere
      .map((v, i) => (indices.includes(i) ? reviewDigest('avant') : v))
      .join('.');
  const ancien = repere.slice(0, 3).join('.');
  assert.equal(changeDetails(ancien, courant), null);
  assert.equal(changeDetails(courant, courant, true), null);
  assert.equal(changeDetails(avant(0, 1, 2), courant).niveau, 'verifier');
  assert.equal(changeDetails(avant(1, 3), courant).niveau, 'verifier');
  assert.equal(changeDetails(avant(2, 5), courant).cible, 'vote');
  assert.equal(changeDetails(avant(2, 6), courant).cible, 'parole');
  assert.equal(changeDetails(avant(2, 4), courant).cible, 'textes');
  assert.equal(changeDetails(avant(2), courant).niveau, 'stable');
  assert.equal(changeDetails(avant(1, 5), courant, true).niveau, 'connaitre');
  assert.equal(changeDetails(avant(1, 4, 5), courant, true).niveau, 'verifier');
  assert.equal(changeDetails(avant(1, 3, 5), courant, true).niveau, 'verifier');
  assert.equal(changeDetails('<img>', courant).niveau, 'verifier');
  assert.equal(decodeState([...repere, reviewDigest(0)].join('.')), null);
});

test('Une étape collective intercalée reste en dehors de la comparaison des candidatures', () => {
  const states = [{ id: 'a' }, { id: 'intermediaire' }, { id: 'b' }];
  const dossier = {
    status: 'documente',
    states,
    qualification: { before: 'a', after: 'b' },
  };
  assert.deepEqual(paireDeTextes(dossier), {
    avant: states[0],
    apres: states[2],
  });
  assert.equal(paireDeTextes({ ...dossier, status: 'a-relire' }), null);
  assert.throws(() =>
    paireDeTextes({ ...dossier, states: states.slice(0, 2) }),
  );
  assert.throws(() =>
    paireDeTextes({ ...dossier, states: states.toReversed() }),
  );
  assert.deepEqual(surligner('Trois mots exactement.', 'mots'), [
    'Trois ',
    'mots',
    ' exactement.',
  ]);
  assert.throws(() => surligner('texte', 'absent'));
  assert.throws(() => surligner('texte texte', 'texte'));
});

test('Une qualification politique requiert deux avis distincts et concordants sur les mêmes pièces', () => {
  const paire = {
    avant: { id: 'a' },
    apres: { id: 'b' },
    note: 'Texte de contrôle',
  };
  const dossier = {
    id: 'question',
    status: 'documente',
    version: 'a-v1',
    scope: 'campagne',
  };
  const decision = 'calendrier';
  const empreinte = empreinteLecture(dossier, paire, decision);
  const a = { lecteur: 'a', decision, empreinte };
  const b = { lecteur: 'b', decision, empreinte };
  const trancher = (avis, modif = {}) =>
    qualificationPolitique({ ...dossier, ...modif }, paire, avis);
  assert.equal(trancher([a, b]), 'Changement de calendrier');
  for (const avis of [
    [],
    [a],
    [a, a],
    [a, b, { ...b, lecteur: 'c', decision: 'evolution' }],
    [a, null],
    [a, { ...b, empreinte: 'autre' }],
  ])
    assert.equal(trancher(avis), null);
  for (const modif of [
    { status: 'a-relire' },
    { review: 'a-relire' },
    { version: 'a-v2' },
    { scope: 'parti' },
    { qualification: { kind: 'a-relire' } },
  ])
    assert.equal(trancher([a, b], modif), null);
  assert.equal(
    qualificationPolitique(dossier, { ...paire, apres: { id: 'c' } }, [a, b]),
    null,
  );
});
