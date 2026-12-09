import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const data = (file) =>
  JSON.parse(
    readFileSync(new URL('../src/data/' + file, import.meta.url), 'utf8'),
  );
const translations = data('english-policy-translations.json');
const measures = data('measures.json');

test('birthright citizenship is translated in the context of nationality', () => {
  for (const measure of measures) {
    const translation = translations[measure.id];
    if (!translation) continue;
    for (const [field, index] of [
      ['title', 1],
      ['description', 2],
    ]) {
      if (/\bdroit du sol\b/i.test(measure[field])) {
        assert.match(
          translation[index],
          /birthright citizenship|citizenship based on birth|based on birth in France/i,
          measure.id,
        );
      }
    }
  }
});

test('English proposals retain the direction of their French policy', () => {
  const cases = [
    [
      'philippe-enseignement-ia-par-niveau',
      /rules out using AI with pupils before lower secondary school/,
    ],
    [
      'polony-maintenir-france-union-europeenne',
      /rules out leaving the European Union/,
    ],
    [
      'groupe-rn-france-entreprend-hydrogene-nucleaire-bassins-industriels',
      /replace the carbon-intensive hydrogen.*with hydrogen produced using nuclear power/,
    ],
    [
      'attal-complement-plan-transition-fossiles',
      /replacing oil and gas with electricity/,
    ],
  ];
  for (const [id, meaning] of cases)
    assert.match(translations[id][2], meaning, id);
});
