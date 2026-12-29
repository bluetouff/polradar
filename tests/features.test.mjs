import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  validateDataset,
  validateFeatures,
  metricSchema,
  measureSchema,
  measureSnapshotSchema,
  amountSchema,
  civilDateInParis,
} from '../src/lib/schema.mjs';
import {
  pollSeries,
  pollSignature,
  pollScoreLabel,
  chartGeometry,
  metricGroups,
  measureSearchText,
  filterEntries,
  exportCsv,
  csvValue,
  snapshotChanges,
  lineDiff,
  safePreferences,
} from '../src/lib/features.mjs';
import { immutableHistoryErrors } from '../src/lib/history.mjs';
import { comparableMetricGroups } from '../src/lib/comparable-metrics.mjs';
import {
  buildCompactSearch,
  packSearchCatalogue,
  readCompactSearch,
  unpackSearchCatalogue,
} from '../src/lib/search-inverted.mjs';

test('la recherche locale retrouve une mesure au moyen de son sigle ou de sa formulation usuelle', () => {
  for (const [title, q] of [
    ['Supprimer le veto à l’ONU', 'veto Nations unies'],
    ['Supprimer les obligations vaccinales', 'vaccination obligatoire'],
    ['Pondérer les avis citoyens', 'pondération des avis'],
    ['Renforcer les TER', 'transport ferroviaire'],
    ['Supprimer les droits de succession', 'imposition des successions'],
    ['Le calcul de l’assiette', 'calculer assiette'],
    ['Ligne de CSG sur une feuille de paye', 'CSG fiche de paie'],
    [
      'Faire venir des médecins dans les déserts médicaux',
      'Comment trouver un médecin dans un désert médical ?',
    ],
  ]) {
    const entry = { title, text: '', scope: 'campagne' };
    assert.deepEqual(filterEntries([entry], { q }), [entry], q);
  }
});

test('une question commune passe avant une proposition isolée sans masquer une recherche nominative', () => {
  const question = {
    type: 'question',
    title: 'À quel âge partir à la retraite ?',
    text: '',
  };
  const measure = {
    type: 'mesure',
    title: 'Baisser l’âge de la retraite',
    text: 'Florian Philippot',
  };
  assert.deepEqual(filterEntries([measure, question], { q: 'âge retraite' }), [
    question,
    measure,
  ]);
  assert.deepEqual(
    filterEntries([measure, question], { q: 'Philippot âge retraite' }),
    [measure],
  );
});

const original = Object.fromEntries(
  [
    'candidates',
    'themes',
    'sources',
    'engagements',
    'events',
    'polls',
    'budget',
    'meta',
    'measures',
    'versions',
    'watch',
  ].map((name) => [
    name,
    JSON.parse(
      readFileSync(
        new URL(`../src/data/${name}.json`, import.meta.url),
        'utf8',
      ),
    ),
  ]),
);
const mutate = (change, validate = validateFeatures) => {
  const data = structuredClone(original);
  change(data);
  return validate(data);
};

