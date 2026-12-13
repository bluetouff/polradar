import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import {
  analyserPhrase,
  lireSelection,
  lienAffirmation,
  verifierAffirmation,
} from '../src/lib/radar/affirmations.mjs';
import {
  adresse,
  constituerDossier,
  scellerDossier,
  tableauDossier,
} from '../src/lib/radar/dossier-data.mjs';
import { combined, rankedResults } from '../src/lib/radar/exploration.mjs';

const people = [
  { id: 'a', name: 'Éva Dupont' },
  { id: 'b', name: 'Léo Le Petit' },
  { id: 'c', name: 'Jules Martin' },
  { id: combined, name: 'Groupe de test' },
];
const edition = 'e'.repeat(40);
const claim = {
  candidat: 'a',
  adversaire: 'b',
  frequence: 'toujours',
  jours: 30,
};
const rank = { candidat: 'a', frequence: 'toujours', jours: 30 };
const row = (id, score, other = {}) => ({
  id,
  survey: 's',
  institute: 'A',
  round: 'premier',
  start: '2026-12-10',
  end: '2026-12-11',
  published: '2026-12-12',
  results: rankedResults(
    score.map((n, i) => ({
      id: people[i].id,
      ...(typeof n === 'number' ? { percentage: n } : n),
    })),
    'premier',
  ),
  ...other,
});
const positive = row('b', [17, 15, 12]),
  negative = row('a', [14, 20, 19]),
  tie = row('c', [12, 12, 20]),
  unknown = row('u', [{ below: 1 }, 2, 3]);
