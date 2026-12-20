import test from 'node:test';
import assert from 'node:assert/strict';
import polls from '../src/data/polls.json' with { type: 'json' };
import protocols from '../src/data/radar-protocols.json' with { type: 'json' };
import {
  chronologyFrame,
  seriesFrame,
  seriesPlot,
} from '../src/lib/radar/graphics.mjs';
import {
  analysedPolls,
  distinctWaves,
  distribution,
  pairedTransitions,
  scenarioDifference,
  scenarioPairs,
  scopeFingerprint,
  validateScopeReviews,
} from '../src/lib/radar/polls.mjs';
import {
  radarCutoff,
  recentTerrains,
  temporalRelation,
} from '../src/lib/radar/time.mjs';
import {
  airtimeIncrement,
  airtimeShare,
  editionChanges,
  versionFields,
} from '../src/lib/radar/changes.mjs';
import {
  archivedAt,
  archiveRegister,
  projectArchive,
  verifiedEdition,
} from '../src/lib/radar/history.mjs';

const asOf = '2026-12-05';
const fixture = (institute, id, date, p, extra = {}) => ({
  id,
  surveyId: id,
  institute,
  commissioner: 'Cas synthétique',
  round: 'premier',
  questionKey: 'presidentielle',
  scenario: 'Tour 1',
  population: 'France métropolitaine',
  method: 'Internet, quotas',
  fieldworkStart: date,
  fieldworkEnd: date,
  published: date,
  noticeSource: 'notice-test',
  question: {
    status: 'verifiee',
    wording: 'Pour qui voter ?',
    base: 'Inscrits certains, exprimés',
    checked: date,
  },
  results: [
    { id: 'alice', name: 'Alice', percentage: p },
    { id: 'bob', name: 'Bob', percentage: 33 },
  ],
  ...extra,
});
test('Une relecture du jour admet une publication antérieure sans avancer l’arrêté', () => {
  const review = '2026-12-06';
  const recent = fixture('Ifop', 'recent', asOf, 43);
  recent.question.checked = review;
  const future = fixture('YouGov', 'future', review, 42);
  const frozen = analysedPolls([recent, future], asOf);
  const latest = analysedPolls([recent, future], asOf, review);
  assert.deepEqual(frozen.observations, []);
  assert.deepEqual(
    latest.observations.map(({ id }) => id),
    ['recent'],
  );
  const series = latest.series.find(
    ({ candidateId }) => candidateId === 'alice',
  );
  assert.equal(series.observations[0].value, 43);
  assert.equal(latest.coverage.exclusions['publication-apres-arret'], 1);
});

const alice = (rows, day = asOf) =>
  analysedPolls(rows, day).series.find((row) => row.candidateId === 'alice');

test('Le graphique des mesures conserve les écarts de date et une échelle bornée', () => {
  const rows = [
    { end: '2026-10-22', value: 44 },
    { end: '2026-11-12', value: 44 },
    { end: '2026-11-26', value: 41 },
  ];
  const frame = seriesFrame(rows);
  assert.equal(frame.from, Date.parse(rows[0].end));
  assert.equal(frame.until, Date.parse(rows[2].end));
  assert.deepEqual([frame.min, frame.max], [40, 50]);
  const [first, middle, last] = frame.marks;
  assert.equal((middle.x - first.x) / (last.x - first.x), 21 / 35);
  assert.equal(first.y, middle.y);
  assert.ok(last.y > first.y);
  assert.equal(seriesFrame(rows.slice(0, 1)), null);
  assert.equal(seriesFrame([rows[0], { ...rows[0], value: 0 }]), null);
  const boundary = seriesFrame([
    { ...rows[0], value: 0 },
    { ...rows[2], value: 100 },
  ]);
  assert.deepEqual([boundary.min, boundary.max], [0, 100]);
  assert.deepEqual(
    boundary.marks.map(({ y }) => y),
    [seriesPlot.bottom, seriesPlot.top],
  );
});

test('Le trait d’une série exige des terrains séparés du même institut', () => {
  const first = fixture('Ifop', 'a', '2026-11-20', 22);
  const next = fixture('Ifop-Fiducial', 'b', '2026-11-26', 24, {
    fieldworkStart: '2026-11-24',
  });
  assert.equal(distinctWaves(first, next), true);
  for (const change of [
    { surveyId: first.surveyId },
    { surveyId: undefined },
    { institute: 'Ipsos' },
    { fieldworkStart: '2026-11-20' },
    { fieldworkStart: '2026-11-18' },
    { method: 'Internet, panel longitudinal' },
  ]) {
    assert.equal(distinctWaves(first, { ...next, ...change }), false);
  }
});