test('les dates civiles suivent Paris aux changements de jour et de saison', () => {
  assert.equal(
    civilDateInParis(new Date('2026-11-16T23:30:00Z')),
    '2026-11-17',
  );
  assert.equal(
    civilDateInParis(new Date('2026-07-01T22:30:00Z')),
    '2026-07-02',
  );
  assert.deepEqual(
    mutate((data) => {
      const [measure] = data.measures;
      const version = data.versions.find(
        ({ measureId, number }) => measureId === measure.id && number === 1,
      );
      const checked = '2026-11-17';
      const snapshot = { ...version.snapshot, checked };
      data.measures = [{ ...measure, ...snapshot, revision: 1 }];
      data.versions = [
        {
          ...version,
          snapshot,
          observedOn: checked,
          recordedAt: '2026-11-16T23:30:00Z',
        },
      ];
    }),
    [],
  );
});
test('la mesure sur le nombre d’élèves par classe garde le même périmètre dans le dossier et la version actuelle', () => {
  const measure = original.measures.find(
    ({ id }) => id === 'melenchon-education-2',
  );
  const folder = original.engagements.find(({ id }) => id === measure.parentId);
  const version = original.versions.find(
    ({ measureId, number }) =>
      measureId === measure.id && number === measure.revision,
  );
  assert.match(measure.title, /nombre d’élèves par classe/);
  assert.match(measure.description, /maternelle et dans les réseaux/);
  assert.equal(version.snapshot.title, measure.title);
  assert.ok(folder.bullets.includes(measure.title + '.'));
  assert.ok(
    measure.sourceRefs.some(({ fragment }) =>
      decodeURIComponent(fragment ?? '').includes('effectifs par classe'),
    ),
  );
  const entry = {
    title: measure.title,
    text: measureSearchText(measure, 'Jean-Luc Mélenchon', 'Éducation'),
    scope: measure.scope,
  };
  assert.deepEqual(
    filterEntries([entry], { q: 'réduire les effectifs par classe' }),
    [entry],
  );
});
test('mesures, versions et relevés sont cohérents avec le corpus', () => {
  assert.deepEqual(validateFeatures(original), []);
  const rows = original.measures.filter(
    (row) => row.candidate === 'melenchon' && row.theme === 'retraites',
  );
  assert.ok(rows.length > 1);
  assert.equal(new Set(rows.map((row) => row.id)).size, rows.length);
  assert.ok(rows.every((row) => row.sourceRefs.length));
});
test('une modification courante doit correspondre à une nouvelle version complète', () => {
  assert.ok(
    mutate((data) => {
      data.measures[0].beneficiaries = 'Texte modifié sans version';
    }).some((error) => error.includes('courante incohérente')),
  );
  assert.ok(
    mutate((data) => {
      data.versions = data.versions.filter(
        (version) => version.id !== data.versions[0].id,
      );
    }).some((error) => error.includes('séquence')),
  );
  assert.ok(
    mutate((data) => {
      data.versions[0].snapshot.sourceRefs[0].sourceId = 'introuvable';
    }).some((error) => error.includes('source inconnue')),
  );
});
test('les dates, parents et catégories de versions sont contrôlés', () => {
  assert.ok(
    mutate((data) => {
      data.measures[0].parentId = data.engagements.find(
        (row) => row.candidate !== data.measures[0].candidate,
      ).id;
    }).some((error) => error.includes('parent')),
  );
  assert.ok(
    mutate((data) => {
      data.versions[0].recordedAt = '2099-01-01T12:00:00Z';
    }).some((error) => error.includes('horodatage')),
  );
  assert.ok(
    mutate((data) => {
      data.versions[0].kind = 'programme';
    }).some((error) => error.includes('première version')),
  );
  assert.ok(
    mutate((data) => {
      data.watch[0].checkedAt = '2099-01-01T12:00:00Z';
    }).some((error) => error.includes('veille future')),
  );
});
test('les champs inconnus restent distincts des valeurs numériques', () => {
  assert.ok(
    original.measures.some(
      (row) => row.beneficiaries === null && row.financing === null,
    ),
  );
  const metric = original.measures.find((row) => row.metrics.length).metrics[0];
  for (const value of [null, NaN, Infinity, -Infinity])
    assert.equal(metricSchema.safeParse({ ...metric, value }).success, false);
  const amount = original.measures.find((row) => row.amounts.length).amounts[0];
  for (const period of ['jour', 'cinq ans', ''])
    assert.equal(amountSchema.safeParse({ ...amount, period }).success, false);
});

