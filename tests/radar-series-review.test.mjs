import test from 'node:test';
import assert from 'node:assert/strict';
import { rankedResults, combined } from '../src/lib/radar/exploration.mjs';
import { stableId } from '../src/lib/radar/polls.mjs';
import { buildSeries, publicFacts } from '../src/lib/radar/series-index.mjs';
import {
  differences,
  percent,
  reviewContext,
  seriesUrl,
  selection,
  rankText,
} from '../src/lib/radar/series-review.mjs';

const day = '2026-12-12';
const people = ['philippe', 'lisnard', 'c', 'd', 'e', combined].map((id) => ({
  id,
  name: id.toUpperCase(),
}));
function poll(id, start, values, extra = {}) {
  return {
    id,
    survey: id,
    round: 'premier',
    institute: 'I',
    start,
    end: start,
    published: start,
    results: rankedResults(
      Object.entries(values).map(([id, value]) =>
        typeof value === 'object'
          ? { id, ...value }
          : { id, percentage: value },
      ),
      'premier',
    ),
    ...extra,
  };
}
const a = poll('a', '2026-11-02', { c: 30, philippe: 19, d: 17 });
const b = poll('b', '2026-11-23', { c: 32, philippe: 19.5, d: 17 });
const change = { id: 'philippe', aId: a.id, bId: b.id };
const profile = {
  perimetre: 'x',
  critere: 'exact',
  questionnaire: 'https://example.test/a#page=1',
  population: 'P',
  recueil: 'R',
  base: 'B',
  question: 'Q',
  scenario: 'S',
};
function make(rows, changes = [], overrides = {}) {
  return buildSeries(
    { asOf: day, sourceCommit: 'a'.repeat(40), rows, people, changes },
    new Map(rows.map((r) => [r.id, { ...profile, ...overrides[r.id] }])),
    { comparaisons: [{ a: rows[0].id, b: rows[1]?.id }] },
  );
}
test('Une seule candidature suivie donne une seule tendance, sourcée et stable', () => {
  const doc = make([a, b], [change, change], { a: { unite: true } });
  const facts = publicFacts(doc);
  assert.equal(facts.length, 2);
  assert.deepEqual(
    facts.map((f) => f.etat),
    ['comparable', 'comparable'],
  );
  const trend = facts[0];
  assert.deepEqual(trend.candidats, ['philippe']);
  assert.match(trend.constat, /19,5 %.*\+0,5 point/u);
  assert.match(trend.limite, /précision/u);
  assert.equal(trend.date, b.published);
  assert.deepEqual(trend.preuves, ['a', 'b']);
  const ctx = reviewContext(doc);
  assert.equal(ctx.options(trend).length, 1);
  assert.equal(ctx.options(trend)[0].change, 0.5);
  assert.equal(ctx.comparison('b', 'a').id, facts[1].id);
  for (const f of facts) {
    assert.equal(f.id, stableId('evo', [f.theme, f.cle]));
    const hash = seriesUrl(f.id, doc.sourceCommit).split('#')[1];
    assert.equal(selection(doc, hash).id, f.id);
  }
  assert.equal(make([b, a], [change]).fiches[0].id, trend.id);
});
test('Noms, institut et titres communs ne recréent jamais une série sans lien documenté', () => {
  assert.equal(make([a, b]).fiches[0].etat, 'distinct');
  for (const invalid of [
    { ...b, survey: a.survey },
    { ...b, institute: 'Y' },
    { ...b, start: a.end },
    { ...b, published: '2026-12-15' },
    { ...b, published: '2026-10-12' },
    { ...b, round: 'second' },
    poll('b', b.end, { c: 29, d: 21, e: 13, philippe: 11 }),
    poll('b', b.end, {
      c: 29,
      d: 21,
      philippe: { percentage: null, below: 1 },
    }),
  ]) {
    const doc = make([a, invalid], [change]);
    assert.ok(doc.fiches.every((f) => f.theme !== 'tendance'));
  }
  for (const altered of [
    { perimetre: 'y' },
    { critere: 'equivalence' },
    { base: '' },
    { questionnaire: '' },
  ]) {
    const doc = make([a, b], [change], { b: altered });
    assert.ok(doc.fiches.every((f) => f.theme !== 'tendance'));
  }
  const doc = make([a, b], [change], { b: { base: ' ' } });
  assert.equal(doc.fiches[0].etat, 'incomplet');
  assert.match(doc.fiches[0].constat, /base de calcul/u);
});
test('La famille Philippe et Lisnard rapproche les hypothèses, sans attribuer un écart de score', () => {
  const c = poll('c', '2026-12-01', { c: 30, lisnard: 22, d: 17 });
  const first =
    'Premier tour · Édouard Philippe, candidature unique de la droite et du centre';
  const next =
    'Premier tour · David Lisnard seul candidat de la droite et du centre';
  const doc = make([a, c], [], {
    a: { scenario: first },
    c: { scenario: next },
  });
  const ctx = reviewContext(doc);
  assert.equal(ctx.groups.length, 2);
  assert.equal(ctx.trends.length, 0);
  assert.equal(ctx.family(ctx.groups[0]).length, 2);
  assert.equal(ctx.questions.length, 1);
  assert.deepEqual(ctx.example(ctx.groups[0]).preuves, ['a', 'c']);
  assert.equal(ctx.questions[0].etat, 'distinct');
  assert.match(ctx.questions[0].constat, /PHILIPPE.*LISNARD/u);
  assert.match(ctx.groups[0].constat, /22 % \(2ᵉ\)/u);
  const mismatch = make([a, c], [], {
    a: { scenario: next },
    c: { scenario: first },
  });
  assert.equal(reviewContext(mismatch).groups.length, 0);
  const excluded = make([a, c], [], {
    a: { scenario: 'Édouard Philippe candidat du centre' },
    c: { scenario: 'David Lisnard seul à droite' },
  });
  assert.equal(reviewContext(excluded).groups.length, 0);
});
test('Les variantes d’un même sondage, les ex æquo et les valeurs censurées gardent leur statut', () => {
  const more = poll(
    'd',
    a.end,
    { c: 30, lisnard: 20, d: 20, [combined]: { percentage: null, below: 1 } },
    { survey: a.survey },
  );
  const doc = make([a, more], []);
  assert.equal(doc.fiches[0].etat, 'variante');
  assert.equal(doc.fiches[0].candidats.includes(combined), false);
  assert.equal(rankText(more.results[1], more), '2ᵉ ex æquo');
  assert.equal(percent(more.results.at(-1)), 'Moins de 1 %');
  assert.equal(percent({ value: null }), 'Non publié');
  assert.equal(percent({ value: 0 }), '0 %');
  assert.equal(
    differences(profile, { ...profile, question: '  Q  ' })[3].status,
    'Identique',
  );
  assert.equal(
    differences(profile, { ...profile, question: '' })[3].status,
    'Non renseigné',
  );
});
test('Une sélection invalide ne doit pas revenir tacitement à l’exemple', () => {
  const doc = make([a, b], [change]),
    ref = doc.fiches[0].id;
  assert.equal(selection(doc, '#vue=series&candidat=philippe').id, ref);
  for (const params of [
    'vue=series&vue=series',
    'vue=autre',
    'ref=',
    'ref=__proto__',
    'ref=' + ref + '&ref=' + ref,
    'ref=' + ref + '&candidat=lisnard',
    'edition=' + 'b'.repeat(40),
    'ref=' + 'a'.repeat(401),
    'test=inconnu',
  ]) {
    assert.equal(selection(doc, '#vue=series&' + params), null);
  }
});
