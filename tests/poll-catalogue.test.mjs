import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  catalogueCoverage,
  catalogueSchema,
  mergeCatalogue,
  noticeUrl,
} from '../src/lib/poll-catalogue.mjs';
import { documentedSpecialStudies } from '../src/lib/poll-special-studies.mjs';
const read = (n) =>
  JSON.parse(
    readFileSync(
      new URL('../src/data/' + n + '.json', import.meta.url),
      'utf8',
    ),
  );
const snapshot = catalogueSchema.parse(read('poll-catalogue')),
  polls = read('polls'),
  sources = read('sources'),
  audits = read('poll-notice-audits');

test('les six notices de décembre sur la confiance, les préférences et la compétence restent hors intentions de vote en FR et EN', () => {
  const coverage = catalogueCoverage(snapshot, polls, sources, audits);
  const english = read('english-poll-notice-audits');
  for (const number of ['10437', '10443', '10444', '10445', '10446', '10447']) {
    const row = coverage.find((r) => r.number === number);
    assert.equal(row.status, 'non_pertinente', number);
    assert.deepEqual(row.scenarios, []);
    assert.ok(row.audit.evidencePages.length);
    assert.equal(english[row.downloadId].source, row.audit.reason);
    assert.ok(english[row.downloadId].text.length);
  }
});

test('la notice 10428 garde le périmètre occitan pour les deux territoires évalués', () => {
  const coverage = catalogueCoverage(snapshot, polls, sources, audits);
  const row = coverage.find((n) => n.downloadId === '2458');
  assert.equal(row.status, 'hors_series');
  assert.equal(row.scenarios.length, 0);
  const study = documentedSpecialStudies(
    read('poll-special-studies'),
    coverage,
  ).find((s) => s.id === 'notice-2458');
  assert.equal(study.commissioner, 'Région Occitanie');
  const table = (page) => study.tables.find((t) => t.page === page);
  assert.equal(table(16).base, table(17).base);
  assert.equal(table(17).results[1].rawPercentage, 50);
  assert.equal(table(17).results[1].percentage, 52.1);
  assert.deepEqual(
    table(18).results.map((r) => r.percentage),
    [89, 86, 84.9, 81.1, 80.9],
  );
});

test('Présitrack page 17 distingue les réponses brutes des résultats publiés', () => {
  const raw = read('poll-special-studies');
  const coverage = catalogueCoverage(snapshot, polls, sources, audits);
  const table = (studies) =>
    studies
      .find((row) => row.id === 'opinionway-presitrack-budget-2026-12-10')
      .tables.find((row) => row.page === 17);
  const results = table(documentedSpecialStudies(raw, coverage)).results;
  assert.deepEqual(
    results
      .filter((row) => row.rawPercentage != null)
      .map((row) => [row.label, row.rawPercentage, row.percentage]),
    [
      ['Pouvoir d’achat', 65, 65],
      ['Système de santé', 51, 52],
      ['Sécurité', 49, 50],
    ],
  );
  assert.equal(results[3].rawPercentage, undefined);
  for (const invalid of [-1, 101, null, '52']) {
    table(raw).results[0].rawPercentage = invalid;
    assert.throws(() => documentedSpecialStudies(raw, coverage));
  }
});
test('Le baromètre Odoxa reste hors des intentions de vote, et une notice est entièrement importée seulement après relecture des pages', () => {
  const byNumber = (p) =>
    new Map(
      catalogueCoverage(snapshot, p, sources, audits).map((r) => [r.number, r]),
    );
  const all = byNumber(polls);
  assert.equal(all.get('10395').status, 'hors_series');
  assert.equal(all.get('10395').scenarios.length, 0);
  assert.equal(all.get('10392').status, 'integree');
  for (const id of ['10382', '10371', '10384', '10404'])
    assert.equal(all.get(id).status, 'integree');
  assert.equal(
    byNumber(
      polls.filter((p) => p.id !== 'yougov-2026-11-19-10382-second-2'),
    ).get('10382').status,
    'partielle',
  );
  assert.equal(
    byNumber(polls.filter((p) => p.id !== 'ifop-2026-11-20-10392-p8')).get(
      '10392',
    ).status,
    'partielle',
  );
  const archivesOutsideIndex = new Set(
    [
      '9686',
      '9688',
      '9689',
      '9710',
      '9715',
      '9753',
      '9766',
      '9888',
      '9889',
      '9894',
    ]
      .filter((number) => !all.has(number))
      .map((number) => 'notice-commission-' + number),
  );
  assert.deepEqual(
    [...all.values()].flatMap((r) => r.scenarios.map((s) => s.id)).sort(),
    polls
      .filter((p) => !p.noticeRole && !archivesOutsideIndex.has(p.noticeSource))
      .map((p) => p.id)
      .sort(),
  );
});

