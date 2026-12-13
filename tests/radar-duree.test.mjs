import test from 'node:test';
import assert from 'node:assert/strict';
import { rankedResults, combined } from '../src/lib/radar/exploration.mjs';
import { buildSignalFeed } from '../src/lib/radar/signal-feed.mjs';
import { buildDuree } from '../src/lib/radar/duree-index.mjs';
import { readDuree, linkDuree, position } from '../src/lib/radar/duree.mjs';
import { verifierAffirmation } from '../src/lib/radar/affirmations.mjs';
import { shiftDay } from '../src/lib/radar/time.mjs';

const day = (n) => shiftDay('2024-02-01', n);
const people = ['a', 'b', 'c', combined].map((id) => ({
  id,
  name: id.toUpperCase(),
}));
function row(id, n, value, extra = {}) {
  return {
    id,
    stamp: id,
    survey: id,
    round: 'premier',
    start: day(n),
    end: day(n),
    published: day(n),
    institute: 'A',
    title: 'Premier tour · A, B, C',
    source: 'https://example.org/',
    url: '/sondages/#enquete=' + id,
    results: rankedResults(
      [
        { id: 'a', percentage: 34 },
        { id: 'b', percentage: value },
        { id: 'c', percentage: 20 },
      ],
      'premier',
    ),
    ...extra,
  };
}
function fixture(rows, asOf = day(60)) {
  const changes = rows.slice(1).map((b, i) => ({
    id: 'b',
    aId: rows[i].id,
    bId: b.id,
    delta:
      b.results.find((s) => s.id === 'b').value -
      rows[i].results.find((s) => s.id === 'b').value,
    url: '/radar/suivre/b/',
  }));
  const data = {
    asOf,
    sourceCommit: 'b'.repeat(40),
    people,
    rows,
    changes,
    pairs: [],
  };
  const feed = buildSignalFeed(data);
  const methods = new Map(
    rows.map((r) => [r.id, { leadScope: 'x', leadBasis: 'exact' }]),
  );
  return { data, feed, methods, ...buildDuree(data, feed, methods) };
}
const a = row('a', 0, 14),
  b = row('b', 5, 24);