test('Médiane, amplitude et écart interquartile sur sources exactes', () => {
  const expected = {
    count: 5,
    median: 1.5,
    min: -0.5,
    max: 2.5,
    amplitude: 3,
    iqr: 1,
  };
  assert.deepEqual(distribution([200, 150, 250, -50, 100]), expected);
  assert.deepEqual(distribution([250, 150, -50, 100, 200]), expected);
  assert.equal(distribution([1600, 1900, 2200, 2500, 2800]).iqr, 6);
  assert.equal(distribution([2100, 2150, 2200, 2250, 2300]).iqr, 1);
  assert.equal(distribution([0, 0, 0]).amplitude, 0);
  assert.equal(distribution([100, 200, 300, 400]).median, 2.5);
  assert.equal(distribution([0, 100, 200, 300, 400, 500]).iqr, 2.5);
  for (const values of [[], [200], [-50, 200]])
    assert.equal(distribution(values).median, null);
});

test('Variations par institut, paire à distance minimale et déduplication des reprises', () => {
  const rows = [2, 1.5, 2.5, -0.5, 1].flatMap((delta, i) => [
    fixture('Institut ' + i, 'a-' + i, '2026-10-30', 20),
    fixture('Institut ' + i, 'b-' + i, '2026-11-29', 20 + delta),
  ]);
  const result = alice(rows);
  assert.equal(result.variation.median, 1.5);
  assert.equal(result.variation.up, 4);
  assert.equal(result.variation.down, 1);
  assert.equal(result.variation.pairs.length, 5);
  assert.equal(result.dispersion.median, 21.5);
  assert.deepEqual(alice(rows.toReversed()), result);
  const sameSurvey = {
    ...rows[1],
    id: 'reprise-media',
    results: rows[1].results.toReversed(),
  };
  assert.equal(alice([...rows, sameSurvey]).variation.median, 1.5);
  const contradictory = {
    ...sameSurvey,
    results: [
      { id: 'alice', name: 'Alice', percentage: 1 },
      rows[1].results[1],
    ],
  };
  assert.equal(
    analysedPolls([...rows, contradictory], asOf).coverage.exclusions[
      'reprises-contradictoires'
    ],
    2,
  );
  const candidates = [
    fixture('A', 'older', '2026-10-28', 12),
    fixture('A', 'closer-recent', '2026-11-01', 13),
    fixture('A', 'current', '2026-11-29', 16),
  ];
  assert.equal(
    alice(candidates).variation.pairs[0].previousId,
    'closer-recent',
  );
});

test('Fenêtre, scénario incompatible, censure, date de publication et recouvrement', () => {
  const older = fixture('A', 'older', '2026-10-23', 20);
  const valid = fixture('A', 'valid', '2026-11-23', 20.25);
  assert.equal(alice([older, valid]).dispersion.count, 1);
  assert.equal(alice([older, valid]).variation.pairs[0].delta, 0.25);
  assert.equal(alice([older, valid], '2026-12-07'), undefined);
  const withheld = { ...valid, published: '2026-12-06' };
  assert.equal(alice([older, withheld]), undefined);
  const censored = {
    ...valid,
    results: [
      { id: 'alice', name: 'Alice', percentage: null, below: 0.5 },
      valid.results[1],
    ],
  };
  assert.equal(alice([older, censored]).dispersion.count, 0);
  assert.equal(
    alice([older, { ...valid, scenario: 'Association différente' }]).variation
      .count,
    0,
  );
  assert.equal(
    alice([
      older,
      { ...valid, question: { ...valid.question, base: 'Tous les adultes' } },
    ]).variation.count,
    0,
  );
  assert.equal(
    alice([older, { ...valid, fieldworkStart: older.fieldworkEnd }]).variation
      .count,
    0,
  );
  assert.equal(
    alice([older, { ...valid, method: 'panel longitudinal' }]).variation.count,
    0,
  );
  assert.equal(
    alice([older, { ...valid, surveyId: older.surveyId }]).variation.count,
    0,
  );
});

