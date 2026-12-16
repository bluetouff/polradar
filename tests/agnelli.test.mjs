import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (file) =>
  JSON.parse(
    readFileSync(new URL('../src/data/' + file + '.json', import.meta.url)),
  );
const original = read('versions').filter(
  (v) =>
    v.measureId.startsWith('agnelli-pr-') &&
    v.observedOn === '2026-12-16' &&
    v.number === 1,
);
const source = new Map(read('sources').map((s) => [s.id, s]));

test('Réussir Ensemble ! conserve une première fiche par identifiant public et les renvois individuels', () => {
  const anchors = new Set();
  const topics = new Set();
  const costings = new Map();
  assert.equal(original.length, 624);
  assert.equal(new Set(original.map((v) => v.measureId)).size, original.length);
  for (const { measureId, snapshot } of original) {
    const { sourceId, fragment, locator } = snapshot.sourceRefs[0];
    const topic = sourceId.slice('agnelli-programme-'.length);
    topics.add(topic);
    assert.ok(locator.includes(measureId.slice('agnelli-'.length)), measureId);
    assert.ok(fragment.startsWith(topic + '-'), measureId);
    assert.ok(source.has(sourceId));
    anchors.add(sourceId + '#' + fragment);
    const costing = snapshot.sourceRefs.find((r) =>
      r.sourceId.startsWith('agnelli-chiffrage-'),
    );
    if (!costing) {
      assert.equal(snapshot.financing, null, measureId);
      continue;
    }
    assert.equal(costing.sourceId, 'agnelli-chiffrage-' + topic);
    assert.ok(costing.fields.includes('financing'));
    assert.match(snapshot.financing, /^Réussir Ensemble !/);
    if (topic !== 'education')
      assert.match(costing.fragment, /^page=[1-9]\d*$/);
    costings.set(topic, (costings.get(topic) ?? 0) + 1);
  }
  assert.equal(topics.size, 24);
  assert.equal(anchors.size, original.length);
  assert.deepEqual(Object.fromEntries(costings), {
    agriculture: 40,
    logement: 28,
    sante: 41,
    energie: 76,
    education: 22,
    retraites: 43,
  });
});

test('la pension minimale et son objectif ultérieur restent distincts, la même recette scolaire n’est comptée qu’une fois', () => {
  const entries = read('programme-budgets').profiles.find(
    (p) => p.candidate === 'agnelli',
  ).entries;
  const pension = entries.find((e) => e.id === 'agnelli-budget-pr-0f6b04');
  assert.deepEqual(
    [pension.kind, pension.euros, pension.eurosMax, pension.period],
    ['depense', 1_500_000_000, 4_000_000_000, 'annuel'],
  );
  assert.match(pension.review.assumptions, /85 % du SMIC net/);
  const versions = new Set(['agnelli-pr-d14c87-v1', 'agnelli-pr-2743d5-v1']);
  const revenue = entries.filter((entry) =>
    entry.review.targets.some((t) => versions.has(t.versionId)),
  );
  assert.equal(revenue.length, 1);
  assert.equal(revenue[0].kind, 'recette');
  assert.deepEqual(
    new Set(revenue[0].review.targets.map((t) => t.versionId)),
    versions,
  );
  assert.deepEqual(
    [revenue[0].euros, revenue[0].eurosMax],
    [4_500_000_000, 5_400_000_000],
  );
});
