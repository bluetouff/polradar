import { expect, test } from '@playwright/test';

const compactPath = '/api/recherche-compacte.bin';
const fullPath = '/api/recherche.json';
const preceding = '/questions/soins-de-proximite/';
const superseded = '/mesures/melenchon-travail-1/';
const newest = '/economie/simulateurs/#calculer-csg';
const heldQuery = 'Revalorisation du salaire minimum 1 700 euros Mélenchon';

test.use({ viewport: { width: 320, height: 800 } });

test('la recherche identifie les anciennes cartes et ignore le résultat remplacé', async ({
  page,
}) => {
  await page.addInitScript(
    ({ query, staleLink }) => {
      window.Worker = class extends Worker {
        override postMessage(message: { filters?: { q?: string } }) {
          if (message.filters?.q === query) {
            window.addEventListener(
              'polradar-test-release-worker',
              () => super.postMessage(message),
              { once: true },
            );
            return;
          }
          super.postMessage(message);
        }
      };
      document.addEventListener('DOMContentLoaded', () => {
        const root = document.querySelector<HTMLElement>('#resultats')!;
        const results = document.querySelector('#search-results')!;
        new MutationObserver(() => {
          if (
            root.dataset.catalogueState === 'preparing' &&
            !root.dataset.testPrepared
          )
            root.dataset.testPrepared = 'true';
          if (
            !root.dataset.testStaleRendered &&
            results.querySelector(`a[href="${staleLink}"]`)
          )
            root.dataset.testStaleRendered = 'true';
        }).observe(root, { attributes: true, childList: true, subtree: true });
      });
    },
    { query: heldQuery, staleLink: superseded },
  );
  await page.goto('/recherche/');
  test.skip(
    !(await page.locator(`meta[data-path="${compactPath}"]`).count()),
    'L’édition utilise le catalogue intégral.',
  );
  const search = page.getByRole('searchbox');
  const status = page.locator('#search-count');
  const root = page.locator('#resultats');
  const results = root.locator('#search-results');
  await search.fill('soins de proximité');
  const old = results.locator(`a[href="${preceding}"]`);
  await expect(old).toBeVisible();
  await expect(root).toHaveAttribute('data-test-prepared', 'true');
  await expect(root).toHaveAttribute('data-catalogue-state', 'results');
  await search.fill(heldQuery);
  await expect(root).toHaveAttribute('data-catalogue-state', 'searching');
  await expect(root).toHaveAttribute('data-catalogue-retained', '');
  await expect(results).toHaveAttribute('aria-busy', 'true');
  await expect(status).toBeVisible();
  await expect(status).toBeInViewport();
  await expect(status).toContainText('Résultats précédents affichés.');
  await expect(old).toBeVisible();
  await expect(search).toBeFocused();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(320);

  await search.fill('Calculer la contribution sociale généralisée');
  await page.evaluate(() =>
    window.dispatchEvent(new Event('polradar-test-release-worker')),
  );
  await expect(results.locator(`a[href="${newest}"]`)).toBeVisible();
  await expect(results).toHaveAttribute('aria-busy', 'false');
  await expect(root).not.toHaveAttribute('data-catalogue-retained');
  await expect(root).not.toHaveAttribute('data-test-stale-rendered');
  await expect(old).toHaveCount(0);
});

test('le catalogue intégral prend le relais de manière visible', async ({
  page,
}) => {
  await page.goto('/recherche/');
  test.skip(
    !(await page.locator(`meta[data-path="${compactPath}"]`).count()),
    'L’édition utilise le catalogue intégral.',
  );
  let release!: () => void;
  const wait = new Promise<void>((resolve) => (release = resolve));
  await page.route(`**${compactPath}`, (route) =>
    route.fulfill({
      contentType: 'application/octet-stream',
      body: 'autre édition',
    }),
  );
  const fetches: string[] = [];
  await page.route(`**${fullPath}`, async (route) => {
    fetches.push(new URL(route.request().url()).search);
    await wait;
    await route.continue();
  });
  const search = page.getByRole('searchbox');
  const status = page.locator('#search-count');
  const root = page.locator('#resultats');
  try {
    await search.fill('soins de proximité');
    await expect(root).toHaveAttribute('data-catalogue-state', 'fallback');
    await expect(status).toBeVisible();
    await expect(status).toContainText('Index d’une autre édition.');
    await expect(status).toContainText('Chargement du catalogue de secours');
  } finally {
    release();
  }
  await expect(root.locator(`a[href="${preceding}"]`).first()).toBeVisible();
  await expect(status).toContainText('Catalogue de secours');
  await search.fill('jqxzz7798765');
  await expect(root).toHaveAttribute('data-catalogue-state', 'empty');
  await expect(
    root.getByRole('heading', { name: 'Aucun résultat' }),
  ).toBeVisible();
  expect(fetches).toEqual(['']);
});

for (const state of ['error', 'incompatible'] as const) {
  test(`le catalogue statique reste accessible après l’état ${state}`, async ({
    page,
  }) => {
    await page.goto('/recherche/');
    test.skip(
      state === 'incompatible' &&
        !(await page.locator(`meta[data-path="${fullPath}"]`).count()),
      'Le catalogue intégral est servi sans empreinte dans ce mode.',
    );
    await page.route(`**${compactPath}`, (route) => route.abort());
    await page.route(`**${fullPath}`, (route) =>
      state === 'error' ? route.abort() : route.fulfill({ json: [] }),
    );
    const root = page.locator('#resultats');
    const status = page.locator('#search-count');
    await page.getByRole('searchbox').fill('soins de proximité');
    await expect(root).toHaveAttribute('data-catalogue-state', state);
    await expect(root.locator('#search-results')).toHaveAttribute(
      'aria-busy',
      'false',
    );
    await expect(status).toBeVisible();
    await expect(status).toContainText(
      state === 'incompatible'
        ? 'Actualisez la page'
        : 'Impossible de charger le catalogue',
    );
    await expect(
      root.getByRole('heading', { name: 'Aucun résultat' }),
    ).toHaveCount(0);
    const link = root.getByRole('link', { name: 'Page suivante' }).first();
    await expect(link).toHaveAttribute('href', '/recherche/page/2/#resultats');
    await link.press('Enter');
    await expect(page).toHaveURL('/recherche/page/2/#resultats');
    await expect(
      page.locator('#search-results .advanced-result').first(),
    ).toBeVisible();
  });
}

test('un téléchargement arrêté quitte l’état de chargement', async ({
  page,
}) => {
  await page.clock.install();
  await page.goto('/recherche/');
  test.skip(
    !(await page.locator(`meta[data-path="${compactPath}"]`).count()),
    'L’édition utilise le catalogue intégral.',
  );
  let release!: () => void;
  const wait = new Promise<void>((resolve) => (release = resolve));
  await page.route(`**${compactPath}`, async (route) => {
    await wait;
    await route.abort().catch(() => undefined);
  });
  await page.route(`**${fullPath}`, (route) => route.abort());
  try {
    const request = page.waitForRequest(`**${compactPath}`);
    await page.getByRole('searchbox').fill('soins de proximité');
    await request;
    await expect(page.locator('#resultats')).toHaveAttribute(
      'data-catalogue-state',
      'loading',
    );
    await expect(page.locator('#search-count')).toContainText(
      'Chargement du catalogue',
    );
    await page.clock.fastForward(16000);
    await expect(page.locator('#resultats')).toHaveAttribute(
      'data-catalogue-state',
      'error',
    );
    await expect(page.locator('#search-results')).toHaveAttribute(
      'aria-busy',
      'false',
    );
  } finally {
    release();
  }
});
