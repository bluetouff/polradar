import {
  passageKey,
  qualifiesEvidence,
  reviewDigest,
  reviewStatus,
  transitionReview,
} from '../src/lib/documentary-review.mjs';
import pilot from '../src/data/indicateurs-documentaires.json' with { type: 'json' };
import {
  documentaryMethods,
  transitionKinds,
} from '../src/lib/documentary-indicator-method.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  countDocumentaryFacets,
  countDocumentaryTransitions,
  documentaryDelta,
  transitionWindow,
} from '../src/lib/documentary-indicator-method.mjs';
import {
  comparisonParameters,
  comparisonPath,
  searchSelectionPath,
} from '../src/lib/selection-links.mjs';
import { shareLinks } from '../src/lib/sharing.mjs';

const facets = (...states) => states.map((state) => ({ state }));

test('les repères comptent une fois et le taux attend la revue', () => {
  const review = facets('D', 'D', 'D', 'M', 'R', 'N');
  const pending = countDocumentaryFacets(review);
  assert.equal(pending.value, null);
  assert.equal(pending.denominator, 5);
  assert.match(pending.reason, /relire/);
  review[4].state = 'M';
  const complete = countDocumentaryFacets(review);
  assert.equal(complete.value, 60);
  assert.deepEqual(
    countDocumentaryFacets(
      review.map((facet) => ({
        ...facet,
        sources: ['meme-source', 'meme-source'],
      })),
    ),
    complete,
  );
  assert.equal(countDocumentaryFacets(facets('M')).value, 0);
});

test('applicabilité non résolue, absence de repère et contradiction', () => {
  const none = countDocumentaryFacets(facets('N', 'N'));
  assert.equal(none.denominator, 0);
  assert.equal(none.value, null);
  assert.match(none.reason, /Aucun repère/);
  const review = countDocumentaryFacets(facets('D', 'C', 'U'));
  assert.equal(review.denominator, null);
  assert.equal(review.value, null);
  assert.equal(review.categories.C, 1);
  const contested = countDocumentaryFacets(facets('D', 'C'));
  assert.equal(contested.value, 50);
  assert.equal(contested.categories.C, 1);
});

test('la date du document détermine l’appartenance à une fenêtre semi-ouverte', () => {
  const window = { start: '2026-03-15', end: '2026-05-01' };
  const publish = (value) =>
    transitionWindow({ value, kind: 'publication' }, window);
  assert.equal(publish('2026-03'), 'date-indeterminee');
  assert.equal(publish('2026-04'), 'dans-fenetre');
  assert.equal(publish('2026-03-15'), 'dans-fenetre');
  assert.equal(publish('2026-05-01'), 'hors-fenetre');
  assert.equal(
    transitionWindow({ value: '2026-04-15', kind: 'consultation' }, window),
    'date-indeterminee',
  );
});

test('une reprise de publication et une correction ne gonflent pas les évolutions', () => {
  const first = {
    id: 'premier',
    track: 'a',
    kind: 'evolution',
    inWindow: 'dans-fenetre',
  };
  const second = { ...first, id: 'deuxieme', kind: 'retrait' };
  const correction = {
    ...first,
    id: 'coquille',
    track: 'b',
    kind: 'mise-a-jour-documentaire',
  };
  const uncertain = {
    ...first,
    id: 'sans-date',
    track: 'c',
    inWindow: 'date-indeterminee',
  };
  const cohort = ['a', 'b', 'c'];
  assert.equal(
    countDocumentaryTransitions(cohort, [correction, uncertain]).value,
    null,
  );
  const unchanged = { ...correction, kind: 'maintien' };
  assert.equal(countDocumentaryTransitions(cohort, [unchanged]).value, 0);
  const result = countDocumentaryTransitions(cohort, [
    first,
    first,
    second,
    correction,
    uncertain,
  ]);
  assert.deepEqual(result.categories, {
    N: 3,
    Q: 1,
    K: 1,
    E: 2,
    datesIndeterminees: 1,
    aRelire: 0,
  });
});

test('un écart conserve sa base et exige une population identique', () => {
  const previous = {
    value: 1400,
    quantity: 'smic-net',
    unit: 'euros-net-mois',
    currency: 'EUR',
    period: 'mois',
    priceBasis: 'nominal',
    population: 'salariés au SMIC',
  };
  assert.equal(
    documentaryDelta(previous, { ...previous, value: 1700 }).value,
    300,
  );
  for (const change of [
    { population: 'tous les salariés' },
    { period: 'an' },
    { currency: 'USD' },
    { priceBasis: 'réel' },
    { value: null },
  ])
    assert.equal(documentaryDelta(previous, { ...previous, ...change }), null);
});

test('la sélection migre en fragment, avec accents et candidatures distinctes', () => {
  const base = 'https://polradar.fr';
  const legacy = new URL(
    '/comparer/?c=lepen,attal&question=retraites-conditions-depart&utm_exemple=1',
    base,
  );
  const path = comparisonPath(comparisonParameters(legacy).query);
  assert.equal(
    path,
    '/comparer/#comparaison?c=lepen%2Cattal&question=retraites-conditions-depart',
  );
  const captured = new URL(
    searchSelectionPath(new URLSearchParams({ q: 'Épargne & retraite ?' })),
    base,
  );
  assert.equal(captured.search, '');
  assert.equal(
    new URLSearchParams(captured.hash.slice(1)).get('q'),
    'Épargne & retraite ?',
  );
});

