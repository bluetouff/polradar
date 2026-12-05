import { chromium } from '@playwright/test';
import { gzipSync } from 'node:zlib';

const origin = new URL(process.argv[2] ?? 'http://127.0.0.1:44321');
const runs = Number(process.argv[3] ?? 3);
if (
  !/^http:\/\/127\.0\.0\.1:[1-9]\d{3,4}\/$/.test(origin.href) ||
  !Number.isInteger(runs) ||
  runs < 1 ||
  runs > 5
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
];
const viewport = { width: 390, height: 844 };
const network = {
  offline: false,
  latency: 100,
  downloadThroughput: 200_000,
  uploadThroughput: 90_000,
};
const browser = await chromium.launch();
try {
  console.log(
    JSON.stringify({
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
          const metrics = { lcpMs: null, cls: 0, tachesLonguesMs: 0 };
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
        const gzip = { document: 0, stylesheet: 0, script: 0 };
        for (const asset of resources.values()) {
          if (asset.ok())
            gzip[asset.request().resourceType()] += gzipSync(
              await asset.body(),
            ).byteLength;
        }
        console.log(
          JSON.stringify({ route, passage: run, ...metrics, octetsGzip: gzip }),
        );
      } finally {
        await context.close();
      }
    }
  }
} finally {
  await browser.close();
}
