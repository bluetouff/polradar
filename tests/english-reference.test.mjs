import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { socialImageFor } from '../src/lib/social-images.mjs';

const data = (name) =>
  JSON.parse(readFileSync('src/data/' + name + '.json', 'utf8'));
const labels = [
  'source-labels',
  'edition-labels',
  'section-labels',
  'reading-notes',
].map((name) => data('english-' + name));
const numbers = (s) => (s.match(/\d+/g) ?? []).sort();
test('English reading aids keep all numbers, timestamps and candidate names', () => {
  const names = data('candidates').map(({ name }) => name);
  for (const dictionary of labels) {
    for (const [original, translated] of Object.entries(dictionary)) {
      assert.ok(
        translated.trim() &&
          !/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/u.test(translated),
        original,
      );
      assert.deepEqual(numbers(translated), numbers(original), original);
      for (const time of original.match(/(?<!\d)(?:\d{1,2}:){1,2}\d{2}/g) ?? [])
        assert.ok(translated.includes(time), original);
      for (const name of names)
        if (original.includes(name))
          assert.ok(translated.includes(name), original);
    }
  }
});
test('pension notes distinguish demanding work, pension credits and prison policy', () => {
  const notes = labels[3];
  const workingConditions = Object.entries(notes).filter(([original]) =>
    /pénibilité/i.test(original),
  );
  assert.ok(workingConditions.length > 0);
  for (const [original, english] of workingConditions) {
    assert.match(english, /arduous|demanding/i, original);
    assert.doesNotMatch(english, /peniten|penitib/i, original);
  }
  const contribution =
    notes[
      'La pénibilité entrerait dans le calcul de la durée cotisée dans un système sans âge légal. Le nombre de trimestres reste à préciser.'
    ];
  assert.match(contribution, /statutory retirement age/);
  assert.match(contribution, /does not say how many extra quarters/);
  for (const key of [
    'Âge légal et durée de cotisation',
    '47:50 à 48:05 · Âge légal de départ et durée de cotisation',
  ]) {
    assert.match(notes[key], /retirement age and required contribution period/);
    assert.equal(labels[2][key], notes[key]);
  }
  assert.match(
    labels[2]['RECONSTRUIRE LE SYSTÈME PÉNITENTIAIRE'],
    /prison system/i,
  );
});
test('a roll call distinguishes voting against, abstaining and not taking part', () => {
  const notes = labels[3];
  const votes = Object.entries(notes).filter(([original]) =>
    original.includes('Bruno Retailleau figure dans la liste'),
  );
  for (const [label, meaning] of [
    ['Contre', 'voted against'],
    ['Abstention', 'abstained'],
    ['N’ont pas pris part au vote', 'did not take part in the vote'],
    ['Pour', 'voted in favour'],
  ]) {
    const matches = votes.filter(([text]) =>
      text.includes('« ' + label + ' »'),
    );
    assert.ok(matches.length > 0, label);
    for (const [, translation] of matches)
      assert.ok(translation.includes(meaning), translation);
  }
});
test('source labels and reading notes cover the documentary register and all cited versions', () => {
  const [sources, editions, sections, notes] = labels;
  const titles = {
    ...sources,
    ...data('english-source-titles'),
    ...data('english-programme-editions'),
  };
  const locators = {
    ...notes,
    ...data('english-programme-budgets'),
    ...data('english-digital'),
  };
  const measures = new Map(data('measures').map((row) => [row.id, row]));
  for (const { title } of data('sources'))
    assert.ok(Object.hasOwn(titles, title), title);
  for (const { edition } of [...measures.values(), ...data('engagements')])
    assert.ok(
      Object.hasOwn(titles, edition) || Object.hasOwn(editions, edition),
      edition,
    );
  for (const { snapshot } of data('versions'))
    for (const { locator } of snapshot.sourceRefs)
      assert.ok(Object.hasOwn(locators, locator), locator);
  const headings = {
    ...titles,
    ...sections,
    ...data('english-document-sections'),
  };
  for (const { units } of data('document-coverage'))
    for (const { title, measureIds } of units)
      assert.ok(
        Object.hasOwn(headings, title) ||
          measureIds.some((id) => measures.get(id)?.title === title),
        title,
      );
});
test('English and French brief cards share the drawing and carry separate headlines', () => {
  const id = 'lisnard-industrie-france-industrie-decembre-2026';
  const en = socialImageFor('/en/briefs/' + id + '/');
  const fr = socialImageFor('/breves/' + id + '/');
  assert.equal(en.src, fr.src);
  assert.equal(en.url, '/partage/briefs/' + id + '.png');
  assert.equal(en.alt, 'Polradar · ' + data('english-briefs')[id][1]);
  for (const path of ['../foo', 'constructor', '%2e%2e', 'editions/2026-12-05'])
    assert.ok(
      !socialImageFor('/en/briefs/' + path + '/').url.startsWith(
        '/partage/briefs/',
      ),
    );
});

test('English source labels preserve the meaning of French policy terms', () => {
  for (const dictionary of labels) {
    for (const [original, english] of Object.entries(dictionary)) {
      if (/commandes? publiques?/i.test(original))
        assert.doesNotMatch(english, /\bpublic orders?\b/i, original);
      if (/parc HLM/i.test(original))
        assert.match(english, /social housing/i, original);
      if (/droit du sol/i.test(original))
        assert.match(english, /citizenship|nationality/i, original);
      if (/bifurcation/i.test(original))
        assert.doesNotMatch(english, /\bfork(lift)?(ing)?\b/i, original);
      if (/notes chiffrées/i.test(original))
        assert.match(
          english,
          /(?:numerical|numeric) (?:grades|marks)/i,
          original,
        );
    }
  }

  const [, , sections, notes] = labels;
  const heading = 'Commande publique et filières industrielles · p. 13 du PDF';
  assert.match(notes[heading], /public procurement/i);
  assert.equal(notes[heading], sections[heading]);
  assert.match(
    notes['Dossier initial : 65 ans et 45 annuités'],
    /45 years of contributions/i,
  );
  assert.match(
    notes['Santé · réponse sur les arrêts de travail'],
    /sick leave/i,
  );
  assert.match(
    notes[
      'Ces émissions éclaireraient le débat de société en amont des travaux de la constituante.'
    ],
    /broadcasts.*constituent assembly/i,
  );
});

test('English source references use the same terminology in programme headings and individual records', () => {
  const [, , sections, notes] = labels;
  const details = data('english-policy-details');
  const measures = data('measures');
  for (const id of [
    'lepen-limiter-aides-alternance-bac-plus-trois',
    'lepen-ouvrir-voies-professionnelle-technologique-des-la-quatrieme',
  ]) {
    const measure = measures.find((row) => row.id === id);
    assert.ok(measure, id);
    const original = measure.sourceRefs[0].locator;
    assert.ok(notes[original], original);
    assert.equal(sections[original], notes[original], original);
    assert.equal(details[id].locators[0], notes[original], id);
  }
  assert.match(sections['Entretien · Économie et dette'], /interview/i);
  assert.match(
    notes[
      'Dernières demandes, passage sur le maintien du financement pour les actifs.'
    ],
    /workers and jobseekers/i,
  );
});
