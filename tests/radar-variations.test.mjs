import test from 'node:test';
import assert from 'node:assert/strict';
import {
  selection,
  variation,
  path,
  staircase,
  examples,
} from '../src/lib/radar/variations.mjs';
import { evolutionIndex } from '../src/lib/radar/evolutions.mjs';
import { stableId } from '../src/lib/radar/polls.mjs';

const p = (id, fin, qualifie, publication = fin, enquete = id) => ({
  id,
  fin,
  publication,
  enquete,
  resultats: [{ id: 'a', qualifie }],
});
const doc = {
  sourceCommit: 'b'.repeat(40),
  debut: '2024-01-10',
  asOf: '2024-05-01',
  candidats: [{ id: 'a', nom: 'Alice' }],
  preuves: [
    p('1', '2024-02-01', true, '2024-02-18'),
    p('2', '2024-03-01', false),
    p('3', '2024-03-03', true, '2024-03-04', 'ab'),
    p('4', '2024-03-03', null, '2024-03-04', 'ab'),
    p('5', '2024-03-08', false),
    p('6', '2024-02-02', false, '2024-04-04'),
  ],
};
const q = (depuis, date) => ({ candidat: 'a', depuis, date });

test('Le changement du 2 mars est une expiration seule, sans apport de la vague suivante', () => {
  const s = variation(doc, q('2024-03-01', '2024-03-02'));
  assert.equal(s.cause, 'sorties');
  assert.deepEqual([s.a.yes, s.a.total, s.b.yes, s.b.total], [1, 2, 0, 1]);
  assert.equal(s.kept.total, 1);
  assert.equal(s.incoming.total, 0);
  assert.match(s.title, /seul test/);
  assert.deepEqual(
    s.calendar.map((k) => [k.date, k.removed.total, k.after.status]),
    [['2024-03-31', 1, 'absent']],
  );
  assert.equal(s.calendar[0].changed, true);
});
test('Même enquête, deux listes nouvelles, égalité non tranchée et dates de sortie groupées', () => {
  const v = variation(doc, q('2024-03-03', '2024-03-04'));
  assert.equal(v.cause, 'publications');
  assert.deepEqual(
    [
      v.incoming.total,
      v.incoming.surveys,
      v.incoming.yes,
      v.incoming.unresolved,
    ],
    [2, 1, 1, 1],
  );
  assert.deepEqual(
    v.calendar.map((k) => [k.date, k.removed.total, k.after.status]),
    [
      ['2024-03-31', 1, 'unknown'],
      ['2024-04-02', 2, 'absent'],
    ],
  );
  const graph = staircase(v.b, v.calendar);
  assert.equal(graph.end, '2024-04-03');
  assert.deepEqual(graph.points, [
    { x: 356, y: 36 },
    { x: 382, y: 95 },
  ]);
  assert.ok(graph.line.endsWith('H395'));
  assert.equal(variation(doc, q('2024-03-01', '2024-03-08')).cause, 'mixte');
});
test('Les tests transitoires et publiés trop tard ne contaminent aucun des deux bilans', () => {
  const v = variation(doc, q('2024-01-10', '2024-05-01'));
  assert.equal(v.cause, 'inchange');
  assert.equal(v.transient.length, 5);
  assert.equal(v.late.length, 1);
  assert.equal(v.a.total + v.b.total + v.calendar.length, 0);
  assert.equal(staircase(v.b, v.calendar), null);
  assert.deepEqual(examples({ ...doc, candidats: [] }), []);
});
test('Liens de relecture bornés, explicites et rattachés à une seule édition', () => {
  const query = q('2024-03-01', '2024-03-02');
  const hash = new URL(path(query, doc.sourceCommit), 'https://example.test/')
    .hash;
  assert.deepEqual(selection(doc, hash), { ...query, ref: '' });
  assert.deepEqual(
    selection(doc, hash.replace(doc.sourceCommit, 'a'.repeat(40))),
    { obsolete: true },
  );
  for (const h of [
    '#vue=variations&date=2024-02-30&candidat=a',
    hash + '&x=y',
    hash + '&candidat=a',
    hash + '&vue=variations',
    hash.replace('2024-03-02', '2024-02-20'),
    hash.replace('candidat=a', 'candidat=__proto__'),
    hash.replace('2024-03-02', '2024-06-02'),
    '#' + 'x'.repeat(401),
  ])
    assert.equal(selection(doc, h), null);
});
test('La synthèse commune refuse les pièces inconnues, doublons, mauvaises dates et identifiants incohérents', () => {
  const theme = 'historique',
    cle = 'a:toujours:2024-03-02';
  const f = {
    id: stableId('evo', [theme, cle]),
    cle,
    theme,
    etat: 'contredit',
    titre: 'Test',
    constat: 'Constat',
    limite: 'Limite',
    frequence: 'toujours',
    observation: '2024-03-02',
    date: '2024-03-01',
    preuves: ['2'],
    candidats: ['a'],
  };
  assert.equal(evolutionIndex(doc, [f]).fiches.length, 1);
  for (const bad of [
    { id: 'a' },
    { cle: 'x' },
    { preuves: ['56'] },
    { preuves: ['2', '2'] },
    { date: '2024-03-02' },
    { observation: '2024-02-28' },
    { candidats: ['x'] },
    { constat: '' },
  ]) {
    assert.throws(() => evolutionIndex(doc, [{ ...f, ...bad }]), /invalide/);
  }
  assert.throws(() => evolutionIndex(doc, [f, f]), /invalide/);
});
