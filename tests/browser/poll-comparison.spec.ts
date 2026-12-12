import { expect, test } from '@playwright/test';

test('les enquêtes de campagne et les marchés sont accessibles dès le haut de la page', async ({
  browser,
}) => {
  const context = await browser.newContext({
    javaScriptEnabled: false,
    viewport: { width: 360, height: 760 },
  });
  try {
    const page = await context.newPage();
    await page.goto('/sondages/');

    const discovery = page.getByRole('navigation', {
      name: 'Autres données électorales',
    });
    const surveys = discovery.getByRole('link', {
      name: /Autres enquêtes de campagne/,
    });
    const markets = discovery.getByRole('link', {
      name: /Marchés prédictifs/,
    });
    await expect(surveys).toBeInViewport();
    await expect(markets).toBeInViewport();
    const resources = page.getByRole('navigation', {
      name: 'Méthodes et archives des sondages',
    });
    const analysis = resources.getByRole('link', {
      name: 'Les scénarios Harris et Ipsos du 6 décembre',
    });
    await expect(analysis).toBeVisible();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);

    await surveys.press('Enter');
    await expect(page).toHaveURL(/\/sondages\/enquetes\/$/);
    await page.goBack();
    await analysis.press('Enter');
    await expect(page).toHaveURL(
      /\/dossiers\/sondage-harris-lisnard-scenarios-decembre\/$/,
    );
    await expect(page.locator('figure.dossier-chart svg')).toBeVisible();
    await page.goBack();
    await markets.press('Enter');
    await expect(page).toHaveURL(/\/marches-predictifs\/$/);
  } finally {
    await context.close();
  }
});

test('les comparaisons se lisent sans JavaScript et partagent la révision des sondages', async ({
  browser,
  request,
}) => {
  const [build, report, corpus] = await Promise.all(
    ['/build.json', '/api/scenarios-sondages.json', '/api/corpus.json'].map(
      async (path) => {
        const response = await request.get(path);
        expect(response.ok()).toBe(true);
        return response.json();
      },
    ),
  );
  expect(report.sourceCommit).toBe(build.sourceCommit);
  expect(
    report.matrix
      .flatMap((row: { observations: string[] }) => row.observations)
      .sort(),
  ).toEqual(corpus.polls.map((p: { id: string }) => p.id).sort());
  const context = await browser.newContext({
    javaScriptEnabled: false,
    viewport: { width: 360, height: 760 },
  });
  try {
    const page = await context.newPage();
    await page.goto('/sondages/comparer/');
    const group = page.locator('#philippe-retailleau');
    await expect(group.getByText('35,5 %', { exact: true })).toBeVisible();
    await expect(group.getByText('33,5 à 37 %', { exact: true })).toBeVisible();
    await group
      .getByText('Terrains, effectifs et notices', { exact: true })
      .press('Enter');
    await expect(
      group.getByRole('link', { name: 'Résultat, page 44' }),
    ).toHaveAttribute('href', /commission-des-sondages\.fr\/.*#page=44$/);
    await expect(page.getByText('Score incomplet')).toBeVisible();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
  } finally {
    await context.close();
  }
});

test('les études renvoient à leur lecture et réciproquement sans JavaScript', async ({
  browser,
  baseURL,
}) => {
  const context = await browser.newContext({
    baseURL,
    javaScriptEnabled: false,
    viewport: { width: 320, height: 800 },
  });
  try {
    const page = await context.newPage();
    for (const [study, brief] of [
      ['/sondages/enquetes/', '/breves/ifop-laicite-lycees-occitanie/'],
      ['/en/polls/other-studies/', '/en/briefs/ifop-laicite-lycees-occitanie/'],
    ]) {
      const url = study + '#notice-2458';
      await page.goto(url);
      const link = page.locator('#notice-2458 a[href="' + brief + '"]');
      await link.focus();
      await page.keyboard.press('Enter');
      await expect(page).toHaveURL(brief);
      await expect(
        page.locator('main article a[href="' + url + '"]'),
      ).toBeVisible();
    }
    const survey = 'elabe-2026-12-10';
    const explainer = '/en/explainers/elabe-deuxieme-place-decembre-2026/';
    await page.goto('/en/polls/' + survey + '/');
    await page.locator('main a[href="' + explainer + '"]').click();
    await expect(page).toHaveURL(explainer);
    await expect(
      page.locator('figure.dossier-chart svg[role="img"]'),
    ).toHaveCount(2);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(320);
    await expect(
      page.locator(
        'main article a[href="/en/polls/' + survey + '/#' + survey + '-p15"]',
      ),
    ).toBeVisible();
    const radar = '/en/radar/surveys/' + survey + '/';
    const edition = await (await page.request.get('/api/radar/v1.json')).json();
    const comparison = page.locator('main a[href="' + radar + '"]');
    if (edition.asOf >= '2026-12-12') {
      await comparison.click();
      await expect(
        page.locator('main a[href="' + explainer + '"]'),
      ).toBeVisible();
    } else {
      await expect(comparison).toHaveCount(0);
    }
  } finally {
    await context.close();
  }
});
