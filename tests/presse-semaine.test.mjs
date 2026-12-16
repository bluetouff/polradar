import test from 'node:test';
import assert from 'node:assert/strict';
import { digest } from '../src/lib/radar/polls.mjs';
import { lecturePresse } from '../src/lib/questions-suivies/lecture-presse.mjs';
import {
  fluxSemaines,
  lireSemaine,
  preparerSemaine,
} from '../src/lib/questions-suivies/semaine.mjs';
import citations from '../src/data/radar-citations-20261215.json' with { type: 'json' };

const sujet = {
  ref: 'ref',
  domaine: 'programme',
  question: 'Question ?',
  date: '2026-03-30',
  reponse: 'Une précision',
  limites: ['Date inconnue.'],
  methode: 'Textes datés',
};
const event = (id, date, data = {}) => ({
  id,
  date,
  ref: sujet.ref,
  nature: 'document',
  causes: ['declaration'],
  niveau: 'connaitre',
  etat: 'nuancer',
  avant: null,
  apres: 'Annonce',
  motif: 'Précision',
  pieces: [],
  ...data,
});
const semaine = (...evenements) =>
  preparerSemaine({
    version: 1,
    asOf: '2026-03-30',
    sujets: [sujet],
    evenements,
  });
test('Sept journées civiles, sans doublon avec une citation figée, même lors du changement d’heure', () => {
  const fin = event('fin', '2026-03-30');
  const debut = event('debut', '2026-03-24');
  const revue = semaine(
    fin,
    event('reference', '2026-03-30', { nature: 'edition' }),
    event('ancien', '2026-03-23'),
    debut,
  );
  assert.equal(revue.debut, '2026-03-24');
  assert.equal(revue.questions.length, 1);
  assert.deepEqual(
    revue.questions[0].reperes.map((e) => e.id),
    ['debut', 'fin'],
  );
  assert.equal(revue.questions[0].rubrique, 'engagements');
  assert.equal(revue.questions[0].reperes[0].empreinte, digest(debut));
  assert.throws(() => semaine(event('demain', '2026-03-31')));
  assert.throws(() => semaine(event('foo', '2026-02-29')));
  assert.throws(() => semaine(event('foo', '2026-03-29', { ref: 'inconnu' })));
  assert.throws(() => semaine(debut, debut));
});
test('Une révision dans la semaine reste visible après un second changement', () => {
  const picking = (params) =>
    semaine(event('a', '2026-03-25', params), event('b', '2026-03-26'))
      .questions[0].rubrique;
  assert.equal(picking({ causes: ['correction'] }), 'corrections');
  assert.equal(picking({ niveau: 'verifier' }), 'reprise');
  assert.equal(
    semaine(event('a', '2026-03-26', { etat: 'indeterminee' })).questions[0]
      .rubrique,
    'ouvertes',
  );
});
test('Gel des éditions, contrôle de lecture et protection du flux RSS', () => {
  const article = {
    ...semaine(event('a', '2026-03-29')),
    titre: '<article> & test',
    resume: '</description><x>\u0000',
  };
  const pin = digest(article);
  assert.throws(() => lireSemaine(article));
  assert.throws(() => lireSemaine({ ...article, resume: 'autre' }, pin));
  assert.equal(lireSemaine(article, pin).titre, article.titre);
  const rss = fluxSemaines([article], 'https://polradar.fr');
  assert.ok(rss.includes('&lt;article&gt; &amp; test'));
  assert.ok(
    rss.includes('https://polradar.fr/presse/semaine/2026-03-30/</guid>'),
  );
  assert.ok(
    !rss.includes('<x>') &&
      !rss.includes('\u0000') &&
      !rss.includes('<pubDate>'),
  );
});
test('Les figures respectent leur unité et les résultats sans vainqueur', () => {
  const rows = citations.map((c) =>
    lecturePresse(c.lecture).rows.map(([, v]) => v),
  );
  assert.deepEqual(rows, [
    [38, 4, 2, 0],
    [11, 67],
    [0, 0, 0, 55],
  ]);
  const deuxieme = structuredClone(citations[2].lecture);
  deuxieme.effectifs = {
    isoles: 0,
    incertains: 1,
    accords: 1,
    desaccords: 1,
    mesures: 9,
  };
  deuxieme.groupes.length = 3;
  deuxieme.verdict = 'contredit';
  assert.deepEqual(
    lecturePresse(deuxieme).rows.map(([, v]) => v),
    [1, 1, 1, 0],
  );
  deuxieme.effectifs.accords = 2;
  assert.throws(() => lecturePresse(deuxieme));
  const progression = structuredClone(citations[1].lecture);
  progression.effectifs.horsSerie = progression.effectifs.mesures;
  assert.throws(() => lecturePresse(progression));
  progression.paires = [];
  Object.assign(progression.effectifs, { paires: 0, hausses: 0 });
  assert.equal(lecturePresse(progression).note[0], 'Aucune paire comparable.');
  assert.throws(() => lecturePresse({ ...progression, methode: 'autre' }));
});