test('Paires attestées : substitutions, inversion et personnes absentes seulement dans un scénario', () => {
  const a = fixture('A', 'a', '2026-11-29', 20);
  const added = { id: 'emma', name: 'Emma', percentage: 15 };
  const b = {
    ...a,
    id: 'b',
    scenario: 'Tour 1 bis',
    results: [added, { ...a.results[0], percentage: 17 }],
  };
  const difference = scenarioDifference(a, b);
  assert.equal(difference.kind, 'substitution');
  assert.equal(difference.results.find((row) => row.id === 'alice').delta, -3);
  assert.equal(
    scenarioDifference(b, a).results.find((row) => row.id === 'alice').delta,
    3,
  );
  assert.deepEqual(
    difference.results.find((row) => row.id === 'emma'),
    {
      id: 'emma',
      name: 'Emma',
      a: null,
      b: 15,
      aStatus: 'non-teste',
      bStatus: 'exact',
      aBelow: null,
      bBelow: null,
      delta: null,
    },
  );
  assert.equal(scenarioDifference(a, { ...b, surveyId: 'distinct' }), null);
  assert.equal(scenarioDifference(a, { ...b, round: 'second' }), null);
  assert.equal(
    scenarioDifference(a, {
      ...b,
      question: { ...b.question, base: 'Autre base' },
    }),
    null,
  );
  assert.equal(scenarioPairs([a, b], [], asOf).length, 0);
});

test('Elabe du 12 décembre entre après la clôture avec cinq listes et quatre duels distincts', () => {
  const survey = 'elabe-2026-12-10';
  const surveyPolls = polls.filter((p) => p.surveyId === survey);
  const review = '2026-12-12';
  const before = analysedPolls(surveyPolls, '2026-12-11', review);
  assert.equal(before.observations.length, 0);
  const { observations } = analysedPolls(surveyPolls, review, review);
  assert.equal(observations.length, 9);
  const comparisons = scenarioPairs(observations, protocols, review);
  assert.equal(comparisons.length, 10);
  const pair = comparisons.find((row) => row.aPage === 11 && row.bPage === 15);
  assert.equal(pair.kind, 'retrait');
  assert.deepEqual(pair.removed, ['Édouard Philippe']);
  const delta = (id) => pair.results.find((row) => row.id === id).delta;
  assert.equal(delta('philippe'), null);
  assert.equal(delta('glucksmann'), 4);
  assert.equal(delta('lisnard'), 3);
  assert.equal(delta('melenchon'), 0.5);
  const duel = observations.find((row) => row.id === survey + '-p26');
  assert.equal(duel.round, 'second');
  assert.equal(duel.noIntention, 31);
  assert.deepEqual(
    duel.results.map((r) => r.percentage),
    [50.5, 49.5],
  );
});

test('Élabe, tableau original page 8 : six scénarios, quinze paires, un seul institut', () => {
  const data = analysedPolls(polls, asOf);
  const pairs = scenarioPairs(data.observations, protocols, asOf);
  assert.ok(pairs.length >= 15);
  const pair = pairs.find(
    (row) =>
      row.aId === 'elabe-2026-11-14-philippe' &&
      row.bId === 'elabe-2026-11-14-attal',
  );
  assert.equal(pair.kind, 'substitution');
  assert.equal(pair.results.find((row) => row.id === 'melenchon').delta, 0.5);
  assert.equal(pair.results.find((row) => row.id === 'lepen').delta, 0);
  assert.equal(pair.results.find((row) => row.id === 'attal').a, null);
  assert.equal(pair.results.find((row) => row.id === 'attal').b, 10);
  assert.equal(pair.results.find((row) => row.id === 'philippe').a, 15);
  assert.equal(pair.results.find((row) => row.id === 'philippe').b, null);
  assert.equal(
    pairedTransitions(pairs, asOf).some(({ id }) => id === pair.transitionId),
    false,
  );
  const comparison = pairedTransitions(pairs, '2026-11-26').find(
    (row) => row.id === pair.transitionId,
  );
  assert.equal(comparison.pairIds.length, 1);
  assert.ok(comparison.results.every((row) => row.median === null));
});

