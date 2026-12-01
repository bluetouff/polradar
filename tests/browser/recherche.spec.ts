import { expect, test } from '@playwright/test';
import { testOrigin } from './origin';

test('la recherche retrouve le relèvement du SMIC et l’ouverture des droits à la retraite', async ({
  page,
}) => {
  await page.goto('/recherche/');
  const query = page.getByRole('searchbox');
  for (const [text, href] of [
    [
      'Revalorisation du salaire minimum 1 700 euros Mélenchon',
      '/mesures/melenchon-travail-1/',
    ],
    [
      'Quel âge légal pour ouvrir les droits à la retraite ?',
      '/comparer/retraites/',
    ],
  ]) {
    await query.fill(text);
    await expect(
      page.locator(`#search-results a[href="${href}"]`),
    ).toBeVisible();
  }
});

test('la recherche mobile charge son index au premier usage et maintient le focus', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 800 });
  const requests: URL[] = [];
  page.on('request', (request) => requests.push(new URL(request.url())));

  await page.goto('/recherche/');
  const search = page.getByRole('searchbox', {
    name: 'Rechercher dans Polradar',
  });
  await expect(search).toBeVisible();
  await expect(
    page.getByRole('heading', { name: 'Documents récents' }),
  ).toBeVisible();
  const compact = await page
    .locator('meta[data-path="/api/recherche-compacte.bin"]')
    .count();
  const indexPath = compact
    ? '/api/recherche-compacte.bin'
    : '/api/recherche.json';
  const indexRequests = () =>
    requests.filter(({ pathname }) => pathname === indexPath);
  expect(indexRequests()).toHaveLength(0);

  await search.fill('soins de proximité');
  await search.press('Enter');
  await expect(
    page.locator('#search-results a[href="/questions/soins-de-proximite/"]'),
  ).toBeVisible();
  await expect(page.locator('#resultats')).toBeFocused();

  await search.fill('Calculer la contribution sociale généralisée');
  await expect(
    page.locator('#search-results a[href="/economie/simulateurs/"]'),
  ).toBeVisible();
  await search.fill("C'est quoi le programme de branco sur le numérique ?");
  await expect(
    page.locator('#search-results a[href^="/mesures/branco-"]').first(),
  ).toBeVisible();
  expect(indexRequests()).toHaveLength(1);
  expect(indexRequests()[0].search).toBe('');
  if (compact) {
    expect(page.workers()).toHaveLength(1);
    expect(
      requests.some(({ pathname }) => pathname === '/api/recherche.json'),
    ).toBe(false);
  }
  expect(requests.filter(({ origin }) => origin !== testOrigin)).toEqual([]);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
});

test('une édition compacte incohérente ramène au catalogue vérifié', async ({
  page,
}) => {
  await page.goto('/recherche/');
  test.skip(
    !(await page
      .locator('meta[data-path="/api/recherche-compacte.bin"]')
      .count()),
    'L’édition utilise le catalogue intégral.',
  );
  const search = page.getByRole('searchbox');
  const results = page.locator('#search-results');
  const match = results.locator('a[href="/questions/soins-de-proximite/"]');
  await search.fill('soins de proximité');
  await expect(match).toBeVisible();
  const compact = await results.innerHTML();

  await page.route('**/api/recherche-compacte.bin', (route) =>
    route.fulfill({
      body: 'édition inattendue',
      contentType: 'application/octet-stream',
    }),
  );
  await page.reload();
  const legacy = page.waitForRequest(
    (request) => new URL(request.url()).pathname === '/api/recherche.json',
  );
  await search.fill('soins de proximité');
  await expect(match).toBeVisible();
  await legacy;
  expect(await results.innerHTML()).toBe(compact);
});
