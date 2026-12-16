import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  digitalLawPath,
  digitalLawSchema,
  validateDigitalLaw,
} from '../src/lib/digital-law.mjs';

const load = (name) =>
  JSON.parse(
    readFileSync(new URL(`../src/data/${name}.json`, import.meta.url), 'utf8'),
  );
const config = digitalLawSchema.parse(load('digital-law'));
const dataset = {
  sources: load('sources'),
  versions: load('versions'),
  measures: load('measures'),
};
const now = new Date('2026-12-16T12:00:00Z');
const cases = config.sections.flatMap((section) => section.cases);

test('les situations ont des liens propres et des références officielles versionnées', () => {
  assert.deepEqual(validateDigitalLaw(config, dataset, now), []);
  assert.equal(digitalLawPath(cases[0].slug), '/numerique/ce-qui-changerait/');
  assert.equal(
    digitalLawPath(cases.find(({ id }) => id === 'publicite').slug),
    '/numerique/ce-qui-changerait/donnees-personnelles/publicite/',
  );
  for (const item of cases.filter(({ id }) => id === 'acces-communications')) {
    assert.deepEqual(
      item.changes.map((entry) => entry.versionId),
      ['ecologistes-obligation-acces-messageries-v1'],
    );
    assert.ok(
      item.relatedMeasures.includes(
        'melenchon-droit-constitutionnel-chiffrement-v1',
      ),
    );
    assert.ok(
      item.rules.every(({ refs }) =>
        refs.every(({ sourceId }) => sourceId === 'legifrance-csi-l871-1'),
      ),
    );
  }
});

test('le comparatif refuse une version inconnue, une archive et une référence juridique non institutionnelle', () => {
  const changed = structuredClone(config);
  const item = changed.sections[0].cases[0];
  item.changes[0].versionId = 'version-inconnue-v1';
  item.changes[1].versionId = dataset.versions.find(
    ({ snapshot }) => snapshot.scope === 'archive',
  ).id;
  item.rules[0].refs[0].sourceId = 'lfi-numerique';
  const errors = validateDigitalLaw(changed, dataset, now);
  assert.equal(
    errors.filter((error) => error.includes('version officielle invalide'))
      .length,
    2,
  );
  assert.ok(
    errors.some((error) => error.includes('référence juridique invalide')),
  );
});

test('une date future, une adresse en double ou un chemin externe sont invalides', () => {
  const changed = structuredClone(config);
  changed.asOf = new Date(now.getTime() + 86400000).toISOString().slice(0, 10);
  changed.sections[0].cases[1].slug = changed.sections[0].cases[0].slug;
  const errors = validateDigitalLaw(changed, dataset, now);
  assert.ok(
    errors.some((error) => error.includes('date de consultation future')),
  );
  assert.ok(errors.some((error) => error.includes('adresse en double')));
  for (const slug of [
    '../retraites',
    'https://example.org/',
    'publicite#ailleurs',
  ]) {
    changed.sections[0].cases[0].slug = slug;
    assert.equal(digitalLawSchema.safeParse(changed).success, false);
  }
});

test('le vote définitif garde sa propre date sans antidater le droit en vigueur', () => {
  const cyber = cases.find(({ id }) => id === 'cybersecurite').parliament;
  assert.equal(cyber.adoptedOn, '2026-12-15');
  assert.equal(cyber.stages.at(-1).date, cyber.adoptedOn);
  assert.ok(
    validateDigitalLaw(config, dataset, new Date('2026-12-14T12:00:00Z')).some(
      (e) => e.includes('adoption future'),
    ),
  );
  const changed = structuredClone(config);
  const item = changed.sections
    .flatMap((s) => s.cases)
    .find((c) => c.id === 'cybersecurite');
  item.parliament.stages.at(-1).date = '2026-12-16';
  item.rules[0].refs[0] = item.parliament.refs.at(-1);
  const errors = validateDigitalLaw(changed, dataset, now);
  assert.ok(errors.some((e) => e.includes('non chronologiques')));
  assert.ok(errors.some((e) => e.includes('référence juridique invalide')));
});

test('les trois précisions juridiques gardent leur type, leurs conditions et leur référence', () => {
  for (const [id, sourceId, kind, value] of [
    [
      'reversibilite-cloud',
      'eurlex-data-act-changement',
      'date-effet',
      '2027-01-12',
    ],
    [
      'demarches-en-ligne',
      'crpa-saisine-electronique',
      'modalite',
      'téléservice réservé',
    ],
    [
      'achats-logiciels',
      'legifrance-republique-numerique-16',
      'nature-regle',
      'utilisation encouragée',
    ],
  ]) {
    const item = cases.find((candidate) => candidate.id === id);
    const reference = item.rules
      .flatMap(({ refs }) => refs)
      .find((ref) => ref.sourceId === sourceId);
    assert.equal(reference.fact.kind, kind);
    assert.equal(reference.fact.value, value);
    assert.ok(reference.fact.basis.length > 0);
    assert.ok(reference.fact.condition.length > 0);
  }

  const changed = structuredClone(config);
  const casesChanged = changed.sections.flatMap((section) => section.cases);
  const date = casesChanged
    .find(({ id }) => id === 'reversibilite-cloud')
    .rules[0].refs.find(({ fact }) => fact?.kind === 'date-effet').fact;
  date.value = '2027-02-29';
  assert.equal(digitalLawSchema.safeParse(changed).success, false);
  date.value = '2027-01-12';
  date.unit = 'jours';
  assert.equal(digitalLawSchema.safeParse(changed).success, false);
});