test('OpinionWay : les preuves lient trois duels identiques, avec un terrain à 35 jours', () => {
  const today = '2026-12-06';
  validateScopeReviews(polls);
  const atCutoff = analysedPolls(polls, asOf);
  const reviewed = analysedPolls(polls, asOf, today);
  const isMatch = (row) =>
    row.candidateId === 'philippe' &&
    row.referenceObservationId === 'opinionway-2026-11-26-10400-p13';
  const old = atCutoff.series.find(isMatch);
  const updated = reviewed.series.find(isMatch);
  assert.equal(old.variation.count, 0);
  assert.ok(updated.legacyIds.includes(old.id));
  assert.equal(updated.scopeAttestation.length, 3);
  assert.deepEqual(
    updated.observations.map(({ value }) => value),
    [41, 44, 44],
  );
  assert.deepEqual(
    updated.variation.pairs.map(({ delta, days }) => [delta, days]),
    [[-3, 35]],
  );
  assert.equal(updated.variation.median, null);
  const allPairs = scenarioPairs(reviewed.observations, protocols, asOf, today);
  const opposed = allPairs.find(
    ({ aId, bId }) =>
      aId === 'opinionway-2026-11-26-10400-p13' &&
      bId === 'opinionway-2026-11-26-10400-p14',
  );
  assert.deepEqual(opposed.results.find(({ id }) => id === 'lepen').delta, 10);
  const firstRound = reviewed.series.filter(
    (row) =>
      row.candidateId === 'melenchon' &&
      row.referenceObservationId.startsWith('opinionway-') &&
      row.round === 'premier',
  );
  assert.ok(
    firstRound.some(
      (row) => row.referenceObservationId === 'opinionway-2026-12-02-10406-p10',
    ),
  );
  assert.equal(
    firstRound.find(
      (row) => row.referenceObservationId === 'opinionway-2026-11-26-10400-p12',
    ).observations.length,
    1,
  );
  assert.throws(
    () =>
      validateScopeReviews(
        polls.map((poll) =>
          poll.id === updated.referenceObservationId
            ? { ...poll, method: 'Même panel réinterrogé' }
            : poll,
        ),
      ),
    /à relire/,
  );
});

test('Suivre conserve les vagues attestées hors de la fenêtre récente et distingue les bases', () => {
  const beforeReview = analysedPolls(polls, asOf);
  const publication = analysedPolls(polls, asOf, '2026-12-06');
  const history = publication.historicalSeries;
  assert.equal(beforeReview.historicalSeries.length, 0);
  assert.ok(new Set(history.map((row) => row.scopeId)).size >= 51);
  const match = history.find(
    (row) =>
      row.candidateId === 'melenchon' &&
      row.referenceObservationId === 'harris-2026-11-23-duel-melenchon',
  );
  assert.deepEqual(
    match.observations.map(({ end, value }) => [end, value]),
    [
      ['2026-11-19', 35],
      ['2026-11-05', 32],
      ['2026-10-21', 30],
      ['2026-10-08', 33],
      ['2026-09-24', 31],
      ['2026-09-10', 33],
    ],
  );
  assert.ok(!publication.series.some((row) => row.scopeId === match.scopeId));
  assert.ok(
    history.some(
      (row) =>
        row.candidateId === 'melenchon' &&
        row.referenceObservationId === 'harris-commission-10239-p49' &&
        row.scopeId !== match.scopeId,
    ),
  );

  const bardella = history.filter(
    (row) => row.candidateId === 'sonde-jordan-bardella',
  );
  assert.ok(bardella.some((row) => row.observations.length >= 4));
  assert.ok(
    bardella.every((row) =>
      row.observations.every(
        ({ observationId }) =>
          !polls
            .find(({ id }) => id === observationId)
            .results.some(({ id }) => id === 'lepen'),
      ),
    ),
  );
});

test('Un terrain attesté qui recouvre une autre vague ne rejoint pas la série historique', () => {
  const newer = 'elabe-2026-11-14-q11';
  const older = 'elabe-2026-10-17-q11';
  const withOverlap = polls
    .filter(({ id }) => id === newer || id === older)
    .map((poll) =>
      poll.id === newer ? { ...poll, fieldworkStart: '2026-10-16' } : poll,
    );
  assert.equal(
    analysedPolls(withOverlap, asOf, '2026-12-06').historicalSeries.length,
    0,
  );
});

test('Les alias d’un institut comptent une fois et la valeur absente ne réactive pas un terrain plus ancien', () => {
  const rows = [
    fixture('Ifop', 'a', '2026-10-25', 20),
    fixture('Ifop-Fiducial', 'b', '2026-11-24', 21),
    fixture('Ifop', 'c', '2026-11-29', null),
    fixture('Autre', 'd', '2026-11-28', 0),
  ];
  assert.deepEqual(
    alice(rows).dispersion.points.map(({ institute, value }) => [
      institute,
      value,
    ]),
    [['Autre', 0]],
  );
  assert.equal(alice(rows.slice(0, 2)).variation.pairs[0].delta, 1);
  assert.equal(alice(rows).variation.count, 0);
  assert.equal(alice(rows).observations.length, 3);
});

