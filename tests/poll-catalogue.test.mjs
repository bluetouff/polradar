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
    rows.every((s) => {
      const notice = coverage.find((r) => r.downloadId === s.downloadId);
      return notice.status === 'hors_series' && notice.scenarios.length === 0;
    }),
  );

  const [original, ...others] = raw;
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
      documentedSpecialStudies([invalid, ...others], coverage),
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
    studies.every((study) =>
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