test('Les enquêtes à périmètre particulier gardent leurs bases, leurs pages et leurs résultats hors des séries nationales', () => {
  const coverage = catalogueCoverage(snapshot, polls, sources, audits);
  const raw = read('poll-special-studies');
  const rows = documentedSpecialStudies(raw, coverage);
  const tableFor = (n, p) =>
    rows.find((s) => s.number === n).tables.find((t) => t.page === p);
  const white = tableFor('10292', 11);
  assert.equal(
    white.results.find((r) => r.label === 'Vote blanc').percentage,
    6,
  );
  assert.match(tableFor('10141', 9).base, /742/);
  assert.match(tableFor('10291', 26).base, /3\s030/);
  assert.equal(tableFor('10291', 26).results[0].percentage, 55);
  const runoffs = rows.find((s) => s.number === '10218').tables;
  assert.equal(runoffs.filter((t) => t.questionPage === 7).length, 13);
  assert.equal(rows.find((s) => s.number === '9927').tables.length, 3);
  assert.ok(
    rows
      .filter((s) => s.downloadId)
      .every((s) => {
        const notice = coverage.find((r) => r.downloadId === s.downloadId);
        return notice.status === 'hors_series' && notice.scenarios.length === 0;
      }),
  );

  const original = raw.find((study) => study.downloadId);
  for (const invalid of [
    { ...original, number: '99999' },
    { ...original, methodPage: 1000 },
    { ...original, pdfUrl: 'https://example.org/notice.pdf' },
    {
      ...original,
      tables: [{ ...original.tables[0], questionPage: 1000 }],
    },
  ]) {
    assert.throws(() =>
      documentedSpecialStudies(
        raw.map((study) => (study === original ? invalid : study)),
        coverage,
      ),
    );
  }
  const ordinaryPoll = polls.find((p) => p.id === 'ifop-2026-11-20-10392-p8');
  const ordinaryNotice = coverage.find((r) => r.number === '10392');
  assert.throws(() =>
    catalogueCoverage(snapshot, [ordinaryPoll], sources, {
      ...audits,
      [ordinaryNotice.downloadId]: {
        ...ordinaryNotice.audit,
        outsideSeries: true,
        pages: [],
        scenarios: [],
        evidencePages: [8],
      },
    }),
  );
});