test('une sélection trop longue pour Bluesky garde ses autres partages', () => {
  const root =
    'https://polradar.fr/comparer/#comparaison?c=' +
    'a'.repeat(260) +
    '&revision=' +
    'a'.repeat(40);
  const links = shareLinks('Comparer', root, true);
  assert.deepEqual(
    links.map(({ id }) => id),
    ['x', 'linkedin', 'facebook', 'mail'],
  );
  assert.equal(new URL(links[0].href).searchParams.get('url'), root);
});

test('Une pièce complémentaire doit viser la bonne version, le bon passage et le bon critère', () => {
  const primary = { version: 'a-v1', scope: 'campagne', author: 'A' };
  const ref = {
    ...primary,
    version: 'b-v1',
    id: 's',
    url: 'https://example.test/doc',
    passage: 'page 2',
  };
  const links = [
    {
      kind: 'complement',
      from: primary.version,
      to: ref.version,
      source: ref.id,
      passage: ref.passage,
      facets: ['pension'],
    },
  ];
  const autre = { ...ref, passage: 'page 3' };
  assert.equal(new Set([ref, autre, ref].map(passageKey)).size, 2);
  assert.equal(qualifiesEvidence(primary, 'pension', ref, links), true);
  assert.equal(qualifiesEvidence(primary, 'duree', ref, links), false);
  for (const invalid of [
    autre,
    { ...ref, scope: 'parti' },
    { ...ref, author: 'Parti' },
    { ...ref, id: 's2' },
    { ...ref, version: 'autre-proposition' },
  ]) {
    assert.equal(qualifiesEvidence(primary, 'pension', invalid, links), false);
  }
  assert.equal(
    qualifiesEvidence({ ...primary, version: 'a-v2' }, 'pension', ref, links),
    false,
  );
  assert.equal(qualifiesEvidence(primary, 'pension', ref, []), false);
});

test('Changement de pièce ou de version complémentaire, sans requalification de la trajectoire', () => {
  const a = { url: 'https://example.test/a', checked: '2026-01-02' };
  const digest = reviewDigest(a);
  const versions = [
    { reviewed: 'v1', current: 'v1' },
    { reviewed: 'b-v1', current: 'b-v1' },
  ];
  assert.equal(
    reviewStatus(digest, { checked: a.checked, url: a.url }, versions).status,
    'conforme',
  );
  assert.equal(
    reviewStatus(digest, { ...a, checked: '2026-02-02' }, versions).status,
    'a-relire',
  );
  versions[1].current = 'b-v2';
  const result = reviewStatus(digest, a, versions);
  assert.equal(result.status, 'a-relire');
  assert.equal(result.versions[1].reviewed, 'b-v1');
  assert.equal(
    countDocumentaryTransitions(
      ['a'],
      [
        {
          id: '1',
          track: 'a',
          kind: 'mise-a-jour-documentaire',
          inWindow: 'dans-fenetre',
        },
      ],
    ).categories.K,
    0,
  );
});
test('Le contrôle des transitions distingue les pièces et la qualification relue', () => {
  const evidence = reviewStatus(reviewDigest([]), [], []);
  const check = (
    row,
    method = documentaryMethods.evolution,
    pieces = evidence,
  ) => transitionReview(pieces, row, pilot.reviewedOn, method, transitionKinds);
  const current = check(pilot.evolution);
  assert.equal(current.status, 'conforme');
  assert.equal(current.qualification.status, 'conforme');
  for (const change of [
    (row) => (row.start = '2020-01-01'),
    (row) => (row.end = '2030-01-01'),
    (row) => row.tracks.pop(),
    (row) =>
      (row.transitions[0].kind =
        row.transitions[0].kind === 'maintien' ? 'precision' : 'maintien'),
    (row) => (row.transitions[0].note += ' Ajout'),
    (row) => (row.transitions[0].author += ' x'),
    (row) => (row.reviewHash = '0'.repeat(64)),
  ]) {
    const copy = structuredClone(pilot.evolution);
    change(copy);
    const verification = check(copy);
    assert.equal(verification.status, 'a-relire');
    assert.equal(verification.evidenceStatus, 'conforme');
    assert.equal(verification.qualification.status, 'a-relire');
    assert.match(verification.message, /Qualification à relire/);
  }
  assert.equal(
    check(pilot.evolution, { ...documentaryMethods.evolution, version: 2 })
      .status,
    'a-relire',
  );
  const changed = check(
    pilot.evolution,
    documentaryMethods.evolution,
    reviewStatus(reviewDigest([]), [1], []),
  );
  assert.equal(changed.status, 'a-relire');
  assert.equal(changed.qualification.status, 'conforme');
  assert.equal(changed.evidenceStatus, 'a-relire');
  assert.deepEqual(check(pilot.evolution), current);
});
