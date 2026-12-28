import { test, expect } from '@playwright/test';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { pollSchema } from '../../src/lib/schema.mjs';
import pollRows from '../../src/data/polls.json' with { type: 'json' };
import {
  pollGraphicSeriesId,
  pollGraphicCatalog,
} from '../../src/lib/poll-graphic.mjs';

const polls = pollSchema.array().parse(pollRows);
const historic = polls.find(({ id }) => id === 'elabe-2026-08-29-philippe')!;
const series = pollGraphicSeriesId(historic);
const thresholdWave = polls.find(
  ({ id }) => id === 'opinionway-2026-11-26-10400-p12',
)!;

test('la vague affichée ouvre la bonne édition et la légende actualisée retrouve sa série', async ({
  page,
}) => {
  await page.goto('/sondages/#enquete=' + historic.id);
  const link = page.getByRole('link', {
    name: 'Intégrer ce graphique',
    exact: true,
  });
  await expect(link).toHaveAttribute(
    'href',
    '/sondages/integrer/' + historic.id + '/',
  );
  await link.click();
  await expect(page.locator('[data-mode="figee"]')).toHaveAttribute('open', '');
  await expect(page.locator('.preview-fixed')).toBeVisible();
  await page.locator('[data-mode="actualisee"] > summary').click();
  await expect(page.locator('.preview-live')).toBeVisible();
  const code = await page.locator('#code-actualisee').inputValue();
  expect(code).toContain('/graphiques/sondages/' + series + '.svg');
  expect(code).toContain('/sondages/#' + series);
  await page.goto('/sondages/#' + series);
  const latest = pollGraphicCatalog(polls).find(
    (row) => row.id === series,
  )!.latest;
  await expect(link).toHaveAttribute(
    'href',
    '/sondages/integrer/' + latest.id + '/',
  );
  await page.locator('#poll-wave').fill('0');
  await expect(link).toHaveAttribute(
    'href',
    '/sondages/integrer/' + historic.id + '/',
  );
});

