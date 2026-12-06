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
