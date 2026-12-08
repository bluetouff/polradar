import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import polls from '../src/data/polls.json' with { type: 'json' };
import protocols from '../src/data/radar-protocols.json' with { type: 'json' };
import { analysedPolls, scenarioPairs } from '../src/lib/radar/polls.mjs';
import {
  pairNoiseThreshold,
  presentSurveys,
  selectFeaturedPair,
} from '../src/lib/radar/presentation.mjs';

const asOf = '2026-12-08';
const reviewed = '2026-12-09';
const { observations } = analysedPolls(polls, asOf, reviewed);
const pairs = scenarioPairs(observations, protocols, asOf, reviewed);
const surveys = presentSurveys(observations, pairs, protocols, reviewed);

test('Ifop : six paires à partir de la liste la plus large et accès aux autres', () => {
  const survey = surveys.find(({ id }) => id === 'ifop-2026-11-27');
  assert.equal(survey.firstRoundCount, 7);
  assert.equal(survey.firstRoundPairs.length, 21);
  assert.equal(survey.referenceId, 'ifop-2026-12-01-10405-p9');
  assert.equal(survey.referencePairs.length, 6);
  assert.ok(
    survey.referencePairs.every(
      ({ aId, bId }) =>
        aId === survey.referenceId || bId === survey.referenceId,
    ),
  );
  assert.equal(survey.duels.length, 6);
  assert.ok(survey.duels.every(({ rows }) => rows.length === 2));
});

test('Les duels sont des observations distinctes avec leur effectif et leurs deux candidats', () => {
  const survey = surveys.find(({ id }) => id === 'opinionway-cnews-2026-11-25');
  assert.deepEqual(survey.firstRoundPairs, []);
  assert.equal(survey.referenceId, null);
  assert.deepEqual(
    survey.duels.map(({ usefulSample }) => usefulSample),
    [482, 460, 513, 451],
  );
  assert.ok(
    survey.duels.every(
      ({ rows }) => rows.length === 2 && rows.some(({ id }) => id === 'lepen'),
    ),
  );
  assert.deepEqual(
    presentSurveys(
      observations.toReversed(),
      pairs.toReversed(),
      protocols.toReversed(),
      reviewed,
    ),
    surveys,
  );
});

test('La paire mise en avant maximise les écarts exacts dans les terrains récents', () => {
  const firstRound = surveys.flatMap(({ firstRoundPairs }) => firstRoundPairs);
  const featured = selectFeaturedPair(firstRound, asOf);
  const harris = firstRound.find(
    ({ surveyId }) => surveyId === 'harris-2026-12-02',
  );
  const absSum = ({ results }) =>
    results.reduce(
      (sum, { delta }) => sum + Math.round(Math.abs(delta ?? 0) * 100),
      0,
    );
  assert.ok(featured);
  assert.ok(harris);
  assert.ok(absSum(featured) > absSum(harris));
  assert.equal(
    selectFeaturedPair(firstRound.toReversed(), asOf)?.id,
    featured.id,
  );
});

test('Les résultats indisponibles n’augmentent pas le score et les égalités sont stables', () => {
  const fixture = (id, end, deltas) => ({
    id,
    end,
    surveyId: 'attention',
    aNumber: 1,
    bNumber: 2,
    results: deltas.map((delta) => ({ delta })),
  });
  const a = fixture('a', '2026-12-06', [0.1, 0.2, null]);
  const b = fixture('b', '2026-12-06', [0.3, 0, null]);
  const c = fixture('c', '2026-12-06', [80, null]);
  const old = fixture('old', '2026-11-22', [50, 50]);
  const future = fixture('future', '2026-12-09', [100, 100]);
  assert.equal(selectFeaturedPair([b, old, c, a, future], asOf)?.id, a.id);
  assert.equal(selectFeaturedPair([c, future, old], asOf)?.id, old.id);
  assert.equal(selectFeaturedPair([c, future], asOf), undefined);
});

test('Le repère d’incertitude utilise la plus petite base utile documentée', () => {
  assert.equal(pairNoiseThreshold(1000, 1000)?.toFixed(1), '3.1');
  assert.equal(pairNoiseThreshold(451, 513)?.toFixed(1), '4.6');
  assert.equal(pairNoiseThreshold(513, 451), pairNoiseThreshold(451, 513));
  assert.equal(pairNoiseThreshold(1000, null), null);
  assert.equal(pairNoiseThreshold(1000, 0), null);
});