for (const { label, path, group, id, actualisee, figee } of [
  {
    label: 'sondage',
    path: '/sondages/integrer/' + thresholdWave.id + '/',
    group: 'sondages',
    id: 'sondage-' + thresholdWave.id,
    actualisee: 'Registre des enquêtes (JSON)',
    figee: 'Données actualisées de cette vague (JSON)',
  },
  {
    label: 'indicateur',
    path: '/economie/croissance/',
    group: 'economie',
    id: 'economie-croissance',
    actualisee: 'Série actualisée (JSON)',
    figee: 'Série actualisée (JSON)',
  },
  {
    label: 'graphique de paie',
    path: '/questions/fiscalite-csg-salaires/',
    group: 'fiscalite',
    id: 'csg',
    actualisee: 'Exemples de CSG actualisés (JSON)',
    figee: 'Exemples de CSG actualisés (JSON)',
  },
]) {
  test(
    label +
      ' publié depuis une autre origine avec crédits et données sans référent',
    async ({ browser, request, baseURL }) => {
      const origin = new URL(baseURL!).origin;
      const context = await browser.newContext({
        javaScriptEnabled: false,
        viewport: { width: 320, height: 780 },
      });
      const page = await context.newPage();
      const articles = new Map<string, string>();
      const publisher = createServer((incoming, response) => {
        const snippet = articles.get(incoming.url ?? '');
        if (!snippet) {
          response.writeHead(404).end();
          return;
        }
        response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        response.end(
          '<!DOCTYPE html><html lang="fr"><meta name="viewport" content="width=device-width"><title>Article</title><main>' +
            snippet +
            '</main></html>',
        );
      });
      try {
        publisher.listen(0, 'localhost');
        await once(publisher, 'listening');
        const address = publisher.address();
        if (!address || typeof address === 'string') throw Error('Port absent');
        const pressOrigin = `http://localhost:${address.port}`;
        await page.goto(new URL(path, baseURL).href);
        const workbench = page.locator('#integrer');
        if (!((await workbench.getAttribute('open')) === ''))
          await workbench.locator(':scope > summary').click();
        const live = await page.locator('#code-actualisee').inputValue();
        const frozen = await page.locator('#code-figee').inputValue();
        const download = await page
          .getByRole('link', {
            name: 'Télécharger cette édition',
            includeHidden: true,
          })
          .getAttribute('href');
        const downloaded = await request.get(new URL(download!, baseURL).href);
        expect(downloaded.ok()).toBeTruthy();
        const bytes = await downloaded.body();
        const digest = createHash('sha256').update(bytes).digest('hex');
        expect(download).toBe('/graphiques/editions/' + digest + '.svg');
        const index = await request.get('/api/documentation/graphiques.json');
        expect(index.ok()).toBeTruthy();
        const entry = (await index.json()).items.find(
          (row: { id: string }) => row.id === id,
        );
        expect(entry.fige).toBe('https://polradar.fr' + download);
        expect(entry.editionFigee).toEqual({
          sha256: digest,
          donneesDansSVG: 'metadata#studio-data',
        });
        expect(entry.formatDonnees).toBe('application/json');
        const evidencePath = new URL(entry.donnees).pathname;
        const external = await context.newPage();
        for (const [mode, snippet, dataLabel] of [
          ['actualisee', live, actualisee],
          ['figee', frozen, figee],
        ]) {
          const article = '/' + mode;
          // Point the generated Polradar URLs at the local preview. The browser
          // still performs each request across two real, separate origins.
          articles.set(
            article,
            snippet.replaceAll('https://polradar.fr/', origin + '/'),
          );
          const requests: string[] = [];
          const onRequest = (r: { url(): string }) => requests.push(r.url());
          external.on('request', onRequest);
          const graphicResponse =
            mode === 'actualisee'
              ? external.waitForResponse(
                  origin + new URL(entry.actualise).pathname,
                )
              : null;
          await external.goto(pressOrigin + article);
          const img = external.locator('figure img');
          await expect
            .poll(() =>
              img.evaluate((el) => (el as HTMLImageElement).naturalWidth),
            )
            .toBeGreaterThan(0);
          expect((await img.boundingBox())!.width).toBeLessThanOrEqual(320);
          await expect(
            external.locator('script, iframe, object, form'),
          ).toHaveCount(0);
          await expect(img).toHaveAttribute('referrerpolicy', 'no-referrer');
          await expect(
            external.getByRole('link', { name: 'CC BY 4.0' }),
          ).toHaveAttribute(
            'href',
            'https://creativecommons.org/licenses/by/4.0/',
          );
          await expect(
            external.getByRole('link', {
              name: 'Conditions des données et sources',
            }),
          ).toHaveAttribute('href', origin + '/licences/');
          await expect(external.locator('figcaption')).toContainText(
            'Graphique Polradar',
          );
          expect(
            await external.evaluate(() => [
              localStorage.length,
              sessionStorage.length,
            ]),
          ).toEqual([0, 0]);
          let archivedData;
          if (mode === 'figee') {
            const uri = (await img.getAttribute('src'))!;
            expect(uri).toMatch(/^data:image\/svg\+xml;base64,/);
            expect(
              Buffer.from(uri.slice(uri.indexOf(',') + 1), 'base64'),
            ).toEqual(bytes);
            archivedData = await external.evaluate((source) => {
              const doc = new DOMParser().parseFromString(
                source,
                'image/svg+xml',
              );
              const data = doc.querySelector('metadata#studio-data');
              return JSON.parse(data!.textContent!);
            }, bytes.toString());
            expect(archivedData.version).toBe(1);
            expect(archivedData.edition).toMatch(/^[a-f0-9]{64}$/);
            expect(archivedData.graphic.sources).toEqual(entry.sources);
            expect(archivedData.graphic.dateLabel).toBe(entry.dateLabel);
            await expect(external.locator('figcaption')).toContainText(
              entry.dateLabel,
            );
            for (const source of entry.sources) {
              await expect(
                external.getByRole('link', { name: source.label, exact: true }),
              ).toHaveAttribute('href', source.url);
            }
          }
          const posted = requests.filter(
            (url) => new URL(url).origin !== pressOrigin,
          );
          if (graphicResponse) {
            const image = await graphicResponse;
            expect(image.ok()).toBeTruthy();
            expect(image.headers()['content-type']).toContain('image/svg+xml');
            expect(posted).toEqual([image.url()]);
            const headers = await image.request().allHeaders();
            expect(headers.referer).toBeUndefined();
            expect(headers.cookie).toBeUndefined();
          } else {
            expect(posted).toEqual([]);
          }
          const dataPath =
            group === 'sondages' && mode === 'actualisee'
              ? '/data/enquetes.json'
              : evidencePath;
          const dataLink = external.getByRole('link', {
            name: dataLabel,
            exact: true,
          });
          await expect(dataLink).toHaveAttribute('href', origin + dataPath);
          await expect(dataLink).toHaveAttribute('rel', 'noreferrer');
          const [data] = await Promise.all([
            external.waitForResponse(origin + dataPath),
            dataLink.click(),
          ]);
          expect(data.ok()).toBeTruthy();
          expect(data.headers()['content-type']).toContain('application/json');
          const headers = await data.request().allHeaders();
          expect(headers.referer).toBeUndefined();
          expect(headers.cookie).toBeUndefined();
          const json = await data.json();
          if (dataPath === evidencePath) {
            expect(json.graphic.sources).toEqual(entry.sources);
            expect(json.graphic.dateLabel).toBe(entry.dateLabel);
            expect(json.rights.work).toBe('CC BY 4.0');
            expect(json.rows.length).toBeGreaterThan(0);
            if (mode === 'figee') {
              expect(archivedData.id).toBe(json.id);
              expect(archivedData.columns).toEqual(json.columns);
              expect(archivedData.rows).toEqual(json.rows);
            }
            if (group === 'sondages') {
              expect(json.rows[0].slice(4, 7)).toEqual([
                thresholdWave.fieldworkStart,
                thresholdWave.fieldworkEnd,
                thresholdWave.published,
              ]);
              expect(json.rows[0][7]).toBe(
                entry.sources[thresholdWave.resultSource ? 1 : 0].url,
              );
              expect(json.rows[0][1]).toBe(thresholdWave.results[0].percentage);
              expect(json.columns[2]).toBe('En dessous de (%)');
              expect(
                json.rows
                  .find(([name]: string[]) => name === 'Karim Bouamrane')
                  .slice(1, 3),
              ).toEqual([null, 1]);
            }
          } else {
            expect(json.polls).toEqual(
              expect.arrayContaining([
                expect.objectContaining({ id: thresholdWave.id }),
              ]),
            );
          }
          expect(await context.cookies()).toEqual([]);
          external.off('request', onRequest);
        }
      } finally {
        await context.close();
        if (publisher.listening)
          await new Promise<void>((resolve, reject) => {
            publisher.close((error) => (error ? reject(error) : resolve()));
          });
      }
    },
  );
}

