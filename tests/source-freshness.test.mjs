import test from 'node:test';
import assert from 'node:assert/strict';
import {
  sourceFreshness,
  sourceReviewStarts,
} from '../src/lib/daily-updates.mjs';
const success = '2026-11-20T12:00:00Z',
  failure = '2026-11-24T08:00:00+01:00';
test('Les erreurs successives ne rafraîchissent pas le dernier accès réussi', () => {
  const records = [
    { sourceId: 'a', status: 'modifie', checkedAt: success },
    { sourceId: 'a', status: 'bloque', checkedAt: failure },
    { sourceId: 'b', status: 'indisponible', checkedAt: failure },
    {
      sourceId: 'c',
      status: 'indisponible',
      checkedAt: failure,
      lastSuccessAt: success,
    },
  ];
  const result = sourceFreshness(records.reverse());
  assert.equal(result.get('a').lastSuccessAt, success);
  assert.equal(result.get('a').checkedAt, failure);
  assert.equal(result.get('b').lastSuccessAt, null);
  assert.equal(result.get('c').lastSuccessAt, success);
});

test('la date du premier écart subsiste en cas de panne et se renouvelle après un retour au document de référence', () => {
  const records = [
    { sourceId: 'programme', status: 'accessible', checkedAt: success },
    { sourceId: 'programme', status: 'modifie', checkedAt: failure },
    {
      sourceId: 'programme',
      status: 'indisponible',
      checkedAt: '2026-11-25T07:00:00Z',
    },
    {
      sourceId: 'programme',
      status: 'modifie',
      checkedAt: '2026-11-26T07:00:00Z',
    },
    { sourceId: 'notice', status: 'bloque', checkedAt: failure },
  ];
  assert.deepEqual(
    [...sourceReviewStarts(records.reverse())],
    [['programme', failure]],
  );
  records.push({
    sourceId: 'programme',
    status: 'accessible',
    checkedAt: '2026-11-27T07:00:00Z',
  });
  assert.equal(sourceReviewStarts(records).size, 0);
  const reopened = '2026-11-28T07:00:00Z';
  records.push({
    sourceId: 'programme',
    status: 'modifie',
    checkedAt: reopened,
  });
  assert.deepEqual([...sourceReviewStarts(records)], [['programme', reopened]]);
});
