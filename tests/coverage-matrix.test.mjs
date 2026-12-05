import test from 'node:test';
import assert from 'node:assert/strict';
import { countCoverage } from '../src/lib/coverage-matrix.ts';
const rows = [
  {
    id: 'a',
    candidate: 'a',
    theme: 'justice',
    scope: 'parti',
    edition: 'Projet 2026',
    documents: ['source', 'source'],
    topics: ['numerique', 'justice'],
  },
  {
    id: 'b',
    candidate: 'b',
    theme: 'justice',
    scope: 'archive',
    edition: '2022',
    documents: ['source'],
    topics: [],
  },
];
test('Un document et une mesure gardent des unités distinctes malgré plusieurs axes, thèmes et citations', () => {
  assert.deepEqual({ ...countCoverage(rows).byTheme }, { justice: 2 });
  assert.equal(countCoverage(rows).documents, 1);
  assert.equal(countCoverage(rows).candidates, 2);
  assert.deepEqual(
    { ...countCoverage(rows).scopesByTheme.justice },
    { parti: 1, archive: 1 },
  );
  assert.deepEqual(
    Array.from(countCoverage(rows).documentsByTheme.get('justice')),
    ['source'],
  );
  const single = countCoverage(rows, { candidate: 'a' });
  assert.equal(single.scopesByTheme.justice.archive, undefined);
  assert.equal(single.documentsByTheme.get('justice').size, 1);
  assert.equal(
    countCoverage(rows, {
      topic: 'justice',
      edition: 'Projet 2026',
      candidate: 'a',
      theme: 'justice',
      scope: 'parti',
      document: 'source',
    }).measures,
    1,
  );
  assert.equal(
    countCoverage(rows, { topic: 'sans-classement', scope: 'archive' })
      .measures,
    1,
  );
  assert.equal(
    countCoverage(rows, { topic: 'numerique', scope: 'archive' }).measures,
    0,
  );
  assert.equal(countCoverage(rows, { document: 'autre-document' }).measures, 0);
  assert.throws(() => countCoverage([rows[0], rows[0]]), /double/);
});

test('la nature et la période doivent décrire la même source', () => {
  const records = [
    {
      id: 'm',
      candidate: 'a',
      theme: 'justice',
      scope: 'campagne',
      edition: '2027',
      documents: ['campagne', 'loi'],
      topics: [],
    },
  ];
  const references = {
    campagne: { kind: 'campagne', year: '2026' },
    loi: { kind: 'institution', year: '2022' },
  };
  assert.equal(
    countCoverage(
      records,
      { sourceKind: 'institution', sourceYear: '2026' },
      references,
    ).measures,
    0,
  );
  assert.equal(
    countCoverage(
      records,
      { sourceKind: 'institution', sourceYear: '2022' },
      references,
    ).documents,
    1,
  );
  assert.equal(
    countCoverage(
      records,
      { document: 'campagne', sourceYear: '2022' },
      references,
    ).measures,
    0,
  );
});
