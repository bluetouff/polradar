import { expect, test } from '@playwright/test';
import { testOrigin } from './origin';

test('la recherche retrouve les propositions derrière des formulations usuelles', async ({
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
    [
      'petites voitures électriques produites en France',
      '/mesures/roussel-voitures-electriques-abordables/',
    ],
    [
      'Roussel fabrication française de petites voitures électriques',
      '/mesures/roussel-voitures-electriques-abordables/',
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
    page.locator(
      '#search-results a[href="/economie/simulateurs/#calculer-csg"]',
    ),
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

test('les résultats mènent directement aux outils de paie et de retraite', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 800 });
  for (const [question, href, heading] of [
    [
      'Calculer la CSG sur ma paie',
      '/economie/simulateurs/#calculer-csg',
      'Calculez la CSG sur votre salaire',
    ],
    [
      'À quel âge puis-je partir à la retraite selon mon année de naissance ?',
      '/economie/simulateurs/#sim-retraite',
      'Retraite par génération',
    ],
  ]) {
    await page.goto('/recherche/');
    await page.getByRole('searchbox').fill(question);
    const result = page.locator(`#search-results a[href="${href}"]`);
    await expect(result).toHaveCount(1);
    await result.press('Enter');
    await expect(page).toHaveURL(href);
    await expect(page.getByRole('heading', { name: heading })).toBeInViewport();
  }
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

test('un transfert interrompu réutilise un seul catalogue de secours', async ({
  page,
}) => {
  const requests: string[] = [];
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (/^\/api\/recherche(?:-compacte\.bin|\.json)$/.test(url.pathname))
      requests.push(url.pathname + url.search);
  });
  await page.route('**/api/recherche-compacte.bin', (route) =>
    route.abort('connectionreset'),
  );
  await page.goto('/recherche/');
  test.skip(
    !(await page
      .locator('meta[data-path="/api/recherche-compacte.bin"]')
      .count()),
    'L’édition utilise le catalogue intégral.',
  );
  const search = page.getByRole('searchbox');
  await search.fill('soins de proximité');
  await expect(
    page.locator('#search-results a[href="/questions/soins-de-proximite/"]'),
  ).toBeVisible();
  await search.fill('Calculer la contribution sociale généralisée');
  await expect(
    page.locator(
      '#search-results a[href="/economie/simulateurs/#calculer-csg"]',
    ),
  ).toBeVisible();
  expect(requests).toEqual([
    '/api/recherche-compacte.bin',
    '/api/recherche.json',
  ]);
});

test('au clavier sur mobile, un résultat mène à une référence précise', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto('/recherche/');
  const search = page.getByRole('searchbox');
  await search.fill('Revalorisation du salaire minimum 1 700 euros Mélenchon');
  const result = page.locator(
    '#search-results a[href="/mesures/melenchon-travail-1/"]',
  );
  await expect(result).toBeVisible();
  await result.press('Enter');
  await expect(page).toHaveURL(/\/mesures\/melenchon-travail-1\/$/);
  const jump = page.getByRole('link', { name: 'Références', exact: true });
  await jump.press('Enter');
  await expect(page).toHaveURL(/#sources$/);
  const references = page.getByRole('region', { name: 'Références' });
  const source = references.getByRole('link').first();
  await expect(source).toBeVisible();
  await expect(source).toHaveAttribute(
    'href',
    'https://melenchon2027.fr/programme/livre/une-economie-au-service-des-besoins/chapitre2',
  );
  await expect(references.locator('li p').first()).toHaveText(
    'Section Augmenter les salaires, mesure clé',
  );
});

test('le catalogue HTML reste accessible sans JavaScript', async ({
  browser,
}) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  try {
    const page = await context.newPage();
    await page.goto(testOrigin + '/recherche/');
    await expect(
      page.getByRole('heading', { name: 'Catalogue sans JavaScript' }),
    ).toBeVisible();
    await page
      .locator('a[href="/recherche/page/2/#resultats"]')
      .first()
      .press('Enter');
    const link = page.locator('#search-results a[href^="/mesures/"]').first();
    await expect(link).toBeVisible();
    await link.press('Enter');
    await expect(
      page.getByRole('heading', { name: 'Références' }),
    ).toBeVisible();
  } finally {
    await context.close();
  }
});

test('une année de naissance mène à la bonne grille de retraite sans envoyer la requête', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 800 });
  const requests: string[] = [];
  page.on('request', (r) => requests.push(r.url()));
  await page.goto('/recherche/');
  const search = page.locator('#search-query');
  const results = page.locator('#search-results article');
  const first = '/comparer/retraites/1963-mars-1965/';
  const second = '/comparer/retraites/1965-avril/';
  for (const query of [
    'retraites 1964',
    'âge légal 1964',
    'née en 1964 retraite',
    'trimestres 1964',
  ]) {
    await search.fill(query);
    await expect(results).toHaveCount(1);
    await expect(results.locator('a')).toHaveAttribute('href', first);
    await expect(results).toContainText('1964');
    await expect(results).toContainText('62 ans et 9 mois');
    await expect(results).toContainText('170 trimestres');
    await expect(results).toContainText('1er septembre 2026');
  }
  await search.fill('retraite 1965');
  await expect(results).toHaveCount(2);
  await expect(results.last().locator('a')).toHaveAttribute('href', second);
  await search.fill('retraite avril 1965');
  await expect(results).toHaveCount(1);
  await expect(results).toContainText('171 trimestres');
  await search.fill('retraite mars 1965');
  await expect(results.locator('a')).toHaveAttribute('href', first);
  await expect(search).toBeFocused();
  expect(
    requests.some(
      (url) =>
        url.includes('1964') ||
        url.includes('1965') ||
        url.includes('/api/v1/reponse'),
    ),
  ).toBe(false);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  await results.locator('a').press('Enter');
  await expect(page).toHaveURL(first);
});

test('Une requête remplacée pendant le chargement ne réaffiche pas un ancien résultat', async ({
  page,
}) => {
  let resume!: () => void;
  const wait = new Promise<void>((resolve) => {
    resume = resolve;
  });
  await page.route('**/api/recherche-compacte.bin', async (route) => {
    await wait;
    await route.continue();
  });
  await page.goto('/recherche/');
  const input = page.getByRole('searchbox');
  const loading = page.waitForRequest(
    /\/api\/recherche(?:-compacte\.bin|\.json)$/,
  );
  await input.fill('soins de proximité');
  await loading;
  await input.fill('petites voitures électriques produites en France');
  await input.clear();
  await input.fill('retraite mars 1965');
  resume();
  const results = page.locator('#search-results article');
  await expect(results).toHaveCount(1);
  await expect(results.locator('a')).toHaveAttribute(
    'href',
    '/comparer/retraites/1963-mars-1965/',
  );
  await expect(input).toBeFocused();
});
