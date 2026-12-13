import { deepStrictEqual, ok } from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { cpus } from 'node:os';
import { resolve } from 'node:path';
import { performance } from 'node:perf_hooks';
import { gzipSync, gunzipSync } from 'node:zlib';
import { filterEntries } from '../src/lib/features.mjs';
import {
  buildCompactSearch,
  compactSearchLimits,
  compactSearchPath,
  packSearchCatalogue,
  readCompactSearch,
  unpackSearchCatalogue,
} from '../src/lib/search-inverted.mjs';

const root = resolve(process.argv[2] ?? 'dist');
const targets = { coldBytes: 500 * 1024, warmP95Ms: 50 };
const realOnly = process.argv.includes('--real-only');
const partitions = process.argv.includes('--partitions');
const compactPath = resolve(root, compactSearchPath);
const page = readFileSync(resolve(root, 'recherche/index.html'), 'utf8');
const stamp = `<meta name="polradar-data" data-path="/${compactSearchPath}" content="`;
const artifact = existsSync(compactPath) ? readFileSync(compactPath) : null;
if (artifact) {
  ok(artifact.length <= compactSearchLimits.compressed);
  const digest = createHash('sha256').update(artifact).digest('hex');
  ok(page.includes(stamp + digest + '">'), 'Empreinte compacte incohérente');
} else {
  ok(!page.includes(stamp), 'Index compact annoncé et absent');
}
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
  const bytes =
    (original && artifact) ||
    gzipSync(JSON.stringify(packSearchCatalogue(rows)), { level: 9 });
  const expandedLimit =
    original && artifact
      ? { maxOutputLength: compactSearchLimits.expanded }
      : undefined;
  const loaded = time(() => {
    const decoded = gunzipSync(bytes, expandedLimit);
    const catalogue = JSON.parse(decoded);
    const index =
      catalogue.version === 1
        ? catalogue
        : buildCompactSearch(unpackSearchCatalogue(catalogue));
    return { select: readCompactSearch(index), index, bytes: decoded.length };
  });
  const { select, index, bytes: expandedBytes } = loaded.value;
  if (original) {
    deepStrictEqual(
      index.rows,
      legacy.value,
      'Les lignes de recherche ne correspondent pas',
    );
    if (artifact) ok(bytes.length < source.length);
    else if (realOnly && process.env.POLRADAR_RECHERCHE_COMPACTE !== '0')
      ok(
        expandedBytes > compactSearchLimits.expanded ||
          bytes.length > compactSearchLimits.compressed ||
          bytes.length >= source.length,
        'Index compact absent bien que sous les plafonds',
      );
  }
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
    coldMarginBytes: targets.coldBytes - bytes.length,
    coldTargetExceeded: bytes.length > targets.coldBytes,
    warmTargetExceeded: percentile(queryMs, 0.95) > targets.warmP95Ms,
    warmSamples: queryMs.length,
    compactWarmP50Ms: percentile(queryMs, 0.5),
    expandedBytes,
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
const simulated = (realOnly ? [] : [10000, 20000, 50000]).map((size) =>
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
function studyPartitions(rows) {
  const groups = new Map();
  for (const row of rows) {
    if (!groups.has(row.type)) groups.set(row.type, []);
    groups.get(row.type).push(row);
  }
  const results = [];
  for (const [type, group] of groups) {
    const compressedBytes = gzipSync(
      JSON.stringify(packSearchCatalogue(group)),
      { level: 9 },
    ).length;
    const samples = [...allQueries, ...sampling].map((filters) => ({
      ...filters,
      type,
    }));
    const mismatches = samples.flatMap((filters) => {
      const expected = filterEntries(rows, filters).map(({ id }) => id);
      const actual = filterEntries(group, filters).map(({ id }) => id);
      return expected.length === actual.length &&
        expected.every((id, i) => id === actual[i])
        ? []
        : [filters.q ?? ''];
    });
    results.push({
      type,
      entries: group.length,
      compressedBytes,
      cases: samples.length,
      mismatches: mismatches.length,
      examples: [...new Set(mismatches)].slice(0, 3),
    });
  }
  return {
    allCompressedBytes: results.reduce(
      (sum, group) => sum + group.compressedBytes,
      0,
    ),
    groups: results,
  };
}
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
      publishedArtifact: Boolean(artifact),
      referenceQueries: allQueries.length,
      sampleQueriesPerSimulatedVolume: sampling.length,
      targets,
      targetScope:
        'Cibles indicatives · données gzip avant le premier résultat complet, puis calcul en mémoire (ms)',
      hardLimitsBytes: compactSearchLimits,
      ...(partitions ? { partitionsByType: studyPartitions(base) } : {}),
      volumes: [real, ...simulated],
    },
    null,
    2,
  ),
);