test('les métadonnées des fiches et versions ne peuvent disparaître silencieusement', () => {
  const snapshot = original.versions[0].snapshot;
  assert.equal(
    measureSchema.safeParse({
      ...original.measures[0],
      financng: 'Fonds public',
    }).success,
    false,
  );
  assert.equal(
    measureSnapshotSchema.safeParse({ ...snapshot, deadLine: '2034' }).success,
    false,
  );
  const source = snapshot.sourceRefs[0];
  for (const bad of [
    { field: ['timing'] },
    { fields: ['unknown'] },
    { fields: ['timing', 'timing'] },
  ]) {
    assert.equal(
      measureSnapshotSchema.safeParse({
        ...snapshot,
        sourceRefs: [{ ...source, ...bad }],
      }).success,
      false,
    );
  }
  assert.ok(
    mutate((data) => {
      const current = data.versions[0].snapshot;
      current.timing = null;
      current.sourceRefs[0].fields = ['timing'];
    }).some((msg) => msg.includes('champ vide')),
  );
  assert.ok(
    mutate((data) => {
      const current = data.versions[0].snapshot;
      const other = data.sources.find(
        (s) => !current.sourceRefs.some((r) => s.id === r.sourceId),
      );
      current.metrics = [
        {
          key: 'duree',
          label: 'Durée',
          value: 1,
          unit: 'an',
          sourceId: other.id,
        },
      ];
    }).some((msg) => msg.includes('absente des références')),
  );
});
test('l’historique accepte seulement l’ajout de versions', () => {
  const previous = original.versions.slice(0, 2),
    same = structuredClone(previous);
  assert.deepEqual(
    immutableHistoryErrors(previous, [...same, { id: 'nouvelle-version' }]),
    [],
  );
  same[0].summary = 'Réécriture';
  assert.ok(
    immutableHistoryErrors(previous, same).some((error) =>
      error.includes('réécrite'),
    ),
  );
  assert.ok(
    immutableHistoryErrors(previous, previous.slice(1)).some((error) =>
      error.includes('supprimée'),
    ),
  );
  const reordered = previous.map(({ id, ...row }) => ({ ...row, id }));
  assert.deepEqual(immutableHistoryErrors(previous, reordered), []);
});
test('le diff conserve chaque ligne et borne le calcul quadratique', () => {
  assert.deepEqual(lineDiff('a\nb', 'a\nc'), [
    { kind: 'equal', text: 'a' },
    { kind: 'added', text: 'c' },
    { kind: 'removed', text: 'b' },
  ]);
  const before = Array.from({ length: 600 }, (_, i) => `avant ${i}`).join('\n'),
    after = Array.from({ length: 600 }, (_, i) => `après ${i}`).join('\n');
  const diff = lineDiff(before, after);
  assert.equal(diff.length, 1200);
  assert.equal(
    diff
      .filter((row) => row.kind === 'removed')
      .map((row) => row.text)
      .join('\n'),
    before,
  );
  const a = original.versions[0].snapshot,
    b = { ...a, beneficiaries: 'Bénéficiaires précisés' };
  assert.deepEqual(
    snapshotChanges(a, b).map((row) => row.key),
    ['beneficiaries'],
  );
});
test('les sondages restent séparés par institut, tour, méthode et candidatures', () => {
  const rows = pollSeries(original.polls);
  assert.equal(rows.flat().length, original.polls.length);
  assert.ok(rows.some((group) => group.length >= 3));
  assert.ok(
    rows.every((group) =>
      group.every((poll) => pollSignature(poll) === pollSignature(group[0])),
    ),
  );
  assert.ok(new Set(original.polls.map((poll) => poll.institute)).size >= 7);
  const poll = original.polls[0];
  for (const update of [
    { institute: 'Autre institut' },
    { round: 'second' },
    { questionKey: 'autre-question' },
    { method: 'Autre méthode' },
    { population: 'Autre population' },
    { results: poll.results.slice(1) },
  ]) {
    const other = { ...poll, ...update };
    assert.notEqual(pollSignature(poll), pollSignature(other));
    assert.throws(
      () => chartGeometry([poll, other], [poll.results[0].id]),
      /incompatibles/,
    );
  }
  assert.equal(
    pollSignature(poll),
    pollSignature({ ...poll, results: [...poll.results].reverse() }),
  );
});
test('le graphique respecte les écarts de dates et conserve un axe à zéro', () => {
  const rows = pollSeries(original.polls).find((group) => group.length >= 3),
    id = rows[0].results[0].id;
  for (const width of [260, 320, 760]) {
    const geometry = chartGeometry(rows, [id], width),
      points = geometry.lines[0].points;
    assert.equal(geometry.ticks[0].value, 0);
    assert.equal(points[0].x, geometry.left);
    assert.equal(points.at(-1).x, geometry.right);
    const dates = rows.map((row) => Date.parse(row.fieldworkEnd));
    assert.ok(
      Math.abs(
        (points[1].x - points[0].x) / (points[2].x - points[0].x) -
          (dates[1] - dates[0]) / (dates[2] - dates[0]),
      ) < 1e-9,
    );
    assert.ok(points.every((point) => point.y >= 48 && point.y <= 258));
    assert.equal(geometry.dates.length, width < 580 ? 2 : 3);
  }
  const one = chartGeometry([rows[0]], [id], 320);
  assert.equal(one.lines[0].points.length, 1);
  assert.equal(one.lines[0].points[0].x, (one.left + one.right) / 2);
});
test('une valeur absente interrompt le tracé sans placer de point à zéro', () => {
  const rows = structuredClone(
    pollSeries(original.polls).find((group) => group.length >= 3),
  ).slice(0, 3);
  const score = rows[1].results[0];
  score.percentage = null;
  const [line] = chartGeometry(rows, [score.id]).lines;
  assert.deepEqual(
    line.points.map((point) => point.index),
    [0, 2],
  );
  assert.equal(line.path.match(/M/g).length, 2);
  assert.ok(!line.path.includes('L'));
});
test('les notices Ifop et YouGov conservent les bases et les scores publiés', () => {
  const yougov = original.polls.filter(
    (row) => row.noticeSource === 'notice-commission-10382',
  );
  const ifop = original.polls.filter(
    (row) => row.noticeSource === 'notice-commission-10384' && !row.noticeRole,
  );
  assert.equal(yougov.length, 10);
  assert.equal(ifop.length, 5);
  const wide = yougov.find((row) => row.noticePage === 24);
  assert.equal(wide.usefulSample, 722);
  assert.equal(
    wide.results.reduce((sum, row) => sum + row.percentage, 0),
    102,
  );
  assert.equal(wide.results.find((row) => row.id === 'lepen').percentage, 32);
  const first = ifop.find((row) => row.noticePage === 9);
  assert.equal(first.usefulSample, 1078);
  assert.equal(
    first.results.find((row) => row.id === 'arthaud').percentage,
    null,
  );
  assert.equal(first.results.find((row) => row.id === 'riner').percentage, 4);
});
test('une borne de sondage reste distincte d’un score et d’un résultat absent', () => {
  const poll = original.polls.find(
    (p) => p.id === 'opinionway-2026-11-12-10371-p13',
  );
  const result = poll.results.find((r) => r.id === 'bouamrane');
  assert.equal(result.percentage, null);
  assert.equal(pollScoreLabel(result), 'Moins de 1 %');
  assert.equal(pollScoreLabel({ percentage: null }), 'Non publié');
  assert.equal(pollScoreLabel({ percentage: 0 }), '0 %');
  assert.deepEqual(chartGeometry([poll], [result.id]).lines, []);
  const mutated = structuredClone(original);
  mutated.polls
    .find((p) => p.id === poll.id)
    .results.find((r) => r.id === result.id).percentage = 0;
  assert.ok(validateDataset(mutated).length);
});