test('les rubriques complètes restent accessibles au clavier depuis une fiche sans JavaScript', async ({
  browser,
  baseURL,
}) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  try {
    const page = await context.newPage();
    await page.goto(new URL('/mesures/melenchon-retraites-1/', baseURL).href);
    const nav = page.getByRole('navigation', { name: 'Navigation principale' });
    await expect(nav.getByRole('link')).toHaveText([
      'Candidats et programmes',
      'Sondages',
      'Le Radar',
      'Économie',
      'Campagne',
      'Votes et faits',
      'Ma commune',
      'Mon suivi',
    ]);
    const summary = page.locator('.site-directory summary');
    await summary.focus();
    await page.keyboard.press('Enter');
    const directory = page.getByRole('navigation', {
      name: 'Rubriques et outils',
    });
    await expect(
      directory.getByRole('link', {
        name: 'Toutes les questions',
        exact: true,
      }),
    ).toHaveAttribute('href', '/questions/');
    await directory.getByRole('link', { name: 'Toutes les rubriques' }).click();
    const link = page
      .locator('#donnees')
      .getByRole('link', { name: 'Sondages', exact: true });
    await expect(link).toBeVisible();
    await link.click();
    await expect(
      page.getByRole('heading', {
        name: 'Sondages de la présidentielle 2027',
        level: 1,
      }),
    ).toBeVisible();
  } finally {
    await context.close();
  }
});