test('Ifop 10405 : les pages et effectifs utiles de la notice bornent la comparaison', () => {
  const date = '2026-12-06';
  const known = analysedPolls(polls, date).observations;
  assert.equal(
    scenarioPairs(known, protocols, asOf).filter(
      ({ surveyId }) => surveyId === 'ifop-2026-11-27',
    ).length,
    0,
  );
  const pairs = scenarioPairs(known, protocols, date);
  const example = pairs.find(
    ({ aId, bId }) =>
      aId === 'ifop-2026-12-01-10405-p10' &&
      bId === 'ifop-2026-12-01-10405-p14',
  );
  assert.ok(example);
  const philippe = example.results.find(({ id }) => id === 'philippe');
  assert.deepEqual([philippe.a, philippe.b, philippe.delta], [8, 19, 11]);
  assert.equal(known.find(({ id }) => id === example.bId).usefulSample, 1036);
  const pages = pairs.find(
    ({ aId, bId }) =>
      aId === 'ifop-2026-12-01-10405-p14' &&
      bId === 'ifop-2026-12-01-10405-p16',
  );
  assert.ok(pages);
  const lisnard = pages.results.find(({ id }) => id === 'lisnard');
  assert.deepEqual(
    [lisnard.aStatus, lisnard.b, lisnard.delta],
    ['non-teste', 22, null],
  );
});

test('Chronologie, publication après terrain et minuit de Paris hiver/été', () => {
  const period = { start: '2026-11-27', end: '2026-11-30' };
  assert.equal(
    temporalRelation({ start: '2026-11-30', end: '2026-11-30' }, period),
    'pendant',
  );
  assert.equal(
    temporalRelation({ start: '2026-12-01', end: '2026-12-01' }, period),
    'apres',
  );
  assert.equal(
    temporalRelation({ start: '2026-11-25', end: '2026-11-28' }, period),
    'chevauchement',
  );
  assert.equal(temporalRelation(null, period), 'inconnu');
  assert.equal(radarCutoff(new Date('2026-12-05T22:59:59Z')), '2026-12-04');
  assert.equal(radarCutoff(new Date('2026-12-05T23:00:00Z')), '2026-12-05');
  assert.equal(radarCutoff(new Date('2027-07-05T21:59:59Z')), '2027-07-04');
  assert.equal(radarCutoff(new Date('2027-07-05T22:00:00Z')), '2027-07-05');
  const wave = fixture('A', 'current', period.end, 10, {
    published: '2026-12-01',
    fieldworkStart: period.start,
  });
  assert.equal(recentTerrains([wave], period.end).length, 0);
  assert.equal(
    recentTerrains(
      [wave, { ...wave, id: 'deuxieme-configuration' }],
      '2026-12-01',
    ).length,
    1,
  );
});

test('Diff documentaire et nouvelle édition, absence de référence explicite', () => {
  const first = {
    measureId: 'm',
    number: 1,
    snapshot: {
      title: 'Avant',
      description: 'Texte',
      beneficiaries: 'Tous',
      sourceRefs: [{ sourceId: 'a' }],
    },
  };
  const second = {
    ...first,
    number: 2,
    kind: 'correction',
    snapshot: { ...first.snapshot, title: 'Après' },
  };
  assert.equal(versionFields(first, second).status, 'correction-editoriale');
  assert.equal(versionFields(second, first), null);
  const third = {
    ...second,
    number: 3,
    snapshot: { ...second.snapshot, beneficiaries: 'Une catégorie' },
  };
  assert.equal(versionFields(second, third).fields[0].key, 'beneficiaries');
  const previous = {
    surveys: [['s', 'a']],
    proposals: [['m', 'm-v1']],
    methodVersion: 'radar-v1',
  };
  const current = {
    surveys: [
      ['s', 'b'],
      ['t', 'a'],
    ],
    proposals: [['m', 'm-v2']],
    methodVersion: 'radar-v1',
  };
  assert.equal(editionChanges(null, current).newSurveys, null);
  assert.deepEqual(editionChanges(previous, current).newSurveys, ['t']);
  assert.deepEqual(editionChanges(previous, current).updatedSurveys, ['s']);
  assert.deepEqual(editionChanges(previous, current).revisedProposals, ['m']);
});