test('résultats dupliqués, totaux incomplets et dénominateurs impossibles sont refusés', () => {
  assert.ok(
    mutate((data) => {
      data.polls[0].results[1].id = data.polls[0].results[0].id;
    }, validateDataset).some((error) => error.includes('dupliqué')),
  );
  assert.ok(
    mutate((data) => {
      data.polls[0].results[0].percentage = 0;
    }, validateDataset).some((error) => error.includes('incompatibles')),
  );
  assert.ok(
    mutate((data) => {
      data.polls[0].registeredSample = data.polls[0].sampleSize + 1;
    }, validateDataset).some((error) => error.includes('inscrits')),
  );
  assert.ok(
    mutate((data) => {
      data.polls[0].margin.min = data.polls[0].margin.max + 1;
    }, validateDataset).some((error) => error.includes('incertitude')),
  );
  assert.deepEqual(
    mutate((data) => {
      data.polls[0].usefulSample = null;
    }, validateDataset),
    [],
  );
});
test('un discours et un programme du même dossier ne créent pas un comparatif à eux seuls', () => {
  const rows = original.measures.filter(({ id }) =>
    [
      'lisnard-securite-majorite-penale',
      'lisnard-lyon-majorite-penale-seize-ans',
    ].includes(id),
  );
  assert.equal(rows.length, 2);
  assert.deepEqual(
    rows.map((row) => row.metrics[0].value),
    [16, 16],
  );
  assert.deepEqual(metricGroups(rows, original.candidates), []);
});

