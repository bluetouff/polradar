import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { sourceTitle } from '../src/lib/english-source-titles.ts';
import { englishDocumentAuthor } from '../src/lib/english-document-author.mjs';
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
  for (const { title } of data('sources')) {
    const original = { text: title, lang: 'fr' };
    assert.deepEqual(sourceTitle(title, 'fr'), original);
    const copy = sourceTitle(title, 'en');
    assert.ok(copy.text.trim(), title);
    assert.deepEqual(
      copy,
      Object.hasOwn(titles, title)
        ? { text: titles[title], lang: 'en' }
        : original,
      title,
    );
  }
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
test('Une source FR conserve son titre et sa langue sans traduction préalable', () => {
  const trigger = data('sources').find(
    ({ id }) => id === 'ed-src-da1db9a8409876a7b58a',
  );
  assert.equal(sourceTitle(trigger.title, 'en').lang, 'en');
  for (const title of [
    'Document de contrôle en français',
    'constructor',
    '__proto__',
  ]) {
    assert.deepEqual(sourceTitle(title, 'en'), { text: title, lang: 'fr' });
  }
});
test('English and French brief cards share the drawing and carry separate headlines', () => {
  const id = 'lisnard-industrie-france-industrie-decembre-2026';
  const en = socialImageFor('/en/briefs/' + id + '/');
  const fr = socialImageFor('/breves/' + id + '/');
  assert.equal(en.src, fr.src);
  assert.equal(en.url, '/partage/briefs/' + id + '.png?v=noir-1');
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

test('reading notes keep amendment, catalogue and subsection identifiers intact', () => {
  const notes = labels[3];
  const references =
    /\b(?:[A-Z]+\d+(?:-\d+)?(?:\/\d+)?|(?:I|II)-(?:CF)?\d+|\d+ bis|IGPN|IGGN)\b/g;
  for (const [original, english] of Object.entries(notes)) {
    const identifiers = original.match(references);
    if (identifiers)
      assert.deepEqual(
        english.match(references)?.sort(),
        identifiers.sort(),
        original,
      );
    if (/\bOTAN\b/.test(original)) assert.match(english, /\bNATO\b/, original);
    if (/\bGuyane\b/.test(original))
      assert.match(english, /French Guiana/, original);
  }
  assert.match(
    notes[
      'Modification de l’article 17 et exposé sommaire de l’amendement CE488.'
    ],
    /Article 17.*CE488/,
  );
  assert.match(notes['Notice d’autorité FRBNF12468111'], /FRBNF12468111/);
});

test('reading notes preserve the direction and scope of the proposal', () => {
  const notes = labels[3];
  const cases = [
    [
      'La demande porte sur le déploiement de militaires, et non sur la totalité de l’aide française.',
      /withdrawal.*troops.*believes.*Ukraine.*does not extend to all French aid/i,
    ],
    [
      'La proposition concerne la revalorisation des prestations sociales. Cet entretien ne répartit pas l’effort entre les autres postes de dépenses.',
      /freezing social benefits/i,
    ],
    [
      'Le programme veut reprendre le contrôle public d’opérateurs et revenir sur la libéralisation. Il ne fixe pas de tarif dans ce passage.',
      /back under public control.*reversing liberalisation/i,
    ],
    [
      'PDF, page 20. Repère : Prévoir l’inéligibilité définitive pour les atteintes graves à la probité.',
      /lifetime ban on standing for election/i,
    ],
    [
      'p. 11, Faire de la dépendance une grande cause nationale, ligne sur les travaux.',
      /independence.*home adaptations/i,
    ],
    [
      'p. 25, § 2.1, « Aligner la rémunération des heures complémentaires sur celle des heures supplémentaires » (objet du passage).',
      /part-time.*extra hours.*overtime/i,
    ],
  ];
  for (const [original, meaning] of cases)
    assert.match(notes[original], meaning, original);
});

test('the same French locator has the same English reading note across records and document sections', () => {
  const [sources, , headings, notes] = labels;
  for (const dictionary of [
    sources,
    headings,
    data('english-document-sections'),
    data('english-source-titles'),
    data('english-programme-editions'),
  ])
    for (const [original, translation] of Object.entries(dictionary))
      if (Object.hasOwn(notes, original))
        assert.equal(translation, notes[original], original);
  const details = data('english-policy-details');
  for (const { id, sourceRefs } of data('measures')) {
    if (!Object.hasOwn(details, id)) continue;
    for (const [index, { locator }] of sourceRefs.entries())
      if (Object.hasOwn(notes, locator))
        assert.equal(details[id].locators[index], notes[locator], id);
  }
});

test('English citations keep source identities and distinguish elections, exams and savings accounts', () => {
  const sources = labels[0];
  for (const [fr, en] of Object.entries(sources)) {
    if (/\bnotice\b/i.test(fr)) assert.doesNotMatch(en, /\bleaflet\b/i, fr);
    for (const name of [
      'FNCCR',
      'Le Crayon',
      'Deux-Sèvres',
      'La Tribune Dimanche',
      'ICI Béarn Bigorre',
      'La Dépêche du Midi',
      'L’Hémicycle',
      'C à vous',
      'Pleinchamp',
      'PCF',
      'Les Écologistes',
    ]) {
      if (fr.includes(name)) assert.ok(en.includes(name), fr);
    }
    assert.doesNotMatch(
      en,
      /[a-z](?:Éric Zemmour|Édouard Philippe)|Éric Zemmour[a-z]/u,
      fr,
    );
    if (fr.includes('primaire du PS'))
      assert.match(en, /primary\b(?! school)/i, fr);
    if (fr.includes('journal de 20 heures'))
      assert.match(en, /evening news/i, fr);
  }
  assert.match(
    sources[
      'BFMTV · Sarah Knafo · Droits de succession entre parents et enfants'
    ],
    /inheritance tax/,
  );
  assert.match(
    sources[
      'Gabriel Attal · Dépister automatiquement les polluants éternels dans les captages d’eau potable'
    ],
    /screening for/,
  );
  assert.match(
    sources[
      'Assemblée nationale · Débat sur l’article 8 ter de la proposition de loi Narcotrafic'
    ],
    /Article 8 ter/,
  );
  assert.match(
    sources['Gabriel Attal · Rétablir le redoublement'],
    /repeat a school year/,
  );
  assert.match(
    sources['Gabriel Attal · Le brevet obligatoire pour entrer au lycée'],
    /brevet exam/,
  );
  assert.match(
    sources[
      'Programme de Gabriel Attal · Un livret pour financer des places en crèche'
    ],
    /savings account/,
  );
});

test('English announcements distinguish a decision to run from a party nomination', () => {
  const titles = labels[0];
  for (const [fr, en] of Object.entries(titles)) {
    if (/candidature/i.test(fr))
      assert.doesNotMatch(en, /\b(nominations?|nominees?|candidature)\b/i, fr);
    for (const name of [
      'Les Patriotes',
      'Légifrance',
      'L’Appel au Peuple',
      'Le Grand Continent',
      'Les Vraies Voix',
      'L’Opinion',
      'Génération Écologie',
    ]) {
      if (fr.includes(name)) assert.ok(en.includes(name), fr);
    }
  }
  assert.match(
    titles['Génération Écologie · Investiture de Delphine Batho'],
    /nomination/i,
  );
  assert.match(
    titles[
      'Arcom · données brutes des temps de parole et d’antenne pour la présidentielle 2027'
    ],
    /speaking time and airtime/,
  );
  assert.equal(
    englishDocumentAuthor('AFP, publiée par TV5MONDE'),
    'AFP, published by TV5MONDE',
  );
  assert.equal(englishDocumentAuthor('Document de parti'), 'Party document');
  assert.equal(
    englishDocumentAuthor('La France insoumise et Les Écologistes'),
    'La France insoumise and Les Écologistes',
  );
  assert.equal(englishDocumentAuthor('Les Écologistes'), 'Les Écologistes');
});

test('English source titles distinguish parliamentary votes, polling and no-confidence motions', () => {
  const sources = { ...labels[0], ...data('english-source-titles') };
  for (const [fr, en] of Object.entries(sources)) {
    if (/^Sénat · scrutin /i.test(fr)) {
      assert.match(en, /vote|roll call/i, fr);
      assert.doesNotMatch(en, /\bpoll(?:ing)?\b|\belection\b/i, fr);
    }
    if (/PLFSS 2027/.test(fr)) assert.match(en, /2027 social security/i, fr);
    if (/\bGuyane\b/.test(fr)) assert.match(en, /French Guiana/, fr);
    if (/\bAvion\b/.test(fr)) assert.match(en, /\bAvion\b/, fr);
    if (/\bCGCT\b/.test(fr)) assert.match(en, /\bCGCT\b/, fr);
  }
  assert.match(
    sources['Raphaël Glucksmann · le vote de confiance, la censure et le 49.3'],
    /no confidence.*49\.3/i,
  );
  assert.match(
    sources[
      'Assemblée nationale · dossier des deux motions de censure déposées le 8 décembre'
    ],
    /8 December/,
  );
});

test('English programme sections preserve policy meaning and local references', () => {
  const headings = labels[2];
  for (const [fr, meaning] of [
    ['Accès à l’alimentation', /food/],
    ['Produits réunionnais dans les cantines publiques', /Réunion/],
    ['Vie chère et monopoles', /high cost of living/],
    ['Statut et formation des AESH', /pupils with disabilities.*AESH/],
    ['Renvoyer l’ambassadeur d’Iran en France', /expel/i],
    [
      'Proposition phare 3 · Créer un livret pour financer les entreprises technologiques françaises',
      /savings account/,
    ],
    [
      'Proposition phare 4 · Trois jours de carence dans le public et le privé',
      /three-day wait for sick pay/,
    ],
    [
      'Proposition phare 4 · Suspendre les nouvelles demandes d’asile à Mayotte et en Guyane pendant le quinquennat',
      /Mayotte and French Guiana/,
    ],
  ])
    assert.match(headings[fr], meaning, fr);
  for (const [fr, en] of Object.entries(headings)) {
    const number = /^Proposition phare (\d+) · /.exec(fr)?.[1];
    if (number)
      assert.ok(en.startsWith('Flagship proposal ' + number + ' · '), fr);
  }
});

test('programme editions and financing labels agree wherever they recur', () => {
  const editions = { ...labels[1], ...data('english-programme-editions') };
  const details = data('english-policy-details');
  for (const { id, edition } of data('measures')) {
    if (details[id] && Object.hasOwn(editions, edition))
      assert.equal(details[id].edition, editions[edition], id);
  }
  const budgets = data('english-programme-budgets');
  for (const [fr, en] of Object.entries(data('english-financing-maps')))
    if (Object.hasOwn(budgets, fr)) assert.equal(en, budgets[fr], fr);
});
