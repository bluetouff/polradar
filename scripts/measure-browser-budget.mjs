import { chromium } from '@playwright/test';
import { gzipSync } from 'node:zlib';

const origin = new URL(process.argv[2] ?? 'http://127.0.0.1:44321');
const runs = Number(process.argv[3] ?? 3);
const check = process.argv[4] === '--check';
if (
  !/^http:\/\/127\.0\.0\.1:[1-9]\d{3,4}\/$/.test(origin.href) ||
  !Number.isInteger(runs) ||
  runs < 1 ||
  runs > 5 ||
  (process.argv[4] !== undefined && !check)
)
  throw new Error(
    'Indiquer une prévisualisation HTTP locale et un nombre de passages entre 1 et 5.',
  );

const routes = [
  '/',
  '/candidats/melenchon/',
  '/themes/retraites/',
  '/recherche/',
  '/comparer/',
  '/sondages/',
  '/radar/',
  '/radar/suivre/lepen/',
  '/sondages/comparer/',
];
const criticalBudgetKiB = {
  '/': 96,
  '/candidats/melenchon/': 340,
  '/themes/retraites/': 86,
  '/recherche/': 112,
  '/comparer/': 122,
  '/sondages/': 128,
  '/radar/': 140,
  '/radar/suivre/lepen/': 140,
  '/sondages/comparer/': 120,
};
const viewport = { width: 390, height: 844 };
const network = {
  offline: false,
  latency: 100,
  downloadThroughput: 200_000,
  uploadThroughput: 90_000,
};
const markerResponse = await fetch(new URL('/build.json', origin), {
  redirect: 'error',
  signal: AbortSignal.timeout(5000),
});
if (!markerResponse.ok) throw Error('Révision du site local indisponible');
const { sourceCommit, builtAt } = await markerResponse.json();
if (
  !/^[a-f0-9]{40}$/.test(sourceCommit) ||
  !Number.isFinite(Date.parse(builtAt))
)
  throw Error('Marqueur de construction invalide');