test('les paramètres comparés partagent une unité et excluent les archives', () => {
  const rows = original.measures.filter((row) => row.theme === 'retraites');
  const groups = metricGroups(rows, original.candidates);
  assert.ok(
    groups.some(
      (group) =>
        group.key === 'age-depart' &&
        group.values.length === 7 &&
        group.unit === 'ans',
    ),
  );
  const one = rows.find((row) =>
    row.metrics.some((metric) => metric.key === 'age-depart'),
  );
  const others = rows.filter((row) => row.id !== one.id);
  const changed = structuredClone(one);
  changed.metrics = changed.metrics.map((metric) => ({
    ...metric,
    unit: 'mois',
  }));
  assert.ok(
    metricGroups([changed, ...others], original.candidates).every(
      (group) => group.unit !== 'mois',
    ),
  );
  assert.deepEqual(
    metricGroups(
      rows.map((row) => ({ ...row, scope: 'archive' })),
      original.candidates,
    ),
    [],
  );
});
test('les graphiques publics distinguent une cible de retraite et une ouverture des droits', () => {
  const rows = original.measures.filter(({ id }) =>
    [
      'melenchon-retraites-1',
      'philippe-retraites-1',
      'retailleau-retraites-1',
    ].includes(id),
  );
  const groups = comparableMetricGroups(rows, original.candidates);
  const ageTarget = groups.find(({ label }) => label === 'Âge de départ cible');
  assert.equal(ageTarget?.unit, 'ans');
  assert.deepEqual(ageTarget?.values.map(({ measureId }) => measureId).sort(), [
    'melenchon-retraites-1',
    'philippe-retraites-1',
  ]);
  assert.equal(
    groups.some(({ label }) => label === 'Âge d’ouverture des droits'),
    false,
  );
});
test('les facettes se combinent et ignorent casse et accents', () => {
  const rows = [
    {
      title: 'Réforme des retraites',
      text: 'Édouard Philippe',
      candidate: 'philippe',
      theme: 'retraites',
      type: 'mesure',
      year: '2026',
      scope: 'campagne',
    },
    {
      title: 'Réforme des retraites',
      text: 'Archive',
      candidate: 'philippe',
      theme: 'retraites',
      type: 'mesure',
      year: '2022',
      scope: 'archive',
    },
  ];
  assert.deepEqual(
    filterEntries(rows, {
      q: 'PHILIPPE reforme',
      candidate: 'philippe',
      theme: 'retraites',
      year: '2026',
      type: 'mesure',
    }),
    [rows[0]],
  );
  assert.deepEqual(filterEntries(rows, { q: 'absent' }), []);
  assert.equal(filterEntries(rows, { archives: '1' }).length, 2);
  assert.equal(filterEntries(rows, { candidate: 'inconnu' }).length, 0);
});
test('les adresses des sources restent recherchables sans être répétées dans le texte', () => {
  const entry = {
    type: 'source',
    title: 'Rapport de séance',
    text: 'institution',
    url: 'https://exemple.fr/releve-commission?edition=a+b',
  };
  const older = { ...entry, text: entry.text + ' ' + entry.url };
  for (const q of [
    'releve commission',
    'institution https://exemple.fr/releve-commission?edition=a+b',
  ]) {
    assert.deepEqual(filterEntries([entry], { q }), [entry]);
    assert.deepEqual(filterEntries([older], { q }), [older]);
  }
  entry.url = 'https://exemple.fr/session-budgetaire';
  assert.deepEqual(filterEntries([entry], { q: 'releve commission' }), []);
  assert.deepEqual(filterEntries([entry], { q: 'session budgetaire' }), [
    entry,
  ]);
});
test('les exports CSV protègent les formules et préservent les URL externes', () => {
  for (const value of [
    '=SUM(A1:A2)',
    '+cmd',
    ' -7',
    '@formula',
    '\tcommande',
    '\rcommande',
  ])
    assert.ok(csvValue(value).startsWith('"\''));
  assert.equal(csvValue('une "citation"'), '"une ""citation"""');
  const csv = exportCsv([
    { title: '=formule', type: 'source', url: 'https://example.org/source' },
  ]);
  assert.ok(csv.includes('"https://example.org/source"'));
  assert.ok(!csv.includes('polradar.frhttps'));
});
test('le suivi rejette les données corrompues et les identifiants inconnus', () => {
  const empty = { candidates: [], themes: [], lastVisit: null };
  for (const raw of ['{', 'null', '[]', '"texte"'])
    assert.deepEqual(safePreferences(raw, ['philippe'], ['retraites']), empty);
  const value = safePreferences(
    JSON.stringify({
      candidates: ['philippe', 'philippe', '<script>', 2],
      themes: ['retraites', 'inconnu'],
      lastVisit: 'pas une date',
      token: 'secret',
    }),
    ['philippe'],
    ['retraites'],
  );
  assert.deepEqual(value, {
    candidates: ['philippe'],
    themes: ['retraites'],
    lastVisit: null,
  });
});

test('les recherches traitent les motifs extglob et regex comme du texte littéral', () => {
  for (const query of ['+(*a)', '+(*)', '!(foo)', '@(a|b)', '(a+)+$']) {
    const rows = [
      { id: 'literal', title: query, text: '' },
      { id: 'ordinary', title: 'Une proposition ordinaire', text: '' },
    ];
    assert.deepEqual(
      filterEntries(rows, { q: query }).map((row) => row.id),
      ['literal'],
    );
    assert.deepEqual(filterEntries([rows[1]], { q: query }), []);
  }
});

test('la recherche distingue une suppression d’une baisse et reconnaît le nom complet de la CSG', () => {
  const deletion = {
    candidate: 'attal',
    title: 'Supprimer la CSG sur les salaires',
    text: 'Gabriel Attal, gain maximal de 270 € nets par mois.',
  };
  const reduction = {
    candidate: 'glucksmann',
    title: 'Baisser progressivement la contribution sociale généralisée',
    text: 'Raphaël Glucksmann vise les salaires.',
  };
  const mention = {
    title: 'Une comparaison',
    text: 'Suppression de la contribution sociale généralisée sur les salaires.',
  };
  const rows = [mention, reduction, deletion];
  for (const q of [
    'suppression de la csg',
    'supprimer la contribution sociale généralisée',
    'suppression C.S.G.',
    'suppression de la CSG ?',
    'CSG supprimée (salaires)',
  ]) {
    assert.deepEqual(filterEntries(rows, { q }), [deletion, mention]);
  }
  assert.deepEqual(filterEntries(rows, { q: 'baisse de CSG' }), [reduction]);
  assert.deepEqual(
    filterEntries(rows, {
      q: 'suppression de la CSG',
      candidate: 'glucksmann',
    }),
    [],
  );
  assert.deepEqual(filterEntries(rows, { q: '270 euros' }), [deletion]);
  assert.deepEqual(filterEntries(rows, { q: 'contribution' }), [
    reduction,
    mention,
  ]);
  assert.deepEqual(filterEntries(rows, { q: 'CSG licornes' }), []);
  assert.deepEqual(
    filterEntries([{ title: '10 000 euros', text: '' }], { q: '10000 €' })
      .length,
    1,
  );
});

