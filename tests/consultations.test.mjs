import { test } from 'node:test';
import assert from 'node:assert/strict';
import input from '../src/data/consultations.json' with { type: 'json' };
import candidates from '../src/data/candidates.json' with { type: 'json' };
import themes from '../src/data/themes.json' with { type: 'json' };
import meta from '../src/data/meta.json' with { type: 'json' };
import { consultationEdition } from '../src/lib/consultations.mjs';
import { openapi } from '../src/lib/api-reference.mjs';
const build = (data = input, revision = 'a') =>
  consultationEdition(data, { candidates, themes, meta }, revision.repeat(40));

test('une position, une référence publique, une question éditoriale et deux langues', () => {
  const { items, checked } = build();
  assert.ok(
    openapi.components.schemas.ContraintesDocumentaires.properties.type.enum.includes(
      'consultation',
    ),
  );
  assert.equal(items.length, input.topics.flatMap((t) => t.responses).length);
  assert.equal(new Set(items.map((r) => r.id)).size, items.length);
  const byId = new Map(items.map((item) => [item.id, item]));
  const r = byId.get('otre-recharge-philippe');
  assert.equal(r.source.page, 3);
  assert.equal(r.source.collectionPublished, '2026-12-01');
  assert.equal(r.source.responseDate, null);
  assert.equal(r.baseline.kind, 'plan');
  assert.equal(r.comparison.yearsEarlier, 3);
  assert.equal(r.comparison.scopeMatch, 'unconfirmed');
  assert.equal(r.comparison.baseline.approximate, true);
  assert.match(r.source.url, /#page=3$/);
  assert.equal(byId.get('otre-cumul-glucksmann').change, 'indetermine');
  const ame = byId.get('singa-ame-melenchon');
  assert.equal(ame.source.question, '5.2');
  assert.equal(ame.source.collectionPublished, null);
  assert.equal(ame.source.page, null);
  assert.equal(ame.comparison, null);
  for (const item of items) {
    assert.equal(item.checked, checked);
    assert.equal(item.sourceCommit, 'a'.repeat(40));
    assert.ok(item.baseline.sources.length);
    for (const lang of ['fr', 'en']) {
      assert.ok(item.followUp[lang].endsWith('?'));
      assert.notEqual(item.position[lang], item.impact[lang]);
    }
  }
});

test('la référence de contenu ne dépend pas du commit, une correction change sa seule fiche', () => {
  const data = structuredClone(input);
  data.topics[0].responses[0].impact.fr += ' Relecture.';
  const hashes = (d, r) => build(d, r).items.map((i) => i.evidenceSha256);
  const a = hashes(input, 'a'),
    b = hashes(data, 'b');
  assert.deepEqual(a, hashes(input, 'b'));
  assert.notEqual(a[0], b[0]);
  assert.deepEqual(a.slice(1), b.slice(1));
});

test('refuse les dates incohérentes, attributions ambiguës, références invalides et comparaisons abusives', () => {
  for (const change of [
    (d) => (d.checked = '2026-02-31'),
    (d) => (d.checked = '2026-11-30'),
    (d) => d.organizations.push(d.organizations[0]),
    (d) =>
      (d.organizations[0].documents[0].url = 'https://invalid.example/doc.pdf'),
    (d) => (d.organizations[0].documents[0].sha256 = '0000'),
    (d) => (d.topics[0].organization = 'inconnue'),
    (d) => d.topics[0].responses.push(d.topics[0].responses[0]),
    (d) => (d.topics[0].responses[0].candidate = 'melenchon'),
    (d) => (d.topics[0].responses[0].locator = 4),
    (d) => (d.topics[0].responses[0].locator = '1.2'),
    (d) => (d.topics[0].responses[0].stance = 'reserve'),
    (d) => (d.topics[0].responses[0].comparison.proposal.year = 2035),
    (d) => d.topics[0].responses[0].comparison.proposal.value++,
    (d) => delete d.topics[0].responses[0].comparison,
    (d) => (d.topics[0].baseline.sources = []),
    (d) => (d.topics[0].baseline.sources[0].url = 'javascript:alert(1)'),
    (d) => (d.topics[0].baseline.sources[0].url = 'https://127.0.0.1/'),
    (d) => (d.topics[0].responses[0].summary.en = ''),
  ]) {
    const data = structuredClone(input);
    change(data);
    assert.throws(() => build(data), undefined, String(change));
  }
});
