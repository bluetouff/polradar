import test from 'node:test';
import assert from 'node:assert/strict';
import { combined } from '../src/lib/radar/exploration.mjs';
import { buildMemory } from '../src/lib/radar/memory-index.mjs';
import {
  readMemory,
  memoryLink,
  forCandidate,
  snapshot,
  changesThrough,
  compareDays,
  timeline,
  chart,
} from '../src/lib/radar/memory.mjs';

const score = (id, topTwo) => ({
  id,
  topTwo,
  value: topTwo === true ? 23 : topTwo === false ? 11 : 20,
});
const row = (id, day, topTwo, other = 'b') => ({
  id,
  round: 'premier',
  institute: 'Institut',
  survey: id,
  start: day,
  end: day,
  published: day,
  results: [score('a', topTwo), score(other, true)],
});
const survey = row('a1', '2024-02-01', true);
const variant = { ...row('a2', survey.end, false, 'c'), survey: survey.id };
const later = { ...row('b1', '2024-02-05', true), published: '2024-02-08' };
const next = row('c1', '2024-03-02', false);
const pair = { aId: survey.id, bId: variant.id };
const wave = { id: 'a', aId: survey.id, bId: later.id };
const data = {
  sourceCommit: 'a'.repeat(40),
  asOf: '2024-04-04',
  rows: [
    survey,
    variant,
    later,
    next,
    row('d1', '2024-03-09', null),
    { ...row('e1', '2024-03-11', true), results: [score(combined, null)] },
    { ...row('f1', '2024-03-14', true), round: 'second' },
    row('g1', '2024-04-05', true),
  ],
  pairs: [pair],
  changes: [wave, { id: 'a', aId: 'b1', bId: 'c1' }],
  people: ['a', 'b', 'c', combined].map((id) => ({
    id,
    name: id.toUpperCase(),
  })),
  archives: [],
};
const method = {
  perimetre: 'corps',
  critere: 'intention',
  questionnaire: 'https://example.test/notice.pdf#page=3',
};
const methods = new Map(data.rows.map((r) => [r.id, method]));
const doc = buildMemory(data, methods, []);
const rows = forCandidate(doc, 'a');