const budgetRegressions = [];
const browser = await chromium.launch();
try {
  console.log(
    JSON.stringify({
      sourceCommit,
      builtAt,
      environnement: {
        node: process.version,
        navigateur: browser.version(),
        plateForme: process.platform,
        architecture: process.arch,
        viewport,
        reseau: network,
        cpu: 4,
        cache: 'froid par passage',
        passages: runs,
      },
    }),
  );
  for (const route of routes) {
    const samples = [];
    for (let run = 1; run <= runs; run++) {
      const context = await browser.newContext({
        viewport,
        serviceWorkers: 'block',
      });
      try {
        const page = await context.newPage();
        const session = await context.newCDPSession(page);
        // Request-stage pauses also apply to requests following redirects.
        session.on('Fetch.requestPaused', async ({ requestId, request }) => {
          if (new URL(request.url).origin === origin.origin) {
            await session.send('Fetch.continueRequest', { requestId });
          } else {
            await session.send('Fetch.failRequest', {
              requestId,
              errorReason: 'BlockedByClient',
            });
          }
        });
        await session.send('Fetch.enable', {
          patterns: [{ urlPattern: '*', requestStage: 'Request' }],
        });
        await session.send('Emulation.setCPUThrottlingRate', { rate: 4 });
        await session.send('Network.emulateNetworkConditions', network);
        await page.addInitScript(() => {
          const metrics = {
            lcpMs: null,
            cls: 0,
            tachesLonguesMs: 0,
            interactionMs: null,
            interactionPeintureMs: null,
          };
          Object.defineProperty(window, 'budgetMetrics', { value: metrics });
          const observe = (type, callback) => {
            if (PerformanceObserver.supportedEntryTypes.includes(type))
              new PerformanceObserver(callback).observe({
                type,
                buffered: true,
              });
          };
          observe('largest-contentful-paint', (list) => {
            metrics.lcpMs = list.getEntries().at(-1).startTime;
          });
          let start = 0,
            last = 0,
            shift = 0;
          observe('layout-shift', (list) => {
            for (const entry of list.getEntries()) {
              if (entry.hadRecentInput) continue;
              if (
                entry.startTime - last > 1000 ||
                entry.startTime - start > 5000
              ) {
                shift = 0;
                start = entry.startTime;
              }
              last = entry.startTime;
              shift += entry.value;
              metrics.cls = Math.max(metrics.cls, shift);
            }
          });
          if (PerformanceObserver.supportedEntryTypes.includes('event'))
            new PerformanceObserver((list) => {
              for (const entry of list.getEntries()) {
                if (
                  entry.interactionId &&
                  entry.target?.matches('.site-directory > summary')
                )
                  metrics.interactionMs = Math.max(
                    metrics.interactionMs ?? 0,
                    entry.duration,
                  );
              }
            }).observe({
              type: 'event',
              buffered: true,
              durationThreshold: 16,
            });
          document.addEventListener('keydown', (event) => {
            if (
              event.key !== 'Enter' ||
              !event.target.matches?.('.site-directory > summary')
            )
              return;
            const start = performance.now();
            requestAnimationFrame(() =>
              requestAnimationFrame(() => {
                metrics.interactionPeintureMs = performance.now() - start;
              }),
            );
          });
          observe('longtask', (list) => {
            for (const entry of list.getEntries())
              metrics.tachesLonguesMs += entry.duration;
          });
        });
        const resources = new Map();
        page.on('response', (response) => {
          if (
            ['document', 'stylesheet', 'script'].includes(
              response.request().resourceType(),
            )
          )
            resources.set(response.url(), response);
        });
        const response = await page.goto(new URL(route, origin).href, {
          waitUntil: 'load',
        });
        if (!response?.ok()) throw Error('Route indisponible : ' + route);
        await page.evaluate(() => document.fonts.ready);
        const metrics = await page.evaluate(
          () =>
            new Promise((resolve) => {
              requestAnimationFrame(() =>
                requestAnimationFrame(() =>
                  resolve({
                    ...window.budgetMetrics,
                    requetes:
                      1 + performance.getEntriesByType('resource').length,
                    octetsTransferes: [
                      ...performance.getEntriesByType('navigation'),
                      ...performance.getEntriesByType('resource'),
                    ].reduce((sum, item) => sum + item.transferSize, 0),
                  }),
                ),
              );
            }),
        );
        const menu = page.locator('.site-directory > summary:visible').first();
        await menu.focus();
        await menu.press('Enter');
        await page.waitForFunction(
          () => window.budgetMetrics.interactionPeintureMs !== null,
        );
        const interaction = await page.evaluate(() => ({
          interactionMs: window.budgetMetrics.interactionMs,
          interactionPeintureMs: window.budgetMetrics.interactionPeintureMs,
        }));
        const gzip = { document: 0, stylesheet: 0, script: 0 };
        for (const asset of resources.values()) {
          if (asset.ok())
            gzip[asset.request().resourceType()] += gzipSync(
              await asset.body(),
            ).byteLength;
        }
        let radarFilterMs = null;
        if (route === '/radar/') {
          const selector = page.locator('#series-selection');
          if (await selector.isVisible()) {
            const start = await page.evaluate(() => performance.now());
            await selector.selectOption({ index: 1 });
            radarFilterMs = await page.evaluate(
              (begin) =>
                new Promise((resolve) =>
                  requestAnimationFrame(() =>
                    requestAnimationFrame(() =>
                      resolve(performance.now() - begin),
                    ),
                  ),
                ),
              start,
            );
          }
        }
        const result = {
          route,
          passage: run,
          ...metrics,
          ...interaction,
          ...(radarFilterMs === null ? {} : { radarFilterMs }),
          octetsGzip: gzip,
        };
        samples.push(result);
        console.log(JSON.stringify(result));
      } finally {
        await context.close();
      }
    }
    const checks = [
      ['JavaScript gzip', 60 * 1024, ({ octetsGzip }) => octetsGzip.script],
      [
        'HTML, CSS et JavaScript gzip',
        criticalBudgetKiB[route] * 1024,
        ({ octetsGzip }) =>
          octetsGzip.document + octetsGzip.stylesheet + octetsGzip.script,
      ],
      ['CLS laboratoire', 0.1, ({ cls }) => cls],
    ];
    for (const [label, limit, measure] of checks) {
      const values = samples.map(measure).sort((a, b) => a - b);
      const median =
        (values[Math.floor((values.length - 1) / 2)] +
          values[Math.floor(values.length / 2)]) /
        2;
      if (median > limit)
        budgetRegressions.push({
          route,
          mesure: label,
          mediane: median,
          plafond: limit,
        });
    }
  }
  const summary = JSON.stringify({
    budgetsDepasses: budgetRegressions,
    mode: 'laboratoire',
  });
  console.log(summary);
  if (check && budgetRegressions.length) {
    console.error(summary);
    process.exitCode = 1;
  }
} finally {
  await browser.close();
}
