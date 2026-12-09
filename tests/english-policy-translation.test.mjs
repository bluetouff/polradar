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

test('reviewed translations preserve the cap, eligibility and stated positions', () => {
  const cases = [
    [
      'markovic-prix-courtes-dates-supermarches',
      /at half the usual price/,
      /half its usual price or less in the last 24 hours.*last eight days/,
    ],
    [
      'philippe-maintenir-montant-pensions',
      /^Rule out pension cuts/,
      /without cutting the pensions people receive/,
    ],
    [
      'philippe-reguler-installation-medecins-si-echec',
      /if talks fail/,
      /a year to negotiate locally.*If talks fail,.*only when another doctor leaves/,
    ],
    [
      'pic-contribution-transactions-financieres',
      /unrealised gains/,
      /up to 4 per 1,000 of the transaction value.*up to 1 per 10,000 of the notional value for derivatives/,
    ],
    [
      'pic-loi-migratoire-triennale-et-plafonds',
      /annual residence permit caps.*three-year law/,
      /exemption for people admitted under international protection/,
    ],
    [
      'melenchon-logements-tres-sociaux-plai',
      /140,000 homes for very low-income households/,
      /200,000 additional public homes a year, including 140,000 social rental homes/,
    ],
  ];
  for (const [id, expectedTitle, expectedSummary] of cases) {
    const [, title, summary, review] = translations[id];
    assert.match(title, expectedTitle, id);
    assert.match(summary, expectedSummary, id);
    assert.equal(review, 'reviewed', id);
  }
});