const c = row('c', 10, 20, { published: day(13) });
const d = row('d', 15, 22);
test('La première vague est conservée même si elle ne tranche pas et que la suivante confirme', () => {
  const { doc, facts } = fixture([a, b, c, d]);
  const signal = doc.signaux.find((s) => s.date === b.published);
  assert.equal(signal.etat, 'indetermine');
  assert.deepEqual(
    signal.vagues.map((w) => w.test),
    ['a', 'b', 'c', 'd'],
  );
  assert.deepEqual(
    signal.vagues.slice(2).map((w) => [w.delai, w.etat]),
    [
      [8, 'indetermine'],
      [10, 'confirme'],
    ],
  );
  assert.equal(position(signal.vagues[2]), '2ᵉ ex æquo');
  const f = facts.find((item) => item.id === signal.id);
  assert.equal(f.etat, 'indetermine');
  assert.equal(f.date, d.published);
  assert.deepEqual(f.preuves, ['a', 'b', 'c', 'd']);
  assert.equal(fixture([a, b], day(7)).doc.signaux[0].id, signal.id);
  assert.equal(fixture([a, b, c, d], day(12)).doc.signaux[0].etat, 'isole');
  const reversed = fixture([a, b, row('other', 10, 19)]).doc.signaux.find(
    (s) => s.date === b.published,
  );
  assert.equal(reversed.etat, 'inverse');
});
test('Une publication simultanée, un chevauchement, une autre enquête du même terrain ou un changement de méthode ne valident aucun signal', () => {
  for (const other of [
    { ...c, start: b.end },
    { ...c, institute: 'B' },
    { ...c, survey: b.survey },
    { ...c, round: 'second' },
    { ...c, results: [...c.results, { id: combined, value: 1 }] },
  ]) {
    assert.equal(fixture([a, b, other]).doc.signaux[0].etat, 'isole');
  }
  const simultaneous = { ...b, published: c.published };
  assert.equal(
    fixture([a, simultaneous, c]).doc.signaux.find((s) => s.type === 'entree')
      .etat,
    'isole',
  );
  const { data, feed, methods } = fixture([a, b, c]);
  methods.get('c').leadScope = 'y';
  assert.throws(() => buildDuree(data, feed, methods), /périmètre/);
  assert.throws(
    () => buildDuree(data, { ...feed, asOf: day(34) }, methods),
    /Éditions/,
  );
});
test('Le suivi des scores compare à la référence initiale et distingue retour, confirmation et inversion', () => {
  for (const [v, expected] of [
    [15, 'non-confirme'],
    [16, 'confirme'],
    [14, 'inverse'],
  ]) {
    const { doc } = fixture([row('a', 1, 15), row('b', 2, 18), row('c', 3, v)]);
    const signal = doc.signaux.find((s) => s.date === day(2));
    assert.equal(signal.type, 'variation');
    assert.equal(signal.etat, expected);
  }
});
test('La fin d’un terrain détermine sa sortie, distincte de toute nouvelle publication', () => {
  const delayed = { ...b, published: day(19) };
  const other = row('other', 12, 16);
  const late = row('trop-tard', 1, 21, { published: day(31) });
  const { doc, facts } = fixture([delayed, other, late]);
  const history = doc.historique.filter(
    (e) => e.candidat === 'b' && e.frequence === 'parfois',
  );
  assert.deepEqual(
    history.map((e) => [e.date, e.etat, e.cause]),
    [
      [day(12), 'contredit', 'publication'],
      [day(19), 'verifie', 'publication'],
      [day(35), 'contredit', 'expiration'],
      [day(42), 'absent', 'expiration'],
    ],
  );
  assert.deepEqual(history[2].preuves, ['other', 'b']);
  const f = facts.find((item) => item.id === history[2].id);
  assert.equal(f.date, day(19));
  assert.equal(f.observation, day(35));
  assert.ok(
    facts.every(
      (item) => item.preuves.length > 0 && !item.preuves.includes(late.id),
    ),
  );
  const mixed = fixture([a, row('new', 30, 29)]).doc.historique;
  assert.ok(
    mixed.some(
      (e) => e.date === day(30) && e.cause === 'mixte' && e.etat === 'verifie',
    ),
  );
});
test('Les trois affirmations concordent chaque jour avec le vérificateur, même en cas d’égalité et d’absence', () => {
  const { doc, data } = fixture([
    a,
    b,
    c,
    d,
    row('autre', 35, 24),
    row('futur', 70, 12),
  ]);
  assert.ok(!doc.candidats.some((p) => p.id === combined));
  for (const frequence of ['parfois', 'jamais', 'toujours']) {
    const changes = doc.historique.filter(
      (e) => e.frequence === frequence && e.candidat === 'b',
    );
    for (let n = 0; n <= 60; n++) {
      const expected = verifierAffirmation(
        { ...data, asOf: day(n) },
        { candidat: 'b', frequence, jours: 30 },
      );
      const result = changes.findLast((e) => e.date <= day(n));
      assert.equal(
        result.etat,
        expected.total ? expected.resume.verdict : 'absent',
        frequence + ' ' + day(n),
      );
    }
  }
});
test('Un lien de suivi retrouve sa candidature, son objet et sa révision, sans substitution silencieuse', () => {
  const { doc, facts } = fixture([a, b, c, d]);
  assert.equal(new Set(facts.map((f) => f.id)).size, facts.length);
  for (const f of facts) {
    const hash = linkDuree(f.id, doc.sourceCommit).split('#')[1];
    const state = readDuree(doc, hash);
    assert.equal((state.signal || state.event).id, f.id);
    assert.equal(state.person, f.candidats[0]);
    assert.equal(readDuree(doc, hash + '&candidat=autre'), null);
    assert.equal(readDuree(doc, hash + '&ref=' + f.id), null);
  }
  for (const v of [
    'vue=duree&edition=' + 'a'.repeat(40),
    'vue=duree&candidat=',
    'vue=duree&ref=%3Cscript%3E',
    'vue=duree&date=2026-03-01',
    'vue=duree&vue=duree',
    'vue=autre',
    'x'.repeat(401),
  ]) {
    assert.equal(readDuree(doc, v), null);
  }
});
