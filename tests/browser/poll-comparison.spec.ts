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

test('les deux listes, leurs sources et le signe des écarts suivent l’inversion au clavier', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const hash = '#comparaison=paire-bf3f9b5cd79456255d297215';
  await page.goto('/sondages/comparer/' + hash);
  const first = page.locator('.pc-row').first();
  const sources = page.locator('.pc-list a');
  await expect(first).toContainText('Gabriel Attal');
  await expect(first).toBeInViewport();
  await expect(first.locator('[data-a] b')).toHaveText('3 %');
  await expect(first.locator('[data-b] b')).toHaveText('13 %');
  await expect(first.locator('.pc-gap strong')).toHaveText('+10 pt');
  await expect(sources.first()).toHaveAttribute('href', /#page=9$/);
  await expect(page.locator('#pc-roster section').first()).toContainText(
    'David Lisnard',
  );
  await expect(
    page.locator('.pc-row').filter({ hasText: 'David Lisnard' }),
  ).toHaveCount(0);
  const swap = page.locator('.pc-swap');
  await swap.focus();
  await page.keyboard.press('Enter');
  await expect(swap).toBeFocused();
  await expect(page).toHaveURL('/sondages/comparer/' + hash + '&inverse=1');
  await expect(first.locator('.pc-gap strong')).toHaveText('−10 pt');
  await expect(sources.first()).toHaveAttribute('href', /#page=13$/);
  await page.reload();
  await expect(first.locator('[data-a] b')).toHaveText('13 %');
  await expect(page.locator('#pc-roster section').last()).toContainText(
    'David Lisnard',
  );
  await page.locator('#pc-survey').selectOption('elabe-2026-12-10');
  await page.locator('#pc-A').selectOption('elabe-2026-12-10-p8');
  await page.locator('#pc-B').selectOption('elabe-2026-12-10-p15');
  await expect(
    page
      .locator('.pc-row')
      .filter({ hasText: 'David Lisnard' })
      .locator('.pc-gap strong'),
  ).toHaveText('+6,5 pt');
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
});

test('une valeur sous le seuil reste distincte d’un écart nul', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto(
    '/sondages/comparer/#comparaison=paire-bf50e1c10ca9f389bfd37d5c',
  );
  const uncertain = page.locator('.pc-row').filter({ hasText: 'Bouamrane' });
  await expect(uncertain.locator('[data-a] b')).toHaveText('< 1 %');
  await expect(uncertain.locator('.pc-gap strong')).toHaveText(
    'Non calculable',
  );
  await expect(uncertain.locator('svg')).toBeHidden();
  await expect(
    page
      .locator('.pc-row')
      .filter({ hasText: 'Mélenchon' })
      .locator('.pc-gap strong'),
  ).toHaveText('0 pt');
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(320);
});
