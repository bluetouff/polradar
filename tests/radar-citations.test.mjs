import test from 'node:test';
import assert from 'node:assert/strict';
import {
  relire,
  ecartsLecture,
  premiereBascule,
  figer,
} from '../src/lib/radar/citations.mjs';
import { rankedResults } from '../src/lib/radar/exploration.mjs';
import { analyseSemaine } from '../src/lib/questions-suivies/semaine.mjs';
import citations from '../src/data/radar-citations-20261215.json' with { type: 'json' };

const q = { candidat: 'a', adversaire: 'b', jours: 7, frequence: 'toujours' };
function row(id, end, published, a, b, extra = {}) {
  return {
    id,
    survey: id,
    round: 'premier',
    institute: 'A',
    start: end,
    end,
    published,
    stamp: id,
    source: 'https://example.org/doc#page=1',
    notice: 'https://example.org/report',
    results: rankedResults(
      [
        { id: 'a', percentage: a },
        { id: 'b', percentage: b },
      ],
      'premier',
    ),
    ...extra,
  };
}
const base = {
  sourceCommit: 'a'.repeat(40),
  asOf: '2026-03-16',
  people: [
    { id: 'a', name: 'Alice' },
    { id: 'b', name: 'Boris' },
  ],
  changes: [],
  rows: [
    row('un', '2026-03-08', '2026-03-08', 22, 18),
    row('deux', '2026-03-09', '2026-03-10', 18, 18),
    row('trois', '2026-03-11', '2026-03-11', 22, 18),
    row('autre', '2026-03-11', '2026-03-11', 18, 25, { round: 'second' }),
  ],
};
const methods = new Map();
test('Le bilan de sept jours retrouve une exception même si la conclusion finale reste identique', () => {
  const semaine = analyseSemaine(base, methods, q, '2026-03-09', '2026-03-16');
  assert.equal(semaine.conclusion, 'Vérifié');
  assert.deepEqual(semaine.bascule, {
    date: '2026-03-10',
    avant: 'Vérifié',
    apres: 'Contredit',
  });
  const memeJour = analyseSemaine(base, methods, q, '2026-03-16', '2026-03-16');
  assert.equal(memeJour.bascule, null);
});
test('Lecture datée, publication différée, égalité, sortie de fenêtre et double changement', () => {
  const before = relire(base, methods, q, '2026-03-09');
  const after = relire(base, methods, q, '2026-03-10');
  assert.equal(before.verdict, 'verifie');
  assert.equal(after.verdict, 'contredit');
  assert.equal(after.effectifs.egalites, 1);
  assert.equal(after.effectifs.inverses, 0);
  assert.deepEqual(ecartsLecture(before, after).entrees, ['deux']);
  const last = relire(base, methods, q);
  assert.equal(last.verdict, before.verdict);
  assert.deepEqual(ecartsLecture(after, last).sorties, ['deux', 'un']);
  const flip = premiereBascule(base, methods, q, '2026-03-09', '2026-03-16');
  assert.equal(flip.date, '2026-03-10');
  assert.equal(
    premiereBascule(base, methods, q, '2026-03-10', '2026-03-16').date,
    '2026-03-16',
  );
  assert.equal(
    premiereBascule(base, methods, q, '2026-03-10', '2026-03-12'),
    null,
  );
});
test('Une absence, une édition inconnue et un seuil ne valent jamais zéro', () => {
  const empty = relire(base, methods, q, '2026-03-02');
  assert.equal(empty.verdict, 'indetermine');
  assert.equal(empty.effectifs.listes, 0);
  const censored = structuredClone(base);
  censored.rows[2].results[1] = { id: 'b', value: null, below: 1 };
  const r = relire(censored, methods, q);
  assert.equal(r.effectifs.indetermines, 1);
  assert.match(r.observations[0].description, /moins de 1 %/);
  for (const d of ['2026-02-31', '2026-03-17', 'mercredi'])
    assert.throws(() => relire(base, methods, q, d));
  assert.throws(() => relire(base, methods, { ...q, edition: 'b'.repeat(40) }));
  assert.throws(() =>
    premiereBascule(base, methods, q, '2025-03-10', base.asOf),
  );
  assert.throws(() =>
    premiereBascule(base, methods, q, base.asOf, '2026-03-10'),
  );
});
test('Une révision ne remplace ni la citation ni le document d’origine', () => {
  const c = figer(base, methods, q, 'cite-test');
  const newer = structuredClone(base);
  newer.sourceCommit = 'b'.repeat(40);
  newer.rows[2].source = 'https://example.org/revision';
  newer.rows[2].stamp = 'revision';
  const delta = ecartsLecture(c.lecture, relire(newer, methods, q));
  assert.deepEqual(delta.revisions, ['trois']);
  assert.deepEqual(delta.entrees, []);
  assert.equal(delta.verdictModifie, false);
  assert.equal(c.edition, base.sourceCommit);
  assert.equal(c.lecture.observations[0].source, base.rows[2].source);
});
test('Les trois citations originales gardent leurs dénominateurs et leurs témoins', () => {
  const [duel, progression, accord] = citations.map((c) => c.lecture);
  assert.deepEqual(duel.effectifs, {
    listes: 44,
    enquetes: 13,
    oui: 38,
    non: 6,
    indetermines: 0,
    egalites: 2,
    inverses: 4,
  });
  assert.equal(
    duel.observations.find((r) => r.id === 'ifop-2026-12-01-10405-p16').etat,
    'non',
  );
  assert.equal(progression.effectifs.paires, 6);
  assert.equal(progression.effectifs.mesures, 78);
  assert.equal(accord.effectifs.isoles, 55);
  assert.equal(accord.verdict, 'indetermine');
  for (const { lecture } of citations)
    for (const obs of lecture.observations) {
      assert.ok(
        obs.fin >= lecture.debut &&
          obs.fin <= obs.publication &&
          obs.publication <= lecture.arret,
      );
      assert.match(obs.source, /^https:.*#page=\d+$/);
    }
});