test('les documents, enquêtes, observations et séries se comptent séparément', async () => {
  const { pollCoverage } = await import('../src/lib/features.mjs');
  const base = {
    ...original.polls[0],
    surveyId: 'recueil-a',
    noticeSource: 'notice-a',
  };
  const rows = [
    base,
    { ...base, round: 'second', noticeSource: 'notice-b' },
    { ...base, surveyId: 'recueil-b' },
    { ...base, surveyId: undefined },
  ];
  const coverage = pollCoverage(rows);
  assert.deepEqual(coverage, {
    observations: 4,
    firstRound: 3,
    secondRound: 1,
    documentedSurveys: 2,
    observationsWithoutSurvey: 1,
    notices: 2,
    surveysWithReportOnly: 0,
    series: 2,
    institutes: [base.institute],
  });
  assert.equal(pollCoverage([]).documentedSurveys, 0);
});

test('la correction locale refuse un sens ambigu et ne corrige pas les valeurs chiffrées', () => {
  const logement = { title: 'Logement', text: '', scope: '', type: 'theme' };
  const logementMesure = {
    title: 'Droit au logement',
    text: '',
    scope: 'campagne',
  };
  assert.deepEqual(
    filterEntries([logementMesure, logement], { q: 'logemnet' }),
    [logement, logementMesure],
  );
  assert.deepEqual(
    filterEntries(
      [
        {
          title: 'Salaires',
          text: 'Fixer le salaire minimum à 1 700 €',
          scope: 'campagne',
        },
      ],
      { q: 'salaire minimum 1 701 €' },
    ),
    [],
  );
  assert.deepEqual(
    filterEntries(
      [
        {
          title: 'Baisser la CSG',
          text: 'Raphaël Glucksmann',
          scope: 'campagne',
        },
      ],
      { q: 'Qui veut supprimer la CSG ?' },
    ),
    [],
  );
  const variants = [
    { title: 'Souveraineté', text: 'signal', scope: '' },
    { title: 'Régulation', text: 'signet', scope: '' },
  ];
  assert.deepEqual(filterEntries(variants, { q: 'signal' }), [variants[0]]);
  assert.deepEqual(filterEntries(variants, { q: 'signel' }), []);
});

test('la recherche retrouve les formulations ordinaires avec leur source dans le corpus', () => {
  const cases = [
    [
      'riner-construire-places-prison',
      'Teddy Riner',
      'Que dit Teddy Riner sur les nouveaux établissements pénitentiaires ?',
    ],
    [
      'riner-construire-places-prison',
      'Teddy Riner',
      'Je voudrais une source pour les peines de prison de Teddy Riner',
    ],
    [
      'riner-contester-envoi-militaires-francais-ukraine',
      'Teddy Riner',
      'Envoyer des soldats français en Ukraine selon Riner',
    ],
    [
      'riner-cibler-financement-narcotrafic',
      'Teddy Riner',
      'Que propose Teddy Riner contre les circuits financiers du narcotrafic ?',
    ],
    [
      'riner-cibler-financement-narcotrafic',
      'Teddy Riner',
      'Au Gosier, qu’a proposé Teddy Riner sur le financement des réseaux de drogue ?',
    ],
    [
      'melenchon-proposer-front-pays-non-alignes',
      'Jean-Luc Mélenchon',
      'Quel rapprochement avec le Mexique et le Brésil Jean-Luc Mélenchon évoque-t-il aux côtés des pays des Caraïbes ?',
    ],
    [
      'billetdoux-capitalisme-service-public',
      'Augustin Billetdoux',
      'En quoi consiste le capitalisme de service public de Billetdoux ?',
    ],
    [
      'billetdoux-debattre-perimetre-aides-cooperatives',
      'Augustin Billetdoux',
      'Comment Billetdoux prévoit-il de conditionner les aides aux sociétés coopératives ?',
    ],
  ];
  for (const [id, name, q] of cases) {
    const measure = original.measures.find((row) => row.id === id);
    const entry = {
      title: measure.title,
      text: measureSearchText(measure, name, ''),
      scope: measure.scope,
    };
    assert.ok(measure.sourceRefs[0].locator);
    assert.deepEqual(filterEntries([entry], { q }), [entry], q);
    assert.deepEqual(
      readCompactSearch(buildCompactSearch([entry]))({ q }),
      [entry],
      q,
    );
  }
});

