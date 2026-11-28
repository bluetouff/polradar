import { deepStrictEqual } from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { cpus } from 'node:os';
import { resolve } from 'node:path';
import { performance } from 'node:perf_hooks';
import { gzipSync, gunzipSync } from 'node:zlib';
import { filterEntries } from '../src/lib/features.mjs';
import {
  buildCompactSearch,
  readCompactSearch,
} from '../src/lib/search-inverted.mjs';

const root = resolve(process.argv[2] ?? 'dist');
const source = readFileSync(resolve(root, 'api/recherche.json'));
const base = JSON.parse(source);
const release = JSON.parse(readFileSync(resolve(root, 'build.json')));
const allQueries = [
  ...['', '-validation', '-confirmation', '-recette'].flatMap((name) =>
    readFileSync(
      new URL('../docs/refonte/requetes' + name + '.tsv', import.meta.url),
      'utf8',
    )
      .trim()
      .split('\n')
      .map((line) => ({ q: line.split('\t')[1] })),
  ),
  ...JSON.parse(
    readFileSync(
      new URL('../mcp/testdata/recherche-commune.json', import.meta.url),
      'utf8',
    ),
  ).cases.map(({ query, candidate, theme }) => ({
    q: query,
    candidate,
    theme,
    type: 'mesure',
  })),
];
const sampling = [
  { q: 'retraites' },
  { q: 'climat' },
  { q: 'Référendum constituant' },
  { q: 'Qui propose de supprimer la CSG sur les salaires ?' },
  { q: 'effectifs par classe' },
  { q: 'logemnet' },
  { q: 'termesabsentsdu corpus xyzvvx' },
  { q: 'ecolog' },
  { q: 'logement', candidate: 'melenchon', archives: '1', type: 'mesure' },
  { type: 'mesure', theme: 'education' },
];
const round = (value) => Number(value.toFixed(2));
function time(call) {
  const start = performance.now();
  const value = call();
  return { value, ms: performance.now() - start };
}
function percentile(times, ratio) {
  return round(
    times.sort((a, b) => a - b)[Math.ceil(times.length * ratio) - 1],
  );
}
function matches(select, rows, filters) {
  deepStrictEqual(
    select(filters).map(({ id }) => id),
    filterEntries(rows, filters).map(({ id }) => id),
    JSON.stringify(filters),
  );
}
function profile(rows, original) {
  const legacyJson = JSON.stringify(rows);
  const legacy = time(() => JSON.parse(legacyJson));
  const bytes = gzipSync(JSON.stringify(buildCompactSearch(rows)), {
    level: 9,
  });
  const loaded = time(() => readCompactSearch(JSON.parse(gunzipSync(bytes))));
  const select = loaded.value;
  const firstQuery = time(() => select(sampling[0])).ms;
  const originalFirst = time(() => filterEntries(legacy.value, sampling[0])).ms;
  for (const filters of original ? [...allQueries, ...sampling] : sampling)
    matches(select, legacy.value, filters);
  const queryMs = [];
  const legacyMs = [];
  for (let n = 0; n < 5; n++) {
    for (const filters of sampling) {
      queryMs.push(time(() => select(filters)).ms);
      legacyMs.push(time(() => filterEntries(legacy.value, filters)).ms);
    }
  }
  return {
    entries: rows.length,
    original,
    compressedBytes: bytes.length,
    legacyBytes: Buffer.byteLength(legacyJson),
    legacyLoadMs: round(legacy.ms),
    legacyCompressedBytes: gzipSync(legacyJson, { level: 9 }).length,
    compactLoadMs: round(loaded.ms),
    compactFirstQueryMs: round(firstQuery),
    legacyFirstQueryMs: round(originalFirst),
    compactWarmP95Ms: percentile(queryMs, 0.95),
    legacyWarmP95Ms: percentile(legacyMs, 0.95),
  };
}

const real = profile(base, true);
const simulated = [10000, 20000, 50000].map((size) =>
  profile(
    Array.from({ length: size }, (_, i) => {
      const row = base[i % base.length];
      if (i < base.length) return row;
      return {
        ...row,
        id: row.id + ':simulation:' + i,
        url: row.url + '#simulation-' + i,
        text: row.text + ' Identifiant de simulation ' + i,
      };
    }),
    false,
  ),
);
console.log(
  JSON.stringify(
    {
      sourceCommit: release.sourceCommit,
      runtime: [
        process.platform,
        process.arch,
        cpus()[0]?.model,
        process.version,
      ],
      referenceQueries: allQueries.length,
      sampleQueriesPerSimulatedVolume: sampling.length,
      targets: { coldBytes: 500 * 1024, warmP95Ms: 50 },
      volumes: [real, ...simulated],
    },
    null,
    2,
  ),
);