function read(rows, selection = claim) {
  return verifierAffirmation(
    { people, sourceCommit: edition, asOf: '2026-12-12', rows },
    selection,
  );
}
test('Les écarts extrêmes citent la liste exacte, même en cas d’égalité ou de score inconnu', () => {
  const { ecarts } = read([
    positive,
    negative,
    tie,
    unknown,
    row('d', [18, 16, 8]),
  ]).resume;
  assert.equal(ecarts.connus, 4);
  assert.equal(ecarts.egalites, 1);
  assert.deepEqual([ecarts.minimum.id, ecarts.minimum.points], ['a', -6]);
  assert.deepEqual([ecarts.maximum.id, ecarts.maximum.points], ['b', 2]);
  assert.deepEqual(read([unknown]).resume.ecarts, {
    connus: 0,
    egalites: 0,
    minimum: null,
    maximum: null,
  });
  assert.equal(read([positive], rank).resume.ecarts, undefined);
});
test('Une question complète produit uniquement des critères canoniques', () => {
  for (const phrase of [
    'Est-ce que Dupont est systématiquement devant Le Petit ?',
    'Éva Dupont est-elle toujours devant Léo Le Petit sur les 30 derniers jours ?',
    'Dupont toujours devant Le Petit ?',
  ])
    assert.deepEqual(analyserPhrase(phrase, people), claim);
  assert.deepEqual(
    analyserPhrase(
      'Dupont est-elle qualifiée dans toutes les hypothèses récentes ?',
      people,
    ),
    rank,
  );
  assert.deepEqual(
    analyserPhrase('Dupont est dans les deux premiers ?', people),
    { ...rank, frequence: 'constat' },
  );
  assert.deepEqual(
    analyserPhrase(
      'Dupont n’est jamais devant Le Petit ces 7 derniers jours.',
      people,
    ),
    { ...claim, frequence: 'jamais', jours: 7 },
  );
  assert.deepEqual(
    analyserPhrase(
      'Dupont est-elle au moins une fois devant Le Petit depuis 90 jours ?',
      people,
    ),
    { ...claim, frequence: 'parfois', jours: 90 },
  );
});
test('Nier, ajouter un institut ou une période hors contrat ne peut pas produire un faux résultat', () => {
  for (const text of [
    'Dupont n’est pas toujours devant Le Petit',
    'Dupont est parfois devant Le Petit chez Ifop',
    'Dupont est devant Le Petit dans 7 jours',
    'Dupont est devant Le Petit sur 14 jours',
    'Dupont est devant Dupont',
    'Dupont est devant Le Petit ou Martin',
    'Dupont est toujours devant Le Petit et progresse',
    'Dupont est devant Le Petit à Paris',
    'Dupont ne figure pas parmi les deux premiers',
    'Groupe de test est toujours dans les deux premiers',
    '<img onerror=alert()>',
    'a'.repeat(10000),
  ])
    assert.equal(analyserPhrase(text, people), null, text);
  assert.equal(
    analyserPhrase('Dupont est toujours devant Martin', [
      ...people,
      { name: 'Lise Dupont', id: 'd' },
    ]),
    null,
  );
});
test('Le lien reconnaît les candidats et refuse doublons, groupes, paramètres non gérés et autres éditions', () => {
  const hash = lienAffirmation({ ...claim, edition }).split('#')[1];
  assert.deepEqual(lireSelection(hash, people), { ...claim, edition });
  for (const value of [
    hash + '&jours=30',
    hash + '&institut=A',
    'candidat=a&adversaire=a',
    'candidat=a&jours=030',
    'candidat=' + combined,
    'candidat=a&frequence=constructor',
    'candidat=a&edition=xyz',
    'candidat=b&adversaire=',
    'candidat=__proto__',
  ])
    assert.equal(lireSelection(value, people), null, value);
  assert.throws(
    () => read([positive], { ...claim, edition: 'd'.repeat(40) }),
    /édition/,
  );
});
test('L’observation, l’affirmation universelle et l’existence ont des verdicts distincts', () => {
  for (const selection of [claim, rank]) {
    for (const [frequence, verdict] of Object.entries({
      constat: 'partiel',
      toujours: 'contredit',
      jamais: 'contredit',
      parfois: 'verifie',
    })) {
      const r = read([positive, negative, unknown], {
        ...selection,
        frequence,
      });
      assert.equal(r.resume.verdict, verdict);
      assert.deepEqual(
        [r.resume.oui, r.resume.non, r.resume.indetermines, r.resume.enquetes],
        [1, 1, 1, 1],
      );
    }
    assert.equal(
      read([positive, unknown], selection).resume.verdict,
      'indetermine',
    );
    assert.equal(
      read([], { ...selection, frequence: 'jamais' }).resume.verdict,
      'indetermine',
    );
    assert.equal(
      read([negative], { ...selection, frequence: 'jamais' }).resume.verdict,
      'verifie',
    );
    assert.equal(read([positive], selection).resume.verdict, 'verifie');
  }
});
test('Une égalité ne donne pas une avance et peut empêcher de trancher la qualification', () => {
  assert.equal(read([tie]).resume.verdict, 'contredit');
  assert.equal(read([tie], rank).resume.verdict, 'indetermine');
  assert.equal(read([unknown]).resultats[0].ecart, null);
  assert.equal(read([row('e', [0, 0, 10])]).resultats[0].ecart, 0);
});
test('Bornes de publication et de terrain, absence hors dénominateur, ordre total et enquêtes distinctes', () => {
  const start = row('start', [15, 14, 30], {
    start: '2026-11-12',
    end: '2026-11-13',
    survey: 's2',
  });
  const r = read([
    positive,
    negative,
    start,
    row('future', [14, 26, 30], { published: '2026-12-13' }),
    row('late', [14, 2], { end: '2026-12-13' }),
    row('early', [19, 22, 10], { end: '2026-11-12' }),
    row('absent', [1]),
    row('second', [15, 19], { round: 'second' }),
  ]);
  assert.equal(r.total, 3);
  assert.equal(r.resume.enquetes, 2);
  assert.deepEqual(
    r.resultats.map((r) => r.id),
    ['a', 'b', 'start'],
  );
  assert.deepEqual(r.excluded, ['absent']);
});
test('Empreinte reproductible, édition ancrée, CSV protégé contre les formules et URL non fiables refusées', async () => {
  const input = {
    titre: '@exemple',
    conclusion: 'Contrôle.',
    methode: 'affirmation-v1',
    edition,
    date: '2026-12-12',
    debut: '2026-11-13',
    url: lienAffirmation(claim),
    observations: [
      {
        id: 'a',
        source: 'javascript:void(0)',
        question: ' =1+1',
        base: 'a;"b"',
      },
    ],
    limites: ['Restriction'],
    analyse: {},
    outil: { mode: 'affirmation' },
  };
  for (const value of [
    'javascript:1',
    'data:text/html,test',
    'http://x.test',
    'https://personne@x.test',
  ])
    assert.equal(adresse(value), null);
  for (const url of [
    '//example.org/radar/',
    '/hors-radar/',
    '/radar/verifier/?q=perso',
  ])
    assert.throws(() => constituerDossier({ ...input, url }));
  const d = await scellerDossier(constituerDossier(input));
  assert.equal(
    d.empreinte,
    createHash('sha256').update(JSON.stringify(d.donnees)).digest('hex'),
  );
  assert.equal(d.donnees.mcp.arguments.expectedRevision, edition);
  assert.ok(d.donnees.url.endsWith('&edition=' + edition));
  assert.equal(d.donnees.observations[0].source, null);
  const csv = tableauDossier(d);
  assert.ok(
    csv.includes('"\' =1+1"') &&
      csv.includes('"\'@exemple"') &&
      csv.includes('"a;""b"""'),
  );
});