test('la recherche santé retrouve directement les fiches et conserve les termes précis', () => {
  const rows = [
    {
      type: 'dossier',
      title: 'Lisnard et l’assurance maladie',
      text: 'guichet unique',
    },
    { type: 'breve', title: 'Marine Le Pen à Mayotte', text: 'hôpital' },
    {
      type: 'mesure',
      title: 'Accélérer le remboursement des prêts',
      text: 'Assurance automobile et garanties complémentaires',
    },
    {
      type: 'mesure',
      title: 'Préserver la Sécurité sociale et les retraites complémentaires',
      text: 'remboursement de la dette',
    },
    ...[
      'lisnard-guichet-unique-assurance-maladie',
      'lepen-mayotte-second-pole-hospitalier',
    ].map((id) => {
      const measure = original.measures.find((m) => m.id === id);
      const candidate = original.candidates.find(
        (c) => c.id === measure.candidate,
      );
      return {
        type: 'mesure',
        title: measure.title,
        text: measureSearchText(measure, candidate.name, 'Santé'),
      };
    }),
    {
      type: 'mesure',
      title: 'Rénover les centres hospitaliers ruraux',
      text: 'région',
    },
    {
      type: 'mesure',
      title: 'Simplifier le remboursement des soins',
      text: 'Sécurité sociale et mutuelles',
    },
    {
      type: 'mesure',
      title: 'Développer les services de l’hospitalité',
      text: 'accueil',
    },
  ];
  const [analysis, news, , , insurance, hospital, rural, care] = rows;
  const compact = readCompactSearch(buildCompactSearch(rows));
  for (const [q, expected] of [
    ['Lisnard guichet unique assurance maladie', [insurance, analysis]],
    ['Le Pen Mayotte hôpital', [hospital, news]],
    ['Mayotte pôle hospitalier', [hospital]],
    ['hôpitaux ruraux', [rural]],
    ['assurance maladie soins', [care]],
    ['assurance maladie prêts', []],
    ['assurance maladie retraites', []],
    ['hôpital accueil', []],
  ]) {
    assert.deepEqual(filterEntries(rows, { q }), expected, q);
    assert.deepEqual(compact({ q }), expected, q);
  }
});

test('la recherche rapproche le retour et les formes de revenir sans les confondre avec les revenus', () => {
  const brief = {
    id: 'budget-etat-senat-retour-assemblee',
    type: 'breve',
    title: 'Le budget de l’État revient à l’Assemblée après le vote du Sénat',
    text: 'Le Sénat a adopté le projet de loi de finances pour 2027.',
  };
  const income = {
    id: 'revenus',
    type: 'dossier',
    title: 'Les revenus dans le débat sur le budget au Sénat et à l’Assemblée',
    text: '',
  };
  const rows = [income, brief];
  const compact = readCompactSearch(buildCompactSearch(rows));
  for (const [q, expected] of [
    ['budget Sénat retour Assemblée', brief],
    ['budget de l’État Sénat retour Assemblée', brief],
    ['retour du budget de l’État à l’Assemblée après le Sénat', brief],
    ['le budget après le vote du Sénat reviendra à l’Assemblée', brief],
    ['revenu budget Sénat Assemblée', income],
  ]) {
    assert.deepEqual(filterEntries(rows, { q }), [expected], q);
    assert.deepEqual(compact({ q }), [expected], q);
  }
});

test('l’index inversé conserve le classement, les archives et les corrections ambiguës', () => {
  const rows = [
    {
      id: 'candidate',
      type: 'candidat',
      title: 'François Ruffin',
      text: 'Candidature 2027',
    },
    {
      id: 'mesure',
      type: 'mesure',
      title: 'Logement social',
      text: 'Politique de logement et construction',
      theme: 'logement',
    },
    {
      id: 'archive',
      type: 'mesure',
      title: 'Mesure sur le logement',
      text: 'Un programme archivé',
      scope: 'archive',
      theme: 'logement',
      year: '2022',
    },
    {
      id: 'question',
      type: 'question',
      title: 'Logement et construction',
      text: 'Propositions sur les loyers',
      theme: 'logement',
    },
    {
      id: 'literal',
      type: 'theme',
      title: 'Opérateurs',
      text: 'Le mot [logement] reste littéral.',
    },
    {
      id: 'one',
      type: 'dossier',
      title: 'Accord social',
      text: 'La signature',
    },
    {
      id: 'two',
      type: 'dossier',
      title: 'Accord solennel',
      text: 'L’adoption',
    },
  ];
  const index = readCompactSearch(
    JSON.parse(JSON.stringify(buildCompactSearch(rows))),
  );
  for (const filters of [
    {},
    { q: 'logem' },
    { q: 'LOGEMENT ET CONSTRUCTI' },
    { q: 'logemnet' },
    { q: 'logement', theme: 'logement', archives: '1' },
    { q: 'logement', archives: '1', year: '2022', type: 'mesure' },
    { q: 'François ruffin' },
    { q: '[logement]' },
    { q: 'accord solial' },
    { q: 'accord social' },
    { q: 'absent sans trace' },
  ])
    assert.deepEqual(
      index(filters),
      filterEntries(rows, filters),
      JSON.stringify(filters),
    );
  assert.throws(() => readCompactSearch({ version: 2 }), /Format d’index/);
});