test('Arcom : cumuls compatibles, révision, univers des durées et données indisponibles', () => {
  const a = {
    start: '2027-01-04',
    end: '2027-01-10',
    scope: 'national',
    category: 'parole',
    seconds: 1000,
  };
  const b = { ...a, end: '2027-01-17', seconds: 1300 };
  assert.deepEqual(airtimeIncrement(a, b), {
    status: 'disponible',
    seconds: 300,
  });
  assert.equal(airtimeIncrement(a, { ...b, seconds: 900 }).status, 'revision');
  assert.equal(
    airtimeIncrement(a, { ...b, category: 'antenne' }).seconds,
    null,
  );
  assert.equal(airtimeShare([300, 1700], 2000, 0), 15);
  assert.equal(airtimeShare([300, null], 2000, 0), null);
  assert.equal(airtimeShare([300, 700], 2000, 0), null);
  assert.equal(airtimeShare([0], 0, 0), null);
});

test('Archives : une observation plus tardive ne répond pas à une demande antérieure', () => {
  const sha = 'a'.repeat(40);
  const row = {
    id: sha,
    sourceCommit: sha,
    asOf,
    methodVersion: 'radar-v1',
    publishedAt: null,
    observedAt: '2026-12-06T09:00:00.000Z',
    sha256: 'b'.repeat(64),
    counts: {
      surveys: 1,
      scenarios: 1,
      observations: 1,
      institutes: 1,
      proposals: 1,
    },
  };
  assert.equal(archivedAt([row], '2026-12-06T08:59:59.999Z'), null);
  assert.equal(archivedAt([row], row.observedAt).id, sha);
  assert.equal(archivedAt([], row.observedAt), null);
});

test('Une première observation publique conserve son empreinte et son instant lors d’un second build', () => {
  const sha = 'a'.repeat(40);
  const source = {
    version: 1,
    sourceCommit: sha,
    asOf,
    methodVersion: 'radar-v1',
    publishedAt: null,
    counts: {
      surveys: 0,
      scenarios: 0,
      observations: 0,
      institutes: 0,
      proposals: 0,
    },
    surveys: [],
    proposals: [],
  };
  const time = '2026-12-06T09:00:00.000Z';
  const next = '2026-12-06T10:00:00.000Z';
  const hash = 'b'.repeat(64);
  const first = verifiedEdition([], source, hash, time);
  assert.deepEqual(verifiedEdition(first, source, hash, next), first);
  assert.throws(
    () => verifiedEdition(first, source, 'c'.repeat(64), next),
    /Empreinte/,
  );
});

test('Une révision de série économique reste attachée à son édition et un retrait masque le contenu', () => {
  const firstSha = 'a'.repeat(40);
  const secondSha = 'b'.repeat(40);
  const publication = {
    version: 1,
    sourceCommit: firstSha,
    asOf: '2026-12-05',
    methodVersion: 'radar-v1',
    publishedAt: null,
    counts: {
      surveys: 0,
      scenarios: 0,
      observations: 0,
      institutes: 0,
      proposals: 0,
    },
    surveys: [],
    proposals: [],
    context: {
      candidacies: [],
      announced: [],
      economy: [
        {
          id: 'inflation',
          title: 'Inflation harmonisée',
          period: '2026-10',
          value: '3.2',
          flag: 'p',
          unit: '%',
          updatedAt: '2026-12-02T11:00:00+01:00',
          source: 'https://ec.europa.eu/eurostat/',
        },
      ],
    },
  };
  const before = verifiedEdition(
    [],
    publication,
    'c'.repeat(64),
    '2026-12-06T09:00:00.000Z',
  );
  const corrected = structuredClone(publication);
  corrected.sourceCommit = secondSha;
  corrected.asOf = '2026-12-09';
  corrected.context.economy[0].value = '3.1';
  corrected.context.economy[0].updatedAt = '2026-12-09T11:00:00+01:00';
  const after = verifiedEdition(
    before,
    corrected,
    'd'.repeat(64),
    '2026-12-10T09:00:00.000Z',
  );
  assert.equal(
    archivedAt(after, '2026-12-08T09:00:00.000Z').context.economy[0].value,
    '3.2',
  );
  assert.equal(after[0].context.economy[0].value, '3.1');
  const withdrawal = {
    id: firstSha,
    on: '2026-12-11',
    reason: 'Cas synthétique de retrait.',
  };
  const withdrawn = archiveRegister(after, [withdrawal]);
  assert.equal(withdrawn[1].context, undefined);
  assert.equal(withdrawn[1].withdrawal.on, withdrawal.on);
  assert.throws(
    () => archiveRegister(after, [withdrawal, withdrawal]),
    /dupliqué/,
  );
});

