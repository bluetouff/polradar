import { test } from 'node:test';
import assert from 'node:assert/strict';
import { jours, statut, variation } from '../src/lib/veille/lecture.mjs';
const date = '2026-12-01';
const base = {
  arret: date,
  debut: '2026-11-02',
  observations: [],
  effectifs: {},
  verdict: 'verifie',
  conclusion: 'A',
  methode: 'v1',
  paires: [],
  groupes: [],
};

test('Statut de la formulation, toute nouvelle catégorie demande une lecture explicite', () => {
  assert.equal(statut('verifie'), 'valable');
  assert.equal(statut('verifie', true), 'actualisee');
  assert.equal(statut('contredit', true), 'contredite');
  assert.equal(statut('partiel'), 'nuancer');
  assert.equal(statut('indetermine'), 'indeterminee');
  assert.throws(() => statut('inconnu'));
});
test('Deux bascules intermédiaires sont visibles même si les bornes concordent', () => {
  const etats = [];
  jours(
    '2026-11-30',
    '2026-12-02',
    (d) => ({
      ...base,
      arret: d,
      verdict: d === date ? 'contredit' : 'verifie',
    }),
    (a, b) => etats.push(variation(a, b).niveau),
  );
  assert.deepEqual(etats, ['verifier', 'verifier']);
  assert.throws(() =>
    jours(
      '2026-02-29',
      date,
      () => base,
      () => {},
    ),
  );
  assert.throws(() =>
    jours(
      date,
      '2026-11-30',
      () => base,
      () => {},
    ),
  );
});
test('Une révision de pièce, une sortie et une nouvelle méthode restent distinguées', () => {
  assert.equal(variation(base, base), null);
  const o = { id: 'a', fin: base.debut, publication: '2026-11-28', stamp: 'a' };
  const avant = { ...base, observations: [o] };
  const revision = variation(avant, {
    ...base,
    observations: [{ ...o, stamp: 'b' }],
  });
  assert.deepEqual(revision.causes, ['correction']);
  assert.equal(revision.niveau, 'verifier');
  const sortie = variation(avant, { ...base, debut: '2026-11-03' });
  assert.deepEqual(sortie.causes, ['periode']);
  assert.equal(sortie.niveau, 'stable');
  const changement = variation(avant, {
    ...base,
    debut: '2026-11-03',
    methode: 'v2',
  });
  assert.deepEqual(changement.causes, ['methode', 'periode']);
  assert.equal(changement.niveau, 'verifier');
});
test('Les mesures hors série justifient le changement de dénominateur, sans inventer de paire', () => {
  const avant = {
    ...base,
    methode: 'progression-v1',
    effectifs: { mesures: 12 },
  };
  const candidate = {
    round: 'premier',
    results: [{ id: 'a' }],
    published: '2026-11-15',
    end: avant.debut,
    source: 'https://example.org/a',
  };
  const res = variation(
    avant,
    {
      ...avant,
      arret: '2026-12-02',
      debut: '2026-11-03',
      effectifs: { mesures: 11 },
    },
    [
      candidate,
      { ...candidate, round: 'second' },
      { ...candidate, results: [{ id: 'b' }] },
      { ...candidate, published: '2026-12-05' },
    ],
    'a',
  );
  assert.deepEqual(res.causes, ['periode']);
  assert.equal(res.perimetre.length, 1);
  assert.equal(res.perimetre[0].url, candidate.source);
  assert.match(res.motif, /1 sortie/);
});
test('Deux groupes isolés ne fournissent aucune comparaison entre instituts', () => {
  const avant = {
    ...base,
    effectifs: { accords: 0, desaccords: 0, incertains: 0 },
    verdict: 'indetermine',
  };
  const res = variation(avant, {
    ...avant,
    groupes: [{ statut: 'isole' }],
    observations: [{ id: 'c', publication: '2026-12-02' }],
  });
  assert.match(res.motif, /Aucune comparaison/);
  assert.doesNotMatch(res.motif, /comparaisons retenues ont changé/);
});