test('le catalogue compact restitue tous les champs et le texte littéral', () => {
  const canonical = {
    id: 'mesure-exemple',
    type: 'mesure',
    title: 'Les services de proximité',
    summary: 'Ouvrir des guichets',
    text: '👥 Mobilité. Ouvrir des guichets [année 2027]. Ouvrir des guichets.',
    url: '/mesures/exemple/',
    candidate: 'exemple',
    author: 'Une candidature',
    theme: 'institutions',
    year: '2026',
    scope: 'campagne',
    date: '2026-12-01',
  };
  const rows = [
    canonical,
    {
      ...canonical,
      id: 'mesure-autre',
      url: '/mesures/autre/',
      summary: 'Un résumé rédigé séparément',
    },
    { ...canonical, id: 'mesure-fragment', url: '/mesures/fragment/#source' },
    {
      ...canonical,
      id: 'mesure-multiple',
      url: '/mesures/multiple/',
      themes: ['institutions', 'travail'],
    },
    {
      ...canonical,
      id: 'mesure-symboles',
      url: '/mesures/symboles/',
      title: 'Services \ue000 dans les territoires \uf000',
      summary: 'Ouvrir des guichets \uefff au premier étage',
    },
    ...Array.from({ length: 10 }, (_, index) => ({
      ...canonical,
      id: 'mesure-guichets-' + index,
      url: '/mesures/guichets-' + index + '/',
    })),
  ];
  const encoded = packSearchCatalogue(rows);
  assert.ok(Array.isArray(encoded.rows[0]));
  assert.ok(Array.isArray(encoded.rows[1]));
  assert.ok(!Array.isArray(encoded.rows[2]));
  assert.ok(Array.isArray(encoded.rows[3]));
  assert.ok(encoded.measures.words.includes('guichets'));
  const decoded = unpackSearchCatalogue(JSON.parse(JSON.stringify(encoded)));
  assert.deepEqual(decoded, rows);
  assert.ok(encoded.dictionary.includes('👥 Mobilité. '));
  const literal = 'Ȁȁ\u0200\u0201\u1fff français 中文 Greek Ω \uE000';
  const edge = {
    ...canonical,
    title: literal,
    summary: literal,
    text: literal,
  };
  assert.deepEqual(unpackSearchCatalogue(packSearchCatalogue([edge])), [edge]);
  const v4 = {
    version: 4,
    dictionary: encoded.dictionary,
    rows: [encoded.rows[0]],
    measures: {
      words: ['services'],
      slugs: ['exemple'],
      titles: ['Les \ue000 de proximité'],
      summaries: [canonical.summary],
    },
  };
  assert.deepEqual(unpackSearchCatalogue(v4), [canonical]);
  const malformed = structuredClone(encoded);
  malformed.measures.slugs[0] = '\u1fff';
  assert.throws(() => unpackSearchCatalogue(malformed), /Mot d’index inconnu/);
  assert.deepEqual(
    unpackSearchCatalogue({
      version: 3,
      dictionary: [
        '👥 Mobilité. ',
        canonical.candidate,
        canonical.author,
        canonical.theme,
        canonical.year,
        canonical.scope,
        canonical.date,
      ],
      rows: [
        [
          'exemple',
          canonical.title,
          canonical.summary,
          [0, ' [année 2027]. Ouvrir des guichets.'],
          1,
          2,
          3,
          4,
          5,
          6,
        ],
      ],
    }),
    [canonical],
  );
  assert.throws(
    () =>
      unpackSearchCatalogue({
        ...encoded,
        measures: { ...encoded.measures, summaries: [] },
      }),
    /Colonnes d’index/,
  );
  assert.deepEqual(
    unpackSearchCatalogue({
      version: 2,
      rows: [
        [
          'exemple',
          canonical.title,
          canonical.summary,
          [13, canonical.text.replace(canonical.summary, '')],
          canonical.candidate,
          canonical.author,
          canonical.theme,
          canonical.year,
          canonical.scope,
          canonical.date,
        ],
      ],
    })[0],
    canonical,
  );
  const select = readCompactSearch(buildCompactSearch(decoded));
  const filter = { q: '[année 2027]', candidate: 'exemple' };
  assert.deepEqual(select(filter), filterEntries(rows, filter));
  assert.throws(() => unpackSearchCatalogue({ version: 1 }), /Format d’index/);
});
