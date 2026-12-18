import { readFile, writeFile, rename } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { isDeepStrictEqual } from 'node:util';
import { catalogueSchema } from '../src/lib/poll-catalogue.mjs';
import { pathToFileURL } from 'node:url';
import {
  collectionAttemptAt,
  dailyHistorySchema,
  lastCollectionSuccess,
  sourceFreshness,
} from '../src/lib/daily-updates.mjs';

const json = async (path) => JSON.parse(await readFile(path, 'utf8'));
async function optional(path) {
  try {
    return await json(path);
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
}
const byId = (rows, key = 'id') => new Map(rows.map((row) => [row[key], row]));
const newest = (values) => values.filter(Boolean).sort().at(-1) ?? null;
const labels = { polymarket: 'Polymarket', kalshi: 'Kalshi' };
function without(row, fields) {
  return Object.fromEntries(
    Object.entries(row).filter(([k]) => !fields.includes(k)),
  );
}
function updatedIds(before, after, key = 'id') {
  const a = byId(before, key),
    b = byId(after, key);
  return [...new Set([...a.keys(), ...b.keys()])]
    .sort()
    .filter((k) => !isDeepStrictEqual(a.get(k), b.get(k)));
}

const pollIncident = {
  'notice-inaccessible': 'téléchargement indisponible',
  'format-non-reconnu': 'format non reconnu',
};

function pollNotices(polls, catalogue, at) {
  const review = new Set();
  const issues = new Map();
  // The detailed catalogue retains older notices. This report covers the
  // recent collection window, including issues still open in a delta pass.
  const oldest = Date.parse(at) - 21 * 86_400_000;
  for (const { number, issue, lastListedAt } of catalogue?.rows ?? []) {
    if (
      number &&
      issue &&
      lastListedAt === catalogue.lastSuccessAt &&
      Date.parse(issue.at) >= oldest
    )
      issues.set(number, pollIncident[issue.reason]);
  }
  for (const { number, reason } of polls?.review ?? []) {
    if (Object.hasOwn(pollIncident, reason))
      issues.set(number, pollIncident[reason]);
    else review.add(number);
  }
  return {
    review: [...review]
      .filter((number) => !issues.has(number))
      .map((number) => 'Notice ' + number + ' à relire'),
    incidents: [...issues]
      .sort(([a], [b]) => a.localeCompare(b, 'fr'))
      .map(([number, reason]) => 'Notice ' + number + ' · ' + reason),
  };
}

export function makeDailyReport({
  before,
  after,
  polls,
  pollCatalogue,
  markets,
  economy,
  economyReview,
  airtime,
  watch,
  config,
  sources,
  run,
  attempt,
  at,
  history,
  pollsOnly = false,
  arcomOnly = false,
  marketsOnly = false,
  withMarketCatchup = false,
}) {
  const previous = history.filter(
    (h) => h.run !== run || h.attempt !== attempt,
  );
  const rows = [];
  function add(
    id,
    checked,
    dataDate,
    changes,
    review,
    incidents,
    available = true,
  ) {
    const lastChange = changes.length
      ? at
      : (previous.map((h) => h.rows.find((r) => r.id === id)).find(Boolean)
          ?.lastChange ?? null);
    const status = !available
      ? 'unavailable'
      : incidents.length
        ? 'partial'
        : 'verified';
    const lastSuccessAt =
      status === 'verified'
        ? collectionAttemptAt({ at }, { checked })
        : lastCollectionSuccess(previous, id);
    rows.push({
      id,
      checked,
      dataDate,
      lastChange,
      changes,
      review,
      incidents,
      status,
      ...(lastSuccessAt ? { lastSuccessAt } : {}),
    });
  }
  function addArcom() {
    const oldMonths = byId(before.airtime.months, 'month');
    add(
      'arcom',
      airtime?.observedAt ?? airtime?.checked ?? null,
      newest(after.airtime.months.map((m) => m.month)),
      after.airtime.months
        .filter((m) => oldMonths.get(m.month)?.sha256 !== m.sha256)
        .map((m) => 'Fichier mensuel · ' + m.month),
      [],
      airtime && airtime.status !== 'unavailable'
        ? (airtime.unavailableYears ?? []).map(
            (y) => 'Index annuel inaccessible · ' + y,
          )
        : ['Relevés Arcom indisponibles'],
      !!airtime && airtime.status !== 'unavailable',
    );
  }
  if (arcomOnly) {
    addArcom();
    return { run, attempt, at, scope: 'arcom', rows };
  }
  const sourceNames = new Map(sources?.map((s) => [s.id, s.title]));
  if (!marketsOnly) {
    const { review, incidents } = pollNotices(polls, pollCatalogue, at);
    const ids = updatedIds(before.polls, after.polls);
    const noticeIds = new Set(
      [...before.polls, ...after.polls].map((p) => p.noticeSource),
    );
    const notices = updatedIds(before.sources, after.sources).filter((id) =>
      noticeIds.has(id),
    );
    const scenarios = byId([...before.polls, ...after.polls]);
    add(
      'sondages',
      polls?.checkedAt ?? polls?.checked ?? null,
      newest(after.polls.map((p) => p.fieldworkEnd)),
      [
        ...notices.map((id) => 'Notice · ' + (sourceNames.get(id) ?? id)),
        ...ids.map((id) => {
          const p = scenarios.get(id);
          return p.institute + ' · ' + p.scenario + ' · ' + p.published;
        }),
      ],
      review,
      polls?.status === 'available'
        ? incidents
        : ['Index ou relevé indisponible', ...incidents],
      polls?.status === 'available',
    );
    if (pollsOnly && !withMarketCatchup)
      return { run, attempt, at, scope: 'sondages', rows };
  }
  for (const id of Object.keys(labels)) {
    const observed = markets?.providers.find((p) => p.id === id);
    const old = before.markets.providers.find((p) => p.id === id);
    const current = after.markets.providers.find((p) => p.id === id);
    const changes = [];
    if (old?.status === 'available' && current?.status === 'unavailable')
      changes.push('Relevé désormais indisponible');
    if (observed?.status === 'available' && current?.status === 'available') {
      if (old?.status !== 'available')
        changes.push('Relevé de nouveau disponible');
      const base = old?.status === 'available' ? old.contracts : [];
      const a = byId(base),
        b = byId(current.contracts);
      for (const key of new Set([...a.keys(), ...b.keys()])) {
        const x = a.get(key),
          y = b.get(key);
        if (
          !x ||
          !y ||
          !isDeepStrictEqual(
            without(x, ['updatedAt']),
            without(y, ['updatedAt']),
          )
        )
          changes.push(
            (y?.label ?? x.label) +
              (x && y
                ? ' · contrat actualisé'
                : y
                  ? ' · nouveau contrat'
                  : ' · contrat retiré'),
          );
      }
      if (
        old &&
        !isDeepStrictEqual(
          without(old, ['observedAt', 'contracts', 'status', 'error']),
          without(current, ['observedAt', 'contracts', 'status', 'error']),
        )
      )
        changes.push('Données générales du marché');
    }
    add(
      id,
      observed?.observedAt ?? null,
      newest(
        (current?.contracts ?? []).map(
          (c) => c.updatedAt && new Date(c.updatedAt).toISOString(),
        ),
      ),
      changes,
      [],
      observed?.status === 'available'
        ? []
        : [
            (marketsOnly || withMarketCatchup) &&
            current?.status === 'available'
              ? 'Relevé de la plateforme indisponible. Dernier relevé publié conservé.'
              : 'Relevé de la plateforme indisponible',
          ],
      observed?.status === 'available',
    );
  }
  if (marketsOnly) return { run, attempt, at, scope: 'marches', rows };
  if (pollsOnly) return { run, attempt, at, scope: 'sondages-marches', rows };
  const seriesNames = new Map(config.map((s) => [s.id, s.title]));
  const econ = byId(before.economy.series);
  const ecoChanges = [];
  for (const series of after.economy.series) {
    const old = new Map(
      (econ.get(series.id)?.observations ?? []).map((v) => [v[0], v.slice(1)]),
    );
    const now = new Map(series.observations.map((v) => [v[0], v.slice(1)]));
    const periods = [...new Set([...old.keys(), ...now.keys()])]
      .filter((k) => !isDeepStrictEqual(old.get(k), now.get(k)))
      .sort();
    // Long historical revisions are listed in bounded groups of periods.
    for (let i = 0; i < periods.length; i += 34)
      ecoChanges.push(
        seriesNames.get(series.id) +
          ' · ' +
          periods.slice(i, i + 34).join(', '),
      );
  }
  const failed = (economyReview?.failed ?? []).map(
    (id) => 'Série indisponible · ' + (seriesNames.get(id) ?? id),
  );
  add(
    'economie',
    economyReview?.checked ?? economy?.collectedAt ?? null,
    newest(
      after.economy.series.map((s) => new Date(s.updatedAt).toISOString()),
    ),
    ecoChanges,
    [],
    economy
      ? []
      : failed.length
        ? failed
        : ['Collecte complète indisponible. Relevé précédent conservé.'],
    !!economy,
  );
  rows.at(-1).periods = after.economy.series.map((s) => {
    const last = s.observations.findLast((point) => point[1] !== null);
    return (
      seriesNames.get(s.id) + ' · ' + (last?.[0] ?? 'période indisponible')
    );
  });
  if (airtime) addArcom();
  const review = [],
    incidents = [];
  for (const w of watch ?? []) {
    const name = sourceNames.get(w.sourceId) ?? w.sourceId;
    if (w.status === 'modifie') review.push(name);
    if (['bloque', 'indisponible'].includes(w.status))
      incidents.push(
        name +
          ' · ' +
          (w.status === 'bloque' ? 'accès bloqué' : 'indisponible'),
      );
  }
  if (!watch?.length) {
    incidents.push('Rapport de veille indisponible');
  } else {
    const checked = new Set(watch.map((entry) => entry.sourceId));
    const remaining = (sources ?? []).filter(({ id, kind, watch }) => {
      const monitored =
        watch ?? (kind === 'campagne' || kind === 'parti' || id === 'sondages');
      return monitored && !checked.has(id);
    }).length;
    if (remaining > 0)
      incidents.push(
        'Documents non contrôlés lors de ce passage · ' + remaining,
      );
  }
  add(
    'veille',
    newest((watch ?? []).map((w) => w.checkedAt)),
    null,
    [],
    review,
    incidents,
    !!watch?.some((w) => ['accessible', 'modifie'].includes(w.status)),
  );
  const priorChecks = sourceFreshness(
    history.flatMap((h) => h.sourceChecks ?? []),
  );
  const sourceChecks = (watch ?? []).map(
    ({ sourceId, checkedAt, status, initialFingerprint }) => {
      const previousSuccess = priorChecks.get(sourceId)?.lastSuccessAt;
      return {
        sourceId,
        checkedAt,
        status,
        ...(initialFingerprint ? { initialFingerprint } : {}),
        ...(['bloque', 'indisponible'].includes(status) &&
        previousSuccess &&
        Date.parse(previousSuccess) <= Date.parse(checkedAt)
          ? { lastSuccessAt: previousSuccess }
          : {}),
      };
    },
  );
  return { run, attempt, at, sourceChecks, rows };
}

async function main() {
  const run = process.env.GITHUB_RUN_ID,
    attempt = Number(process.env.GITHUB_RUN_ATTEMPT);
  if (
    !/^[1-9]\d{0,15}$/.test(run ?? '') ||
    !Number.isSafeInteger(attempt) ||
    attempt < 1
  )
    throw new Error('Passage GitHub non identifié');
  const history = await json('src/data/daily-updates.json');
  const marketsOnly = process.argv.includes('--markets-only');
  const files = marketsOnly
    ? { markets: 'prediction-markets' }
    : {
        polls: 'polls',
        markets: 'prediction-markets',
        economy: 'economy',
        airtime: 'airtime',
        sources: 'sources',
      };
  const before = {},
    after = {};
  for (const [key, file] of Object.entries(files)) {
    const path = 'src/data/' + file + '.json';
    after[key] = await json(path);
    before[key] = JSON.parse(
      execFileSync('git', ['show', 'HEAD:' + path], {
        maxBuffer: 4 * 1024 * 1024,
      }),
    );
  }
  const inputs = marketsOnly
    ? { markets: await json('artifacts/markets-review.json') }
    : {
        polls: await optional('artifacts/polls-review/review.json'),
        pollCatalogue: catalogueSchema.parse(
          await json('src/data/poll-catalogue.json'),
        ),
        markets: await optional('artifacts/markets-review.json'),
        economy: await optional('artifacts/economy-review/economy.json'),
        economyReview: await optional('artifacts/economy-review/status.json'),
        airtime: await optional('artifacts/airtime-review/manifest.json'),
        watch: await optional('artifacts/watch-report.json'),
        config: await json('src/data/economy-series.json'),
        sources: after.sources,
      };
  const report = makeDailyReport({
    pollsOnly: process.argv.includes('--polls-only'),
    arcomOnly: process.argv.includes('--arcom-only'),
    marketsOnly,
    withMarketCatchup: process.argv.includes('--with-market-catchup'),
    before,
    after,
    history,
    run,
    attempt,
    at: new Date().toISOString(),
    ...inputs,
  });
  const archived = dailyHistorySchema.parse(
    [
      report,
      ...history.filter((r) => r.run !== run || r.attempt !== attempt),
    ].slice(0, 32),
  );
  const path = 'src/data/daily-updates.json';
  await writeFile(path + '.tmp', JSON.stringify(archived, null, 2) + '\n');
  await rename(path + '.tmp', path);
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  await main();
