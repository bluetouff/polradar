import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { checkPollPublication } from '../src/lib/poll-publication.mjs';
const window = {
  debut: '2030-05-03T22:00:00Z',
  fin: '2030-05-05T18:00:00Z',
  source: 'https://www.legifrance.gouv.fr/jorf/texte-de-recette',
};
const at = (value, rule = window) =>
  checkPollPublication(new Date(value), { version: 1, fenetres: [rule] });
test('La fenêtre suit la veille à minuit heure de Paris et la clôture effective, bornes comprises puis exclues', () => {
  at('2030-05-03T21:59:59Z');
  assert.throws(() => at(window.debut), /suspendue/);
  assert.throws(() => at('2030-05-05T17:59:59Z'), /suspendue/);
  at(window.fin);
});
test('Un calendrier vide préserve la publication, toute fenêtre invalide est rejetée', () => {
  checkPollPublication(new Date(), { version: 1, fenetres: [] });
  for (const changed of [
    { source: 'https://example.org/tour' },
    { debut: '2030-02-31T12:00:00Z' },
    { fin: window.debut },
    { source: 'https://www.legifrance.gouv.fr/' },
    { fin: '05/05/2030' },
  ])
    assert.throws(() => at('2030-01-01T00:00:00Z', { ...window, ...changed }));
});

test('Un travail qui franchit l’ouverture du gel ne démarre pas ses sorties', () => {
  const rules = { version: 1, fenetres: [window] };
  const sinks = [];
  function run(now, maximumMinutes) {
    checkPollPublication(new Date(now), rules, maximumMinutes + 1);
    sinks.push(
      'journal',
      'résumé',
      'artefact-revue',
      'artefact-validé',
      'release',
    );
  }
  assert.throws(() => run('2030-05-03T21:44:00Z', 15), /suspendue/);
  assert.throws(() => run('2030-05-03T21:59:59Z', 5), /suspendue/);
  assert.throws(() => run(window.debut, 40), /suspendue/);
  assert.throws(() => run('2030-05-05T17:59:59Z', 2), /suspendue/);
  assert.deepEqual(sinks, []);
  run('2030-05-03T21:43:59Z', 15);
  run(window.fin, 2);
  assert.equal(sinks.length, 10);
});

test('La CI borne chaque job qui produit des données et garde la revue conditionnelle', () => {
  for (const [file, names] of Object.entries({
    site: ['validate', 'publish'],
    watch: ['watch', 'refresh', 'update'],
    editorial: ['collect', 'publish'],
    services: ['build', 'publish'],
  })) {
    const yaml = readFileSync(
      new URL('../.github/workflows/' + file + '.yml', import.meta.url),
      'utf8',
    );
    for (const name of names) {
      const body = yaml
        .split('\n  ' + name + ':\n')[1]
        .split(/^  [a-z]+:\n/m)[0];
      const jobLimit = body.match(/^    timeout-minutes: (\d+)/m)?.[1];
      assert.ok(jobLimit, file + '/' + name);
      const gate = body.indexOf(
        'node scripts/check-poll-publication.mjs ' + jobLimit,
      );
      assert.ok(gate >= 0, file + '/' + name);
      for (const current of body.matchAll(
        /uses: actions\/(?:upload-artifact|cache\/save)|GITHUB_STEP_SUMMARY|gh release create|push-published-data\.sh/g,
      ))
        assert.ok(current.index > gate, current[0]);
      assert.ok(!body.includes('always()'), file + '/' + name);
      if (body.includes('gh release create'))
        assert.match(
          body,
          /node \.\.\/scripts\/check-poll-publication\.mjs 2\n +gh release create/,
        );
    }
  }
  const watch = readFileSync(
    new URL('../.github/workflows/watch.yml', import.meta.url),
    'utf8',
  );
  assert.match(
    watch,
    /if: .*?!cancelled\(\).*?steps\.poll-gate\.outcome == 'success'[^\n]*\n +with:\n +name: daily-data-review/,
  );
});

test('Les deux tours annoncés gèlent les livraisons à minuit à Paris, jusqu’à une reprise documentée', async () => {
  const { default: calendar } = await import(
    '../src/data/fenetres-sondages.json',
    { with: { type: 'json' } }
  );
  const first = calendar.fenetres[0];
  const second = calendar.fenetres[1];
  checkPollPublication(new Date('2027-04-16T21:59:59Z'), calendar);
  assert.throws(
    () => checkPollPublication(new Date(first.debut), calendar),
    /suspendue/,
  );
  assert.throws(
    () => checkPollPublication(new Date('2027-04-24T20:20:00Z'), calendar),
    /suspendue/,
  );
  const resumed = {
    ...calendar,
    reprises: [
      { id: first.id, apres: '2027-04-19T01:00:00Z', source: first.source },
    ],
  };
  assert.throws(
    () => checkPollPublication(new Date('2027-04-19T00:59:59Z'), resumed),
    /suspendue/,
  );
  checkPollPublication(new Date('2027-04-19T01:00:00Z'), resumed);
  checkPollPublication(new Date('2027-04-30T21:59:59Z'), resumed);
  assert.throws(
    () => checkPollPublication(new Date(second.debut), resumed),
    /suspendue/,
  );
});