test('Le journal sépare comparaisons de listes, vagues et classement incertain', () => {
  assert.deepEqual(
    doc.journal.map((j) => [j.type, j.preuves, j.date]),
    [
      ['incertitude', ['d1'], '2024-03-09'],
      ['contradiction', ['b1', 'c1'], '2024-03-02'],
      ['confirmation', ['a1', 'b1'], '2024-02-08'],
      ['bascule', ['a1', 'a2'], '2024-02-01'],
    ],
  );
  assert.equal(doc.candidats.length, 3);
  assert.equal(doc.preuves.length, 6);
  assert.equal(rows.length, 5);
  assert.deepEqual(
    buildMemory({ ...data, rows: data.rows.toReversed() }, methods, []).journal,
    doc.journal,
  );
  assert.throws(() => buildMemory(data, new Map(), []), /Questionnaire/);
});
test('Exclusion des listes identiques, vagues de périmètres différents et terrains qui se chevauchent', () => {
  for (const key of ['perimetre', 'critere']) {
    const alt = new Map(methods);
    alt.set('b1', { ...method, [key]: 'autre' });
    assert.deepEqual(
      buildMemory(data, alt, []).journal.map((j) => j.type),
      ['incertitude', 'bascule'],
    );
  }
  for (const modified of [
    { ...later, start: survey.end },
    { ...later, institute: 'Autre' },
    { ...later, results: variant.results },
  ]) {
    const result = buildMemory(
      {
        ...data,
        rows: [survey, modified, { ...variant, results: later.results }],
      },
      methods,
      [],
    );
    assert.deepEqual(result.journal, []);
  }
  const differentDates = buildMemory(
    { ...data, rows: [survey, { ...variant, start: '2024-01-30' }] },
    methods,
    [],
  );
  assert.deepEqual(differentDates.journal, []);
});
test('Le terrain fixe les 30 jours et la publication fixe la première date visible', () => {
  const at = (d) => snapshot(rows, 'a', d);
  assert.equal(at('2024-02-07').total, 2);
  assert.equal(at('2024-02-08').total, 3);
  assert.equal(at('2024-03-01').surveys, 2);
  const a = at('2024-03-01'),
    b = at('2024-03-02');
  assert.equal(b.total, 2);
  assert.equal(b.surveys, 2);
  assert.equal(b.status, 'mixed');
  assert.deepEqual(
    compareDays(a, b).added.map((r) => r.proof.id),
    ['c1'],
  );
  assert.deepEqual(
    compareDays(a, b).removed.map((r) => r.proof.id),
    ['a1', 'a2'],
  );
  assert.equal(at('2024-03-06').status, 'none');
  assert.equal(at('2024-03-09').status, 'unknown');
  assert.equal(at('2024-04-08').status, 'absent');
});
test('Les sorties de période ont une date propre, y compris sans nouveau sondage', () => {
  const steps = changesThrough(rows, 'a', '2024-03-06');
  assert.deepEqual(
    steps.map((s) => s.date),
    ['2024-03-06', '2024-02-01'],
  );
  assert.equal(steps[0].added.length, 0);
  assert.equal(steps[0].removed[0].proof.id, 'b1');
  const late = {
    ...rows[0],
    proof: { ...rows[0].proof, publication: '2024-04-12' },
  };
  assert.deepEqual(changesThrough([late], 'a', '2024-04-15'), []);
});
test('Les liens des constats ne substituent ni date, ni personne, ni édition', () => {
  for (const event of doc.journal) {
    const parsed = readMemory(doc, event.url.slice(event.url.indexOf('#')));
    assert.equal(parsed.ref, event.id);
    assert.equal(parsed.date, event.date);
    const link = memoryLink(parsed, doc.sourceCommit);
    assert.deepEqual(readMemory(doc, link.slice(link.indexOf('#'))), parsed);
    assert.equal(readMemory(doc, '#ref=' + event.id + '&candidat=b'), null);
    assert.equal(
      readMemory(doc, '#ref=' + event.id + '&date=2024-04-01'),
      null,
    );
  }
  for (const input of [
    'candidat=z',
    'candidat=a&candidat=a',
    'date=2024-02-30',
    'date=2024-05-01',
    'date=2024-02-01&depuis=2024-02-02',
    'date=2023-12-29',
    'edition=f',
    'ref=autre',
    'x=1',
    'candidat=' + combined,
    '__proto__=1',
    'ref=' + 'a'.repeat(410),
  ])
    assert.equal(readMemory(doc, '#' + input), null);
  assert.deepEqual(readMemory(doc, '#edition=' + 'b'.repeat(40)), {
    obsolete: true,
  });
});
test('La campagne respecte la publication des pièces et la date du fait', () => {
  const event = { id: 'fait', date: '2024-04-01', publication: '2024-04-04' };
  const result = buildMemory(data, methods, [
    event,
    { ...event, publication: '2024-04-06' },
    { ...event, date: '2024-04-06' },
  ]);
  assert.deepEqual(result.contexte, [event]);
});
test('La frise traite les années bissextiles et ne dessine pas de valeurs hors échelle', () => {
  const days = timeline(doc, 'a', doc.asOf);
  assert.equal(days.length, 64);
  assert.equal(days[28].date, '2024-02-29');
  const graph = chart(days);
  assert.equal(graph.maximum, 3);
  assert.equal(graph.y(3), 15);
  assert.equal(graph.y(0), 175);
  const empty = chart(timeline(doc, 'absent', doc.asOf));
  assert.equal(empty.maximum, 0);
  assert.equal(empty.y(0), 175);
  assert.ok(
    graph.paths.every(
      (path) => !path.includes('NaN') && path.endsWith('H900V175Z'),
    ),
  );
  assert.equal(timeline(doc, 'a', doc.debut).length, 1);
  assert.equal(
    timeline({ ...doc, debut: '2023-01-01' }, 'a', doc.asOf).length,
    90,
  );
});