test('Un résultat publié hors de la notice conserve la page de la question et le lien vers le rapport', () => {
  const coverage = catalogueCoverage(snapshot, polls, sources, audits);
  const raw = read('poll-special-studies');
  const report = raw.find((study) => study.number === '10401');
  const table = report.tables[0];
  assert.ok(table.resultPage > 0);
  assert.match(
    report.publication.pdfUrl,
    /^https:\/\/www\.odoxa\.fr\/.+\.pdf$/,
  );
  for (const invalid of [
    { ...report, publication: { ...report.publication, pdfUrl: undefined } },
    {
      ...report,
      publication: { ...report.publication, pdfUrl: report.publication.url },
    },
    {
      ...report,
      tables: report.tables.map((row) => ({ ...row, resultPage: undefined })),
    },
  ]) {
    assert.throws(() =>
      documentedSpecialStudies(
        raw.map((study) => (study === report ? invalid : study)),
        coverage,
      ),
    );
  }
});
test('Les rapports d’institut gardent leur empreinte et les pages physiques, avec des ancres distinctes des notices', () => {
  const coverage = catalogueCoverage(snapshot, polls, sources, audits);
  const raw = read('poll-special-studies');
  const rows = documentedSpecialStudies(raw, coverage);
  const reports = rows.filter((row) => !row.downloadId);
  assert.equal(rows.find((row) => row.number === '10409').id, 'notice-2438');
  assert.equal(
    rows.find((row) => row.number === '10410'),
    undefined,
  );
  const elabe = reports.find(
    (row) => row.id === 'elabe-fonction-publique-decembre-2026',
  );
  const toluna = reports.find(
    (row) => row.id === 'toluna-harris-bien-vieillir-decembre-2026',
  );
  assert.equal(
    elabe.sha256,
    '3ac0341ff52b63a5dcce3d1af62c21a669b1ecf80bf1c1746b987e1d93bfdc9a',
  );
  assert.equal(
    toluna.sha256,
    '04917b825de1d541c52ed1eec6271e23d35c02890c5c67c174ebf524d2973070',
  );
  assert.deepEqual(
    elabe.tables.map((table) => table.page),
    [6, 7, 7, 7, 7, 9],
  );
  assert.deepEqual(
    elabe.tables[0].results.map((result) => result.percentage),
    [44, 37, 19],
  );
  assert.equal(elabe.tables[1].results[0].percentage, 75);
  assert.match(elabe.tables[1].base, /1 004.*métropolitaine/);
  assert.deepEqual(
    toluna.tables.map((table) => table.page),
    [21, 22, 23],
  );
  assert.deepEqual(
    toluna.tables.map((table) => table.results[0].percentage),
    [62, 71, 61],
  );
  assert.match(toluna.tables[0].base, /1 039/);
  for (const study of [elabe, toluna]) {
    assert.equal(study.url, study.pdfUrl);
    assert.ok(!('number' in study));
  }
  const exportRow = raw.find((row) => row.id === elabe.id);
  for (const invalid of [
    { ...exportRow, sha256: 'une empreinte invalide' },
    { ...exportRow, number: '10410' },
    { ...exportRow, downloadId: '2439' },
    { ...exportRow, id: 'notice-2438' },
    { ...exportRow, id: toluna.id },
    { ...exportRow, pdfUrl: exportRow.pdfUrl + '#page=7' },
    { ...exportRow, tables: [{ ...exportRow.tables[0], resultPage: 6 }] },
  ]) {
    assert.throws(() =>
      documentedSpecialStudies(
        raw.map((row) => (row === exportRow ? invalid : row)),
        coverage,
      ),
    );
  }
});

test('Les notices Odoxa et Elabe de décembre sont des enquêtes d’opinion avec des résultats paginés', () => {
  const coverage = catalogueCoverage(snapshot, polls, sources, audits);
  const studies = documentedSpecialStudies(
    read('poll-special-studies'),
    coverage,
  );
  const byNumber = new Map(coverage.map((notice) => [notice.number, notice]));
  for (const number of ['10408', '10409', '10411']) {
    assert.equal(byNumber.get(number).status, 'hors_series');
    assert.deepEqual(byNumber.get(number).scenarios, []);
  }
  const odoxa = studies.find((study) => study.number === '10409');
  const elabe = studies.find((study) => study.number === '10411');
  assert.equal(odoxa.category, 'opinion');
  assert.equal(elabe.category, 'opinion');
  assert.equal(odoxa.url, noticeUrl('2438'));
  assert.match(elabe.url, /\/medias\/fichiers\/open\/2440$/);
  assert.deepEqual(
    odoxa.tables.map((table) => table.resultPage),
    [14, 15, 15, 17, 17],
  );
  assert.equal(odoxa.tables.at(-1).results[0].percentage, 77);
  const image = elabe.tables.find((table) => table.page === 7);
  assert.equal(image.questionPage, 3);
  assert.equal(image.results.length, 31);
  assert.equal(
    image.results.find((row) => row.label === 'David Lisnard').percentage,
    27,
  );
  assert.ok(
    studies
      .filter((study) => study.downloadId)
      .every((study) =>
        new URL(study.pdfUrl).pathname.startsWith('/files/notices/'),
      ),
  );
});

test('Les nouveaux chemins Commission retrouvent les scénarios des anciennes notices', () => {
  const reference = catalogueCoverage(snapshot, polls, sources, audits);
  const currentSources = sources.map((source) => ({
    ...source,
    url: source.url
      .replace(
        'https://www.commission-des-sondages.fr/notices/',
        'https://www.commission-des-sondages.fr/',
      )
      .replace(
        'https://www.commission-des-sondages.fr/medias/fichiers/add/',
        'https://www.commission-des-sondages.fr/medias/fichiers/open/',
      ),
  }));
  assert.ok(currentSources.some((source, i) => source.url !== sources[i].url));
  assert.deepEqual(
    catalogueCoverage(snapshot, polls, currentSources, audits),
    reference,
  );
});