test('la frise concentre son échelle sur les dates choisies et respecte les jours communs', () => {
  const terrain = {
    start: '2026-11-27',
    end: '2026-11-30',
    published: '2026-12-01',
  };
  const last = chronologyFrame(terrain, { date: terrain.end });
  assert.equal(last.event, last.finish);
  assert.equal(last.relation, 'Dernier jour des entretiens');
  assert.equal(last.from, '2026-11-26');
  assert.equal(last.until, '2026-12-02');
  const sameDay = chronologyFrame(terrain, { date: terrain.published });
  assert.equal(sameDay.event, sameDay.publication);
  assert.equal(sameDay.relation, 'Jour de la publication');
  const earlier = chronologyFrame(terrain, { date: '2026-11-10' });
  assert.ok(earlier.event < earlier.begin);
  assert.equal(earlier.from, '2026-11-09');
  const later = chronologyFrame(terrain, { date: '2026-12-03' });
  assert.ok(later.event > later.publication);
  assert.equal(later.relation, 'Après la publication');
  assert.equal(chronologyFrame(terrain).event, null);
});

test('un titre de présentation ne change ni la configuration ni la preuve du périmètre', () => {
  const { observations } = analysedPolls(
    [fixture('Elabe', 'vague-libelle', '2026-12-03', 30)],
    asOf,
  );
  const [poll] = observations;
  const amended = {
    ...poll,
    radarTitle: 'Configuration avec le même périmètre',
  };
  const make = (row) => analysedPolls([row], asOf).series;
  assert.equal(scopeFingerprint(poll), scopeFingerprint(amended));
  assert.deepEqual(
    make(poll).map((row) => row.id),
    make(amended).map((row) => row.id),
  );
  assert.deepEqual(
    make(poll).map((row) => row.scopeId),
    make(amended).map((row) => row.scopeId),
  );
  assert.match(make(amended)[0].title, /Configuration avec le même périmètre$/);
  for (const edited of [
    {
      ...amended,
      question: { ...amended.question, base: 'Inscrits sans condition' },
    },
    {
      ...amended,
      question: { ...amended.question, wording: 'Autre question' },
    },
    { ...amended, scenario: 'Alliance différente' },
  ])
    assert.notEqual(scopeFingerprint(edited), scopeFingerprint(amended));
});

test('la lecture d’archive utilise la révision, la méthode et les données figées', () => {
  const entry = {
    sourceCommit: 'a'.repeat(40),
    methodVersion: 'radar-v1',
    asOf: '2026-12-03',
  };
  const frozen = {
    version: 1,
    ...entry,
    methodologyReviewedThrough: '2026-12-04',
    priorities: {
      survey: {
        institute: 'Institut fictif',
        commissioner: 'Commanditaire fictif',
        base: 'Ensemble des répondants',
        question: 'Quelles sont les priorités ?',
        optionsAllowed: 2,
        source: 'https://example.org/rapport.pdf#page=5',
        notice: 'https://example.org/notice.pdf#page=3',
        options: [
          { label: 'Sans réponse', percentage: 0 },
          { label: 'Non publié', percentage: null },
        ],
      },
    },
  };
  const preview = projectArchive(entry, frozen);
  assert.deepEqual(
    preview.priorities.options,
    frozen.priorities.survey.options,
  );
  assert.equal(preview.priorities.notice, frozen.priorities.survey.notice);
  assert.equal(preview.reviewedThrough, '2026-12-04');
  assert.throws(
    () => projectArchive(entry, { ...frozen, methodVersion: 'radar-v2' }),
    /figé/,
  );
  assert.throws(
    () => projectArchive(entry, { ...frozen, asOf: '2026-12-05' }),
    /figé/,
  );
  assert.throws(
    () => projectArchive(entry, { ...frozen, sourceCommit: 'b'.repeat(40) }),
    /figé/,
  );
});