test('Un échec conserve les notices et leur précédent succès ; les suppressions du catalogue sont visibles', () => {
  const when = new Date(
      Date.parse(snapshot.checkedAt) + 86_400_000,
    ).toISOString(),
    later = new Date(Date.parse(when) + 86_400_000).toISOString();
  const unavailable = mergeCatalogue(snapshot, {
    checkedAt: when,
    status: 'unavailable',
  });
  assert.deepEqual(unavailable.rows, snapshot.rows);
  assert.equal(unavailable.lastSuccessAt, snapshot.lastSuccessAt);
  assert.equal(unavailable.checkedAt, when);
  const { downloadId, number, label, listedMonth } = snapshot.rows[0];
  const ok = mergeCatalogue(unavailable, {
    checkedAt: later,
    status: 'available',
    catalogue: [{ downloadId, number, label, listedMonth }],
  });
  assert.equal(ok.rows.length, snapshot.rows.length);
  assert.equal(ok.rows.filter((r) => r.lastListedAt === later).length, 1);
  assert.throws(() =>
    mergeCatalogue(ok, { checkedAt: when, status: 'unavailable' }),
  );
  assert.throws(() =>
    mergeCatalogue(ok, {
      checkedAt: later,
      status: 'available',
      catalogue: [],
    }),
  );
  assert.throws(() =>
    mergeCatalogue(ok, {
      checkedAt: later,
      status: 'available',
      catalogue: [
        {
          downloadId: '../../test',
          number: null,
          label: 'Test',
          listedMonth: null,
        },
      ],
    }),
  );
});

test('Une tentative sans succès ne peut pas contenir des résultats antérieurs fictifs', () => {
  const noRecord = { ...snapshot, available: false, lastSuccessAt: null };
  assert.equal(catalogueSchema.safeParse(noRecord).success, false);
  assert.equal(
    catalogueSchema.safeParse({ ...noRecord, rows: [] }).success,
    true,
  );
  assert.equal(
    catalogueSchema.safeParse({ ...snapshot, lastSuccessAt: null }).success,
    false,
  );
  assert.equal(
    catalogueSchema.safeParse({ ...snapshot, rows: [], available: true })
      .success,
    false,
  );
});

test('Le rattrapage reste attaché à la notice et sa relecture survit aux passages suivants', () => {
  const when = new Date(
    Date.parse(snapshot.checkedAt) + 86_400_000,
  ).toISOString();
  const { downloadId, number, label, listedMonth } = snapshot.rows.find(
    (r) => r.number === '10333',
  );
  const row = { downloadId, number, label, listedMonth };
  const report = { checkedAt: when, status: 'available', catalogue: [row] };
  const entry = {
    downloadId,
    number,
    status: 'lecture-requise',
    sha256: 'a'.repeat(64),
  };
  const state = mergeCatalogue(snapshot, { ...report, backfill: [entry] });
  const later = mergeCatalogue(state, report);
  assert.deepEqual(
    later.rows.find((r) => r.downloadId === downloadId).backfill,
    { at: when, status: entry.status, sha256: entry.sha256 },
  );
  assert.equal(
    mergeCatalogue(state, {
      ...report,
      catalogue: [{ ...row, label: label + ' (modifiée)' }],
    }).rows.find((r) => r.downloadId === downloadId).backfill,
    undefined,
  );
  assert.throws(() =>
    mergeCatalogue(state, {
      ...report,
      backfill: [{ ...entry, sha256: undefined }],
    }),
  );
  assert.throws(() =>
    mergeCatalogue(state, { ...report, backfill: [entry, entry] }),
  );
  assert.throws(() =>
    mergeCatalogue(state, {
      ...report,
      backfill: [{ ...entry, number: '55555' }],
    }),
  );
  assert.throws(() =>
    mergeCatalogue(state, {
      ...report,
      backfill: [{ ...entry, downloadId: '999998' }],
    }),
  );
});

test('La notice Elabe 10410 conserve son ancien identifiant et ouvre le dépôt actuel', () => {
  const ancienne = snapshot.rows.find((row) => row.downloadId === '2439');
  const actuelle = snapshot.rows.find((row) => row.downloadId === '2448');
  assert.equal(ancienne.number, '10410');
  assert.equal(ancienne.number, actuelle.number);
  assert.equal(noticeUrl(ancienne.downloadId), noticeUrl(actuelle.downloadId));
});
